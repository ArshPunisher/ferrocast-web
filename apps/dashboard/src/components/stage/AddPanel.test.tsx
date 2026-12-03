import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  DEFAULT_THEME,
  isMediaRef,
  validateLayout,
  type Media,
  type ThemeDesign,
  type Widget,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { AddPanel, type AddPanelOverlay, type AddPanelProps } from './AddPanel'
import { ADD_ITEMS, WIDGET_LIMIT, contrastRatio } from './add-items'

function cssColorToHex(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('#')) return trimmed
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed)
  if (!m) return '#000000'
  const toHex = (n: number) =>
    Math.min(255, Math.max(0, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
  const r = toHex(Number(m[1]))
  const g = toHex(Number(m[2]))
  const b = toHex(Number(m[3]))
  if (m[4] !== undefined) {
    const a = toHex(Number(m[4]) * 255)
    return `#${r}${g}${b}${a}`
  }
  return `#${r}${g}${b}`
}

function findOption(host: Element, label: string): HTMLButtonElement {
  const opt = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(
    (entry) => entry.textContent?.includes(label),
  )
  if (!opt) throw new Error(`Missing option ${label}`)
  return opt
}

let root: Root | null = null

function getTheme(id: string): ThemeDesign {
  const match = BUILTINS.find((d): d is ThemeDesign => d.kind === 'theme' && d.id === id)
  if (!match) throw new Error(`Missing built-in theme ${id}`)
  return match
}

const forgeTheme = getTheme('builtin.forge')
const cleanStudioTheme = getTheme('builtin.clean-studio')
const sakuraBloomTheme = getTheme('builtin.sakura-bloom')
const mochiPopTheme = getTheme('builtin.mochi-pop')

function makeOverlay(widgets: Widget[] = [], width = 1920, height = 1080): AddPanelOverlay {
  return { name: 'Main overlay', width, height, widgets, design: null }
}

function makeGoalWidgets(count: number): Widget[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `w-${idx}`,
    kind: 'goal',
    x: 0,
    y: 0,
    w: 440,
    h: 112,
    config: { goal_id: '', theme: DEFAULT_THEME },
  }))
}

async function renderPanel(overrides: Partial<AddPanelProps> = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const onInsert = vi.fn((_widget: Widget) => {})
  const onClose = vi.fn(() => {})
  const props: AddPanelProps = {
    overlay: overrides.overlay ?? makeOverlay(),
    theme: overrides.theme,
    media: overrides.media,
    onPickImage: overrides.onPickImage,
    onInsert: overrides.onInsert ?? onInsert,
    onClose: overrides.onClose ?? onClose,
  }
  root = createRoot(host)
  await act(async () => {
    root!.render(<AddPanel {...props} />)
  })
  return { host, onInsert, onClose }
}

async function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function pressKey(target: EventTarget, key: string, extra: Partial<KeyboardEventInit> = {}) {
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }),
    )
  })
}

async function clickEl(target: Element) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

describe('AddPanel', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.matchMedia = ((query: string) => ({
      matches: query.includes('640px'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia
  })

  afterEach(async () => {
    if (root) {
      const r = root
      root = null
      await act(async () => r.unmount())
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('focuses search with combobox ARIA, filters results, and resets empty state', async () => {
    const { host } = await renderPanel()
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')
    expect(search).not.toBeNull()
    expect(document.activeElement).toBe(search)
    expect(search?.hasAttribute('data-keep-placeholder')).toBe(true)
    expect(search?.getAttribute('role')).toBe('combobox')
    expect(search?.getAttribute('aria-expanded')).toBe('true')
    expect(search?.getAttribute('aria-autocomplete')).toBe('list')

    const listbox = host.querySelector('[role="listbox"]')
    expect(listbox).not.toBeNull()
    expect(search?.getAttribute('aria-controls')).toBe(listbox?.id)
    const activeDesc = search?.getAttribute('aria-activedescendant')
    expect(activeDesc).toBeTruthy()
    expect(host.querySelector(`#${activeDesc}`)?.getAttribute('role')).toBe('option')

    expect(host.querySelectorAll('[role="option"]').length).toBe(ADD_ITEMS.length)

    await setInputValue(search!, 'ring timer')
    const timerOptions = Array.from(host.querySelectorAll('[role="option"]'))
    expect(timerOptions.length).toBeGreaterThanOrEqual(1)
    expect(timerOptions[0]?.textContent).toContain('Ring timer')

    await setInputValue(search!, 'definitely_no_such_widget')
    expect(host.querySelectorAll('[role="option"]').length).toBe(0)
    expect(search?.getAttribute('aria-expanded')).toBe('false')
    expect(search?.getAttribute('aria-controls')).toBeNull()
    expect(search?.getAttribute('aria-activedescendant')).toBeNull()
    const status = host.querySelector('[role="status"]')
    expect(status?.textContent).toContain('No match')

    const clearBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear search'),
    )
    expect(clearBtn).toBeDefined()
    await clickEl(clearBtn!)

    expect(search?.value).toBe('')
    expect(search?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelectorAll('[role="option"]').length).toBe(ADD_ITEMS.length)
  })

  it('filters items by category chips and omits unimplemented Counter kind', async () => {
    const { host } = await renderPanel()
    const chipsGroup = host.querySelector('[role="group"][aria-label="Widget kinds"]')
    expect(chipsGroup).not.toBeNull()

    const chips = Array.from(chipsGroup!.querySelectorAll('button'))
    const chipLabels = chips.map((c) => c.textContent ?? '')
    expect(chipLabels.some((t) => /\bCounter\b/.test(t))).toBe(false)

    const timersChip = chips.find((c) => c.textContent?.includes('Timers'))
    expect(timersChip).toBeDefined()
    await clickEl(timersChip!)

    const visibleOptions = Array.from(host.querySelectorAll('[role="option"]'))
    expect(visibleOptions.length).toBe(4)
    expect(visibleOptions.map((el) => el.textContent).join(' ')).toContain('Hype train timer')

    // Clicking the active chip toggles back to All.
    await clickEl(timersChip!)
    expect(host.querySelectorAll('[role="option"]').length).toBe(ADD_ITEMS.length)
  })

  it('navigates combobox and grid arrow keys and inserts a centred themed widget on Enter', async () => {
    const { host, onInsert } = await renderPanel({ theme: forgeTheme })
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    const options = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="option"]'))

    // Combobox ArrowDown/ArrowUp move aria-activedescendant while keeping focus in search.
    await pressKey(search, 'ArrowDown')
    expect(document.activeElement).toBe(search)
    expect(search.getAttribute('aria-activedescendant')).toBe(options[1]!.id)
    expect(options[1]!.getAttribute('aria-selected')).toBe('true')

    await pressKey(search, 'ArrowUp')
    expect(document.activeElement).toBe(search)
    expect(search.getAttribute('aria-activedescendant')).toBe(options[0]!.id)

    // Grid navigation also works when focus moves into the option grid (e.g., via Tab).
    await act(async () => {
      options[0]!.focus()
    })
    expect(document.activeElement).toBe(options[0])

    await pressKey(options[0]!, 'ArrowRight')
    expect(document.activeElement).toBe(options[1])

    await pressKey(options[1]!, 'ArrowDown')
    expect(document.activeElement).toBe(options[3])

    await pressKey(options[3]!, 'ArrowUp')
    expect(document.activeElement).toBe(options[1])

    await pressKey(options[1]!, 'Enter')
    expect(onInsert).toHaveBeenCalledTimes(1)

    const inserted = onInsert.mock.calls[0]?.[0]
    expect(inserted?.kind).toBe('chat')
    expect(inserted!.x + inserted!.w).toBeLessThanOrEqual(1920)
    expect(inserted!.y + inserted!.h).toBeLessThanOrEqual(1080)
    if (inserted?.kind === 'chat') {
      expect(inserted.config.style?.accent).toBe('#ffa424')
      expect(inserted.config.style?.text).toBe('#eef0f4')
    }
  })

  it('inserts light-themed widgets clamped within a 375x667 overlay on click', async () => {
    const { host, onInsert } = await renderPanel({
      overlay: makeOverlay([], 375, 667),
      theme: cleanStudioTheme,
    })

    const alertOption = findOption(host, 'Alert box')
    await clickEl(alertOption)

    expect(onInsert).toHaveBeenCalledTimes(1)
    const inserted = onInsert.mock.calls[0]?.[0]
    expect(inserted?.kind).toBe('alerts')
    expect(inserted!.x).toBe(0)
    expect(inserted!.w).toBe(375)
    expect(inserted!.x + inserted!.w).toBeLessThanOrEqual(375)
    expect(inserted!.y + inserted!.h).toBeLessThanOrEqual(667)
    if (inserted?.kind === 'alerts') {
      expect(inserted.config.theme).toBe('daylight')
      expect(inserted.config.style?.text).toBe('#1c1d20')
      expect(inserted.config.style?.accent).toBe('#e0482f')
    }
  })

  it('disables insertion and displays the 40-layer limit message when full', async () => {
    const fullOverlay = makeOverlay(makeGoalWidgets(WIDGET_LIMIT))
    const { host, onInsert } = await renderPanel({ overlay: fullOverlay })

    expect(host.textContent).toContain('A layout can hold up to 40 layers.')
    expect(host.textContent).toContain('Remove one first.')

    const firstOption = host.querySelector<HTMLButtonElement>('[role="option"]')!
    expect(firstOption.getAttribute('aria-disabled')).toBe('true')

    await clickEl(firstOption)
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    await pressKey(search, 'Enter')
    expect(onInsert).not.toHaveBeenCalled()
  })

  it('calls onClose once when Escape is pressed', async () => {
    const { host, onClose } = await renderPanel()
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!

    await pressKey(search, 'Escape')
    expect(onClose).toHaveBeenCalledTimes(1)

    const escBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Close Add panel"]')!
    await clickEl(escBtn)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('renders solid surfaces, responsive grid, left kinds rail, and no video', async () => {
    const { host } = await renderPanel()
    const dialog = host.querySelector('[role="dialog"]')!
    const listbox = host.querySelector('[role="listbox"]')!

    expect(dialog.className).toContain('bg-surface-1')
    expect(dialog.className).toContain('max-h-[min(88dvh,640px)]')
    expect(dialog.className).not.toContain('backdrop-blur')
    expect(host.innerHTML).not.toContain('backdrop-filter')
    expect(listbox.className).toContain('grid-cols-1')
    expect(listbox.className).toContain('sm:grid-cols-2')
    expect(listbox.className).toContain('min-h-0')
    expect(dialog.innerHTML).toContain('sm:grid-cols-[190px_minmax(0,1fr)]')
    expect(host.querySelector('video')).toBeNull()
  })

  it('navigates 1-col grid, Home/End/ArrowLeft/ArrowUp/Space, /, and scrolls active', async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia

    const origScrollIntoView = HTMLElement.prototype.scrollIntoView
    const scrollSpy = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollSpy

    try {
      const { host, onInsert } = await renderPanel()
      const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
      const options = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="option"]'))

      // Combobox ArrowDown keeps DOM focus in search and scrolls the active option into view.
      await pressKey(search, 'ArrowDown')
      expect(document.activeElement).toBe(search)
      expect(search.getAttribute('aria-activedescendant')).toBe(options[1]!.id)
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' })

      // Focusing into the grid still supports 1-column arrow navigation and Home/End/Space.
      await act(async () => {
        options[0]!.focus()
      })
      expect(document.activeElement).toBe(options[0])

      // At < 640px (1 column), ArrowDown moves by +1 rather than +2.
      await pressKey(options[0]!, 'ArrowDown')
      expect(document.activeElement).toBe(options[1])

      await pressKey(options[1]!, 'ArrowLeft')
      expect(document.activeElement).toBe(options[0])

      await pressKey(options[0]!, 'ArrowUp')
      expect(document.activeElement).toBe(search)

      await act(async () => {
        options[0]!.focus()
      })
      await pressKey(options[0]!, 'End')
      expect(document.activeElement).toBe(options[options.length - 1])
      expect(scrollSpy).toHaveBeenLastCalledWith({ block: 'nearest' })

      await pressKey(options[options.length - 1]!, 'Home')
      expect(document.activeElement).toBe(options[0])

      // `/` focuses search even from category chips, esc button, or options.
      const chipsBtn = host.querySelector<HTMLButtonElement>(
        '[role="group"][aria-label="Widget kinds"] button',
      )!
      chipsBtn.focus()
      await pressKey(chipsBtn, '/')
      expect(document.activeElement).toBe(search)

      const escBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Close Add panel"]')!
      escBtn.focus()
      await pressKey(escBtn, '/')
      expect(document.activeElement).toBe(search)

      await act(async () => {
        options[0]!.focus()
      })
      await pressKey(options[0]!, ' ')
      expect(onInsert).toHaveBeenCalledTimes(1)
    } finally {
      HTMLElement.prototype.scrollIntoView = origScrollIntoView
    }
  })

  it('handles Picture picker when empty, library image reuse, and valid fallback', async () => {
    const onPickImage = vi.fn()
    const { host: h1, onInsert: i1 } = await renderPanel({
      media: [{ id: 'm-chime', kind: 'sound', name: 'Chime.wav', bytes: 120, url: '' }],
      onPickImage,
    })
    await clickEl(findOption(h1, 'Picture'))
    expect(onPickImage).toHaveBeenCalledTimes(1)
    expect(i1).not.toHaveBeenCalled()

    await act(async () => root?.unmount())
    root = null

    const imageMedia: Media[] = [
      { id: 'm77pic', kind: 'image', name: 'Banner.png', bytes: 512, url: '' },
    ]
    const onPickImage2 = vi.fn()
    const { host: h2, onInsert: i2 } = await renderPanel({
      media: imageMedia,
      onPickImage: onPickImage2,
    })
    await clickEl(findOption(h2, 'Picture'))
    expect(onPickImage2).not.toHaveBeenCalled()
    expect(i2).toHaveBeenCalledTimes(1)
    const insertedWithLib = i2.mock.calls[0]?.[0]
    expect(
      insertedWithLib?.kind === 'layer' &&
        insertedWithLib.config.type === 'image' &&
        insertedWithLib.config.media,
    ).toBe('m77pic')

    await act(async () => root?.unmount())
    root = null

    const { host: h3, onInsert: i3 } = await renderPanel()
    await clickEl(findOption(h3, 'Picture'))
    const fallbackWidget = i3.mock.calls[0]?.[0]
    expect(fallbackWidget).toBeDefined()
    if (fallbackWidget?.kind === 'layer' && fallbackWidget.config.type === 'image') {
      expect(isMediaRef(fallbackWidget.config.media)).toBe(true)
    }
    expect(validateLayout('Overlay', 1920, 1080, [fallbackWidget!])).toBeNull()
  })

  it('closes on window Escape and ignores IME keyCode 229 and open modals/menus', async () => {
    const { host, onClose, onInsert } = await renderPanel()
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!

    // WebKit IME composition guard (keyCode 229) blocks both Enter insert and Escape close.
    await pressKey(search, 'Enter', { keyCode: 229 })
    expect(onInsert).not.toHaveBeenCalled()

    await pressKey(search, 'Escape', { keyCode: 229 })
    await pressKey(window, 'Escape', { keyCode: 229 })
    expect(onClose).not.toHaveBeenCalled()

    // Overlapping modal dialog blocks Escape on AddPanel underneath.
    const modal = document.createElement('dialog')
    modal.setAttribute('open', '')
    document.body.appendChild(modal)
    await pressKey(window, 'Escape')
    await pressKey(search, 'Escape')
    expect(onClose).not.toHaveBeenCalled()
    modal.remove()

    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    document.body.appendChild(menu)
    await pressKey(window, 'Escape')
    expect(onClose).not.toHaveBeenCalled()
    menu.remove()

    // Window Escape with focus outside the panel still closes Stage AddPanel.
    const outsideBtn = document.createElement('button')
    document.body.appendChild(outsideBtn)
    outsideBtn.focus()
    await pressKey(outsideBtn, 'Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps accessible badge contrast and uses card background on end_credits', async () => {
    const { host: forgeHost } = await renderPanel({ theme: forgeTheme })
    const creditsOpt = findOption(forgeHost, 'End credits')
    expect(creditsOpt.innerHTML).toContain('background-color:')
    // Preview card uses tokens.background (#101216e6), not bare #0a0b0d sceneBackground.
    const innerCard = creditsOpt.querySelector('[aria-hidden="true"] > div') as HTMLElement | null
    expect(innerCard?.style.backgroundColor).toBeTruthy()
    expect(innerCard?.style.backgroundColor).not.toBe('rgb(10, 11, 13)')

    await act(async () => root?.unmount())
    root = null

    for (const lightTheme of [sakuraBloomTheme, mochiPopTheme]) {
      const { host } = await renderPanel({ theme: lightTheme })
      const webcamOpt = findOption(host, 'Webcam frame')
      const livePill = Array.from(webcamOpt.querySelectorAll('span')).find(
        (s) => s.textContent === 'LIVE',
      ) as HTMLElement | undefined
      expect(livePill).toBeDefined()
      expect(
        contrastRatio(
          cssColorToHex(livePill!.style.color),
          cssColorToHex(livePill!.style.backgroundColor),
        ),
      ).toBeGreaterThanOrEqual(4.5)

      const alertOpt = findOption(host, 'Alert box')
      const alertBadge = alertOpt.querySelector('[aria-hidden="true"] span') as HTMLElement | null
      expect(alertBadge).not.toBeNull()
      expect(
        contrastRatio(
          cssColorToHex(alertBadge!.style.color),
          cssColorToHex(alertBadge!.style.backgroundColor),
        ),
      ).toBeGreaterThanOrEqual(4.5)

      await act(async () => root?.unmount())
      root = null
    }
  })

  it('keeps search focused and editable via aria-activedescendant after ArrowDown', async () => {
    const { host, onInsert } = await renderPanel({ theme: forgeTheme })
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    const options = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="option"]'))

    expect(document.activeElement).toBe(search)
    expect(search.getAttribute('aria-activedescendant')).toBe(options[0]!.id)

    await pressKey(search, 'ArrowDown')
    expect(document.activeElement).toBe(search)
    expect(search.getAttribute('aria-activedescendant')).toBe(options[1]!.id)

    // Typing `c` into the currently focused element still filters the search results.
    expect(document.activeElement).toBeInstanceOf(HTMLInputElement)
    await setInputValue(document.activeElement as HTMLInputElement, 'c')
    expect(search.value).toBe('c')

    const filtered = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    expect(filtered.length).toBeLessThan(options.length)
    expect(filtered[0]?.textContent).toContain('Chat box')

    await pressKey(search, 'Enter')
    expect(onInsert).toHaveBeenCalledTimes(1)
    expect(onInsert.mock.calls[0]?.[0]?.kind).toBe('chat')
  })

  it('keeps opaque hex backgrounds ending in 00 on Alert box and End credits previews', async () => {
    const alertOverrideTheme: ThemeDesign = {
      ...forgeTheme,
      id: 'test.alert-red-bg',
      built_in: false,
      branded: false,
      content: {
        alert_design: null,
        scenes: [
          {
            key: 'starting_soon',
            name: 'Starting soon',
            width: 1920,
            height: 1080,
            background: '#0a0b0d',
            layers: [
              {
                id: 'g1',
                kind: 'goal',
                x: 40,
                y: 40,
                w: 440,
                h: 112,
                config: {
                  goal_id: '',
                  theme: 'molten',
                  style: { background: '#222222', text: '#ffffff', accent: '#ffffff' },
                },
              },
              {
                id: 'a1',
                kind: 'alerts',
                x: 560,
                y: 40,
                w: 800,
                h: 360,
                config: {
                  theme: 'molten',
                  rule_ids: null,
                  style: { background: '#ff0000', text: '#000000', accent: '#000000' },
                },
              },
            ],
          },
        ],
      },
    }

    const { host: alertHost } = await renderPanel({ theme: alertOverrideTheme })
    const alertOpt = findOption(alertHost, 'Alert box')
    const alertCard = alertOpt.querySelector('[aria-hidden="true"] > div') as HTMLElement | null
    expect(alertCard).not.toBeNull()
    expect(alertCard!.style.backgroundColor).toBe('rgb(255, 0, 0)')
    expect(
      contrastRatio(
        cssColorToHex(alertCard!.style.color),
        cssColorToHex(alertCard!.style.backgroundColor),
      ),
    ).toBeGreaterThanOrEqual(4.5)

    await act(async () => root?.unmount())
    root = null

    const creditsRedTheme: ThemeDesign = {
      ...forgeTheme,
      id: 'test.credits-red-bg',
      built_in: false,
      branded: false,
      content: {
        alert_design: null,
        scenes: [
          {
            key: 'starting_soon',
            name: 'Starting soon',
            width: 1920,
            height: 1080,
            background: '#0a0b0d',
            layers: [
              {
                id: 'g1',
                kind: 'goal',
                x: 40,
                y: 40,
                w: 440,
                h: 112,
                config: {
                  goal_id: '',
                  theme: 'molten',
                  style: { background: '#ff0000', text: '#000000', accent: '#000000' },
                },
              },
              {
                id: 'ec1',
                kind: 'end_credits',
                x: 560,
                y: 40,
                w: 800,
                h: 720,
                config: {
                  theme: 'molten',
                  sections: ['followers'],
                  speed: 60,
                  font: 'Hanken Grotesk',
                  text_color: null,
                  accent_color: null,
                  background: null,
                  loop: true,
                  style: { background: '#222222', text: '#ffffff', accent: '#ffffff' },
                },
              },
            ],
          },
        ],
      },
    }

    const { host: creditsHost } = await renderPanel({ theme: creditsRedTheme })
    const creditsOpt = findOption(creditsHost, 'End credits')
    const creditsCard = creditsOpt.querySelector('[aria-hidden="true"] > div') as HTMLElement | null
    expect(creditsCard).not.toBeNull()
    expect(creditsCard!.style.backgroundColor).toBe('rgb(255, 0, 0)')
  })
})
