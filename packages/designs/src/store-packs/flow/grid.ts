// The layout maps in design/overlay-art/PACKS-15.md are 32x9 character grids (16:9). A cell is
// 60x120 px on the 1920x1080 canvas. The vertical maps are 18x16 grids with the same cell on the
// 1080x1920 canvas. Each map is a few rectangles `"<letter> x0 y0 x1 y1"` (cells, inclusive),
// joined by `;`. Later rectangles are drawn over earlier ones.
//
//   E emblem / mascot art   T title   t subtitle   C webcam   H chat   S socials
//   G game area (kept clear)   A alert banner   R timer   B filled band   F frame outline

import type { Box } from '../../kit'

export const GRID_W = 32
export const GRID_H = 9
export const CELL_W = 1920 / GRID_W
export const CELL_H = 1080 / GRID_H

/** A grid's size in cells and the canvas it covers (cells are 60x120 px in both). */
export interface GridDims {
  readonly cols: number
  readonly rows: number
  readonly w: number
  readonly h: number
}
export const LANDSCAPE_DIMS: GridDims = { cols: GRID_W, rows: GRID_H, w: 1920, h: 1080 }
export const PORTRAIT_DIMS: GridDims = { cols: 18, rows: 16, w: 1080, h: 1920 }

export type GridKey = 'E' | 'T' | 't' | 'C' | 'H' | 'S' | 'G' | 'A' | 'R' | 'B' | 'F'
const KEYS: readonly string[] = ['E', 'T', 't', 'C', 'H', 'S', 'G', 'A', 'R', 'B', 'F']

/** A parsed map: every rectangle of a letter, in drawing order. */
export type Grid = Readonly<Record<GridKey, readonly Box[]>>

export function parseGrid(map: string, dims: GridDims = LANDSCAPE_DIMS): Grid {
  const cw = dims.w / dims.cols
  const ch = dims.h / dims.rows
  const out: Record<string, Box[]> = Object.fromEntries(KEYS.map((k) => [k, []]))
  for (const part of map.split(';')) {
    const bits = part.trim().split(/\s+/)
    if (bits.length === 1 && bits[0] === '') continue
    const [k, ...nums] = bits
    const n = nums.map(Number)
    if (!k || !KEYS.includes(k) || nums.length !== 4 || n.some((v) => !Number.isInteger(v))) {
      throw new Error(`layout map: bad rectangle "${part.trim()}"`)
    }
    const [x0, y0, x1, y1] = n as [number, number, number, number]
    if (x0 < 0 || y0 < 0 || x1 >= dims.cols || y1 >= dims.rows || x1 < x0 || y1 < y0) {
      throw new Error(`layout map: "${part.trim()}" is outside the ${dims.cols}x${dims.rows} grid`)
    }
    out[k]!.push([x0 * cw, y0 * ch, (x1 - x0 + 1) * cw, (y1 - y0 + 1) * ch])
  }
  return out as unknown as Grid
}

/** The last (top-most) rectangle of a letter. */
export const last = (g: Grid, k: GridKey): Box | undefined => g[k][g[k].length - 1]

export const area = (b: Box): number => b[2] * b[3]

/** The part of the canvas beside `hole` with the most room: where art may go without covering it. */
export function biggestSide(hole: Box, pad = 24, canvas = { w: 1920, h: 1080 }): Box {
  const [x, y, w, h] = hole
  const sides: Box[] = [
    [0, 0, Math.max(0, x - pad), canvas.h],
    [x + w + pad, 0, Math.max(0, canvas.w - x - w - pad), canvas.h],
    [0, 0, canvas.w, Math.max(0, y - pad)],
    [0, y + h + pad, canvas.w, Math.max(0, canvas.h - y - h - pad)],
  ]
  return sides.reduce((best, s) => (area(s) > area(best) ? s : best))
}

/** `b` without the part that lies over `hole` (up to four rectangles): nothing opaque over a camera. */
export function subtract(b: Box, hole: Box): Box[] {
  const [bx, by, bw, bh] = b
  const [hx, hy, hw, hh] = hole
  const ix0 = Math.max(bx, hx)
  const iy0 = Math.max(by, hy)
  const ix1 = Math.min(bx + bw, hx + hw)
  const iy1 = Math.min(by + bh, hy + hh)
  if (ix0 >= ix1 || iy0 >= iy1) return [b]
  const out: Box[] = [
    [bx, by, bw, iy0 - by],
    [bx, iy1, bw, by + bh - iy1],
    [bx, iy0, ix0 - bx, iy1 - iy0],
    [ix1, iy0, bx + bw - ix1, iy1 - iy0],
  ]
  return out.filter((r) => r[2] > 0.5 && r[3] > 0.5)
}
