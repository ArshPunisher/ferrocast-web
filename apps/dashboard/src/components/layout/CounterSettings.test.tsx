import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  DEFAULT_THEME,
  type ChannelTotal,
  type ChannelTotalsResponse,
  type CounterConfig,
  type Widget,
} from '@ferrocast/api'
import { useLive } from '../../lib/store'
import { WidgetSettings, newWidget } from './widget-settings'

let root: Root | null = null

const total = (value: number | null, extra: Partial<ChannelTotal> = {}): ChannelTotal => ({
  value,
  status: 'ok',
  rounded: false,
  since_connected: false,
  ...extra,
})

const ALL: ChannelTotalsResponse = {
  totals: {
    twitch: { followers: total(1904), paid_subs: total(87) },
    youtube: { followers: total(4250, { rounded: true }) },
    kick: { followers: total(23, { since_connected: true }), paid_subs: total(41) },
  },
}

const unmountRoot = async () => {
  if (!root) return
  const prev = root
  root = null
  await act(async () => prev.unmount())
}

function Harness({ initial, onSpy }: { initial: Widget; onSpy: (w: Widget) => void }) {
  const [w, setW] = useState<Widget>(initial)
  return (
    <WidgetSettings
      w={w}
      themes={[
        { id: 'molten', name: 'Molten', description: '', pro: false },
        { id: 'daylight', name: 'Daylight', description: '', pro: false },
      ]}
      goals={[]}
      onChange={(next) => {
        setW(next)
        onSpy(next)
      }}
      onRemove={() => {}}
      onGoalCreated={() => {}}
    />
  )
}

const counter = (config: Partial<CounterConfig> = {}): Widget => ({
  id: 'c1',
  kind: 'counter',
  x: 0,
  y: 0,
  w: 420,
  h: 140,
  config: { theme: DEFAULT_THEME, ...config },
})

async function mount(initial: Widget, channelTotals: () => Promise<ChannelTotalsResponse>) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const onSpy = vi.fn<(w: Widget) => void>()
  await unmountRoot()
  useLive.setState({ conn: { client: { channelTotals } } as never })
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => {
    root!.render(<Harness initial={initial} onSpy={onSpy} />)
    await Promise.resolve()
  })
  return { el, onSpy }
}

afterEach(async () => {
  await unmountRoot()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  vi.restoreAllMocks()
})

const text = (el: Element, id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent
const lastConfig = (spy: ReturnType<typeof vi.fn<(w: Widget) => void>>) =>
  (spy.mock.calls.at(-1)?.[0] as Widget & { kind: 'counter' }).config
const click = async (node: Element | null | undefined) => {
  expect(node).toBeTruthy()
  await act(async () => (node as HTMLElement).click())
}
const radio = (el: Element, group: string, name: string) =>
  [...el.querySelectorAll(`[role="radiogroup"][aria-label="${group}"] label`)].find(
    (l) => l.textContent === name,
  )
const tab = (el: Element, name: string) => radio(el, 'Counter settings', name)

describe('newWidget counter', () => {
  it('starts as followers in a big number that rolls, centred and valid', () => {
    const w = newWidget('counter', { width: 1920, height: 1080 }, [])
    expect(w.kind).toBe('counter')
    expect(w.config).toEqual({
      theme: DEFAULT_THEME,
      preset: 'followers',
      look: 'big_number',
      motion: 'roll',
    })
    expect(w.x + w.w).toBeLessThanOrEqual(1920)
    expect(w.y + w.h).toBeLessThanOrEqual(1080)
  })
})

describe('CounterSettings: Count', () => {
  it('shows a loading state, then each platform with its live number and what to know about it', async () => {
    let resolve!: (r: ChannelTotalsResponse) => void
    const pending = new Promise<ChannelTotalsResponse>((r) => (resolve = r))
    const { el } = await mount(counter(), () => pending)
    expect(el.querySelectorAll('.fc-skeleton')).toHaveLength(3)
    expect(text(el, 'counter-total')).toBe('…')

    await act(async () => resolve(ALL))
    expect(el.querySelectorAll('.fc-skeleton')).toHaveLength(0)
    expect(text(el, 'total-twitch-followers')).toBe('1,904')
    expect(text(el, 'total-youtube-followers')).toBe('4,250rounded')
    expect(text(el, 'total-kick-followers')).toBe('23since connected')
    expect(text(el, 'counter-total')).toBe('6,177')
    // The limits are in each platform's (i), always readable.
    const tips = [...el.querySelectorAll('button[aria-label^="About "][aria-label$="numbers"]')]
    expect(tips.map((t) => t.getAttribute('aria-label'))).toEqual([
      'About Twitch numbers',
      'About YouTube numbers',
      'About Kick numbers',
    ])
    expect(el.textContent).toContain('YouTube rounds big numbers')
    expect(el.textContent).toContain('Subs need Affiliate or Partner')
  })

  it('Paid subs counts Twitch and Kick subs and leaves YouTube out', async () => {
    const { el, onSpy } = await mount(counter(), async () => ALL)
    await click(radio(el, 'What to count', 'Paid subs'))
    expect(lastConfig(onSpy).preset).toBe('paid_subs')
    expect(text(el, 'total-twitch-paid_subs')).toBe('87')
    expect(text(el, 'total-kick-paid_subs')).toBe('41')
    expect(text(el, 'total-youtube-followers')).toBeUndefined()
    expect(el.querySelector('[data-testid="counter-row-youtube"]')?.textContent).toContain(
      'Not counted',
    )
    // YouTube has no paid-sub number, so there is nothing to switch on for it.
    const yt = el.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Count YouTube"]',
    )!
    expect(yt.disabled).toBe(true)
    expect(yt.getAttribute('aria-checked')).toBe('false')
    expect(text(el, 'counter-total')).toBe('128')
  })

  it('switching a platform off makes the count custom, keeping what it counted', async () => {
    const { el, onSpy } = await mount(counter(), async () => ALL)
    const yt = el.querySelector<HTMLElement>('button[role="switch"][aria-label="Count YouTube"]')!
    expect(yt.getAttribute('aria-checked')).toBe('true')
    await click(yt)
    expect(lastConfig(onSpy)).toMatchObject({
      preset: 'custom',
      platforms: ['twitch', 'kick'],
      metrics: ['followers'],
    })
    expect(text(el, 'counter-total')).toBe('1,927')
    // Custom shows the two choices of what to count.
    const paid = [...el.querySelectorAll('label[for]')].find((l) => l.textContent === 'Paid subs')!
    await click(el.querySelector(`#${paid.getAttribute('for')!}`))
    expect(lastConfig(onSpy).metrics).toEqual(['followers', 'paid_subs'])
    expect(text(el, 'total-twitch-followers')).toBe('followers1,904')
    expect(text(el, 'total-twitch-paid_subs')).toBe('subs87')
    expect(text(el, 'counter-total')).toBe((1904 + 87 + 23 + 41).toLocaleString('en-US'))
  })

  it('never lets the last platform be switched off', async () => {
    const { el } = await mount(
      counter({ preset: 'custom', platforms: ['kick'], metrics: ['followers'] }),
      async () => ALL,
    )
    const kick = el.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Count Kick"]',
    )!
    expect(kick.disabled).toBe(true)
  })

  it('says why a number is missing: Affiliate, hidden, not connected, reconnect, failed', async () => {
    const { el } = await mount(
      counter({
        preset: 'custom',
        platforms: ['twitch', 'youtube', 'kick'],
        metrics: ['followers', 'paid_subs'],
      }),
      async () => ({
        totals: {
          twitch: {
            followers: total(10, { status: 'error', reason: 'failed' }),
            paid_subs: total(null, { status: 'unavailable', reason: 'needs_affiliate' }),
          },
          youtube: { followers: total(null, { status: 'hidden', reason: 'hidden' }) },
        },
      }),
    )
    const t = el.textContent ?? ''
    expect(t).toContain('Twitch subs need Affiliate or Partner.')
    expect(t).toContain('Couldn’t reach Twitch: showing the last number.')
    expect(t).toContain('YouTube hides this count.')
    expect(text(el, 'total-twitch-followers')).toContain('old')
    expect(text(el, 'total-youtube-followers')).toBe('Hidden')
    const kick = el.querySelector('[data-testid="counter-row-kick"]')!
    expect(kick.textContent).toContain('Not connected')
    expect(kick.querySelector('a')?.getAttribute('href')).toBe('#/settings/accounts')
  })

  it('shows a clear error with Try again when the numbers can’t be read', async () => {
    const load = vi
      .fn<() => Promise<ChannelTotalsResponse>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(ALL)
    const { el } = await mount(counter(), load)
    const alert = el.querySelector('[role="alert"]')!
    expect(alert).toBeTruthy()
    expect(el.querySelectorAll('.fc-skeleton')).toHaveLength(0)
    await click([...alert.querySelectorAll('button')].find((b) => b.textContent === 'Try again'))
    expect(load).toHaveBeenCalledTimes(2)
    expect(el.querySelector('[role="alert"]')).toBeNull()
    expect(text(el, 'counter-total')).toBe('6,177')
  })

  it('an empty list of connected platforms says so for each', async () => {
    const { el } = await mount(counter(), async () => ({ totals: {} }))
    expect(el.textContent?.match(/Not connected/g)).toHaveLength(3)
    expect(text(el, 'counter-total')).toBe('—')
  })
})

describe('CounterSettings: Look and Motion', () => {
  it('starts a goal at 100 when no total is known yet', async () => {
    const { el, onSpy } = await mount(
      counter(),
      async () => ({ totals: {} }) as ChannelTotalsResponse,
    )
    await click(tab(el, 'Look'))
    await click(el.querySelector<HTMLElement>('button[role="switch"]')!)
    expect(lastConfig(onSpy).goal).toBe(100)
  })

  it('sets the look, the label (empty means none), the goal and the theme', async () => {
    const { el, onSpy } = await mount(counter(), async () => ALL)
    await click(tab(el, 'Look'))
    await click(radio(el, 'Look', 'Flip'))
    expect(lastConfig(onSpy).look).toBe('flip')

    const label = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Label')!
    const input = el.querySelector<HTMLInputElement>(`#${label.getAttribute('for')!}`)!
    expect(input.value).toBe('Followers')
    expect(input.maxLength).toBe(40)
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(input, '')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(lastConfig(onSpy).label).toBe('')

    // A goal starts above where you are, as a round number, and can be changed or removed.
    const goalSwitch = el.querySelector<HTMLElement>('button[role="switch"]')!
    await click(goalSwitch)
    expect(lastConfig(onSpy).goal).toBe(6200)
    const goalLabel = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Goal')!
    const goal = el.querySelector<HTMLInputElement>(`#${goalLabel.getAttribute('for')!}`)!
    await act(async () => {
      goal.focus()
      setVal.call(goal, '10000')
      goal.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(lastConfig(onSpy).goal).toBe(10000)
    // A value out of range waits: nothing is saved for it.
    await act(async () => {
      setVal.call(goal, '0')
      goal.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(lastConfig(onSpy).goal).toBe(10000)
    await click(el.querySelector('button[role="switch"]'))
    expect(lastConfig(onSpy).goal).toBeNull()

    const theme = [...el.querySelectorAll('label')].find((l) => l.textContent === 'Theme')!
    const select = el.querySelector<HTMLSelectElement>(`#${theme.getAttribute('for')!}`)!
    await act(async () => {
      select.value = 'daylight'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(lastConfig(onSpy).theme).toBe('daylight')
  })

  it('sets how a new number arrives', async () => {
    const { el, onSpy } = await mount(counter({ motion: 'roll' }), async () => ALL)
    await click(tab(el, 'Motion'))
    expect(
      (radio(el, 'On a new one', 'Roll')?.querySelector('input') as HTMLInputElement).checked,
    ).toBe(true)
    await click(radio(el, 'On a new one', 'None'))
    expect(lastConfig(onSpy).motion).toBe('none')
    await click(radio(el, 'On a new one', 'Pop'))
    expect(lastConfig(onSpy).motion).toBe('pop')
  })

  it('removes with the shared remove button and has one theme picker, under Look', async () => {
    const { el } = await mount(counter(), async () => ALL)
    expect(el.querySelector('button[aria-label="Remove widget"]')).toBeTruthy()
    expect(el.querySelectorAll('select')).toHaveLength(0)
    await click(tab(el, 'Look'))
    expect(el.querySelectorAll('select')).toHaveLength(1)
  })
})
