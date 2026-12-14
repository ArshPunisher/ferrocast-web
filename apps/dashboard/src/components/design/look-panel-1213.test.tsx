import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DEFAULT_MOTION, GRAPHIC_IDS, baseLook, type AlertLook, type Media } from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import {
  CssSection,
  LookSection,
  Range,
  SoundSection,
  StyleSection,
  TextSection,
  WhenSection,
  type SectionProps,
} from './inspector'
import { useLive } from '../../lib/store'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  host = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  currentToasts().forEach((t) => dismissToast(t.id))
  vi.restoreAllMocks()
})

const makeLook = (patch: Partial<AlertLook> = {}): AlertLook => ({
  ...baseLook(),
  media: { ...baseLook().media, kind: 'graphic', graphic: 'sparky-peeks' },
  ...patch,
})

const propsFor = (look: AlertLook, overrides: Partial<SectionProps> = {}): SectionProps => ({
  look,
  set: vi.fn(),
  advanced: true,
  ev: 'follow',
  media: [],
  onUploaded: vi.fn(),
  ...overrides,
})

const tokens = (el: Element): string[] => el.className.split(/\s+/).filter(Boolean)

describe('Look panel B1-B4 regressions (unit)', () => {
  it('B1: renders Sparky-first 3-column character picker without an inner scroll box, with character-only art and no alert words', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(makeLook())} />)
    })

    const group = host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Character"]')
    expect(group).toBeTruthy()
    const groupCls = tokens(group!)
    expect(groupCls).toContain('grid-cols-3')
    expect(host.querySelector('[data-character-scroll]')).toBeNull()

    const radios = [...group!.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios).toHaveLength(GRAPHIC_IDS.length)
    expect(radios.map((r) => r.dataset.character)).toEqual([
      'sparky-peeks',
      'sparky-cheers',
      'sparky-reacts',
      'sparky-presents',
      'spark-buddy',
      'spark-burst',
      'spark-glow',
      'spark-snap',
    ])

    for (const r of radios) {
      const fig = r.querySelector('figure')
      expect(fig).toBeTruthy()
      const sr = fig!.querySelector('.fc-design-host')?.shadowRoot
      expect(sr).toBeTruthy()
      expect(sr!.querySelector('.fa-graphic')).toBeTruthy()
      // No alert headline or message words inside the tile picture.
      const titleText = sr!.querySelector('.fa-title')?.textContent?.trim() ?? ''
      const bodyText = sr!.querySelector('.fa-body')?.textContent?.trim() ?? ''
      expect(titleText).toBe('')
      expect(bodyText).toBe('')
    }
  })

  it('B2: renders compact Layout tiles preserving the 6 labels and aria-pressed state', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(makeLook())} />)
    })

    const layoutGroup = host.querySelector<HTMLElement>('[role="group"]')
    expect(layoutGroup).toBeTruthy()
    const expected = [
      'Image above',
      'Image left',
      'Image right',
      'Text over',
      'Text only',
      'Custom',
    ]
    const buttons = expected.map((name) => {
      const btn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === name,
      )
      expect(btn, `missing layout button ${name}`).toBeTruthy()
      return btn!
    })
    for (const btn of buttons) {
      const cls = tokens(btn)
      expect(cls).not.toContain('min-h-16')
      expect(cls).toContain('min-h-11')
    }
  })

  it('B3: Range uses fc-range class and sets --fill percentage for cross-engine parity', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Range label="Outline" value={4} min={0} max={8} step={0.5} unit="px" onChange={vi.fn()} />,
      )
    })

    const input = host.querySelector<HTMLInputElement>('input[type="range"]')
    expect(input).toBeTruthy()
    expect(tokens(input!)).toContain('fc-range')
    expect(input!.style.getPropertyValue('--fill')).toBe('50%')

    // Slider keeps unique label "Outline"; typeable box uses "Outline value" and unit sits outside.
    const sliderLabel = host.querySelector<HTMLLabelElement>('label[for]')
    expect(sliderLabel?.htmlFor).toBe(input!.id)
    expect(sliderLabel?.textContent?.trim()).toBe('Outline')
    const valueBox = host.querySelector<HTMLInputElement>('input[aria-label="Outline value"]')
    expect(valueBox).toBeTruthy()
    expect(valueBox!.type).toBe('text')
    expect(valueBox!.inputMode).toBe('decimal')
    expect(valueBox!.value).toBe('4')
    expect(valueBox!.nextElementSibling?.textContent?.trim()).toBe('px')
  })

  it('B4: Shadow has a visible label, Name and amount duplicate is removed, and Size hides on Text over', async () => {
    root = createRoot(host)
    const lookOver = makeLook({ layout: 'over' })
    await act(async () => {
      root!.render(
        <>
          <LookSection {...propsFor(lookOver)} />
          <StyleSection {...propsFor(lookOver)} />
        </>,
      )
    })

    const labels = [...host.querySelectorAll('label, span')].map((el) => el.textContent?.trim())
    expect(labels).toContain('Name colour')
    expect(labels).not.toContain('Name and amount')
    expect(labels).toContain('Shadow')
    expect(labels).not.toContain('Size')

    const shadowGroup = host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Shadow"]')
    expect(shadowGroup).toBeTruthy()
    const wrapper = shadowGroup!.closest('[role="group"][aria-labelledby]')
    expect(wrapper).toBeTruthy()
    const labelEl = wrapper!.querySelector(
      `#${CSS.escape(wrapper!.getAttribute('aria-labelledby')!)}`,
    )
    expect(labelEl?.textContent?.trim()).toBe('Shadow')
  })
})

describe('Look panel D2/D3 regressions (unit)', () => {
  const colorLabels = () =>
    [...host.querySelectorAll('label, span')].map((el) => el.textContent?.trim())

  it('D2: shows Plate colour with Remove plate only when look.plate is true, and Outline colour only when Outline > 0', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(makeLook({ plate: false }))} />)
    })
    expect(host.querySelector('[role="switch"]')).toBeNull()

    await act(async () => {
      root!.render(<StyleSection {...propsFor(makeLook({ plate: false, outline: 0 }))} />)
    })
    expect(colorLabels()).not.toContain('Plate')
    expect(colorLabels()).not.toContain('Outline colour')
    expect(host.querySelector('button')).toBeNull()

    const set = vi.fn()
    await act(async () => {
      root!.render(<StyleSection {...propsFor(makeLook({ plate: true, outline: 3 }), { set })} />)
    })
    expect(colorLabels()).toContain('Plate')
    expect(colorLabels()).toContain('Outline colour')
    const removeBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Remove plate',
    )
    expect(removeBtn).toBeTruthy()
    await act(async () => {
      removeBtn!.click()
    })
    expect(set).toHaveBeenCalledWith({ plate: false })
  })

  it('D2: shows Accent only where it has an effect (character and motion)', async () => {
    root = createRoot(host)

    // Sparky peeks with simple none/fade motion does not use --accent.
    await act(async () => {
      root!.render(
        <StyleSection
          {...propsFor(
            makeLook({
              media: { kind: 'graphic', ref: null, graphic: 'sparky-peeks' },
              anim: {
                in: 'none',
                out: 'fade',
                text: 'none',
                in_ms: 0,
                out_ms: 360,
                text_delay_ms: 0,
              },
            }),
          )}
        />,
      )
    })
    expect(colorLabels()).not.toContain('Accent')

    // Spark characters use --accent (via --c2).
    await act(async () => {
      root!.render(
        <StyleSection
          {...propsFor(
            makeLook({
              media: { kind: 'graphic', ref: null, graphic: 'spark-buddy' },
              anim: {
                in: 'none',
                out: 'fade',
                text: 'none',
                in_ms: 0,
                out_ms: 360,
                text_delay_ms: 0,
              },
            }),
          )}
        />,
      )
    })
    expect(colorLabels()).toContain('Accent')

    // Motion effects that read accent (e.g., Portal entrance, Colour flow text, Dissolve exit) show Accent.
    await act(async () => {
      root!.render(
        <StyleSection
          {...propsFor(
            makeLook({
              media: { kind: 'emblem', ref: null },
              anim: {
                in: 'portal',
                out: 'fade',
                text: 'none',
                in_ms: 500,
                out_ms: 360,
                text_delay_ms: 0,
              },
            }),
          )}
        />,
      )
    })
    expect(colorLabels()).toContain('Accent')

    // Emblem with simple fade/none motion does not use Accent.
    await act(async () => {
      root!.render(
        <StyleSection
          {...propsFor(
            makeLook({
              media: { kind: 'emblem', ref: null },
              anim: {
                in: 'fade',
                out: 'fade',
                text: 'none',
                in_ms: 400,
                out_ms: 360,
                text_delay_ms: 0,
              },
            }),
          )}
        />,
      )
    })
    expect(colorLabels()).not.toContain('Accent')
  })

  it('E1: shows Plate, Accent and Outline colour when look.css references --plate, --accent/--c2, or --olc', async () => {
    root = createRoot(host)
    const packLook = makeLook({
      media: { kind: 'emblem', ref: null },
      plate: false,
      outline: 0,
      anim: {
        in: 'fade',
        out: 'fade',
        text: 'none',
        in_ms: 400,
        out_ms: 360,
        text_delay_ms: 0,
      },
      motion: {
        ...DEFAULT_MOTION,
        particles: 'petals',
        colors: 'custom',
      },
      css: '.f-plate .fa-text{background:var(--plate);border:2px solid var(--accent);box-shadow:0 0 0 2px var(--olc)}',
    })

    await act(async () => {
      root!.render(<StyleSection {...propsFor(packLook)} />)
    })
    expect(colorLabels()).toContain('Plate')
    expect(colorLabels()).toContain('Accent')
    expect(colorLabels()).toContain('Outline colour')

    // Also shows Accent when look.css uses --c2 without --plate or --olc.
    await act(async () => {
      root!.render(
        <StyleSection
          {...propsFor({
            ...packLook,
            css: '.fa-graphic path{fill:var(--c2)}',
          })}
        />,
      )
    })
    expect(colorLabels()).toContain('Accent')
    expect(colorLabels()).not.toContain('Plate')
    expect(colorLabels()).not.toContain('Outline colour')
    // E1 keeps Plate colour for --plate in CSS without showing Remove plate when look.plate is false.
    await act(async () => {
      root!.render(<StyleSection {...propsFor(packLook)} />)
    })
    const btns = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim())
    expect(btns).not.toContain('Remove plate')
  })

  it('D2: keeps Character selectable after choosing Event icon / Your file / None and restores it without Undo', async () => {
    const calls: Partial<AlertLook>[] = []
    let current = makeLook({ media: { kind: 'graphic', ref: null, graphic: 'sparky-peeks' } })
    const set: SectionProps['set'] = (patch) => {
      calls.push(patch)
      current = { ...current, ...patch }
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })

    const clickPictureOption = async (label: string) => {
      const group = host.querySelector('[role="radiogroup"][aria-label="Image source"]')!
      const option = [...group.querySelectorAll<HTMLButtonElement>('button[role="radio"]')].find(
        (b) => b.textContent?.includes(label),
      )
      expect(option, `missing picture option ${label}`).toBeTruthy()
      await act(async () => {
        option!.click()
      })
      await act(async () => {
        root!.render(<LookSection {...propsFor(current, { set })} />)
      })
    }

    await clickPictureOption('Event icon')
    expect(current.media.kind).toBe('emblem')
    await clickPictureOption('None')
    expect(current.media.kind).toBe('none')

    await clickPictureOption('Character')
    expect(current.media).toEqual({ kind: 'graphic', ref: null, graphic: 'sparky-peeks' })
    expect(host.querySelector('[role="radiogroup"][aria-label="Character"]')).toBeTruthy()

    // Switching to another look with its own lastGraphic does not leak the previous look's character.
    let otherPatch: Partial<AlertLook> | null = null
    const otherLook = makeLook({ media: { kind: 'emblem', ref: null } })
    await act(async () => {
      root!.render(
        <LookSection
          {...propsFor(otherLook, {
            ev: 'tip',
            lastGraphic: 'sparky-cheers',
            set: (patch) => {
              otherPatch = patch
            },
          })}
        />,
      )
    })
    const otherGroup = host.querySelector('[role="radiogroup"][aria-label="Image source"]')!
    const charRadio = [
      ...otherGroup.querySelectorAll<HTMLButtonElement>('button[role="radio"]'),
    ].find((b) => b.textContent?.includes('Character'))!
    await act(async () => {
      charRadio.click()
    })
    expect(otherPatch).toEqual({
      media: { kind: 'graphic', ref: null, graphic: 'sparky-cheers' },
    })
  })
})

describe('Option A Look cards, layout option cards, image-source tabs, and sound upload', () => {
  it('renders Layout option cards with fc-layout-grid, active fc-picked check, and calls set({ layout }) on click', async () => {
    let current = makeLook({ layout: 'above' })
    const set = vi.fn((patch: Partial<AlertLook>) => {
      current = { ...current, ...patch }
    })
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })

    const grid = host.querySelector('.fc-layout-grid')
    expect(grid).toBeTruthy()
    const above = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image above'),
    )!
    const left = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    expect(above.getAttribute('aria-pressed')).toBe('true')
    expect(tokens(above)).toContain('fc-picked')
    expect(above.querySelector('.fc-layout-check svg')).toBeTruthy()
    expect(left.getAttribute('aria-pressed')).toBe('false')
    expect(left.querySelector('.fc-layout-check svg')).toBeNull()

    await act(async () => {
      left.click()
    })
    expect(set).toHaveBeenCalledWith({ layout: 'left' })
    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })
    const leftAfter = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    expect(leftAfter.getAttribute('aria-pressed')).toBe('true')
    expect(leftAfter.querySelector('.fc-layout-check svg')).toBeTruthy()
  })

  it('renders Image source underline tabs with sliding indicator and keyboard arrow navigation', async () => {
    useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
    let current = makeLook({ media: { kind: 'graphic', ref: null, graphic: 'sparky-peeks' } })
    const set = vi.fn((patch: Partial<AlertLook>) => {
      current = { ...current, ...patch }
    })
    root = createRoot(host)
    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })

    const group = host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Image source"]')!
    const tabs = [...group.querySelectorAll<HTMLButtonElement>('button[role="radio"]')]
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      'Character',
      'Event icon',
      'Your file',
      'None',
    ])
    expect(group.querySelectorAll('button').length).toBe(tabs.length)
    expect(group.querySelector('button[aria-label="About Event icon"]')).toBeNull()
    const mediaGroup = group.closest<HTMLElement>('[role="group"]')!
    const tipBtn = mediaGroup.querySelector<HTMLButtonElement>(
      'button[aria-label="About Event icon"]',
    )!
    expect(tipBtn).toBeTruthy()
    expect(tipBtn.closest('[role="radiogroup"]')).toBeNull()
    expect(document.getElementById(tipBtn.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Event icon: the small built-in picture made for this event.',
    )

    // Event icon stays "Event icon" across every event (including Tip) and file dropdown empty label reads "Event icon".
    await act(async () => {
      root!.render(
        <LookSection
          {...propsFor(makeLook({ media: { kind: 'image', ref: null } }), { ev: 'tip' })}
        />,
      )
    })
    const tipTabs = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '[role="radiogroup"][aria-label="Image source"] button[role="radio"]',
      ),
    ]
    expect(tipTabs.map((t) => t.textContent?.trim())).toEqual([
      'Character',
      'Event icon',
      'Your file',
      'None',
    ])
    const fileSelect = host.querySelector<HTMLSelectElement>(
      'select[aria-label="Picture or video from your library"]',
    )!
    expect(fileSelect.options[0]?.textContent?.trim()).toBe('Event icon')

    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })
    const indicator = group.querySelector<HTMLElement>('.fc-media-indicator')!
    expect(indicator.style.width).toBe('25%')
    expect(indicator.style.transform).toBe('translateX(0%)')
    expect(tabs[0]!.getAttribute('aria-checked')).toBe('true')

    await act(async () => {
      tabs[0]!.focus()
      tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(set).toHaveBeenCalledWith({ media: { kind: 'emblem', ref: null } })
    await act(async () => {
      root!.render(<LookSection {...propsFor(current, { set })} />)
    })
    expect(indicator.style.transform).toBe('translateX(100%)')
    expect(tabs[1]!.getAttribute('aria-checked')).toBe('true')
  })

  it('places Name colour in Colours and plate card and uses unified drop zone on SoundSection', async () => {
    useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <LookSection {...propsFor(makeLook())} />
          <StyleSection {...propsFor(makeLook())} />
          <SoundSection {...propsFor(makeLook())} />
        </>,
      )
    })

    const coloursCard = [...host.querySelectorAll('section.fc-look-card')].find((s) =>
      s.textContent?.includes('Colours and plate'),
    )
    expect(coloursCard).toBeTruthy()
    expect(coloursCard!.textContent).toContain('Name colour')

    const soundUpload = host.querySelector('[data-media-upload]')
    expect(soundUpload).toBeTruthy()
    expect(soundUpload!.textContent).toContain('Upload')
    expect(soundUpload!.textContent).toContain('MP3, OGG or WAV')
    expect(soundUpload!.querySelector('button')?.className).toContain('bg-btn-primary')
  })
})

describe('Range typeable numeric input', () => {
  const setInput = (el: HTMLInputElement, val: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(el, val)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('selects text on focus, commits clamped/snapped values as one undo step, supports comma, Escape, invalid revert, and arrows', async () => {
    const calls: Array<[number, boolean]> = []
    function Harness() {
      const [val, setVal] = useState(40)
      return (
        <Range
          label="Font size"
          value={val}
          min={16}
          max={120}
          step={2}
          unit="px"
          onChange={(v, m) => {
            calls.push([v, m])
            setVal(v)
          }}
        />
      )
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(<Harness />)
    })
    const box = host.querySelector<HTMLInputElement>('input[aria-label="Font size value"]')!
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!

    // Focus selects text
    await act(async () => {
      box.focus()
    })
    expect(box.selectionStart).toBe(0)
    expect(box.selectionEnd).toBe(2)

    // Typing + Enter commits clamped and snapped as ONE undo step (merge = false)
    await act(async () => {
      setInput(box, '73')
    })
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([74, false])
    expect(box.value).toBe('74')
    expect(slider.value).toBe('74')

    // Clamping above max and blurring commits
    await act(async () => {
      setInput(box, '500')
      box.blur()
    })
    expect(calls[calls.length - 1]).toEqual([120, false])
    expect(box.value).toBe('120')

    // Escape puts old value back without committing
    const countBeforeEsc = calls.length
    await act(async () => {
      box.focus()
      setInput(box, '20')
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(calls.length).toBe(countBeforeEsc)
    expect(box.value).toBe('120')

    // Empty or non-number puts old value back on blur
    await act(async () => {
      setInput(box, 'abc')
      box.blur()
    })
    expect(calls.length).toBe(countBeforeEsc)
    expect(box.value).toBe('120')

    await act(async () => {
      box.focus()
      setInput(box, '')
      box.blur()
    })
    expect(calls.length).toBe(countBeforeEsc)
    expect(box.value).toBe('120')

    // ArrowDown / Shift+ArrowDown change by 1 step / 10 steps
    await act(async () => {
      box.focus()
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(box.value).toBe('118')
    await act(async () => {
      box.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
      )
    })
    expect(box.value).toBe('98')
    await act(async () => {
      box.blur()
    })
    expect(calls[calls.length - 1]).toEqual([98, false])

    // Slider drag updates the box at once
    await act(async () => {
      setInput(slider, '50')
    })
    expect(box.value).toBe('50')

    // ArrowUp -> invalid text -> blur/Enter finalizes the arrow value with merge=false
    await act(async () => {
      box.focus()
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([52, true])
    await act(async () => {
      setInput(box, 'abc')
      box.blur()
    })
    expect(calls[calls.length - 1]).toEqual([52, false])
    expect(box.value).toBe('52')

    await act(async () => {
      box.focus()
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([54, true])
    await act(async () => {
      setInput(box, 'bad')
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([54, false])
    expect(box.value).toBe('54')

    // Escape after arrows ends with a final non-merged call back to the focus value
    await act(async () => {
      box.focus()
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([58, true])
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([54, false])
    expect(box.value).toBe('54')

    // ArrowUp then ArrowDown back to focus value, then Escape still closes the merge burst with merge=false
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(calls[calls.length - 1]).toEqual([54, false])
    expect(box.value).toBe('54')
  })

  it('handles comma decimals, format with unit (0.000 em), scaled format (s), non-numeric format (Bounce), and external out-of-range values', async () => {
    const onLetter = vi.fn()
    const onDelay = vi.fn()
    const onOutOfRange = vi.fn()
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <div>
          <Range
            label="Letter spacing"
            value={0}
            min={-0.1}
            max={0.3}
            step={0.005}
            format={(v) => `${v.toFixed(3)} em`}
            onChange={onLetter}
          />
          <Range
            label="Text delay"
            value={500}
            min={0}
            max={3000}
            step={100}
            format={(v) => `${(v / 1000).toFixed(1)} s`}
            onChange={onDelay}
          />
          <Range
            label="Bounce"
            value={65}
            min={0}
            max={100}
            format={(v) => (v < 20 ? 'Firm' : v < 55 ? 'Some' : v < 80 ? 'Lots' : 'Wild')}
            onChange={vi.fn()}
          />
          <Range
            label="Saved size"
            value={150}
            min={16}
            max={120}
            unit="px"
            onChange={onOutOfRange}
          />
        </div>,
      )
    })

    const letterBox = host.querySelector<HTMLInputElement>(
      'input[aria-label="Letter spacing value"]',
    )!
    expect(letterBox.value).toBe('0.000')
    expect(letterBox.nextElementSibling?.textContent?.trim()).toBe('em')

    await act(async () => {
      letterBox.focus()
      setInput(letterBox, '-0,025')
      letterBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onLetter).toHaveBeenCalledWith(-0.025, false)

    const delayBox = host.querySelector<HTMLInputElement>('input[aria-label="Text delay value"]')!
    expect(delayBox.value).toBe('0.5')
    expect(delayBox.nextElementSibling?.textContent?.trim()).toBe('s')
    await act(async () => {
      delayBox.focus()
      setInput(delayBox, '1,2')
      delayBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onDelay).toHaveBeenCalledWith(1200, false)

    const bounceBox = host.querySelector<HTMLInputElement>('input[aria-label="Bounce value"]')!
    expect(bounceBox.value).toBe('65')
    expect(bounceBox.nextElementSibling?.textContent?.trim()).toBe('Lots')

    // Saved value outside min/max is shown as it is and NOT changed on focus+blur
    const savedBox = host.querySelector<HTMLInputElement>('input[aria-label="Saved size value"]')!
    expect(savedBox.value).toBe('150')
    await act(async () => {
      savedBox.focus()
      savedBox.blur()
    })
    expect(onOutOfRange).not.toHaveBeenCalled()
    expect(savedBox.value).toBe('150')
  })

  it('parses "1,500" as 1500 when max >= 1000 while keeping "1,5" as 1.5, and uses a 210px container query', async () => {
    const onLarge = vi.fn()
    const onSmall = vi.fn()
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <div>
          <Range
            label="Entrance length"
            value={500}
            min={150}
            max={1500}
            step={50}
            unit="ms"
            onChange={onLarge}
          />
          <Range
            label="Outline"
            value={2}
            min={0}
            max={8}
            step={0.5}
            unit="px"
            onChange={onSmall}
          />
          <LookSection {...propsFor(makeLook({ layout: 'custom' }))} />
        </div>,
      )
    })

    const largeBox = host.querySelector<HTMLInputElement>(
      'input[aria-label="Entrance length value"]',
    )!
    await act(async () => {
      largeBox.focus()
      setInput(largeBox, '1,500')
      largeBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onLarge).toHaveBeenCalledWith(1500, false)

    await act(async () => {
      largeBox.focus()
      setInput(largeBox, '1,5')
      largeBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    // 1.5 ms clamps up to min 150 ms
    expect(onLarge).toHaveBeenLastCalledWith(150, false)

    const smallBox = host.querySelector<HTMLInputElement>('input[aria-label="Outline value"]')!
    await act(async () => {
      smallBox.focus()
      setInput(smallBox, '1,5')
      smallBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onSmall).toHaveBeenCalledWith(1.5, false)

    // Range uses @container and @[210px] layout rules; custom offsets grid collapses to 1 column when narrow.
    const rangeWrap = smallBox.closest('.\\@container')
    expect(rangeWrap).toBeTruthy()
    const rangeSlider = rangeWrap!.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(tokens(rangeSlider)).toContain('@[210px]:col-span-1')
    expect(tokens(rangeSlider)).toContain('col-span-2')

    const textAcross = host.querySelector<HTMLInputElement>(
      'input[aria-label="Text across value"]',
    )!
    const offsetsGrid = textAcross.closest('.grid.grid-cols-2')
    expect(offsetsGrid).toBeTruthy()
    expect(tokens(offsetsGrid!)).toContain('@max-[320px]:grid-cols-1')
  })

  it('uses .fc-layout-label on layout cards and sentence-case section titles', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <LookSection {...propsFor(makeLook())} />
          <StyleSection {...propsFor(makeLook())} />
        </>,
      )
    })

    const layoutLabels = [...host.querySelectorAll('.fc-layout-card .fc-layout-label')].map((el) =>
      el.textContent?.trim(),
    )
    expect(layoutLabels).toEqual([
      'Image above',
      'Image left',
      'Image right',
      'Text over',
      'Text only',
      'Custom',
    ])
    const coloursTitle = host.querySelector('.fc-look-card-title')
    expect(coloursTitle?.textContent?.trim()).toBe('Colours and plate')
  })

  it('uses .fc-look-card and sentence-case .fc-look-card-title across Text, Sound, When, and Advanced sections', async () => {
    useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <div>
          <TextSection {...propsFor(makeLook())} />
          <SoundSection {...propsFor(makeLook())} />
          <WhenSection
            event="tip"
            variations={[
              {
                id: 'v0',
                name: 'Normal',
                condition: null,
                priority: 0,
                look: makeLook(),
              },
            ]}
            selected={0}
            onSelect={vi.fn()}
            onAdd={vi.fn()}
            onRemove={vi.fn()}
            onChange={vi.fn()}
            platform="twitch"
          />
          <CssSection {...propsFor(makeLook())} />
        </div>,
      )
    })

    const titles = [...host.querySelectorAll('.fc-look-card .fc-look-card-title')].map((el) =>
      el.textContent?.trim(),
    )
    expect(titles).toEqual([
      'Words',
      'Font',
      'Text layout and colour',
      'Alert sound',
      'Read aloud',
      'Variations',
      'Design CSS',
    ])
  })

  it('preserves video alt_ref when clicking the already-selected Your file tab', async () => {
    useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
    const set = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <LookSection
          {...propsFor(makeLook({ media: { kind: 'video', ref: 'v1', alt_ref: 'fallback-mp4' } }), {
            set,
          })}
        />,
      )
    })
    const yourFile = host.querySelector<HTMLButtonElement>(
      '[role="radiogroup"][aria-label="Image source"] button[aria-checked="true"]',
    )!
    expect(yourFile.textContent?.trim()).toBe('Your file')
    await act(async () => yourFile.click())
    expect(set).not.toHaveBeenCalled()
  })
})

describe('Look panel CodeRabbit regressions (unit)', () => {
  it('describes variation selection by priority rather than specificity in About variations tooltip', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenSection
          event="tip"
          variations={[
            {
              id: 'v0',
              name: 'Normal',
              condition: null,
              priority: 0,
              look: makeLook(),
            },
          ]}
          selected={0}
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          onChange={vi.fn()}
          platform="twitch"
        />,
      )
    })
    const tipBtn = host.querySelector<HTMLButtonElement>('button[aria-label="About variations"]')!
    expect(tipBtn).toBeTruthy()
    const tipText = document.getElementById(tipBtn.getAttribute('aria-describedby')!)?.textContent
    expect(tipText).toContain('highest-priority match wins')
    expect(tipText).toContain('normal look plays when nothing else matches')
    expect(tipText).not.toContain('most specific')
  })

  it('scopes Mac copy uploads to the selected primary video and still attaches when primary video is unchanged', async () => {
    const resolves: Array<(m: Media) => void> = []
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolves.push(resolve)
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const library: Media[] = [
      { id: 'vid-a', kind: 'video', name: 'alpha.webm', bytes: 100, url: '/m/vid-a' },
      { id: 'vid-b', kind: 'video', name: 'beta.webm', bytes: 100, url: '/m/vid-b' },
    ]
    let current = makeLook({ media: { kind: 'video', ref: 'vid-a', alt_ref: null } })
    let busyCount = 0
    const onUploadBusyChange = vi.fn((busy: boolean) => {
      busyCount = Math.max(0, busyCount + (busy ? 1 : -1))
    })

    function Harness() {
      const [lookState, setLookState] = useState<AlertLook>(current)
      const [mediaState, setMediaState] = useState<Media[]>(library)
      current = lookState
      return (
        <LookSection
          {...propsFor(lookState, {
            media: mediaState,
            mediaKey: 'design-1:0:follow:v0',
            onUploaded: (m) => setMediaState((prev) => [...prev, m]),
            onUploadBusyChange,
            set: (patch) => {
              const next = { ...lookState, ...patch }
              current = next
              setLookState(next)
            },
          })}
        />
      )
    }

    root = createRoot(host)
    await act(async () => {
      root!.render(<Harness />)
    })

    // Start Mac copy upload while vid-a is selected.
    const macInput = () => host.querySelector<HTMLInputElement>('input[accept="video/mp4,.mp4"]')!
    const macA = new File(['mp4-a'], 'mac-a.mp4', { type: 'video/mp4' })
    Object.defineProperty(macInput(), 'files', { value: [macA], configurable: true })
    await act(async () => {
      macInput().dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(busyCount).toBe(1)

    // Switch primary video to vid-b before the Mac copy upload resolves.
    const visualSelect = host.querySelector<HTMLSelectElement>(
      'select[aria-label="Picture or video from your library"]',
    )!
    const setSelect = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
    await act(async () => {
      setSelect.call(visualSelect, 'vid-b')
      visualSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(current.media).toEqual({ kind: 'video', ref: 'vid-b', alt_ref: null })
    expect(busyCount).toBe(0)

    // Completing vid-a's Mac copy upload must NOT attach it to vid-b.
    await act(async () => {
      resolves[0]!({
        id: 'mac-mp4-a',
        kind: 'video',
        name: 'mac-a.mp4',
        bytes: 5,
        url: '/m/mac-mp4-a',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(current.media).toEqual({ kind: 'video', ref: 'vid-b', alt_ref: null })
    expect(busyCount).toBe(0)

    // Uploading a Mac copy while vid-b stays selected still attaches normally.
    const macB = new File(['mp4-b'], 'mac-b.mp4', { type: 'video/mp4' })
    Object.defineProperty(macInput(), 'files', { value: [macB], configurable: true })
    await act(async () => {
      macInput().dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(2)
    expect(busyCount).toBe(1)

    await act(async () => {
      resolves[1]!({
        id: 'mac-mp4-b',
        kind: 'video',
        name: 'mac-b.mp4',
        bytes: 5,
        url: '/m/mac-mp4-b',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(current.media).toEqual({ kind: 'video', ref: 'vid-b', alt_ref: 'mac-mp4-b' })
    expect(busyCount).toBe(0)
  })
})
