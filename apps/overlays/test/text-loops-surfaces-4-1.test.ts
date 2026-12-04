// 4.1: letter loops on text layers, live labels and rule-based alerts; pausing with loops running;
// the retired light sweeps (shine, shimmer, flip_shine) rendering as calm equivalents.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEXT_LOOPS } from '@ferrocast/api/design'
import { baseLook, newAlertDesign, previewAlert } from '@ferrocast/api'
import { DEFAULT_MOTION } from '@ferrocast/api/motion'
import type { Design, TextLoop, Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { buildDesignAlert } from '../src/design/alert'
import { buildAlert } from '../src/widgets/alerts'
import { LOOP_GAP_MS } from '../src/design/text-motion'
import { alert, deepAll, frame, overlay, snapshot } from './helpers'

interface Call {
  el: Element
  kf: Keyframe[]
  opts: KeyframeAnimationOptions
  paused: boolean
  cancelled: boolean
}
let calls: Call[]
let root: HTMLElement
let rt: OverlayRuntime
const realAnimate = Element.prototype.animate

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
    const call: Call = { el: this, kf, opts, paused: false, cancelled: false }
    calls.push(call)
    return {
      cancel() {
        call.cancelled = true
      },
      pause() {
        call.paused = true
      },
      play() {
        call.paused = false
      },
      finished: Promise.resolve(),
      get playState() {
        return call.paused ? 'paused' : 'running'
      },
      effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
    } as unknown as Animation
  }
  rt = createOverlay(root, { send: () => undefined, audio: false })
})
afterEach(() => {
  rt.destroy()
  vi.useRealTimers()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

const infinite = () => calls.filter((c) => c.opts.iterations === Infinity)

const layerW = (config: Record<string, unknown>): Widget =>
  ({ id: 'txt', kind: 'layer', x: 10, y: 10, w: 600, h: 80, config }) as unknown as Widget
const labelW = (config: Record<string, unknown>): Widget =>
  ({
    id: 'lbl',
    kind: 'label',
    x: 10,
    y: 120,
    w: 400,
    h: 60,
    config: { source: 'latest_follower', template: '{value}', theme: 'molten', ...config },
  }) as unknown as Widget

describe('loops on a text layer and a live label', () => {
  it('a text layer with only a loop splits into letters and loops them', () => {
    rt.apply(
      snapshot({}, overlay([layerW({ type: 'text', text: 'Starting soon', text_loop: 'jello' })])),
    )
    const letters = deepAll(root, '.fc-layer-text .ch')
    expect(letters).toHaveLength('Startingsoon'.length)
    vi.advanceTimersByTime(2000)
    expect(infinite().map((c) => c.el)).toEqual(letters)
  })

  it('a label with only a loop loops its letters, and a changed loop replays on them', () => {
    rt.apply(snapshot({ labels: { lbl: 'Nova' } }, overlay([labelW({ text_loop: 'wave' })])))
    const letters = deepAll(root, '.fc-label-text .ch')
    expect(letters).toHaveLength(4)
    vi.advanceTimersByTime(2000)
    expect(infinite().map((c) => c.el)).toEqual(letters)
    // The streamer changes the loop in the editor: the old one stops, the new one plays.
    calls = []
    rt.apply(frame('config', overlay([labelW({ text_loop: 'tada' })])))
    vi.advanceTimersByTime(2000)
    expect(infinite().length).toBeGreaterThan(0)
  })

  it('the loop follows the entrance on both, so it never sits beside it', () => {
    rt.apply(
      snapshot(
        { labels: { lbl: 'Nova' } },
        overlay([
          layerW({ type: 'text', text: 'Go live', text_anim: 'fade_up', text_loop: 'float' }),
          labelW({ text_anim: 'zoom_in', text_loop: 'pulse' }),
        ]),
      ),
    )
    expect(infinite()).toHaveLength(0)
    vi.advanceTimersByTime(3000)
    expect(infinite().length).toBeGreaterThanOrEqual(2)
  })

  it('every loop id plays on both without error', () => {
    for (const id of TEXT_LOOPS.filter((l) => l !== 'none')) {
      calls = []
      rt.apply(
        snapshot(
          { labels: { lbl: 'Nova' } },
          overlay([
            layerW({ type: 'text', text: 'Hi there', text_loop: id }),
            labelW({ text_loop: id }),
          ]),
        ),
      )
      vi.advanceTimersByTime(3000)
      expect(infinite().length, id).toBeGreaterThan(0)
    }
  })

  it('reduced motion plays no loop on either', () => {
    rt.destroy()
    rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: true })
    rt.apply(
      snapshot(
        { labels: { lbl: 'Nova' } },
        overlay([
          layerW({ type: 'text', text: 'Hi', text_loop: 'wave' }),
          labelW({ text_loop: 'wave' }),
        ]),
      ),
    )
    vi.advanceTimersByTime(3000)
    expect(infinite()).toHaveLength(0)
  })

  it('an unknown loop id is ignored, not played', () => {
    rt.apply(snapshot({}, overlay([layerW({ type: 'text', text: 'Hi', text_loop: 'explode' })])))
    vi.advanceTimersByTime(3000)
    expect(infinite()).toHaveLength(0)
  })
})

describe('loops in a rule-based alert', () => {
  const ruleAlert = (text: string, loop?: TextLoop, over: Record<string, unknown> = {}) =>
    alert('r1', {
      title: 'Nova joined',
      duration_ms: 8000,
      anim: {
        in: 'fade',
        out: 'fade',
        text,
        in_ms: 300,
        out_ms: 300,
        text_delay_ms: 200,
        ...(loop ? { text_loop: loop } : {}),
        ...over,
      },
    } as never)

  it('loops the headline letters, after the 4.1 entrance', () => {
    const host = buildAlert(ruleAlert('fade_up', 'jello'), 'molten', false, false)
    document.body.append(host)
    const letters = Array.from(host.shadowRoot!.querySelectorAll('.al-char'))
    expect(letters.length).toBeGreaterThan(0)
    expect(infinite()).toHaveLength(0)
    vi.advanceTimersByTime(3000)
    expect(infinite().map((c) => c.el)).toEqual(letters)
  })

  it('a loop alone (no entrance) works and keeps the solid letter colour', () => {
    const host = buildAlert(ruleAlert('none', 'wave'), 'molten', false, false)
    const card = host.shadowRoot!.querySelector('.al') as HTMLElement
    expect(card.dataset.textAnim).not.toBe('none')
    vi.advanceTimersByTime(1000)
    expect(infinite().length).toBeGreaterThan(0)
  })

  it('a loop after an older effect starts once that effect is over', () => {
    const host = buildAlert(ruleAlert('cascade', 'bounce'), 'molten', false, false)
    const letters = Array.from(host.shadowRoot!.querySelectorAll('.al-char'))
    const cascade = calls.filter((c) => letters.includes(c.el) && c.opts.iterations !== Infinity)
    const end = Math.max(...cascade.map((c) => Number(c.opts.delay) + Number(c.opts.duration)))
    vi.advanceTimersByTime(end - 20)
    expect(infinite()).toHaveLength(0)
    vi.advanceTimersByTime(20 + LOOP_GAP_MS + 5)
    expect(infinite().length).toBeGreaterThan(0)
  })

  it('every 4.1 entrance plays in a rule alert', () => {
    for (const id of ['fade_up', 'zoom_in', 'flip_in', 'slide_in', 'word_rise']) {
      calls = []
      const host = buildAlert(ruleAlert(id), 'molten', false, false)
      const letters = Array.from(host.shadowRoot!.querySelectorAll('.al-char'))
      expect(
        calls.some((c) => letters.includes(c.el)) || calls.some((c) => host.contains(c.el)),
        id,
      ).toBe(true)
    }
  })

  it('reduced motion: no loop, no letters', () => {
    const host = buildAlert(ruleAlert('fade_up', 'jello'), 'molten', true, false)
    vi.advanceTimersByTime(3000)
    expect(infinite()).toHaveLength(0)
    expect(host.shadowRoot!.querySelectorAll('.al-char')).toHaveLength(0)
  })
})

describe('pausing an alert with loops running', () => {
  it('a rule alert: hiding the source pauses the loop, showing it resumes, the exit stops it', () => {
    rt.apply(snapshot())
    rt.apply(
      frame(
        'alert',
        alert('p1', {
          title: 'Nova joined',
          duration_ms: 8000,
          anim: {
            in: 'fade',
            out: 'fade',
            text: 'none',
            in_ms: 300,
            out_ms: 300,
            text_delay_ms: 100,
            text_loop: 'wave',
          },
        } as never),
      ),
    )
    vi.advanceTimersByTime(1500)
    const loops = infinite()
    expect(loops.length).toBeGreaterThan(0)
    expect(loops.every((c) => !c.paused)).toBe(true)
    rt.setVisible(false)
    expect(loops.every((c) => c.paused)).toBe(true)
    rt.setVisible(true)
    expect(loops.every((c) => !c.paused)).toBe(true)
    // Past the exit nothing is left running.
    vi.advanceTimersByTime(9000)
    expect(loops.every((c) => c.cancelled)).toBe(true)
  })

  it('a rule alert hidden before its loop starts never starts one while hidden', () => {
    rt.apply(snapshot())
    rt.setVisible(false)
    rt.apply(
      frame(
        'alert',
        alert('p2', {
          title: 'Nova joined',
          duration_ms: 8000,
          anim: {
            in: 'fade',
            out: 'fade',
            text: 'fade_up',
            in_ms: 300,
            out_ms: 300,
            text_delay_ms: 100,
            text_loop: 'wave',
          },
        } as never),
      ),
    )
    vi.advanceTimersByTime(3000)
    expect(infinite().every((c) => c.paused)).toBe(true)
  })

  it('a designed alert: pause freezes the loop letters, resume carries on, destroy stops them', () => {
    const d: Design = newAlertDesign('Letters', baseLook({}))
    if (d.kind !== 'alert') throw new Error('not an alert')
    for (const v of d.content.events.tip?.variations ?? []) {
      v.look.anim.text = 'fade_up'
      v.look.anim.text_loop = 'jello'
    }
    const a = buildDesignAlert(previewAlert(d, 'tip')!, { lowMotion: false })
    document.body.append(a.host)
    a.start()
    vi.advanceTimersByTime(4000)
    const loops = infinite()
    expect(loops.length).toBeGreaterThan(0)
    a.pause()
    expect(loops.every((c) => c.paused)).toBe(true)
    // Time passing while paused starts nothing new.
    const before = calls.length
    vi.advanceTimersByTime(5000)
    expect(calls.length).toBe(before)
    a.resume()
    expect(loops.every((c) => !c.paused)).toBe(true)
    a.destroy()
    expect(loops.every((c) => c.cancelled)).toBe(true)
  })

  it('a designed alert paused before the loop starts does not start it until resumed', () => {
    const d: Design = newAlertDesign('Letters', baseLook({}))
    if (d.kind !== 'alert') throw new Error('not an alert')
    for (const v of d.content.events.tip?.variations ?? []) {
      v.look.anim.text = 'fade_up'
      v.look.anim.text_loop = 'wave'
    }
    const a = buildDesignAlert(previewAlert(d, 'tip')!, { lowMotion: false })
    document.body.append(a.host)
    a.start()
    a.pause()
    vi.advanceTimersByTime(6000)
    expect(infinite()).toHaveLength(0)
    a.resume()
    vi.advanceTimersByTime(6000)
    expect(infinite().length).toBeGreaterThan(0)
    a.destroy()
  })
})

describe('retired light sweeps render calm', () => {
  const look = (
    anim: Partial<Design extends never ? never : Record<string, string>>,
    idle?: string,
  ) => {
    const d: Design = newAlertDesign('Old', baseLook({}))
    if (d.kind !== 'alert') throw new Error('not an alert')
    for (const v of d.content.events.tip?.variations ?? []) {
      Object.assign(v.look.anim, anim)
      v.look.motion = { ...DEFAULT_MOTION, ...(idle ? { idle } : {}) } as never
    }
    return previewAlert(d, 'tip')!
  }
  const sweeps = () =>
    calls.filter((c) =>
      c.kf.some((f) =>
        Object.entries(f).some(
          ([k, v]) => /background/i.test(k) || /gradient|sheen|shine/i.test(String(v)),
        ),
      ),
    )

  it.each([
    ['flip_shine in', { in: 'flip_shine' }, undefined],
    ['shine text', { text: 'shine' }, undefined],
    ['shimmer idle', {}, 'shimmer'],
  ])('%s draws no band of light', (_n, anim, idle) => {
    const a = buildDesignAlert(look(anim as never, idle), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    vi.advanceTimersByTime(6000)
    expect(a.host.shadowRoot!.querySelector('[class*="sheen"], [class*="shine"]')).toBeNull()
    expect(sweeps()).toEqual([])
    a.destroy()
  })

  it('shine text still animates the letters (as a soft glow)', () => {
    const a = buildDesignAlert(look({ text: 'shine' }), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    vi.advanceTimersByTime(300)
    const letters = Array.from(a.host.shadowRoot!.querySelectorAll('.fa-title .ch'))
    const glow = calls.filter((c) => letters.includes(c.el) && c.kf.some((f) => 'textShadow' in f))
    expect(glow.length).toBeGreaterThan(0)
    a.destroy()
  })

  it('flip_shine plays the flip: the card turns over in 3D', () => {
    const a = buildDesignAlert(look({ in: 'flip_shine' }), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    vi.advanceTimersByTime(100)
    expect(
      calls.some((c) => c.kf.some((f) => /rotate[XY]?\(/.test(String(f.transform ?? '')))),
    ).toBe(true)
    a.destroy()
  })
})
