import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DESIGN_FONTS, FONT_GROUPS } from '@ferrocast/overlays'
import { FontPicker } from './FontPicker'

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

async function show(value: string, onPick = vi.fn(), shownElsewhere: readonly string[] = []) {
  root = createRoot(host)
  await act(async () =>
    root!.render(<FontPicker value={value} onPick={onPick} shownElsewhere={shownElsewhere} />),
  )
  return onPick
}
const styleButtons = () => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-testid="font-styles"] button'),
]
/** The tile's accessible name: its visible family label (the sample is aria-hidden). */
const nameOf = (t: HTMLElement) => t.querySelector('span:not([aria-hidden])')!.textContent
const tiles = () => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-testid="font-tiles"] button'),
]

describe('FontPicker', () => {
  it('groups the fonts by style, in labelled groups', () => {
    return show('Anton').then(() => {
      expect(styleButtons().map((b) => b.textContent)).toEqual(FONT_GROUPS.map((g) => g.label))
      expect(styleButtons().map((b) => b.textContent)).toEqual(
        expect.arrayContaining([
          'Bold',
          'Script',
          'Retro',
          'Pixel',
          'Horror',
          'Cute',
          'Tech',
          'Elegant',
        ]),
      )
      const names = host.querySelectorAll('[role="group"]')
      expect(names.length).toBe(2)
      for (const g of names)
        expect(g.getAttribute('aria-labelledby') ?? g.getAttribute('aria-label')).toBeTruthy()
    })
  })

  it('opens on the style of the current font and marks it as pressed', async () => {
    await show('Nosifer')
    expect(styleButtons().find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent).toBe(
      'Horror',
    )
    const pressed = tiles().filter((t) => t.getAttribute('aria-pressed') === 'true')
    expect(pressed.map((t) => nameOf(t))).toEqual(['Nosifer'])
  })

  it('shows each tile in its own font, and only the open style draws its faces', async () => {
    await show('Pacifico')
    const script = FONT_GROUPS.find((g) => g.id === 'script')!
    expect(tiles().map((t) => nameOf(t))).toEqual(script.fonts)
    for (const t of tiles()) {
      const family = nameOf(t)
      const preview = t.querySelector<HTMLElement>('span')!
      expect(preview.style.fontFamily).toContain(family)
    }
    // The pixel fonts are not drawn until their style is opened.
    expect(host.innerHTML).not.toContain('Press Start 2P')
    await act(async () =>
      styleButtons()
        .find((b) => b.textContent === 'Pixel')!
        .click(),
    )
    expect(tiles().map((t) => nameOf(t))).toContain('Press Start 2P')
    expect(host.innerHTML).not.toContain('Dancing Script')
  })

  it('picking a tile calls back with the family; it works from the keyboard (button click)', async () => {
    const onPick = await show('Anton')
    const bebas = tiles().find((t) => nameOf(t) === 'Bebas Neue')!
    expect(bebas.tagName).toBe('BUTTON')
    expect(bebas.type).toBe('button')
    await act(async () => bebas.click())
    expect(onPick).toHaveBeenCalledWith('Bebas Neue')
  })

  it('offers every bundled font in some style, and names its tiles for screen readers', async () => {
    await show('Anton')
    const seen: string[] = []
    for (const b of styleButtons()) {
      await act(async () => b.click())
      seen.push(...tiles().map((t) => nameOf(t)))
      for (const t of tiles()) {
        // The accessible name is the family alone, not the sample text drawn in it (and it is
        // visible text, so it matches the label: WCAG 2.5.3).
        expect(nameOf(t)).toBeTruthy()
        expect(t.querySelectorAll('[aria-hidden="true"]').length).toBe(1)
      }
    }
    expect(seen.sort()).toEqual([...DESIGN_FONTS].sort())
  })

  it('says so when the look uses a font that is not in the groups', async () => {
    await show('Verdana')
    expect(host.textContent).toContain('Now using Verdana')
    expect(tiles().every((t) => t.getAttribute('aria-pressed') === 'false')).toBe(true)
  })

  it('says nothing for a brand font the page already offers as its own tile', async () => {
    await show('Bricolage Grotesque', vi.fn(), ['Bricolage Grotesque', 'Hanken Grotesk'])
    expect(host.textContent).not.toContain('Now using')
  })

  it('keeps text at 12 px or more and tiles two to a row (fits 375 px)', async () => {
    await show('Anton')
    const html = host.innerHTML
    expect(html).not.toMatch(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/)
    expect(host.querySelector('[data-testid="font-tiles"]')!.className).toContain('grid-cols-2')
  })
})
