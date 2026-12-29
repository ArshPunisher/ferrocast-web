// The expected bytes are ffmpeg 6.0's own, one pixel column or row at a time:
// xfade on two 16x10 grey gradients, format=gbrp (yuvj444p for fade_grays), at progress 0.7 and 0.3.
import { describe, expect, it } from 'vitest'
import type { TransitionKind } from '@ferrocast/api'
import ref from './xfade.ref.json'
import { TRANSITIONS, fadeGraysRgb, xfade } from './xfade'

const { w, h } = ref
const a = (x: number, y: number) => ref.a[y * w + x]!
const b = (x: number, y: number) => ref.b[y * w + x]!

describe('transitions match ffmpeg 6.0 vf_xfade', () => {
  it('covers all 44 supported transitions in order', () => {
    expect(TRANSITIONS).toHaveLength(44)
    expect(Object.keys(ref.out)).toHaveLength(44)
  })

  it.each(TRANSITIONS)('%s', (kind: TransitionKind) => {
    const want = ref.out[kind as keyof typeof ref.out]
    ref.frames.forEach((n, f) => {
      const p = 1 - n / 10
      let worst = 0
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          worst = Math.max(worst, Math.abs(xfade(kind, p, x, y, w, h, a, b) - want[f]![y * w + x]!))
      expect(worst, `progress ${p}`).toBeLessThanOrEqual(1)
    })
  })

  it('fadeGraysRgb matches through-style luma desaturation matching FFmpeg fadegrays', () => {
    const red: [number, number, number] = [255, 0, 0]
    const blue: [number, number, number] = [0, 0, 255]
    // At p=0.8 A is fully desaturated (Y≈54) and B is 84% desaturated (Y≈18 -> mostly grey).
    const early = fadeGraysRgb(0.8, red, blue)
    expect(Math.max(...early) - Math.min(...early)).toBeLessThan(20)
    // At p=0.5 A contributes grey (Y≈54) while B is resaturating toward blue.
    const mid = fadeGraysRgb(0.5, red, blue)
    expect(mid[0]).toBe(mid[1])
    expect(mid[2]).toBeGreaterThan(mid[0])
    expect(fadeGraysRgb(1, red, blue)).toEqual(red)
    expect(fadeGraysRgb(0, red, blue)).toEqual(blue)
  })
})
