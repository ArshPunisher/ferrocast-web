import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DEFAULT_THEME, type Theme, type Widget } from '@ferrocast/api'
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
  onSpyChange,
}: {
  initial: Widget
  themes?: Theme[]
  onSpyChange: (next: Widget) => void
}) {
  const [w, setW] = useState<Widget>(initial)
  return (
    <WidgetSettings
      w={w}
      themes={themes}
      goals={[]}
      onChange={(next) => {
        setW(next)
        onSpyChange(next)
      }}
      onRemove={() => {}}
      onGoalCreated={() => {}}
    />
  )
}

async function mountSettings(initial: Widget, themes: Theme[] = []) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const onSpyChange = vi.fn<(next: Widget) => void>()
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
        <Harness initial={initial} themes={themes} onSpyChange={onSpyChange} />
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
