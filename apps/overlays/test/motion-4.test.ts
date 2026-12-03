// The 4.0 motion through the real overlay runtime: three headline text motions (slice, flow,
// liquid), the rolling countdown and goal digits, and the slow camera drift. Reduced motion
// leaves every one of them still.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { deepAll, frame, goal, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime
let calls: { el: Element; kf: Keyframe[]; opts: KeyframeAnimationOptions }[]
const realAnimate = Element.prototype.animate

const layer = (id: string, config: Record<string, unknown>, box = [100, 100, 900, 200]): Widget =>
  ({ id, kind: 'layer', x: box[0], y: box[1], w: box[2], h: box[3], config }) as unknown as Widget

const goalWidget = (): Widget =>
  ({
    id: 'wg',
    kind: 'goal',
    x: 0,
    y: 0,
    w: 400,
    h: 100,
    config: { goal_id: 'g1', theme: 'molten' },
  }) as unknown as Widget

function start(low = false): void {
  rt?.destroy()
  root.replaceChildren()
  rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: low })
}

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
  calls = []
  ;(Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    kf: Keyframe[],
    opts: KeyframeAnimationOptions,
  ) {
    calls.push({ el: this, kf, opts })
    return {
      cancel() {},
      pause() {},
      play() {},
      playState: 'running',
      effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
    } as unknown as Animation
  }
  start(false)
})

afterEach(() => {
  rt?.destroy()
  vi.useRealTimers()
  vi.restoreAllMocks()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

const headline = (anim: string) =>
  layer('t', { type: 'text', text: 'Go live', text_anim: anim, split: 'letters' })
const letters = () => deepAll(root, '.fc-layer-text .ch') as HTMLElement[]
const callsOn = (els: Element[]) => calls.filter((c) => els.includes(c.el))

describe('slice: each letter is revealed by an angled mask', () => {
  it('clips every letter to a slanted polygon that opens until the whole letter shows', () => {
    rt.apply(snapshot({}, overlay([headline('slice')])))
    vi.advanceTimersByTime(50)
    const chars = letters()
    expect(chars).toHaveLength(6)
    const mine = callsOn(chars)
    expect(new Set(mine.map((c) => c.el)).size).toBe(6)
    for (const c of mine) {
      const first = String(c.kf[0]?.clipPath)
      const last = String(c.kf[c.kf.length - 1]?.clipPath)
      expect(first).toMatch(/^polygon\(/)
      expect(last).toMatch(/^polygon\(/)
      expect(first).not.toBe(last)
      // At the end the cut has run past the letter: nothing of it is hidden any more.
      expect(last).toBe('polygon(0% 0%, 140% 0%, 100% 100%, 0% 100%)')
    }
    // Letters start one after another, left to right.
    const delays = mine.map((c) => Number(c.opts.delay))
    expect(delays).toEqual([...delays].sort((a, b) => a - b))
    expect(new Set(delays).size).toBeGreaterThan(1)
    expect(deepAll(root, '.fc-layer-text')[0]!.textContent).toBe('Go live')
  })
})

describe('flow: a colour gradient flows through the letters', () => {
  it('runs a never-ending gradient slide on every letter, each a step behind the last', () => {
    rt.apply(snapshot({}, overlay([headline('flow')])))
    vi.advanceTimersByTime(50)
    const chars = letters()
    const mine = callsOn(chars)
    expect(mine).toHaveLength(6)
    for (const c of mine) {
      expect(c.opts.iterations).toBe(Infinity)
      expect(c.kf.every((f) => 'backgroundPositionX' in f)).toBe(true)
    }
    const delays = mine.map((c) => Number(c.opts.delay))
    expect(new Set(delays).size).toBe(6)
    // Every letter is painted with the gradient, so it stays readable whatever the phase.
    for (const ch of chars) expect(ch.style.backgroundImage).toContain('linear-gradient')
    expect(deepAll(root, '.fc-layer-text')[0]!.textContent).toBe('Go live')
  })
})

describe('liquid: the words ripple out of liquid and settle sharp', () => {
  it('filters the letters through an SVG ripple, then removes it so the text is crisp', () => {
    rt.apply(snapshot({}, overlay([headline('liquid')])))
    vi.advanceTimersByTime(400)
    const chars = letters()
    expect(deepAll(root, 'feTurbulence')).toHaveLength(1)
    const disp = deepAll(root, 'feDisplacementMap')[0]!
    expect(deepAll(root, 'filter')).toHaveLength(1)
    expect(chars.every((c) => c.style.filter.includes('url('))).toBe(true)
    const mid = Number(disp.getAttribute('scale'))
    expect(mid).toBeGreaterThan(0)
    vi.advanceTimersByTime(4000)
    // Settled: no filter left, nothing displaced, the words as typed.
    expect(deepAll(root, 'feTurbulence')).toHaveLength(0)
    expect(deepAll(root, 'filter')).toHaveLength(0)
    expect(chars.every((c) => c.style.filter === '')).toBe(true)
    expect(deepAll(root, '.fc-layer-text')[0]!.textContent).toBe('Go live')
  })

  it('the ripple shrinks as it settles', () => {
    rt.apply(snapshot({}, overlay([headline('liquid')])))
    vi.advanceTimersByTime(350)
    const disp = deepAll(root, 'feDisplacementMap')[0]!
    const early = Number(disp.getAttribute('scale'))
    vi.advanceTimersByTime(500)
    const later = Number(deepAll(root, 'feDisplacementMap')[0]?.getAttribute('scale') ?? 0)
    expect(later).toBeLessThan(early)
  })
})

describe('reduced motion leaves the headline motions still', () => {
  for (const anim of ['slice', 'flow', 'liquid']) {
    it(`${anim}: no animation, no filter, no gradient`, () => {
      start(true)
      calls = []
      rt.apply(snapshot({}, overlay([headline(anim)])))
      vi.advanceTimersByTime(5000)
      expect(calls).toHaveLength(0)
      expect(deepAll(root, 'feTurbulence')).toHaveLength(0)
      for (const ch of letters()) {
        expect(ch.style.filter).toBe('')
        expect(ch.style.backgroundImage).toBe('')
      }
      expect(deepAll(root, '.fc-layer-text')[0]!.textContent).toBe('Go live')
    })
  }
})

describe('roll: changed digits slide up', () => {
  const timer = () =>
    layer('cd', { type: 'text', text: '{time}', countdown: 75, countdown_look: 'roll' })
  const digits = () => deepAll(root, '.fc-roll-n') as HTMLElement[]

  it('draws one cell per character, not rolling the first time', () => {
    rt.apply(snapshot({}, overlay([timer()])))
    expect(digits().map((d) => d.textContent)).toEqual(['0', '1', ':', '1', '5'])
    expect(deepAll(root, '.fc-roll')).toHaveLength(5)
    expect(callsOn(digits())).toHaveLength(0)
  })

  it('rolls only the digits that changed, upwards', () => {
    rt.apply(snapshot({}, overlay([timer()])))
    calls = []
    vi.advanceTimersByTime(1100)
    expect(digits().map((d) => d.textContent)).toEqual(['0', '1', ':', '1', '4'])
    const rolled = callsOn(digits())
    expect(rolled.map((c) => c.el.textContent)).toEqual(['4'])
    const first = rolled[0]!.kf[0]!
    expect(String(first.transform)).toContain('translateY(')
    expect(String(first.transform)).not.toContain('-')
    expect(rolled[0]!.kf[rolled[0]!.kf.length - 1]!.transform).toBe('translateY(0)')
    // Counting on: the colon never moves, and only a cell or two moves each second.
    calls = []
    vi.advanceTimersByTime(5000)
    expect(digits().map((d) => d.textContent)).toEqual(['0', '1', ':', '0', '9'])
    expect(calls.length).toBeGreaterThanOrEqual(5)
    expect(calls.length).toBeLessThanOrEqual(8)
    expect(
      calls.every((c) => c.el.classList.contains('fc-roll-n') && c.el.textContent !== ':'),
    ).toBe(true)
  })

  it('in reduced motion the digits change without moving', () => {
    start(true)
    calls = []
    rt.apply(snapshot({}, overlay([timer()])))
    vi.advanceTimersByTime(3100)
    expect(digits().map((d) => d.textContent)).toEqual(['0', '1', ':', '1', '2'])
    expect(callsOn(digits())).toHaveLength(0)
  })
})

describe('roll: the goal widget rolls its changed digits', () => {
  const nums = () => deepAll(root, '.fc-goal-nums')[0] as HTMLElement
  const cells = () => deepAll(root, '.fc-goal-nums .fc-roll-n') as HTMLElement[]

  it('rolls only the digit that changed, never the first time', () => {
    rt.apply(snapshot({ goals: [{ ...goal, current: 20 }] }, overlay([goalWidget()])))
    expect(nums().textContent).toBe('20 / 50')
    expect(callsOn(cells())).toHaveLength(0)
    rt.apply(frame('state', { goals: [{ ...goal, current: 21 }] }))
    expect(nums().textContent).toBe('21 / 50')
    expect(callsOn(cells()).map((c) => c.el.textContent)).toEqual(['1'])
    calls = []
    // Same numbers again: nothing moves.
    rt.apply(frame('state', { goals: [{ ...goal, current: 21 }] }))
    expect(callsOn(cells())).toHaveLength(0)
  })

  it('stays still in reduced motion', () => {
    start(true)
    rt.apply(snapshot({ goals: [{ ...goal, current: 20 }] }, overlay([goalWidget()])))
    calls = []
    rt.apply(frame('state', { goals: [{ ...goal, current: 25 }] }))
    expect(nums().textContent).toBe('25 / 50')
    expect(callsOn(cells())).toHaveLength(0)
  })
})

describe('drift: a slow camera move on a layer', () => {
  const art = () =>
    layer(
      'bg',
      {
        type: 'image',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        anim: { in: 'none', delay_ms: 0, loop: 'drift' },
      },
      [0, 0, 1920, 1080],
    )
  const wrap = () => deepAll(root, '.fc-w-layer')[0] as HTMLElement

  it('adds the drift class, which the stylesheet runs as a slow loop', () => {
    rt.apply(snapshot({}, overlay([art()])))
    expect(wrap().classList.contains('fc-loop-drift')).toBe(true)
  })

  it('is off in reduced motion', () => {
    start(true)
    rt.apply(snapshot({}, overlay([art()])))
    expect(wrap().classList.contains('fc-loop-drift')).toBe(false)
  })

  it('moves 2 to 3 percent over about 20 seconds, and is switched off by the reduced-motion rules', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const css = readFileSync(join(__dirname, '../src/styles/overlay.css'), 'utf8')
    const rule = /\.fc-ov \.fc-loop-drift[^{]*\{[^}]*animation:\s*fc-cam-drift\s+(\d+)s/.exec(css)
    expect(rule, 'a .fc-loop-drift rule').not.toBeNull()
    expect(Number(rule![1])).toBeGreaterThanOrEqual(18)
    expect(Number(rule![1])).toBeLessThanOrEqual(22)
    const frames = /@keyframes fc-cam-drift\s*\{([\s\S]*?)\n\}/.exec(css)![1]!
    const scales = [...frames.matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1]))
    expect(Math.max(...scales)).toBeGreaterThanOrEqual(1.02)
    expect(Math.max(...scales)).toBeLessThanOrEqual(1.03)
    // The loop ends where it starts, so there is no jump.
    expect(frames).toMatch(/0%,\s*100%\s*\{[^}]*scale\(1\)/)
  })
})

describe('countdown text takes the text motions', () => {
  const countdown = (anim: string, extra: Record<string, unknown> = {}) =>
    layer('cd', { type: 'text', text: '', countdown: 90, text_anim: anim, ...extra })
  const timeEl = () => deepAll(root, '.fc-layer-text')[0]!

  for (const anim of ['slice', 'flow', 'liquid', 'decode']) {
    it(`${anim}: the clock is drawn as letters and the motion runs on them`, () => {
      rt.apply(snapshot({}, overlay([countdown(anim)])))
      vi.advanceTimersByTime(50)
      const chars = letters()
      expect(chars).toHaveLength(5)
      // Decode scrambles the letters at first; the others show the clock straight away.
      if (anim !== 'decode') expect(chars.map((c) => c.textContent).join('')).toBe('01:30')
      expect(callsOn(chars).length).toBeGreaterThan(0)
      vi.advanceTimersByTime(1000)
      expect(timeEl().textContent).toBe('01:29')
    })
  }

  it('a tick changes the digits in place: the letters (and their motion) are kept', () => {
    rt.apply(snapshot({}, overlay([countdown('flow')])))
    vi.advanceTimersByTime(50)
    const before = letters()
    vi.advanceTimersByTime(2000)
    const after = letters()
    expect(after).toHaveLength(5)
    expect(after.every((c, i) => c === before[i])).toBe(true)
    expect(timeEl().textContent).toBe('01:28')
  })

  it('a clock that changes width (1:00:00 to 59:59) is rebuilt and still readable', () => {
    rt.apply(snapshot({}, overlay([countdown('flow', { countdown: 3601 })])))
    vi.advanceTimersByTime(50)
    expect(timeEl().textContent).toBe('1:00:01')
    vi.advanceTimersByTime(2000)
    expect(timeEl().textContent).toBe('59:59')
    expect(
      letters()
        .map((c) => c.textContent)
        .join(''),
    ).toBe('59:59')
  })

  it('the system turning reduced motion off (or on) while it runs redraws the clock to match', () => {
    let reduce = true
    const listeners: (() => void)[] = []
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return reduce
      },
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => undefined,
    }))
    try {
      start(false)
      rt.apply(snapshot({}, overlay([countdown('slice')])))
      vi.advanceTimersByTime(1050)
      expect(letters()).toHaveLength(0)
      expect(timeEl().textContent).toBe('01:29')
      reduce = false
      listeners.forEach((f) => f())
      expect(
        letters()
          .map((c) => c.textContent)
          .join(''),
      ).toBe('01:29')
      vi.advanceTimersByTime(1000)
      expect(
        letters()
          .map((c) => c.textContent)
          .join(''),
      ).toBe('01:28')
      reduce = true
      listeners.forEach((f) => f())
      expect(letters()).toHaveLength(0)
      expect(timeEl().textContent).toBe('01:28')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reduced motion keeps the plain clock', () => {
    start(true)
    rt.apply(snapshot({}, overlay([countdown('slice')])))
    vi.advanceTimersByTime(2050)
    expect(timeEl().textContent).toBe('01:28')
    expect(callsOn(letters())).toHaveLength(0)
  })
})
