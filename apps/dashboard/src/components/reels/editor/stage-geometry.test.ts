// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FontRef, ReelsApi, TextItem } from '@ferrocast/api'
import { readFileSync } from 'node:fs'
import { drawnFonts, Fonts } from '../player/fonts'
import { measureTextItemBox } from './stage-geometry'

const ANTON: FontRef = { kind: 'builtin', ref: 'Anton' }

const item = (over: Partial<TextItem> = {}): TextItem => ({
  id: 't1',
  lane: 0,
  at: 0,
  dur: 1000,
  text: 'WAIT FOR IT',
  align: 'center',
  place: { x: 540, y: 500, scale: 1, rotation: 0 },
  enter: 'none',
  enter_dur: 0,
  exit: 'none',
  exit_dur: 0,
  style: {
    font: ANTON,
    size: 300,
    colour: '#ffffff',
    outline: 10,
    outline_colour: '#000000',
    shadow: 0,
    shadow_colour: '#000000',
    plate: null,
    spacing: 0,
    upper: false,
  },
  ...over,
})

describe('the box around a text', () => {
  let fonts: Fonts
  beforeEach(async () => {
    // Every letter half its font size wide, so a width says which size was measured.
    const ctx = {
      font: '',
      measureText: (t: string) => ({ width: t.length * parseFloat(ctx.font) * 0.5 }),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    const bytes = readFileSync('src/components/reels/player/fonts/Anton.ttf')
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(bytes)))
    vi.stubGlobal(
      'FontFace',
      class {
        load = async () => this
      },
    )
    Object.defineProperty(document, 'fonts', {
      value: { add: vi.fn(), delete: vi.fn() },
      configurable: true,
    })
    fonts = new Fonts(() => ({}) as ReelsApi, vi.fn(), vi.fn())
    fonts.get(ANTON)
    await vi.waitFor(() => expect(drawnFonts.get(ANTON)).toBeDefined())
  })
  afterEach(() => {
    fonts.dispose()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('is as wide as the letters that are drawn, plus their edge', () => {
    // Anton's letters are 0.577 of the line height it is given.
    const letters = 11 * 300 * 0.577 * 0.5
    const box = measureTextItemBox(item())
    expect(box.w).toBeGreaterThan(letters + 20)
    expect(box.w).toBeLessThan(letters + 40)
    expect(box.cx).toBe(540)
    const half = measureTextItemBox(item({ place: { x: 540, y: 500, scale: 0.5, rotation: 0 } }))
    expect(half.w).toBeLessThan(letters / 2 + 40)
  })

  it('starts at the letters for left and right aligned text', () => {
    const left = measureTextItemBox(item({ align: 'left' }))
    expect(left.x).toBe(540 - 16)
    const right = measureTextItemBox(item({ align: 'right' }))
    expect(right.x + right.w).toBe(540 + 16)
  })

  it('forgets a font when the player that drew it is gone', () => {
    const before = drawnFonts.version()
    fonts.dispose()
    expect(drawnFonts.get(ANTON)).toBeUndefined()
    expect(drawnFonts.version()).toBeGreaterThan(before)
  })
})
