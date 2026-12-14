import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  baseLook,
  newAlertDesign,
  omitDefaultTextBox,
  requiredDesignSchema,
  type AlertLook,
} from '@ferrocast/api'
import { sameLook } from '../../lib/alert-defaults'
import { TextSection } from './inspector'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function renderTextSection(
  look: AlertLook,
  set = vi.fn(),
  ruleMode = false,
  advanced = false,
) {
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <TextSection
        look={look}
        set={set}
        advanced={advanced}
        ev="follow"
        media={[]}
        onUploaded={vi.fn()}
        ruleMode={ruleMode}
      />,
    ),
  )
  return set
}

function radioIn(groupName: string, optionLabel: string): HTMLInputElement {
  const group = host.querySelector(`[role="radiogroup"][aria-label="${groupName}"]`)!
  expect(group).toBeTruthy()
  const labels = Array.from(group.querySelectorAll('label'))
  const target = labels.find((l) => l.textContent?.trim() === optionLabel)!
  expect(target).toBeTruthy()
  return target.querySelector('input[type="radio"]')!
}

describe('Alert Text section: Text width & Lines controls', () => {
  it('defaults to Normal and 2 lines and shows an (i) tip explaining behaviour', async () => {
    await renderTextSection(baseLook())
    expect(radioIn('Text width', 'Normal').checked).toBe(true)
    expect(radioIn('Text width', 'Narrow').checked).toBe(false)
    expect(radioIn('Text width', 'Wide').checked).toBe(false)

    expect(radioIn('Lines', '2').checked).toBe(true)
    expect(radioIn('Lines', '1').checked).toBe(false)
    expect(radioIn('Lines', '3').checked).toBe(false)

    const tipBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="About text width and lines"]',
    )
    expect(tipBtn).toBeTruthy()
    await act(async () => tipBtn!.click())
    expect(document.body.textContent).toMatch(/viewer names whole/i)
  })

  it('sends non-default values (schema 5) and sends undefined/omits keys when reset to defaults', async () => {
    const base = baseLook()
    const set = await renderTextSection(base)

    await act(async () => radioIn('Text width', 'Narrow').click())
    expect(set).toHaveBeenCalledWith({ text_width: 'narrow' })
    const patchedNarrow = omitDefaultTextBox({ ...base, ...set.mock.calls[0]![0]! })
    expect(requiredDesignSchema(newAlertDesign('NarrowBox', patchedNarrow))).toBe(5)

    await act(async () => radioIn('Lines', '1').click())
    expect(set).toHaveBeenCalledWith({ text_lines: 1 })
    const patchedLines = omitDefaultTextBox({ ...patchedNarrow, ...set.mock.calls[1]![0]! })
    expect(requiredDesignSchema(newAlertDesign('OneLine', patchedLines))).toBe(5)

    await act(async () => root!.unmount())
    const set2 = await renderTextSection(patchedLines)
    await act(async () => radioIn('Text width', 'Normal').click())
    expect(set2).toHaveBeenCalledWith({ text_width: undefined })
    await act(async () => radioIn('Lines', '2').click())
    expect(set2).toHaveBeenCalledWith({ text_lines: undefined })

    const restored = omitDefaultTextBox({
      ...patchedLines,
      ...set2.mock.calls[0]![0]!,
      ...set2.mock.calls[1]![0]!,
    })
    expect('text_width' in restored).toBe(false)
    expect('text_lines' in restored).toBe(false)
    expect(requiredDesignSchema(newAlertDesign('DefaultAgain', restored))).toBe(1)
  })

  it('does not show Text width or Lines in custom ruleMode', async () => {
    await renderTextSection(baseLook(), vi.fn(), true)
    expect(host.querySelector('[role="radiogroup"][aria-label="Text width"]')).toBeNull()
    expect(host.querySelector('[role="radiogroup"][aria-label="Lines"]')).toBeNull()
  })

  it('sameLook recognizes non-default width/lines as changed and omitted vs explicit defaults as equal', () => {
    const def = baseLook()
    expect(sameLook(def, { ...def, text_width: 'normal', text_lines: 2 })).toBe(true)
    expect(sameLook({ ...def, text_width: 'wide' }, def)).toBe(false)
    expect(sameLook({ ...def, text_lines: 3 }, def)).toBe(false)

    // Key-order independence against Rust serde_json struct serialization order (regression #8)
    const rustOrdered: AlertLook = {
      layout: def.layout,
      frame: def.frame,
      media: def.media,
      media_size: def.media_size,
      text_width: 'normal',
      text_lines: 2,
      font: def.font,
      colors: def.colors,
      plate: def.plate,
      shadow: def.shadow,
      outline: def.outline,
      offsets: def.offsets,
      anim: def.anim,
      ...(def.motion !== undefined ? { motion: def.motion } : {}),
      sound: def.sound,
      tts: def.tts,
      title: def.title,
      body: def.body,
      duration_ms: def.duration_ms,
      brand: def.brand,
      css: def.css,
    }
    expect(sameLook(rustOrdered, def)).toBe(true)
  })

  it('does not pollute group accessible names with InfoTip or wrap Lines in a redundant role="group" (regression #11)', async () => {
    await renderTextSection(baseLook())
    const groupLabels = Array.from(host.querySelectorAll('[role="group"]')).map((g) => {
      const id = g.getAttribute('aria-labelledby')
      return id
        ? (host.querySelector(`#${CSS.escape(id)}`)?.textContent ?? '')
        : (g.getAttribute('aria-label') ?? '')
    })
    expect(groupLabels.some((name) => /text width/i.test(name))).toBe(false)
    expect(groupLabels.some((name) => /lines/i.test(name))).toBe(false)
    expect(host.querySelector('[role="radiogroup"][aria-label="Text width"]')).toBeTruthy()
    expect(host.querySelector('[role="radiogroup"][aria-label="Lines"]')).toBeTruthy()
  })

  it('replaces S/M/L/XL and Exact size with always-shown Font size (16-120 px) and keeps Weight in advanced', async () => {
    const def = baseLook()
    await renderTextSection(def, vi.fn(), false, false)

    // S/M/L/XL segmented control and Exact size label are gone
    expect(host.querySelector('[role="radiogroup"][aria-label="Size"]')).toBeNull()
    const labelsNoAdv = [...host.querySelectorAll('label')].map((el) => el.textContent?.trim())
    expect(labelsNoAdv).toContain('Font size')
    expect(labelsNoAdv).not.toContain('Exact size')
    expect(labelsNoAdv).not.toContain('Weight')

    const sizeSlider = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(sizeSlider.min).toBe('16')
    expect(sizeSlider.max).toBe('120')
    const sizeBox = host.querySelector<HTMLInputElement>('input[aria-label="Font size value"]')!
    expect(sizeBox).toBeTruthy()
    expect(sizeBox.value).toBe(String(def.font.size))
    expect(sizeBox.nextElementSibling?.textContent?.trim()).toBe('px')

    // Weight stays in advanced
    await act(async () => root!.unmount())
    await renderTextSection(def, vi.fn(), false, true)
    const labelsAdv = [...host.querySelectorAll('label')].map((el) => el.textContent?.trim())
    expect(labelsAdv).toContain('Font size')
    expect(labelsAdv).toContain('Weight')
    expect(labelsAdv).not.toContain('Exact size')
  })
})
