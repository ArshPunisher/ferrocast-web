import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { newVariation } from '@ferrocast/api'
import { CustomCodePanel } from './CustomCodePanel'

let root: Root | null = null

describe('CustomCodePanel field schema row layout (Problem 11.2)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('gives the Type select column wider track room than equal 1fr columns so "Colour" is not clipped', async () => {
    const v = newVariation('v1', '{name}')
    v.custom_enabled = true
    v.fields = [{ key: 'accent_color', label: 'Accent colour', type: 'color', default: '#ffa424' }]
    v.field_values = { accent_color: '#ffa424' }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<CustomCodePanel v={v} onChange={vi.fn()} />))

    const row = host.querySelector('[data-schema-field="accent_color"] > div')
    expect(row).not.toBeNull()
    expect(row!.className).not.toContain('sm:grid-cols-3')
    const select = host.querySelector(
      '[data-schema-field="accent_color"] select',
    ) as HTMLSelectElement
    expect(select).not.toBeNull()
    expect(select.selectedOptions[0]?.textContent).toBe('Colour')
  })

  it('clears local field drafts when switching between alert variations', async () => {
    const v1 = newVariation('v1', '{name}')
    v1.custom_enabled = true
    v1.fields = [{ key: 'mode', label: 'Mode', type: 'select', default: 'A', options: ['A', 'B'] }]
    v1.field_values = { mode: 'A' }

    const v2 = newVariation('v2', '{name}')
    v2.custom_enabled = true
    v2.fields = [{ key: 'mode', label: 'Mode', type: 'select', default: 'X', options: ['X', 'Y'] }]
    v2.field_values = { mode: 'X' }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<CustomCodePanel v={v1} onChange={vi.fn()} />))

    const optsInput = host.querySelector<HTMLInputElement>(
      '[data-schema-field="mode"] input[id*="-fo-"]',
    )!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(optsInput, 'A, B, Z')
      optsInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(optsInput.value).toBe('A, B, Z')

    await act(async () => root!.render(<CustomCodePanel v={v2} onChange={vi.fn()} />))
    const nextOptsInput = host.querySelector<HTMLInputElement>(
      '[data-schema-field="mode"] input[id*="-fo-"]',
    )!
    expect(nextOptsInput.value).toBe('X, Y')
  })

  it('displays strict CSS and HTML <style>/style="" errors cleanly with aria wiring and no redundant prefixes', async () => {
    const v = newVariation('v1', '{name}')
    v.custom_enabled = true
    v.html = '<style>a{/* unclosed</style><p>{name}</p>'
    v.css = 'a{background:u\\72l(https://x)}'

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<CustomCodePanel v={v} onChange={vi.fn()} />))

    const alerts = [...host.querySelectorAll('[role="alert"]')].map((el) => el.textContent)
    expect(alerts[0]).toBe(
      "<style>: Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.",
    )
    expect(alerts[1]).toBe(
      "url() can only use data:image/… pictures; files from the internet aren't allowed.",
    )

    const areas = host.querySelectorAll('textarea')
    const htmlArea = areas[0]!
    const cssArea = areas[1]!
    expect(htmlArea.getAttribute('aria-invalid')).toBe('true')
    expect(cssArea.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(htmlArea.getAttribute('aria-describedby')!)?.textContent).toBe(
      alerts[0],
    )
    expect(document.getElementById(cssArea.getAttribute('aria-describedby')!)?.textContent).toBe(
      alerts[1],
    )

    // style="" with unclosed /* or external url() also strips any internal "variation ''" prefix.
    const next = structuredClone(v)
    next.html = '<p style="background:&#117;rl(https://x)">{name}</p>'
    next.css = '.bullet::before{content:"•"}'
    await act(async () => root!.render(<CustomCodePanel v={next} onChange={vi.fn()} />))
    const afterAlerts = [...host.querySelectorAll('[role="alert"]')].map((el) => el.textContent)
    expect(afterAlerts).toEqual([
      "style attribute: url() can only use data:image/… pictures; files from the internet aren't allowed.",
    ])
  })
})
