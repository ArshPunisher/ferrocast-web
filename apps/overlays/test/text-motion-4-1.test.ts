// 4.1 text motion in the overlay: each quick entrance and each loop the letters play while the
// headline shows. Animations are recorded instead of run (happy-dom has none), so these check
// what would play: the property touched, the start, the repeat, the speed and the clean-up.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MOTION, QUICK_TOTAL_MS } from '@ferrocast/api/motion'
import {
  baseLook,
  newAlertDesign,
  previewAlert,
  TEXT_LOOPS,
  type Design,
  type Motion,
  type TextAnim,
  type TextLoop,
} from '@ferrocast/api'
import { Clock, Ctx, runText, type MotionHost, type MotionView } from '../src/design/motion-engine'
import { LOOP_GAP_MS, LOOPS, runTextLoop, isTextLoop } from '../src/design/text-motion'
import { buildDesignAlert } from '../src/design/alert'
import { mountMotionSwatch } from '../src/design/motion-swatch'

interface Call {
  el: Element
  kf: Keyframe[]
  opts: KeyframeAnimationOptions
}
let calls: Call[]
const realAnimate = Element.prototype.animate

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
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
})
afterEach(() => {
  vi.useRealTimers()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

/** A headline of letters: `.w` words holding `.ch` letters, as the alert builds it. */
function headline(text = 'Go live now'): HTMLElement[] {
  const title = document.createElement('div')
  for (const [i, word] of text.split(' ').entries()) {
    if (i) title.append(' ')
    const w = document.createElement('span')
    w.className = 'w'
    for (const c of word) {
      const ch = document.createElement('span')
      ch.className = 'ch'
      ch.textContent = c
      w.append(ch)
    }
    title.append(w)
  }
  document.body.append(title)
  return Array.from(title.querySelectorAll<HTMLElement>('.ch'))
}

function ctxFor(chars: HTMLElement[], m: Partial<Motion> = {}) {
  const ends: (() => void)[] = []
  const node = document.createElement('div')
  const view = {
    W: 800,
    H: 450,
    stage: node,
    punch: node,
    shk: node,
    wrap: node,
    card: node,
    chars: () => chars,
    sheen: null,
    flash: node,
    vig: node,
    fx: null,
    colors: { accent: '#33d4ff', highlight: '#ffa424', text: '#eef0f4' },
    mini: true,
    clone: () => node,
  } as unknown as MotionView
  const host: MotionHost = {
    clock: new Clock(),
    track: (a) => a,
    sound: false,
    ownSound: false,
    volume: 0,
    onEnd: (fn) => void ends.push(fn),
  }
  return { ctx: new Ctx(view, { ...DEFAULT_MOTION, ...m }, host, 1), ends }
}

const props = (kf: Keyframe[]) =>
  new Set(kf.flatMap((f) => Object.keys(f)).filter((k) => k !== 'offset' && k !== 'easing'))

describe('quick entrances', () => {
  const cases: [TextAnim, RegExp][] = [
    ['fade_up', /translateY/],
    ['zoom_in', /scale\(2/],
    ['flip_in', /rotateX\(-90deg\)/],
    ['slide_in', /translateX/],
    ['word_rise', /translateY/],
  ]
  for (const [id, from] of cases) {
    it(`${id}: every letter goes from hidden to plain, on transform and opacity only`, () => {
      const chars = headline()
      const { ctx } = ctxFor(chars)
      const len = runText(id, ctx, 0)
      expect(len).toBeGreaterThan(0)
      const mine = calls.filter((c) => chars.includes(c.el as HTMLElement))
      expect(new Set(mine.map((c) => c.el)).size).toBe(chars.length)
      for (const c of mine) {
        expect([...props(c.kf)].sort()).toEqual(['opacity', 'transform'])
        expect(c.kf[0]).toMatchObject({ opacity: 0 })
        expect(String(c.kf[0]!.transform)).toMatch(from)
        expect(c.kf[c.kf.length - 1]).toMatchObject({ opacity: 1, transform: 'none' })
        // It holds the first frame before its turn (so a letter isn't seen early) and the last after.
        expect(c.opts.fill).toBe('both')
        expect(c.opts.iterations).toBe(1)
      }
    })

    it(`${id}: the last letter has landed within a second at the slowest speed and a long headline`, () => {
      const long = headline('Thank you so much for the amazing gift friend'.repeat(2))
      const { ctx } = ctxFor(long, { speed: 60 })
      calls = []
      runText(id, ctx, 0)
      for (const c of calls) {
        const end = Number(c.opts.delay) + Number(c.opts.duration)
        expect(end, `${id} letter ends at ${end} ms`).toBeLessThanOrEqual(QUICK_TOTAL_MS + 1)
      }
    })
  }

  it('letters start one after another, left to right', () => {
    const chars = headline()
    runText('fade_up', ctxFor(chars).ctx, 0)
    const delays = calls.map((c) => Number(c.opts.delay))
    expect(delays).toEqual([...delays].sort((a, b) => a - b))
    expect(new Set(delays).size).toBeGreaterThan(1)
  })

  it('words rise together letter-wise and follow each other word by word', () => {
    const chars = headline('Go live now')
    runText('word_rise', ctxFor(chars).ctx, 0)
    const byWord = new Map<Element, Set<number>>()
    for (const c of calls) {
      const w = (c.el as HTMLElement).parentElement!
      byWord.set(w, (byWord.get(w) ?? new Set()).add(Number(c.opts.delay)))
    }
    expect(byWord.size).toBe(3)
    for (const delays of byWord.values()) expect(delays.size).toBe(1)
    const starts = [...byWord.values()].map((s) => [...s][0]!)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(new Set(starts).size).toBe(3)
  })

  it('leaves the words as typed', () => {
    const chars = headline('Go live now')
    runText('zoom_in', ctxFor(chars).ctx, 0)
    expect(chars.map((c) => c.textContent).join('')).toBe('Golivenow')
  })
})

/** Starts a loop whose entrance ends at design ms `d0` and lets its start time come. */
function playLoop(id: TextLoop, ctx: Ctx, d0: number) {
  runTextLoop(id, ctx, d0)
  vi.advanceTimersByTime(d0 / ctx.speed + LOOP_GAP_MS + 1)
}

describe('letter loops', () => {
  const ids = TEXT_LOOPS.filter((l): l is Exclude<TextLoop, 'none'> => l !== 'none')

  it('has a loop for every id the model offers', () => {
    for (const id of TEXT_LOOPS) expect(isTextLoop(id)).toBe(true)
    expect(isTextLoop('shine')).toBe(false)
    // Names every plain object has are not loops.
    for (const v of ['toString', 'constructor', 'hasOwnProperty', '__proto__'])
      expect(isTextLoop(v)).toBe(false)
    expect(isTextLoop(undefined)).toBe(false)
    for (const id of ids.filter((x) => x !== 'halo'))
      expect(LOOPS[id as keyof typeof LOOPS]).toBeTruthy()
  })

  for (const id of ids.filter((x) => x !== 'halo')) {
    it(`${id}: runs for ever on every letter, from rest, on transform only`, () => {
      const chars = headline()
      const { ctx } = ctxFor(chars)
      runTextLoop(id, ctx, 500)
      // Created when the entrance is over, not queued beside it (see runTextLoop).
      expect(calls).toHaveLength(0)
      vi.advanceTimersByTime(500 + LOOP_GAP_MS + 1)
      const mine = calls.filter((c) => chars.includes(c.el as HTMLElement))
      expect(new Set(mine.map((c) => c.el)).size).toBe(chars.length)
      for (const c of mine) {
        expect(c.opts.iterations).toBe(Infinity)
        // Replace, never add: Chromium keeps only replace-composite animations on the
        // compositor, so an `add` loop would run every letter on the main thread.
        expect(c.opts.composite ?? 'replace').toBe('replace')
        // No fill, so nothing shows before the loop's own turn.
        expect(c.opts.fill ?? 'none').toBe('none')
        // Only transform: opacity is never touched, so the words stay readable.
        expect([...props(c.kf)]).toEqual(['transform'])
        expect(c.kf[0]!.transform).toBe('none')
        expect(c.kf[c.kf.length - 1]!.transform).toBe('none')
        const offsets = c.kf.map((f) => f.offset as number)
        expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
        expect(offsets[0]).toBe(0)
        expect(offsets[offsets.length - 1]).toBe(1)
      }
    })
  }

  it('wave and the others travel along the word: each letter starts a step later', () => {
    const chars = headline()
    playLoop('wave', ctxFor(chars).ctx, 0)
    const delays = calls.map((c) => Number(c.opts.delay))
    expect(delays).toEqual([...delays].sort((a, b) => a - b))
    expect(new Set(delays).size).toBe(chars.length)
  })

  it('wiggle works in small groups, so neighbours differ but the delay stays short', () => {
    const chars = headline()
    playLoop('wiggle', ctxFor(chars).ctx, 0)
    expect(Math.max(...calls.map((c) => Number(c.opts.delay)))).toBeLessThan(200)
  })

  it('the look speed shortens or lengthens a cycle', () => {
    const slow = headline('A')
    playLoop('pulse', ctxFor(slow, { speed: 60 }).ctx, 0)
    const fast = headline('A')
    playLoop('pulse', ctxFor(fast, { speed: 160 }).ctx, 0)
    const dur = (el: HTMLElement) => Number(calls.find((c) => c.el === el)!.opts.duration)
    expect(dur(slow[0]!)).toBeGreaterThan(dur(fast[0]!))
  })

  it('swing hangs from the top edge without touching transform-origin', () => {
    const chars = headline('Hi')
    const { ctx } = ctxFor(chars)
    chars[0]!.style.transformOrigin = '0% 70%'
    playLoop('swing', ctx, 0)
    // The letter keeps whatever origin the entrance gave it.
    expect(chars[0]!.style.transformOrigin).toBe('0% 70%')
    const kf = calls[0]!.kf as Keyframe[]
    expect(kf.some((f) => String(f.transform).startsWith('translateY(-0.5em) rotate('))).toBe(true)
  })

  it('"none" and an empty headline start nothing', () => {
    playLoop('none', ctxFor(headline()).ctx, 0)
    playLoop('wave', ctxFor([]).ctx, 0)
    expect(calls).toHaveLength(0)
  })
})

describe('halo', () => {
  it('breathes a glow drawn on ::after, never touching the letters or their text', () => {
    const chars = headline('Hi')
    const { ctx, ends } = ctxFor(chars)
    runTextLoop('halo', ctx, 0)
    expect(calls).toHaveLength(2)
    for (const c of calls) {
      expect(c.opts.pseudoElement).toBe('::after')
      expect(c.opts.iterations).toBe(Infinity)
      expect([...props(c.kf)]).toEqual(['opacity'])
    }
    expect(chars.map((c) => c.dataset.halo)).toEqual(['H', 'i'])
    expect(chars.every((c) => c.classList.contains('fa-halo'))).toBe(true)
    expect(chars.map((c) => c.textContent)).toEqual(['H', 'i'])
    expect(chars[0]!.style.getPropertyValue('--fa-halo')).toBe('#ffa424')
    for (const fn of ends) fn()
    expect(chars.some((c) => c.classList.contains('fa-halo') || 'halo' in c.dataset)).toBe(false)
    expect(chars[0]!.style.getPropertyValue('--fa-halo')).toBe('')
  })

  it('the glow is a static shadow in the stylesheet, not an animated one', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
    const block = css.slice(css.indexOf('.ch.fa-halo::after'))
    expect(block).toMatch(/text-shadow:/)
    expect(block.slice(0, block.indexOf('}'))).not.toMatch(/animation|transition/)
  })
})

describe('the designer swatch', () => {
  it('word_rise lifts each word of a two-word name on its own', () => {
    const d = newAlertDesign('Swatch', baseLook({}))
    if (d.kind !== 'alert') throw new Error('not an alert')
    const look = d.content.events.tip!.variations[0]!.look
    const box = document.createElement('div')
    document.body.append(box)
    const sw = mountMotionSwatch(box, 'text', 'word_rise', look, { name: 'Ada Lovelace' })
    sw.start()
    vi.advanceTimersByTime(500)
    const letters = Array.from(
      box.firstElementChild!.shadowRoot!.querySelectorAll<HTMLElement>('.n .ch'),
    )
    expect(letters.map((l) => l.textContent).join('')).toBe('AdaLovelace')
    const delayOf = (el: HTMLElement) => Number(calls.find((c) => c.el === el)!.opts.delay)
    // Letters of one word share a start; the second word starts later.
    expect(delayOf(letters[0]!)).toBe(delayOf(letters[2]!))
    expect(delayOf(letters[3]!)).toBeGreaterThan(delayOf(letters[0]!))
    sw.destroy()
  })
})

describe('in an alert', () => {
  function alertWith(text_loop: TextLoop | undefined, text: TextAnim = 'none') {
    const d: Design = newAlertDesign('Letters', baseLook({}))
    if (d.kind !== 'alert') throw new Error('not an alert')
    for (const v of d.content.events.tip?.variations ?? []) {
      v.look.anim.text = text
      if (text_loop) v.look.anim.text_loop = text_loop
      else delete v.look.anim.text_loop
    }
    return previewAlert(d, 'tip')!
  }
  const infinite = () => calls.filter((c) => c.opts.iterations === Infinity)

  it('starts the loop once the entrance has finished, on the headline letters', () => {
    const a = buildDesignAlert(alertWith('jello', 'fade_up'), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    const letters = Array.from(a.host.shadowRoot!.querySelectorAll('.fa-title .ch'))
    const entrance = calls.filter((c) => letters.includes(c.el))
    expect(entrance.length).toBeGreaterThan(0)
    const lastEnd = Math.max(...entrance.map((c) => Number(c.opts.delay) + Number(c.opts.duration)))
    // Not queued beside the entrance: nothing loops while the last letter is still landing...
    vi.advanceTimersByTime(lastEnd - 50)
    expect(infinite()).toHaveLength(0)
    // ...and every letter loops once it has landed (replace composite, no fill).
    vi.advanceTimersByTime(50 + LOOP_GAP_MS + 5)
    const loops = infinite()
    expect(loops.map((c) => c.el)).toEqual(letters)
    expect(loops.every((c) => (c.opts.composite ?? 'replace') === 'replace')).toBe(true)
    a.destroy()
  })

  it('a loop still queued when the alert is torn down never starts', () => {
    const a = buildDesignAlert(alertWith('wave', 'fade_up'), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    a.destroy()
    vi.advanceTimersByTime(10_000)
    expect(infinite()).toHaveLength(0)
  })

  it('plays no loop at all with reduced motion', () => {
    const a = buildDesignAlert(alertWith('jello', 'fade_up'), { lowMotion: true })
    document.body.append(a.host)
    a.start()
    expect(infinite()).toHaveLength(0)
    a.destroy()
  })

  it('plays no loop when the look has none, and a halo leaves no class behind in reduced motion', () => {
    const a = buildDesignAlert(alertWith(undefined, 'cascade'), { lowMotion: false })
    document.body.append(a.host)
    a.start()
    expect(infinite()).toHaveLength(0)
    a.destroy()
    const b = buildDesignAlert(alertWith('halo'), { lowMotion: true })
    document.body.append(b.host)
    b.start()
    expect(b.host.shadowRoot!.querySelector('.fa-halo')).toBeNull()
    b.destroy()
  })

  it('every loop id starts in an alert without error', () => {
    for (const id of TEXT_LOOPS.filter((l) => l !== 'none')) {
      calls = []
      const a = buildDesignAlert(alertWith(id), { lowMotion: false })
      document.body.append(a.host)
      a.start()
      vi.advanceTimersByTime(4000)
      expect(infinite().length, id).toBeGreaterThan(0)
      a.destroy()
    }
  })
})
