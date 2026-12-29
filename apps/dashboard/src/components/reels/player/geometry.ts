// Where pictures land, in canvas pixels. No DOM, no GPU.

import type { Crop, Rect } from '@ferrocast/api'

/** The part of a `vw` x `vh` source that fills `dst`: the crop, then trimmed evenly to its shape. */
export function paneSource(crop: Crop, dst: Rect, vw: number, vh: number): Rect {
  let x = crop.x * vw
  let y = crop.y * vh
  let w = crop.w * vw
  let h = crop.h * vh
  const want = dst.w / dst.h
  if (w / h > want) {
    const next = h * want
    x += (w - next) / 2
    w = next
  } else {
    const next = w / want
    y += (h - next) / 2
    h = next
  }
  return { x, y, w, h }
}

/** The window a zoom shows. As the export does it (scale, then crop): the point at `cx`, `cy`
 * stays where it is. */
export function zoomRect(scale: number, cx: number, cy: number, w: number, h: number): Rect {
  const s = Math.max(1, scale)
  const zw = w / s
  const zh = h / s
  return { x: (w - zw) * cx, y: (h - zh) * cy, w: zw, h: zh }
}

/** A sprite sheet's frame as fractions of the sheet. */
export function spriteRect(frame: number, frames: number, cols: number): Rect {
  const rows = Math.ceil(frames / cols)
  return { x: (frame % cols) / cols, y: Math.floor(frame / cols) / rows, w: 1 / cols, h: 1 / rows }
}

/** The corners (top left, top right, bottom left, bottom right) of a turned rectangle. */
export function quad(
  cx: number,
  cy: number,
  w: number,
  h: number,
  degrees: number,
): [number, number][] {
  const a = (degrees * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [-w / 2, h / 2],
    [w / 2, h / 2],
  ].map(([x, y]) => [cx + x! * cos - y! * sin, cy + x! * sin + y! * cos])
}
