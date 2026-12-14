// The designer's motion option tiles (entrance, text, exit...) are drawn with Sparky, the
// Ferrocast bot, not a generic card with a coloured square (owner, 6 Dec, item 26).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILTINS } from '@ferrocast/designs'
import type { AlertDesign } from '@ferrocast/api'
import { MAX_LIVE_SWATCHES, mountMotionSwatch, swatchTurns } from '../src/design/motion-swatch'

const looks = () => {
  const d = BUILTINS.find((x) => x.id === 'builtin.sparky-cheers') as AlertDesign
  return d.content.events.tip!.variations[0]!.look
}

let box: HTMLElement | null = null
const realAnimate = Element.prototype.animate
beforeEach(() => {
  vi.useFakeTimers()
  // happy-dom's animations cannot be cancelled; the swatches' own rounds need to.
  ;(Element.prototype as unknown as { animate: unknown }).animate = function () {
    return {
      cancel() {},
      pause() {},
      play() {},
      finish() {},
      commitStyles() {},
      effect: { getComputedTiming: () => ({ endTime: 0 }), getTiming: () => ({}) },
    } as unknown as Animation
  }
})
afterEach(() => {
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
  vi.useRealTimers()
  box?.remove()
  box = null
})

function mount(kind: Parameters<typeof mountMotionSwatch>[1], id: string, look = looks()) {
  box = document.body.appendChild(document.createElement('div'))
  const sw = mountMotionSwatch(box, kind, id, look)
  const root = (box.querySelector('.fc-swatch') as HTMLElement).shadowRoot!
  return { sw, root }
}

describe('motion swatches', () => {
  it.each([
    ['in', 'slam'],
    ['text', 'bounce'],
    ['out', 'fade'],
    ['idle', 'breathe'],
  ] as const)('the %s tile shows Sparky and no generic square', (kind, id) => {
    const { sw, root } = mount(kind, id)
    const bot = root.querySelector('.fa-graphic') as HTMLElement
    expect(bot, 'Sparky is on the card').toBeTruthy()
    expect(bot.dataset.g).toBe('sparky-peeks')
    expect(root.querySelector('.e'), 'no coloured square').toBeNull()
    sw.destroy()
  })

  it('an entrance tile for a look saved with a plain entrance (fade, pop) plays instead of throwing', () => {
    // The designer lists the look's current entrance even when it is a 1.0 one with no 4.1 timing.
    const { sw } = mount('in', 'fade')
    expect(() => {
      sw.start()
      vi.advanceTimersByTime(5000)
    }).not.toThrow()
    sw.destroy()
  })

  it('Sparky is awake while the tile plays and still while it rests', () => {
    const { sw, root } = mount('in', 'slam')
    const bot = root.querySelector('.fa-graphic')
    // Not started (or waiting for its turn): the finished card, Sparky still.
    expect(bot?.classList.contains('on')).toBe(false)
    sw.start()
    vi.advanceTimersByTime(500)
    expect(bot?.classList.contains('on')).toBe(true)
    sw.stop()
    expect(bot?.classList.contains('on')).toBe(false)
    sw.destroy()
  })

  it('tiles take turns: no more than the limit play at once, and a stopped tile gives its turn on', () => {
    const tiles = Array.from({ length: MAX_LIVE_SWATCHES + 3 }, () => mount('in', 'slam'))
    const boxes = tiles.map((t) => t.root)
    for (const t of tiles) t.sw.start()
    vi.advanceTimersByTime(500)
    expect(swatchTurns()).toEqual({ playing: MAX_LIVE_SWATCHES, waiting: 3 })
    const awake = () => boxes.filter((r) => r.querySelector('.fa-graphic.on')).length
    expect(awake()).toBe(MAX_LIVE_SWATCHES)
    // One scrolls out of view: its turn goes to the next in line.
    tiles[0]!.sw.stop()
    expect(swatchTurns()).toEqual({ playing: MAX_LIVE_SWATCHES, waiting: 2 })
    expect(awake()).toBe(MAX_LIVE_SWATCHES)
    // They all go (a tile that is destroyed while it waits leaves the queue too).
    for (const t of tiles) t.sw.destroy()
    expect(swatchTurns()).toEqual({ playing: 0, waiting: 0 })
  })

  it('with few tiles on screen every one plays all the time (nothing waits)', () => {
    const a = mount('in', 'slam')
    const b = mount('text', 'bounce')
    a.sw.start()
    b.sw.start()
    vi.advanceTimersByTime(6000)
    expect(swatchTurns().waiting).toBe(0)
    expect(swatchTurns().playing).toBe(2)
    a.sw.destroy()
    b.sw.destroy()
  })

  it('the card has no coloured plate of the look behind the bot', () => {
    const { sw, root } = mount('in', 'slam')
    const card = root.querySelector('.c') as HTMLElement
    expect(card.classList.contains('bot')).toBe(true)
    sw.destroy()
  })

  it('carries the bot’s own styles in the tile, so it is drawn even though the page has none', () => {
    const { sw, root } = mount('in', 'slam')
    const css = [...root.querySelectorAll('style')].map((s) => s.textContent).join('\n')
    expect(css).toContain('.fa-graphic')
    sw.destroy()
  })

  it('a look from a design with a picture instead of a character is drawn with Sparky too', () => {
    const plain = structuredClone(looks())
    plain.media = { ...plain.media, kind: 'emblem', graphic: null }
    const { sw, root } = mount('in', 'slam', plain)
    expect(root.querySelector('.fa-graphic')).toBeTruthy()
    sw.destroy()
  })

  it('Finding 7: high-priority active swatches get a turn immediately ahead of normal background tiles and preempt when full', () => {
    const bg = Array.from({ length: MAX_LIVE_SWATCHES + 2 }, () => mount('idle', 'breathe'))
    for (const t of bg) t.sw.start()
    vi.advanceTimersByTime(500)
    expect(swatchTurns()).toEqual({ playing: MAX_LIVE_SWATCHES, waiting: 2 })

    const activeBox = document.body.appendChild(document.createElement('div'))
    const activeSw = mountMotionSwatch(activeBox, 'in', 'slam', looks(), { priority: 'high' })
    const activeRoot = (activeBox.querySelector('.fc-swatch') as HTMLElement).shadowRoot!
    activeSw.start()

    // Starts immediately without waiting for the 400ms jitter or a 3.4s idle loop, keeping total playing at MAX_LIVE_SWATCHES.
    expect(activeRoot.querySelector('.fa-graphic.on')).toBeTruthy()
    expect(bg.filter((t) => t.root.querySelector('.fa-graphic.on')).length).toBe(
      MAX_LIVE_SWATCHES - 1,
    )
    expect(swatchTurns().playing).toBe(MAX_LIVE_SWATCHES)

    activeSw.stop()
    expect(activeRoot.querySelector('.fa-graphic.on')).toBeNull()
    expect(swatchTurns().playing).toBe(MAX_LIVE_SWATCHES)

    activeSw.destroy()
    activeBox.remove()
    for (const t of bg) t.sw.destroy()
    expect(swatchTurns()).toEqual({ playing: 0, waiting: 0 })
  })
})
