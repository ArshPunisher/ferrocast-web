import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChannelTotal, ChannelTotals, Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { frame, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime

const total = (value: number | null, extra: Partial<ChannelTotal> = {}): ChannelTotal => ({
  value,
  status: 'ok',
  rounded: false,
  since_connected: false,
  ...extra,
})

const TOTALS: ChannelTotals = {
  twitch: { followers: total(1904), paid_subs: total(87) },
  youtube: { followers: total(4250, { rounded: true }) },
  kick: { followers: total(23, { since_connected: true }), paid_subs: total(41) },
}

const counter = (config: Record<string, unknown> = {}): Widget => ({
  id: 'wc',
  kind: 'counter',
  x: 100,
  y: 100,
  w: 420,
  h: 140,
  config: { theme: 'molten', ...config },
})

/** On stream: it has a socket, so it is not a preview. */
const live = () => createOverlay(root, { audio: false, send: () => {} })
/** The dashboard's preview: no socket. */
const preview = (low = false) => createOverlay(root, { audio: false, lowMotion: low })

const number = () => root.querySelector<HTMLElement>('.fc-counter-value')!.textContent
const widget = () => root.querySelector<HTMLElement>('.fc-w-counter')!

beforeEach(() => {
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
})

afterEach(() => {
  rt?.destroy()
  vi.restoreAllMocks()
})

describe('counter widget numbers', () => {
  it('adds up followers across platforms (YouTube subscribers included) with the preset label', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ preset: 'followers' })])))
    expect(number()).toBe('6,177')
    expect(root.querySelector('.fc-counter-label')?.textContent).toBe('Followers')
    expect(widget().getAttribute('aria-label')).toBe('Followers 6,177')
    expect(widget().hidden).toBe(false)
  })

  it('adds up paid subs for Twitch and Kick only', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ preset: 'paid_subs' })])))
    expect(number()).toBe('128')
    expect(root.querySelector('.fc-counter-label')?.textContent).toBe('Subscribers')
  })

  it('custom mixes the chosen platforms and totals, and its own label wins', () => {
    rt = live()
    rt.apply(
      snapshot(
        { channel_totals: TOTALS },
        overlay([
          counter({
            preset: 'custom',
            platforms: ['twitch', 'kick'],
            metrics: ['followers', 'paid_subs'],
            label: 'Community',
          }),
        ]),
      ),
    )
    expect(number()).toBe(String((1904 + 87 + 23 + 41).toLocaleString('en-US')))
    expect(root.querySelector('.fc-counter-label')?.textContent).toBe('Community')
  })

  it('an empty label shows none, and a long one is cut', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ label: '' })])))
    expect(root.querySelector<HTMLElement>('.fc-counter-label')!.hidden).toBe(true)
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ label: 'x'.repeat(200) })])))
    expect(root.querySelector('.fc-counter-label')!.textContent!.length).toBeLessThanOrEqual(40)
  })

  it('keeps the last number while a platform fails, and drops a hidden one', () => {
    rt = live()
    const totals: ChannelTotals = {
      twitch: { followers: total(10, { status: 'error', reason: 'failed' }) },
      youtube: { followers: total(null, { status: 'hidden', reason: 'hidden' }) },
    }
    rt.apply(snapshot({ channel_totals: totals }, overlay([counter()])))
    expect(number()).toBe('10')
  })

  it('a live state frame changes the number, and a platform that goes away leaves the sum', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter()])))
    rt.apply(
      frame('state', {
        channel_totals: { ...TOTALS, twitch: { followers: total(1905), paid_subs: total(87) } },
      }),
    )
    expect(number()).toBe('6,178')
    rt.apply(frame('state', { channel_totals: { youtube: TOTALS.youtube! } }))
    expect(number()).toBe('4,250')
  })

  it('stays out of the way on stream with no numbers, and says so in the editor', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: {} }, overlay([counter()])))
    expect(widget().hidden).toBe(true)
    rt.destroy()
    document.body.replaceChildren()
    root = document.createElement('div')
    document.body.appendChild(root)
    rt = preview()
    rt.apply(snapshot({ channel_totals: {} }, overlay([counter()])))
    expect(widget().hidden).toBe(false)
    expect(number()).toBe('—')
    expect(widget().getAttribute('aria-label')).toBe('Followers no number yet')
  })

  it('shows a goal with a bar', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ goal: 12_354 })])))
    expect(root.querySelector('.fc-counter-goal')!.textContent).toBe('of 12,354')
    expect(root.querySelector<HTMLElement>('.fc-counter-fill')!.style.transform).toBe('scaleX(0.5)')
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ goal: null })])))
    expect(root.querySelector<HTMLElement>('.fc-counter-goal')!.hidden).toBe(true)
    expect(root.querySelector<HTMLElement>('.fc-counter-bar')!.hidden).toBe(true)
  })
})

describe('counter looks', () => {
  it('draws each look from the same numbers', () => {
    for (const look of ['big_number', 'compact_pill', 'flip', 'per_platform']) {
      document.body.replaceChildren()
      root = document.createElement('div')
      document.body.appendChild(root)
      rt = live()
      rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ look })])))
      expect(widget().dataset.look).toBe(look)
      expect(number()).toBe('6,177')
      rt.destroy()
    }
  })

  it('per platform lists each connected platform with its own number and a glyph', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ look: 'per_platform' })])))
    const parts = [...root.querySelectorAll<HTMLElement>('.fc-counter-part')]
    expect(parts.map((p) => p.dataset.platform)).toEqual(['twitch', 'youtube', 'kick'])
    expect(parts.map((p) => p.querySelector('.fc-counter-part-n')!.textContent)).toEqual([
      '1,904',
      '4,250',
      '23',
    ])
    expect(parts.every((p) => p.querySelector('svg') !== null)).toBe(true)
    expect(root.querySelector<HTMLElement>('.fc-counter-parts')!.hidden).toBe(false)
    // Other looks keep the list hidden.
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ look: 'flip' })])))
    expect(root.querySelector<HTMLElement>('.fc-counter-parts')!.hidden).toBe(true)
  })

  it('flip puts every digit on its own tile and leaves the commas alone', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ look: 'flip' })])))
    expect(root.querySelectorAll('.fc-counter-digit')).toHaveLength(4)
    expect(root.querySelectorAll('.fc-counter-sep')).toHaveLength(1)
  })
})

describe('counter notes (the editor only)', () => {
  const texts = () => [...root.querySelectorAll('.fc-counter-note')].map((n) => n.textContent)

  it('are never on stream', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter()])))
    expect(root.querySelectorAll('.fc-counter-note')).toHaveLength(0)
    expect(widget().textContent).not.toMatch(/rounds|since connected/i)
  })

  it('are announced to screen readers (only the decorative bar is hidden from them)', () => {
    rt = preview()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ goal: 9000 })])))
    const notes = root.querySelector('.fc-counter-notes')!
    expect(notes.getAttribute('aria-hidden')).toBeNull()
    expect(notes.querySelectorAll('li').length).toBeGreaterThan(0)
    expect(root.querySelector('.fc-counter-bar')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('carry their full words as a tooltip, for when a small box cuts one short', () => {
    rt = preview()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter()])))
    const lis = [...root.querySelectorAll<HTMLElement>('.fc-counter-note')]
    expect(lis.length).toBeGreaterThan(0)
    for (const li of lis) expect(li.title).toBe(li.textContent)
  })

  it('say what is rounded and what is counted since connected', () => {
    rt = preview()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter()])))
    expect(texts()).toEqual([
      'YouTube rounds big numbers.',
      'Kick followers: counted since connected.',
    ])
  })

  it('say what is hidden, what needs Affiliate and what is not connected', () => {
    rt = preview()
    const totals: ChannelTotals = {
      twitch: { paid_subs: total(null, { status: 'unavailable', reason: 'needs_affiliate' }) },
    }
    rt.apply(snapshot({ channel_totals: totals }, overlay([counter({ preset: 'paid_subs' })])))
    expect(texts()).toEqual(['Twitch subs need Affiliate or Partner.', 'Kick isn’t connected.'])
    rt.apply(
      snapshot(
        { channel_totals: { youtube: { followers: total(null, { status: 'hidden' }) } } },
        overlay([counter()]),
      ),
    )
    expect(texts()).toEqual([
      'Twitch isn’t connected.',
      'YouTube hides this count.',
      'Kick isn’t connected.',
    ])
  })
})

describe('counter motion', () => {
  function spyAnimate() {
    const calls: { el: HTMLElement; text: string }[] = []
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: HTMLElement) {
        calls.push({ el: this, text: this.textContent ?? '' })
        return {}
      },
    })
    return calls
  }
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
  })

  const more = (n: number): ChannelTotals => ({
    ...TOTALS,
    twitch: { followers: total(1904 + n), paid_subs: total(87) },
  })

  it('rolls only the digits that changed, and not the first time', () => {
    const calls = spyAnimate()
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ motion: 'roll' })])))
    expect(calls).toHaveLength(0)
    rt.apply(frame('state', { channel_totals: more(1) }))
    expect(number()).toBe('6,178')
    // 6,177 to 6,178: only the last digit.
    expect(calls.map((c) => c.text)).toEqual(['8'])
    rt.apply(frame('state', { channel_totals: more(23) }))
    expect(number()).toBe('6,200')
    expect(calls.slice(1).map((c) => c.text)).toEqual(['2', '0', '0'])
  })

  it('pops the whole number', () => {
    const calls = spyAnimate()
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ motion: 'pop' })])))
    rt.apply(frame('state', { channel_totals: more(1) }))
    expect(calls).toHaveLength(1)
    expect(calls[0]!.el.classList.contains('fc-counter-value')).toBe(true)
  })

  it('does not move with none, in low motion, or when the numbers did not change', () => {
    const calls = spyAnimate()
    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ motion: 'none' })])))
    rt.apply(frame('state', { channel_totals: more(1) }))
    expect(calls).toHaveLength(0)
    rt.destroy()
    document.body.replaceChildren()
    root = document.createElement('div')
    document.body.appendChild(root)

    rt = preview(true)
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ motion: 'roll' })])))
    rt.apply(frame('state', { channel_totals: more(1) }))
    expect(number()).toBe('6,178')
    expect(calls).toHaveLength(0)
    rt.destroy()
    document.body.replaceChildren()
    root = document.createElement('div')
    document.body.appendChild(root)

    rt = live()
    rt.apply(snapshot({ channel_totals: TOTALS }, overlay([counter({ motion: 'roll' })])))
    rt.apply(frame('state', { channel_totals: TOTALS }))
    expect(calls).toHaveLength(0)
  })
})

describe('counter safety', () => {
  it('survives garbage config and totals without throwing', () => {
    rt = live()
    const bad = counter({
      preset: 'x',
      look: 7,
      motion: null,
      platforms: 'twitch',
      metrics: {},
      goal: 'a',
      label: 5,
    })
    expect(() =>
      rt.apply(
        snapshot(
          { channel_totals: { twitch: { followers: { value: 'NaN', status: 7 } as never } } },
          overlay([bad]),
        ),
      ),
    ).not.toThrow()
    expect(widget().dataset.look).toBe('big_number')
  })
})

describe('sample numbers (the dashboard preview only)', () => {
  it('a preview with nothing connected draws the sample numbers; the notes still say so', () => {
    rt = preview()
    rt.apply(snapshot({ channel_totals: {}, sample_totals: TOTALS }, overlay([counter()])))
    expect(number()).not.toBe('—')
    expect(widget().textContent).toContain('isn’t connected')
  })

  it('on stream they are never used', () => {
    rt = live()
    rt.apply(snapshot({ channel_totals: {}, sample_totals: TOTALS }, overlay([counter()])))
    expect(number()).toBe('—')
    expect(widget().hidden).toBe(true)
  })

  it('real numbers win over the sample ones', () => {
    rt = preview()
    rt.apply(
      snapshot(
        { channel_totals: { twitch: { followers: total(5) } }, sample_totals: TOTALS },
        overlay([counter({ platforms: ['twitch'] })]),
      ),
    )
    expect(number()).toBe('5')
  })
})
