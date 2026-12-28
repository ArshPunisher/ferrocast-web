// The expected bytes are ffmpeg 6.0's own, one pixel column or row at a time:
// xfade on two 16x10 grey gradients, format=gbrp, at progress 0.7 and 0.3.
import { describe, expect, it } from 'vitest'
import type { TransitionKind } from '@ferrocast/api'
import ref from './xfade.ref.json'
import { TRANSITIONS, xfade } from './xfade'

const { w, h } = ref
const a = (x: number, y: number) => ref.a[y * w + x]!
const b = (x: number, y: number) => ref.b[y * w + x]!

describe('transitions match ffmpeg 6.0 vf_xfade', () => {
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
})
