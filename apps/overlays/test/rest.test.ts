// A "live" preview redraws the alert after every edit. `still()` (a thumbnail) freezes it, which
// is what made the Live preview stop moving after any change (owner round, 8 Dec). `rest()` draws
// the same finished frame but keeps what loops going.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_MOTION, baseLook, newAlertDesign, previewAlert } from '@ferrocast/api'
import { buildDesignAlert } from '../src/design/alert'

interface Fake {
  state: string
  currentTime: number
  looping: boolean
}
let made: Fake[]
const realAnimate = Element.prototype.animate

beforeEach(() => {
  document.body.replaceChildren()
  made = []
  ;(Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    _kf: Keyframe[],
    opts: KeyframeAnimationOptions,
  ) {
    const looping = opts.iterations === Infinity
    const a = {
      state: 'running',
      currentTime: 0,
      looping,
      cancel() {
        this.state = 'idle'
      },
      pause() {
        this.state = 'paused'
      },
      play() {
        this.state = 'running'
      },
      commitStyles() {},
      get playState() {
        return this.state
      },
      effect: {
        target: this,
        getTiming: () => ({ iterations: opts.iterations ?? 1 }),
        getComputedTiming: () => ({
          endTime: looping ? Infinity : (Number(opts.duration) || 0) + (Number(opts.delay) || 0),
        }),
      },
    }
    made.push(a)
    return a as unknown as Animation
  }
})
afterEach(() => {
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

function alertWith(idle: 'none' | 'float') {
  const look = baseLook({
    anim: { ...baseLook().anim, in: 'fade' },
    motion: { ...DEFAULT_MOTION, idle },
  })
  const a = previewAlert(newAlertDesign('Mine', look), 'tip', { id: 'r1' })
  if (!a) throw new Error('no preview')
  return a
}

describe('rest() keeps a held alert alive', () => {
  it('still() freezes every loop; rest() leaves them running', () => {
    const frozen = buildDesignAlert(alertWith('float'), { lowMotion: false })
    document.body.appendChild(frozen.host)
    frozen.still()
    expect(made.filter((a) => a.looping).every((a) => a.state === 'paused')).toBe(true)
    frozen.destroy()

    made.length = 0
    const alive = buildDesignAlert(alertWith('float'), { lowMotion: false })
    document.body.appendChild(alive.host)
    alive.rest(5000)
    const loops = made.filter((a) => a.looping)
    // The idle loop the entrance would have started once it landed runs again.
    expect(loops.length).toBeGreaterThan(0)
    expect(loops.every((a) => a.state === 'running')).toBe(true)
    // One-shot animations (the entrance) rest at their end and stay there.
    expect(made.filter((a) => !a.looping).every((a) => a.state === 'paused')).toBe(true)
    alive.destroy()
  })

  it('does not start an idle loop for a look without one, or in low motion', () => {
    const none = buildDesignAlert(alertWith('none'), { lowMotion: false })
    document.body.appendChild(none.host)
    none.rest()
    expect(made.some((a) => a.looping)).toBe(false)
    none.destroy()

    made.length = 0
    const low = buildDesignAlert(alertWith('float'), { lowMotion: true })
    document.body.appendChild(low.host)
    low.rest()
    expect(made.some((a) => a.looping)).toBe(false)
    low.destroy()
  })

  it('stays paused while the source is hidden', () => {
    const d = buildDesignAlert(alertWith('float'), { lowMotion: false })
    document.body.appendChild(d.host)
    d.pause()
    d.rest()
    expect(made.filter((a) => a.looping).every((a) => a.state === 'paused')).toBe(true)
    d.destroy()
  })
})

describe('the RGB glitch headline arrives quickly', () => {
  it('every letter is whole within a second of the effect starting', async () => {
    const {
      RGB_JITTER_MS,
      RGB_LETTER_MS,
      RGB_STAGGER,
      textLength,
      DEFAULT_MOTION: M,
    } = await import('@ferrocast/api')
    // A long headline (the 40 letters of a long name and its words) on the slowest speed.
    const slow = { ...M, speed: 60 }
    expect(RGB_LETTER_MS + RGB_JITTER_MS).toBeLessThanOrEqual(400)
    expect(RGB_STAGGER).toBeLessThanOrEqual(0.2)
    expect(textLength('rgb', M, 22) / (M.speed / 100)).toBeLessThan(1000)
    expect(textLength('rgb', slow, 22) / 0.6).toBeLessThan(1800)
  })
})
