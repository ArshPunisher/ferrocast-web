// 4.1 text motion: the quick letter and word entrances (fade up, zoom in, flip in, slide in,
// words rise) and the loops the letters play while the headline shows (wave, wiggle, bounce,
// jello, rubber band, swing, tada, heartbeat, pulse, wobble, shake, float, halo).
//
// Rules: transform and opacity only (R-38; the halo animates a pseudo-element's opacity, its
// glow is a static text-shadow), nothing sweeps light across the words, and the words are
// readable the whole time: an entrance has landed within a second of real time at any speed,
// and a loop never touches opacity. A loop runs for as long as the alert shows; the alert
// cancels it (and calls what `onEnd` was given) when it leaves.

import type { TextAnim, TextLoop } from '@ferrocast/api/types'
import { QUICK_MS, quickStagger, QUICK_TOTAL_MS } from '@ferrocast/api/motion'
import type { Ctx } from './motion-engine'

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'

export const QUICK_TEXT: ReadonlySet<string> = new Set([
  'fade_up',
  'zoom_in',
  'flip_in',
  'slide_in',
  'word_rise',
])

type Step = Keyframe[]

/** The from-state of each quick entrance; every one ends on `none`, fully opaque. */
const FROM: Record<string, string> = {
  fade_up: 'translateY(0.5em)',
  zoom_in: 'scale(2.4)',
  flip_in: 'perspective(400px) rotateX(-90deg)',
  slide_in: 'translateX(-0.8em)',
  word_rise: 'translateY(0.6em)',
}

/** Plays a 4.1 entrance from design ms `d0`. Returns its length in design ms. */
export function runQuickText(id: TextAnim, c: Ctx, d0: number): number {
  const from = FROM[id]
  if (from === undefined) return 0
  const ch = c.v.chars()
  const n = Math.max(1, ch.length)
  const frames: Step = [
    { opacity: 0, transform: from },
    { opacity: 1, transform: 'none' },
  ]
  const opts = { easing: EASE }
  if (id === 'word_rise') {
    // Letters of a word move together; the words follow each other.
    const words: Element[] = []
    for (const e of ch) {
      const w = e.parentElement
      if (w && !words.includes(w)) words.push(w)
    }
    const room = Math.max(0, QUICK_TOTAL_MS * c.speed - QUICK_MS)
    const gap = Math.min(c.m.stagger * 2.6, room / Math.max(1, words.length - 1))
    ch.forEach((e) => {
      const wi = Math.max(0, words.indexOf(e.parentElement as Element))
      c.anim(e, frames, QUICK_MS, { ...opts, delay: d0 + wi * gap })
    })
    return (words.length - 1) * gap + QUICK_MS
  }
  const gap = quickStagger(c.m, n)
  ch.forEach((e, i) => c.anim(e, frames, QUICK_MS, { ...opts, delay: d0 + i * gap }))
  return (n - 1) * gap + QUICK_MS
}

// ------------------------------------------------------------------ loops

interface Loop {
  /** One cycle, design ms (a rest at the end is part of it). */
  period: number
  /** Design ms between one letter's start and the next one's. */
  step: number
  frames: Step
  easing?: string
  /** The transform origin the loop needs (restored when it ends). */
  origin?: string
}

const T = (offset: number, transform: string, easing?: string): Keyframe => ({
  offset,
  transform,
  ...(easing ? { easing } : {}),
})

/** animate.css's jello, scaled down for letters. */
const JELLO: Step = [
  T(0, 'none'),
  T(0.111, 'none'),
  T(0.222, 'skewX(-10deg) skewY(-10deg)'),
  T(0.333, 'skewX(5deg) skewY(5deg)'),
  T(0.444, 'skewX(-2.5deg) skewY(-2.5deg)'),
  T(0.555, 'skewX(1.25deg) skewY(1.25deg)'),
  T(0.666, 'skewX(-0.6deg) skewY(-0.6deg)'),
  T(0.777, 'skewX(0.3deg) skewY(0.3deg)'),
  T(1, 'none'),
]

export const LOOPS: Record<Exclude<TextLoop, 'none' | 'halo'>, Loop> = {
  wave: {
    period: 1400,
    step: 70,
    easing: 'ease-in-out',
    frames: [T(0, 'none'), T(0.25, 'translateY(-0.22em)'), T(0.5, 'none'), T(1, 'none')],
  },
  wiggle: {
    period: 520,
    step: 40,
    easing: 'ease-in-out',
    frames: [T(0, 'none'), T(0.25, 'rotate(-6deg)'), T(0.75, 'rotate(6deg)'), T(1, 'none')],
  },
  bounce: {
    period: 1300,
    step: 90,
    frames: [
      T(0, 'none', 'cubic-bezier(0.3, 0.7, 0.4, 1)'),
      T(0.14, 'translateY(-0.38em)', 'cubic-bezier(0.6, 0, 0.9, 0.6)'),
      T(0.3, 'none', 'cubic-bezier(0.3, 0.7, 0.4, 1)'),
      T(0.42, 'translateY(-0.12em)', 'cubic-bezier(0.6, 0, 0.9, 0.6)'),
      T(0.54, 'none'),
      T(1, 'none'),
    ],
  },
  jello: { period: 2400, step: 55, frames: JELLO },
  rubberband: {
    period: 2200,
    step: 45,
    frames: [
      T(0, 'none'),
      T(0.3, 'scale(1.25, 0.75)'),
      T(0.4, 'scale(0.75, 1.25)'),
      T(0.5, 'scale(1.15, 0.85)'),
      T(0.65, 'scale(0.95, 1.05)'),
      T(0.75, 'scale(1.05, 0.95)'),
      T(0.85, 'none'),
      T(1, 'none'),
    ],
  },
  swing: {
    period: 2400,
    step: 50,
    origin: '50% 0%',
    frames: [
      T(0, 'none'),
      T(0.2, 'rotate(14deg)'),
      T(0.4, 'rotate(-10deg)'),
      T(0.6, 'rotate(5deg)'),
      T(0.8, 'rotate(-5deg)'),
      T(0.92, 'none'),
      T(1, 'none'),
    ],
  },
  tada: {
    period: 2400,
    step: 40,
    frames: [
      T(0, 'none'),
      T(0.1, 'scale(0.92) rotate(-3deg)'),
      T(0.2, 'scale(0.92) rotate(-3deg)'),
      T(0.3, 'scale(1.1) rotate(3deg)'),
      T(0.4, 'scale(1.1) rotate(-3deg)'),
      T(0.5, 'scale(1.1) rotate(3deg)'),
      T(0.6, 'scale(1.1) rotate(-3deg)'),
      T(0.7, 'scale(1.1) rotate(3deg)'),
      T(0.8, 'scale(1.1) rotate(-3deg)'),
      T(0.9, 'scale(1.1) rotate(3deg)'),
      T(1, 'none'),
    ],
  },
  heartbeat: {
    period: 1300,
    step: 60,
    easing: 'ease-in-out',
    frames: [
      T(0, 'none'),
      T(0.14, 'scale(1.2)'),
      T(0.28, 'none'),
      T(0.42, 'scale(1.2)'),
      T(0.7, 'none'),
      T(1, 'none'),
    ],
  },
  pulse: {
    period: 1600,
    step: 80,
    easing: 'ease-in-out',
    frames: [T(0, 'none'), T(0.5, 'scale(1.12)'), T(1, 'none')],
  },
  wobble: {
    period: 2200,
    step: 50,
    frames: [
      T(0, 'none'),
      T(0.15, 'translateX(-0.25em) rotate(-5deg)'),
      T(0.3, 'translateX(0.2em) rotate(3deg)'),
      T(0.45, 'translateX(-0.15em) rotate(-3deg)'),
      T(0.6, 'translateX(0.1em) rotate(2deg)'),
      T(0.75, 'translateX(-0.05em) rotate(-1deg)'),
      T(0.9, 'none'),
      T(1, 'none'),
    ],
  },
  shake: {
    period: 1800,
    step: 14,
    frames: [
      T(0, 'none'),
      T(0.05, 'translateX(-0.1em)'),
      T(0.1, 'translateX(0.1em)'),
      T(0.15, 'translateX(-0.1em)'),
      T(0.2, 'translateX(0.1em)'),
      T(0.25, 'translateX(-0.1em)'),
      T(0.3, 'translateX(0.1em)'),
      T(0.35, 'none'),
      T(1, 'none'),
    ],
  },
  float: {
    period: 3200,
    step: 220,
    easing: 'ease-in-out',
    frames: [T(0, 'none'), T(0.5, 'translateY(-0.12em)'), T(1, 'none')],
  },
}

export const isTextLoop = (v: unknown): v is TextLoop =>
  v === 'none' || v === 'halo' || (typeof v === 'string' && v in LOOPS)

/**
 * Starts a loop on the headline's letters at design ms `d0`. It runs until the alert cancels it.
 * The animations add to whatever the entrance still holds (`composite: 'add'`), so a loop never
 * fights an entrance for the same property.
 */
export function runTextLoop(id: TextLoop, c: Ctx, d0: number): void {
  if (id === 'none') return
  const ch = c.v.chars()
  if (ch.length === 0) return
  if (id === 'halo') return runHalo(c, ch, d0)
  const loop = LOOPS[id]
  if (loop.origin) {
    const o = loop.origin
    for (const e of ch) e.style.transformOrigin = o
    c.host.onEnd?.(() => {
      for (const e of ch) e.style.removeProperty('transform-origin')
    })
  }
  ch.forEach((e, i) => {
    // Wiggle runs in small groups so neighbours don't move in lockstep; the rest travel along.
    const lag = id === 'wiggle' ? (i % 4) * loop.step : i * loop.step
    c.animate(e, loop.frames, {
      duration: loop.period / c.speed,
      delay: c.off + (d0 + lag) / c.speed,
      iterations: Infinity,
      easing: loop.easing ?? 'linear',
      composite: 'add',
    })
  })
}

/** A soft glow that breathes: a static glow on a copy drawn by `::after`, its opacity animated. */
function runHalo(c: Ctx, ch: HTMLElement[], d0: number): void {
  const glow = c.v.colors.highlight
  for (const e of ch) {
    e.dataset.halo = e.textContent ?? ''
    e.classList.add('fa-halo')
    e.style.setProperty('--fa-halo', glow)
  }
  c.host.onEnd?.(() => {
    for (const e of ch) {
      e.classList.remove('fa-halo')
      delete e.dataset.halo
      e.style.removeProperty('--fa-halo')
    }
  })
  ch.forEach((e, i) => {
    c.animate(e, [{ opacity: 0.15 }, { opacity: 0.95 }, { opacity: 0.15 }], {
      duration: 2600 / c.speed,
      delay: c.off + (d0 + i * 120) / c.speed,
      iterations: Infinity,
      easing: 'ease-in-out',
      pseudoElement: '::after',
    } as KeyframeAnimationOptions)
  })
}
