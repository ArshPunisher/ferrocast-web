// A segment's colour as one 33-point LUT (REELS.md D5): `.cube` files and the four sliders.
// The maths is the engine's (crates/engine/src/reels/lut.rs).

import type { Colour } from '@ferrocast/api'

export const LUT_SIZE = 33

export interface Cube {
  size: number
  /** What the first and last points stand for, usually 0 and 1. */
  lo: number[]
  hi: number[]
  /** RGB triples, red changing fastest (the `.cube` order, and a 3D texture's). */
  data: Float32Array
}

export function parseCube(text: string): Cube {
  let size = 0
  let lo = [0, 0, 0]
  let hi = [1, 1, 1]
  let data: Float32Array | null = null
  let n = 0
  const three = (parts: string[]) => {
    const v = parts.map(Number)
    if (v.length !== 3 || !v.every(Number.isFinite)) throw new Error('bad LUT data')
    return v
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    if (!line || line.startsWith('TITLE')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'LUT_3D_SIZE') {
      size = Number(parts[1])
      if (!Number.isInteger(size) || size < 2 || size > 65) throw new Error('bad LUT size')
      data = new Float32Array(size ** 3 * 3)
    } else if (parts[0] === 'DOMAIN_MIN') lo = three(parts.slice(1))
    else if (parts[0] === 'DOMAIN_MAX') hi = three(parts.slice(1))
    else if (parts[0] === 'LUT_1D_SIZE') throw new Error('not a 3D LUT')
    else if (/^[-+.\d]/.test(line)) {
      const v = three(parts)
      if (!data || n + 3 > data.length) throw new Error('bad LUT data')
      data.set(v, n)
      n += 3
    }
  }
  if (!data || n !== data.length) throw new Error('the LUT is cut short')
  if (lo.some((v, c) => v >= hi[c]!)) throw new Error('bad LUT range')
  return { size, lo, hi, data }
}

/** The look's colour for `r, g, b`. Pass `out` when there are many, so none is made for each. */
export function sampleCube(
  { size, lo, hi, data }: Cube,
  r: number,
  g: number,
  b: number,
  out: number[] | Float64Array = [0, 0, 0],
) {
  const place = (v: number, c: number) =>
    Math.min(1, Math.max(0, (v - lo[c]!) / (hi[c]! - lo[c]!))) * (size - 1)
  const rf = place(r, 0)
  const gf = place(g, 1)
  const bf = place(b, 2)
  const ri = Math.min(size - 2, Math.floor(rf))
  const gi = Math.min(size - 2, Math.floor(gf))
  const bi = Math.min(size - 2, Math.floor(bf))
  out.fill(0)
  for (let k = 0; k < 8; k++) {
    const dr = k & 1
    const dg = (k >> 1) & 1
    const db = (k >> 2) & 1
    const weight =
      (dr ? rf - ri : 1 - rf + ri) * (dg ? gf - gi : 1 - gf + gi) * (db ? bf - bi : 1 - bf + bi)
    const o = (ri + dr + (gi + dg) * size + (bi + db) * size * size) * 3
    for (let c = 0; c < 3; c++) out[c]! += weight * data[o + c]!
  }
  return out
}

export const isNeutral = (c: Colour) =>
  (!c.look || c.amount === 0) && !c.brightness && !c.contrast && !c.saturation && !c.warmth

/** The same sums, in the same order, as the engine's `lut.rs`: look (mixed in by `amount`),
 * brightness, contrast, warmth, saturation (BT.709 luma), clamp. */
export function bakeLut(colour: Colour, look: Cube | null): Float32Array {
  const N = LUT_SIZE
  const out = new Float32Array(N ** 3 * 3)
  const mix = colour.amount / 100
  const lift = (colour.brightness / 100) * 0.25
  const k = 1 + colour.contrast / 100
  const w = colour.warmth / 100
  const s = 1 + colour.saturation / 100
  const sample = new Float64Array(3)
  let o = 0
  for (let bi = 0; bi < N; bi++)
    for (let gi = 0; gi < N; gi++)
      for (let ri = 0; ri < N; ri++) {
        let r = ri / (N - 1)
        let g = gi / (N - 1)
        let b = bi / (N - 1)
        if (look && mix) {
          sampleCube(look, r, g, b, sample)
          r += (sample[0]! - r) * mix
          g += (sample[1]! - g) * mix
          b += (sample[2]! - b) * mix
        }
        r = ((r + lift - 0.5) * k + 0.5) * (1 + 0.2 * w)
        g = ((g + lift - 0.5) * k + 0.5) * (1 + 0.02 * w)
        b = ((b + lift - 0.5) * k + 0.5) * (1 - 0.2 * w)
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
        out[o++] = Math.min(1, Math.max(0, luma + (r - luma) * s))
        out[o++] = Math.min(1, Math.max(0, luma + (g - luma) * s))
        out[o++] = Math.min(1, Math.max(0, luma + (b - luma) * s))
      }
  return out
}
