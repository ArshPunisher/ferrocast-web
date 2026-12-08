import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  DEFAULT_THEME,
  validateWidgetStyle,
  type Theme,
  type Widget,
  type WidgetDesign,
} from '@ferrocast/api'
import { BUNDLED_FONTS, FONT_GROUPS } from '@ferrocast/overlays'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { WidgetSettings, newWidget } from './widget-settings'

let root: Root | null = null

const unmountRoot = async () => {
  if (!root) return
  const prev = root
  root = null
  await act(async () => prev.unmount())
}

function Harness({
  initial,
  themes = [],
  tab = 'all',
  onSpyChange,
  onPreviewMotion,
}: {
  initial: Widget
  themes?: Theme[]
  tab?: 'all' | 'layout' | 'style'
  onSpyChange: (next: Widget, opts?: { merge?: boolean }) => void
  onPreviewMotion?: (() => void) | undefined
}) {
  const [w, setW] = useState<Widget>(initial)
  return (
    <WidgetSettings
      w={w}
      themes={themes}
      goals={[]}
      tab={tab}
      onChange={(next, opts) => {
        setW(next)
        onSpyChange(next, opts)
      }}
      onRemove={() => {}}
      onGoalCreated={() => {}}
      onPreviewMotion={onPreviewMotion}
    />
  )
}

async function mountSettings(
  initial: Widget,
  themes: Theme[] = [],
  opts: { tab?: 'all' | 'layout' | 'style'; onPreviewMotion?: () => void } = {},
) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const onSpyChange = vi.fn<(next: Widget, callOpts?: { merge?: boolean }) => void>()
  const client = {
    createGoal: vi.fn(),
  }
  await unmountRoot()
  useLive.setState({ conn: { client } as never })
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => {
    root!.render(
      <>
        <Harness
          initial={initial}
          themes={themes}
          tab={opts.tab ?? 'all'}
          onSpyChange={onSpyChange}
          onPreviewMotion={opts.onPreviewMotion}
        />
        <Toaster />
      </>,
    )
    await Promise.resolve()
  })
  return { el, onSpyChange }
}

afterEach(async () => {
  await unmountRoot()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  vi.restoreAllMocks()
})

describe('LabelSettings (#8 review fixes)', () => {
  it('uses distinct IANA timezone values (UTC vs Europe/London) and falls back cleanly for legacy offsets', async () => {
    const monthlyWidget: Widget & { kind: 'label' } = {
      id: 'w-month',
      kind: 'label',
      x: 0,
      y: 0,
      w: 360,
      h: 64,
      config: {
        source: 'monthly_tips',
        template: 'Month tips: {value}',
        theme: DEFAULT_THEME,
        timezone_offset_min: 330,
      },
    }

    const { el, onSpyChange } = await mountSettings(monthlyWidget)
    const select = Array.from(el.querySelectorAll('label')).find((l) =>
      l.textContent?.includes('Month boundary timezone'),
    )
      ? (el.querySelector(
          `select#${Array.from(el.querySelectorAll('label'))
            .find((l) => l.textContent?.includes('Month boundary timezone'))!
            .getAttribute('for')!}`,
        ) as HTMLSelectElement)
      : null
    expect(select).not.toBeNull()

    const optionValues = Array.from(select!.options).map((o) => o.value)
    expect(new Set(optionValues).size).toBe(optionValues.length)
    expect(optionValues).toContain('UTC')
    expect(optionValues).toContain('Europe/London')
    expect(select!.value).toBe('Asia/Kolkata')

    await act(async () => {
      select!.value = 'Europe/London'
      select!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(select!.value).toBe('Europe/London')
    const lastCall = onSpyChange.mock.calls.at(-1)?.[0]
    expect(lastCall?.kind === 'label' && lastCall.config.timezone).toBe('Europe/London')
  })

  it('allows typing multi-digit hype train numbers without premature mid-keystroke clamping', async () => {
    const trainWidget: Widget & { kind: 'label' } = {
      id: 'w-train',
      kind: 'label',
      x: 0,
      y: 0,
      w: 420,
      h: 64,
      config: {
        source: 'hype_train',
        template: 'Hype train · {value}',
        theme: DEFAULT_THEME,
        train_window_s: 120,
        train_step_s: 15,
        train_max_s: 300,
        train_threshold: 3,
      },
    }

    const { el, onSpyChange } = await mountSettings(trainWidget)
    const inputFor = (labelText: string) => {
      const label = Array.from(el.querySelectorAll('label')).find((l) =>
        l.textContent?.includes(labelText),
      )!
      return el.querySelector<HTMLInputElement>(`#${label.getAttribute('for')!}`)!
    }
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const typeValue = async (input: HTMLInputElement, next: string) => {
      await act(async () => {
        input.focus()
        setVal.call(input, next)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }

    const winInput = inputFor('Window (s)')
    await typeValue(winInput, '')
    expect(winInput.value).toBe('')
    await typeValue(winInput, '6')
    expect(winInput.value).toBe('6')
    await typeValue(winInput, '60')
    expect(winInput.value).toBe('60')
    expect(onSpyChange.mock.calls.at(-1)?.[0]).toMatchObject({
      config: { train_window_s: 60 },
    })

    // Below-min value waits until blur before clamping to min=10
    await typeValue(winInput, '4')
    expect(winInput.value).toBe('4')
    await act(async () => {
      winInput.blur()
      winInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(winInput.value).toBe('10')
    expect(onSpyChange.mock.calls.at(-1)?.[0]).toMatchObject({
      config: { train_window_s: 10 },
    })

    // Also test clearing and typing '25' on Grow per event (s)
    const stepInput = inputFor('Grow per event (s)')
    await typeValue(stepInput, '')
    expect(stepInput.value).toBe('')
    await typeValue(stepInput, '25')
    expect(onSpyChange.mock.calls.at(-1)?.[0]).toMatchObject({
      config: { train_step_s: 25 },
    })

    // Enter commits clamped value and Escape reverts draft without committing on subsequent blur
    await typeValue(winInput, '5')
    expect(winInput.value).toBe('5')
    await act(async () => {
      winInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(winInput.value).toBe('10')
    expect(onSpyChange.mock.calls.at(-1)?.[0]).toMatchObject({
      config: { train_window_s: 10 },
    })

    const callsBeforeEsc = onSpyChange.mock.calls.length
    await typeValue(winInput, '9')
    expect(winInput.value).toBe('9')
    await act(async () => {
      winInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(winInput.value).toBe('10')
    await act(async () => {
      winInput.blur()
      winInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(winInput.value).toBe('10')
    expect(onSpyChange.mock.calls.length).toBe(callsBeforeEsc)
  })
})

describe('WidgetSettings embedded shell options (Stage inspector item #4)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('omits header and Exact position when hidden and disables controls inside fieldset when locked', async () => {
    const widget: Widget = {
      id: 'w-chat',
      kind: 'chat',
      x: 40,
      y: 60,
      w: 480,
      h: 520,
      config: {
        platforms: ['twitch', 'youtube', 'kick'],
        max_messages: 30,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: true,
        hide_bots: true,
        font_size: 22,
        theme: DEFAULT_THEME,
      },
    }
    const el = document.body.appendChild(document.createElement('div'))
    root = createRoot(el)
    await act(async () => {
      root!.render(
        <WidgetSettings
          w={widget}
          themes={[{ id: DEFAULT_THEME, name: 'Molten', description: '', pro: false }]}
          goals={[]}
          onGoalCreated={() => {}}
          onChange={() => {}}
          onRemove={() => {}}
          hideHeader
          hidePosition
          disabled
        />,
      )
    })

    expect(el.querySelector('h3')).toBeNull()
    expect(el.textContent).not.toContain('Exact position')
    expect(el.textContent).not.toContain('Remove widget')
    const fieldset = el.querySelector('fieldset')
    expect(fieldset?.disabled).toBe(true)
    expect(el.querySelector('select')).not.toBeNull()
  })
})

describe('newWidget ID uniqueness (Extra bug #5)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('produces distinct IDs when called multiple times in the same millisecond', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-26T12:00:00.000Z'))

    const w1 = newWidget('chat', { width: 1920, height: 1080 }, [])
    const w2 = newWidget('chat', { width: 1920, height: 1080 }, [], [w1])
    const w3 = newWidget('alerts', { width: 1920, height: 1080 }, [], [w1, w2])

    expect(new Set([w1.id, w2.id, w3.id]).size).toBe(3)
  })
})

describe('WidgetSettings built-in theme style picker (A/B/C)', () => {
  it('switches a main-scene widget between Clean glass, Solid minimal, Bold streamer, and Default', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-test',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: DEFAULT_THEME },
    }
    const { el, onSpyChange } = await mountSettings(goalWidget)
    const labelEl = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Theme style')!
    expect(labelEl).toBeTruthy()
    const select = el.querySelector<HTMLSelectElement>(`#${labelEl.getAttribute('for')!}`)!
    expect(select.value).toBe('')
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Default',
      'Clean glass',
      'Solid minimal',
      'Bold streamer',
    ])

    await act(async () => {
      select.value = 'builtin.clean-glass'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const glass = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(glass.config.theme).toBe('daylight')
    expect(glass.config.style?.variant).toBe('clean_glass')

    await act(async () => {
      select.value = 'builtin.solid-minimal'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const solid = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(solid.config.theme).toBe('molten')
    expect(solid.config.style?.variant).toBe('solid_minimal')

    await act(async () => {
      select.value = 'builtin.bold-streamer'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const bold = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(bold.config.theme).toBe('molten')
    expect(bold.config.style?.variant).toBe('bold_streamer')

    await act(async () => {
      select.value = ''
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const reset = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(reset.config.theme).toBe('molten')
    expect(reset.config.style).toBeUndefined()
  })

  it('clears a built-in scene Theme style and stale design metadata when changing Look', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-clash',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: {
        goal_id: 'g1',
        theme: 'daylight',
        design_id: 'builtin.clean-glass',
        branded: true,
        style: {
          variant: 'clean_glass',
          accent: '#0369a1',
          text: '#0f172a',
          background: '#f8fafce6',
        },
      } as never,
    }
    const { el, onSpyChange } = await mountSettings(goalWidget, [
      { id: 'molten', name: 'Molten', description: '', pro: false },
      { id: 'daylight', name: 'Daylight', description: '', pro: false },
    ])
    const lookLabel = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Look')!
    const lookSelect = el.querySelector<HTMLSelectElement>(`#${lookLabel.getAttribute('for')!}`)!
    const styleLabel = [...el.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    const styleSelect = el.querySelector<HTMLSelectElement>(`#${styleLabel.getAttribute('for')!}`)!
    expect(styleSelect.value).toBe('builtin.clean-glass')

    await act(async () => {
      lookSelect.value = 'molten'
      lookSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const next = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(next.config.theme).toBe('molten')
    expect(next.config.style).toBeUndefined()
    expect((next.config as unknown as Record<string, unknown>).design_id).toBeUndefined()
    expect((next.config as unknown as Record<string, unknown>).branded).toBeUndefined()
    expect(styleSelect.value).toBe('')
  })
})

describe('WidgetStylePanel rules, colour popover, Custom detection, and reset', () => {
  it('writes engine-valid style fields, clamps numbers, detects Custom while preserving variant, and resets cleanly', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-style',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: DEFAULT_THEME },
    }
    const { el, onSpyChange } = await mountSettings(goalWidget)
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

    // Switch to Clean glass preset first
    const styleLabel = [...el.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    const styleSelect = el.querySelector<HTMLSelectElement>(`#${styleLabel.getAttribute('for')!}`)!
    await act(async () => {
      styleSelect.value = 'builtin.clean-glass'
      styleSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(styleSelect.value).toBe('builtin.clean-glass')

    // Pick a quick font tile -> sets Custom while preserving variant clean_glass
    const spaceBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Space Grotesk',
    )!
    await act(async () => spaceBtn.click())
    const afterFont = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterFont.config.style?.variant).toBe('clean_glass')
    expect(afterFont.config.style?.font).toBe('Space Grotesk')
    expect(validateWidgetStyle(afterFont.config.style)).toBeNull()
    expect(styleSelect.value).toBe('custom')

    // Out-of-bounds text size clamps cleanly to [8..120]
    const sizeNum = el.querySelector<HTMLInputElement>('input[aria-label="Text size value"]')!
    await act(async () => {
      sizeNum.focus()
      setVal.call(sizeNum, '999')
      sizeNum.dispatchEvent(new Event('change', { bubbles: true }))
      sizeNum.blur()
    })
    const afterSize = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterSize.config.style?.font_size).toBe(120)
    expect(validateWidgetStyle(afterSize.config.style)).toBeNull()

    // Corner roundness in Box section clamps to [0..64]
    const boxToggle = [...el.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
      (b) => b.textContent?.trim() === 'Box',
    )!
    await act(async () => boxToggle.click())
    const radNum = el.querySelector<HTMLInputElement>('input[aria-label="Corner roundness value"]')!
    await act(async () => {
      radNum.focus()
      setVal.call(radNum, '99')
      radNum.dispatchEvent(new Event('change', { bubbles: true }))
      radNum.blur()
    })
    const afterRad = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterRad.config.style?.radius).toBe(64)
    expect(onSpyChange.mock.calls.at(-1)?.[1]).toEqual({ merge: true })
    expect(validateWidgetStyle(afterRad.config.style)).toBeNull()

    // Toggle ALL CAPS switch ON
    const capsSwitch = el.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="ALL CAPS"]',
    )!
    await act(async () => capsSwitch.click())
    const afterCaps = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterCaps.config.style?.uppercase).toBe(true)

    // Open Accent (bar) colour popover, pick palette colour, change opacity -> #rrggbbaa valid
    const accentBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Accent (bar)'),
    )!
    await act(async () => accentBtn.click())
    const popover = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Accent (bar) colour"]',
    )!
    expect(popover).toBeTruthy()
    const orangeSwatch = popover.querySelector<HTMLButtonElement>(
      'button[aria-label="Select colour #f26b1d"]',
    )!
    await act(async () => orangeSwatch.click())

    const opacitySlider = popover.querySelector<HTMLInputElement>('input[type="range"]')!
    await act(async () => {
      setVal.call(opacitySlider, '50')
      opacitySlider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const afterOpacity = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterOpacity.config.style?.accent).toBe('#f26b1d80')
    expect(validateWidgetStyle(afterOpacity.config.style)).toBeNull()

    // Invalid hex typed into hex field shows alert and does NOT overwrite valid engine colour
    const hexInput = popover.querySelector<HTMLInputElement>(
      'input[aria-label="Accent (bar) hex colour"]',
    )!
    await act(async () => {
      hexInput.focus()
      setVal.call(hexInput, 'rgb(1,2,3)')
      hexInput.dispatchEvent(new Event('change', { bubbles: true }))
      hexInput.blur()
    })
    expect(popover.querySelector('[role="alert"]')?.textContent).toContain('#rrggbbaa')
    const afterInvalidHex = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterInvalidHex.config.style?.accent).toBe('#f26b1d80')

    // Valid custom font via "+ Your font" validates and invalid custom font rejects
    const yourFontBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Your font'),
    )!
    await act(async () => yourFontBtn.click())
    const customFontInput = [...el.querySelectorAll<HTMLInputElement>('input')].find(
      (i) => i.id && el.querySelector(`label[for="${i.id}"]`)?.textContent === 'Custom font name',
    )!
    const useBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Use',
    )!
    await act(async () => {
      setVal.call(customFontInput, 'Bad;Font')
      customFontInput.dispatchEvent(new Event('change', { bubbles: true }))
      useBtn.click()
    })
    expect(el.querySelector('[role="alert"]')).toBeTruthy()
    await act(async () => {
      setVal.call(customFontInput, 'Orbitron')
      customFontInput.dispatchEvent(new Event('change', { bubbles: true }))
      useBtn.click()
    })
    const afterCustomFont = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterCustomFont.config.style?.font).toBe('Orbitron')
    expect(validateWidgetStyle(afterCustomFont.config.style)).toBeNull()

    // Reset reverts back to unmodified Clean glass preset and disables itself when clean
    const resetBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Reset',
    )!
    expect(resetBtn.disabled).toBe(false)
    await act(async () => resetBtn.click())
    const afterReset = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(afterReset.config.style?.variant).toBe('clean_glass')
    expect(afterReset.config.style?.accent).toBeUndefined()
    expect(styleSelect.value).toBe('builtin.clean-glass')
    expect(resetBtn.disabled).toBe(true)
  })

  it('writes new Title/Numbers, Box, Bar, and Motion controls within engine bounds and triggers Preview motion', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-new',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: DEFAULT_THEME },
    }
    const previewSpy = vi.fn()
    const { el, onSpyChange } = await mountSettings(goalWidget, [], {
      tab: 'style',
      onPreviewMotion: previewSpy,
    })
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const findSection = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
        (b) => b.textContent?.trim() === name,
      )!

    // Bricolage Grotesque replaces Poppins in quick fonts
    const fontBtns = [
      ...el.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Font"] button'),
    ]
    expect(fontBtns.some((b) => b.textContent?.includes('Bricolage Grotesque'))).toBe(true)
    expect(fontBtns.some((b) => b.textContent?.includes('Poppins'))).toBe(false)

    // Title & Numbers controls inside Text section
    const titleFontSel = el.querySelector<HTMLSelectElement>(
      `#${[...el.querySelectorAll('label')].find((l) => l.textContent === 'Title font')!.getAttribute('for')!}`,
    )!
    await act(async () => {
      titleFontSel.value = 'Cinzel'
      titleFontSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.title_font,
    ).toBe('Cinzel')

    const titleSize = el.querySelector<HTMLInputElement>('input[aria-label="Title size value"]')!
    await act(async () => {
      titleSize.focus()
      setVal.call(titleSize, '200')
      titleSize.dispatchEvent(new Event('change', { bubbles: true }))
      titleSize.blur()
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.title_size,
    ).toBe(120)

    const valSize = el.querySelector<HTMLInputElement>('input[aria-label="Numbers size value"]')!
    await act(async () => {
      valSize.focus()
      setVal.call(valSize, '2')
      valSize.dispatchEvent(new Event('change', { bubbles: true }))
      valSize.blur()
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.value_size,
    ).toBe(8)

    // Box section: border_width (0..8), shadow (soft|strong|none), outline_width (0..4)
    await act(async () => findSection('Box').click())
    const borderW = el.querySelector<HTMLInputElement>('input[aria-label="Border width value"]')!
    await act(async () => {
      borderW.focus()
      setVal.call(borderW, '20')
      borderW.dispatchEvent(new Event('change', { bubbles: true }))
      borderW.blur()
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.border_width,
    ).toBe(8)

    const strongBtn = [
      ...el.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Shadow"] button'),
    ].find((b) => b.textContent?.trim() === 'Strong')!
    await act(async () => strongBtn.click())
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.shadow,
    ).toBe('strong')

    const outlineW = el.querySelector<HTMLInputElement>('input[aria-label="Outline width value"]')!
    await act(async () => {
      outlineW.focus()
      setVal.call(outlineW, '9')
      outlineW.dispatchEvent(new Event('change', { bubbles: true }))
      outlineW.blur()
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.outline_width,
    ).toBe(4)

    // Bar section (goal only): bar_height (2..40)
    await act(async () => findSection('Bar').click())
    const barH = el.querySelector<HTMLInputElement>('input[aria-label="Bar height value"]')!
    await act(async () => {
      barH.focus()
      setVal.call(barH, '99')
      barH.dispatchEvent(new Event('change', { bubbles: true }))
      barH.blur()
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.bar_height,
    ).toBe(40)

    // Motion section: enter, exit, anim_ms (100..2000), Preview motion button
    await act(async () => findSection('Motion').click())
    const enterSel = el.querySelector<HTMLSelectElement>(
      `#${[...el.querySelectorAll('label')].find((l) => l.textContent === 'Enter')!.getAttribute('for')!}`,
    )!
    await act(async () => {
      enterSel.value = 'slide_up'
      enterSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const exitSel = el.querySelector<HTMLSelectElement>(
      `#${[...el.querySelectorAll('label')].find((l) => l.textContent === 'Exit')!.getAttribute('for')!}`,
    )!
    await act(async () => {
      exitSel.value = 'zoom'
      exitSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const speedInput = el.querySelector<HTMLInputElement>('input[aria-label="Speed value"]')!
    await act(async () => {
      speedInput.focus()
      setVal.call(speedInput, '9999')
      speedInput.dispatchEvent(new Event('change', { bubbles: true }))
      speedInput.blur()
    })
    const latest = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(latest.config.style?.enter).toBe('slide_up')
    expect(latest.config.style?.exit).toBe('zoom')
    expect(latest.config.style?.anim_ms).toBe(2000)
    expect(validateWidgetStyle(latest.config.style)).toBeNull()

    const previewBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Preview motion',
    )!
    await act(async () => previewBtn.click())
    expect(previewSpy).toHaveBeenCalledTimes(1)
  })

  it('enforces per-kind control visibility and gives Chat a single Text size control', async () => {
    const viewersWidget: Widget = {
      id: 'w-viewers-vis',
      kind: 'viewers',
      x: 40,
      y: 40,
      w: 220,
      h: 56,
      config: { platforms: ['twitch'], theme: DEFAULT_THEME },
    }
    const { el: viewersEl } = await mountSettings(viewersWidget, [], { tab: 'style' })
    expect(viewersEl.querySelector('button[aria-expanded][aria-controls*="sec-bar"]')).toBeNull()
    expect(viewersEl.querySelector('button[role="switch"][aria-label="ALL CAPS"]')).toBeNull()
    expect(viewersEl.querySelector('input[aria-label="Title size value"]')).toBeNull()
    expect(
      [...viewersEl.querySelectorAll('button')].some((b) => b.textContent?.includes('Muted text')),
    ).toBe(false)
    expect(
      [...viewersEl.querySelectorAll('button')].some((b) => b.textContent?.includes('Track')),
    ).toBe(false)

    // Chat Layout tab no longer duplicates Text size
    const chatWidget: Widget = {
      id: 'w-chat-single',
      kind: 'chat',
      x: 40,
      y: 40,
      w: 400,
      h: 320,
      config: {
        platforms: [],
        max_messages: 30,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: true,
        hide_bots: true,
        font_size: 22,
        theme: DEFAULT_THEME,
      },
    }
    const { el: chatLayoutEl } = await mountSettings(chatWidget, [], { tab: 'layout' })
    expect(
      [...chatLayoutEl.querySelectorAll('label')].some((l) =>
        l.textContent?.startsWith('Text size'),
      ),
    ).toBe(false)
  })

  it('does not commit #rgb mid-keystroke while typing #f26b1d into the hex colour field', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-hex',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: DEFAULT_THEME },
    }
    const { el, onSpyChange } = await mountSettings(goalWidget, [], { tab: 'style' })
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const textSwatch = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.getAttribute('aria-haspopup') === 'dialog' && b.textContent?.includes('Text'),
    )!
    await act(async () => textSwatch.click())
    const hexInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Text hex colour"]',
    )!
    await act(async () => {
      hexInput.focus()
      setVal.call(hexInput, '#f26')
      hexInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onSpyChange).not.toHaveBeenCalled()
    expect(hexInput.value).toBe('#f26')

    await act(async () => {
      setVal.call(hexInput, '#f26b1d')
      hexInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style?.text,
    ).toBe('#f26b1d')
  })

  it('gives Title/Numbers font selects the exact same bundled + grouped + custom fonts and real theme defaults', async () => {
    const boldGoal: Widget = {
      id: 'w-bold-fonts',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: 'molten', style: { variant: 'bold_streamer' } },
    }
    const { el, onSpyChange } = await mountSettings(boldGoal, [], { tab: 'style' })
    const selectFor = (labelText: string) => {
      const lbl = [...el.querySelectorAll('label')].find((l) => l.textContent === labelText)!
      return el.querySelector<HTMLSelectElement>(`#${lbl.getAttribute('for')!}`)!
    }

    const titleSel = selectFor('Title font')
    const valSel = selectFor('Numbers font')
    expect(titleSel.options[0]?.textContent).toBe('Match widget font (Bricolage Grotesque)')
    expect(valSel.options[0]?.textContent).toBe('Default (Bricolage Grotesque)')

    const expectedFamilies = [...BUNDLED_FONTS, ...FONT_GROUPS.flatMap((g) => g.fonts)]
    for (const sel of [titleSel, valSel]) {
      const fontVals = [...sel.options]
        .map((o) => o.value)
        .filter((v) => v !== '' && v !== '__custom__')
      expect(fontVals).toEqual(expectedFamilies)
    }

    // Picking bundled JetBrains Mono works on Numbers font, and Bold streamer default differs from Clean glass
    await act(async () => {
      valSel.value = 'JetBrains Mono'
      valSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.value_font,
    ).toBe('JetBrains Mono')

    // Custom font entry via "Custom font…" option
    await act(async () => {
      titleSel.value = '__custom__'
      titleSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const customInput = el.querySelector<HTMLInputElement>(
      'input[aria-label="Title font custom font name"]',
    )!
    expect(customInput).toBeTruthy()
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(customInput, 'Syne')
      customInput.dispatchEvent(new Event('change', { bubbles: true }))
      customInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(
      (onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>).config.style
        ?.title_font,
    ).toBe('Syne')
    expect(titleSel.value).toBe('Syne')

    // Switch to Default Look -> Numbers font default displays Default (Hanken Grotesk)
    const themeSel = selectFor('Theme style')
    await act(async () => {
      themeSel.value = ''
      themeSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(selectFor('Title font').options[0]?.textContent).toBe(
      'Match widget font (Bricolage Grotesque)',
    )
    expect(selectFor('Numbers font').options[0]?.textContent).toBe('Default (Hanken Grotesk)')
  })

  it('disables Preview motion when both Enter and Exit are none, and restores focus on closing colour popover', async () => {
    const goalWidget: Widget = {
      id: 'w-goal-lows',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: DEFAULT_THEME },
    }
    const previewSpy = vi.fn()
    const { el } = await mountSettings(goalWidget, [], {
      tab: 'style',
      onPreviewMotion: previewSpy,
    })

    const motionBtn = [...el.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find(
      (b) => b.textContent?.trim() === 'Motion',
    )!
    await act(async () => motionBtn.click())
    const previewBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Preview motion',
    )!
    expect(previewBtn.disabled).toBe(true)

    const enterSel = el.querySelector<HTMLSelectElement>(
      `#${[...el.querySelectorAll('label')].find((l) => l.textContent === 'Enter')!.getAttribute('for')!}`,
    )!
    await act(async () => {
      enterSel.value = 'fade'
      enterSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(previewBtn.disabled).toBe(false)

    // Focus restoration on Close colour picker button AND Escape
    const textSwatch = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.getAttribute('aria-haspopup') === 'dialog' && b.textContent?.includes('Text'),
    )!
    await act(async () => textSwatch.click())
    const popover1 = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Text colour"]',
    )!
    await act(async () => {
      popover1.querySelector<HTMLButtonElement>('button[aria-label="Close colour picker"]')!.click()
    })
    expect(document.activeElement).toBe(textSwatch)

    await act(async () => textSwatch.click())
    expect(document.body.querySelector('[role="dialog"][aria-label="Text colour"]')).toBeTruthy()
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Text colour"]')).toBeNull()
    expect(document.activeElement).toBe(textSwatch)
  })

  it('clears design_id when changing Look even on user themes without a built-in variant', async () => {
    const userDefaultTheme: WidgetDesign = {
      schema: 1,
      id: 'user.arcade-custom',
      kind: 'widget',
      name: 'Arcade custom',
      description: '',
      tags: { style: 'bold', motion: 'still' },
      pro: false,
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      content: {
        widget: 'goal',
        w: 460,
        h: 108,
        config: { goal_id: 'g1', theme: 'arcade' },
        style: { accent: '#10b981' },
      },
      created_at: 0,
      updated_at: 0,
    }
    const goalWidget: Widget = {
      id: 'w-goal-user-look',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: {
        goal_id: 'g1',
        theme: 'arcade',
        design_id: userDefaultTheme.id,
        style: { accent: '#10b981' },
      } as never,
    }
    const { el, onSpyChange } = await mountSettings(goalWidget, [
      { id: 'molten', name: 'Molten', description: '', pro: false },
      { id: 'arcade', name: 'Arcade', description: '', pro: false },
    ])
    const lookLabel = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Look')!
    const lookSelect = el.querySelector<HTMLSelectElement>(`#${lookLabel.getAttribute('for')!}`)!
    await act(async () => {
      lookSelect.value = 'molten'
      lookSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const next = onSpyChange.mock.calls.at(-1)?.[0] as Extract<Widget, { kind: 'goal' }>
    expect(next.config.theme).toBe('molten')
    expect((next.config as unknown as Record<string, unknown>).design_id).toBeUndefined()
  })
})
