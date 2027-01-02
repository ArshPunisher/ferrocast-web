import type { Widget } from './types'

/** The canvas an overlay may have (the engine's `Overlay::validate`): 320×180 to 7680×4320. */
export const OVERLAY_MIN_W = 320
export const OVERLAY_MAX_W = 7680
export const OVERLAY_MIN_H = 180
export const OVERLAY_MAX_H = 4320

/** What the engine and the dialog say about a size out of range. */
export const OVERLAY_SIZE_MESSAGE = 'The canvas must be between 320×180 and 7680×4320.'

/** `null` when `width`×`height` is a canvas the engine accepts, else the words to show. */
export function checkOverlaySize(width: unknown, height: unknown): string | null {
  const ok = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
  return ok(width, OVERLAY_MIN_W, OVERLAY_MAX_W) && ok(height, OVERLAY_MIN_H, OVERLAY_MAX_H)
    ? null
    : OVERLAY_SIZE_MESSAGE
}

/** The sizes the New overlay dialog offers first (the design's cards). */
export const OVERLAY_SIZES = [
  { key: '1080p', label: '1080p', width: 1920, height: 1080 },
  { key: '1440p', label: '1440p', width: 2560, height: 1440 },
  { key: '720p', label: '720p', width: 1280, height: 720 },
  { key: 'vertical', label: 'Vertical', width: 1080, height: 1920 },
] as const

/**
 * Moves and resizes widgets from a `from` canvas to a `to` canvas (the engine's
 * `scale_widgets`, same rounding). The box scales on each axis in proportion; both edges are
 * rounded so neighbours that touched still touch; a widget keeps at least 1 px and stays inside
 * the canvas. An image, video, webcam or brand layer keeps its own proportions (fitted inside
 * its scaled box and centred in it; a layer that covers the whole canvas is a background and
 * still fills it; a rotated one is fitted by its rotated outline). Text sizes scale by the smaller of the two axis factors, inside the range
 * each allows. Everything else in `config` stays.
 */
export function scaleWidgets(
  widgets: Widget[],
  from: { width: number; height: number },
  to: { width: number; height: number },
): Widget[] {
  if (
    from.width <= 0 ||
    from.height <= 0 ||
    to.width <= 0 ||
    to.height <= 0 ||
    (from.width === to.width && from.height === to.height)
  )
    return widgets.map((w) => structuredClone(w))
  const axis = (start: number, len: number, f: number, t: number): [number, number] => {
    const edge = (v: number) => Math.floor((v * t + Math.floor(f / 2)) / f)
    const a = Math.min(Math.max(edge(start), 0), t - 1)
    const b = Math.min(Math.max(edge(start + len), a + 1), t)
    return [a, b - a]
  }
  const factor = Math.min(to.width / from.width, to.height / from.height)
  return widgets.map((w) => {
    let [x, nw] = axis(w.x, w.w, from.width, to.width)
    let [y, nh] = axis(w.y, w.h, from.height, to.height)
    if (keepsItsShape(w, from) && w.w > 0 && w.h > 0) {
      const turned = fitTurned(w, [x, y, nw, nh], to)
      if (turned) [x, y, nw, nh] = turned
      else {
        // The largest box of the original proportions that fits the scaled one.
        let fw: number
        let fh: number
        if (nw * w.h <= nh * w.w) {
          fw = nw
          fh = Math.max(Math.floor((nw * w.h + Math.floor(w.w / 2)) / w.w), 1)
        } else {
          fh = nh
          fw = Math.max(Math.floor((nh * w.w + Math.floor(w.h / 2)) / w.h), 1)
        }
        x += Math.floor((nw - fw) / 2)
        y += Math.floor((nh - fh) / 2)
        nw = fw
        nh = fh
      }
    }
    const out = { ...structuredClone(w), x, y, w: nw, h: nh } as Widget
    scaleTextSizes(out, factor)
    return out
  })
}

/**
 * A turned picture (rotation not a half-turn multiple): the box at its own proportions, centred
 * in the scaled box `[x, y, w, h]`, as large as it can be while the turned outline stays inside
 * the scaled box and the unturned box inside the canvas. `null` for a widget not turned this way.
 */
function fitTurned(
  w: Widget,
  [x, y, nw, nh]: [number, number, number, number],
  to: { width: number; height: number },
): [number, number, number, number] | null {
  const t = ((w.rotation ?? 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(t))
  const s = Math.abs(Math.sin(t))
  if (!Number.isFinite(t) || s < 1e-6) return null
  const bw = w.w * c + w.h * s
  const bh = w.w * s + w.h * c
  const cx = x + nw / 2
  const cy = y + nh / 2
  const scale = Math.min(
    nw / bw,
    nh / bh,
    (2 * Math.min(cx, to.width - cx)) / w.w,
    (2 * Math.min(cy, to.height - cy)) / w.h,
  )
  const fw = Math.max(Math.round(w.w * scale), 1)
  const fh = Math.max(Math.round(w.h * scale), 1)
  const fx = Math.min(Math.max(Math.round(cx - fw / 2), 0), to.width - fw)
  const fy = Math.min(Math.max(Math.round(cy - fh / 2), 0), to.height - fh)
  return [fx, fy, fw, fh]
}

/** A picture-like layer that is not a full-canvas background. */
function keepsItsShape(w: Widget, from: { width: number; height: number }): boolean {
  if (w.kind !== 'layer') return false
  const type = (w.config as { type?: unknown }).type
  const picture = type === 'image' || type === 'video' || type === 'webcam' || type === 'brand'
  const background = w.w * 100 >= from.width * 95 && w.h * 100 >= from.height * 95
  return picture && !background
}

/** Multiplies the text sizes in a widget's config by `factor`, inside the range each allows. */
function scaleTextSizes(w: Widget, factor: number): void {
  const config = w.config as unknown as Record<string, unknown>
  const type = typeof config.type === 'string' ? config.type : null
  let top: [string, number, number] | null
  if (w.kind === 'layer') {
    top = type === 'text' ? ['size', 6, 400] : type === 'music' ? ['title_size', 8, 160] : null
  } else if (w.kind === 'chat') top = ['font_size', 10, 72]
  else if (w.kind === 'chat_highlight') top = ['font_size', 14, 48]
  else if (w.kind === 'subtitles') top = ['font_size', 16, 72]
  else if (w.kind === 'emote_wall') top = ['size', 24, 128]
  else top = ['font_size', 8, 120]
  if (top) scaleNumber(config, top[0], factor, top[1], top[2])
  const style = config.style
  if (style && typeof style === 'object' && !Array.isArray(style))
    scaleNumber(style as Record<string, unknown>, 'font_size', factor, 8, 120)
}

/** `obj[key] = clamp(obj[key] × factor)` for a number that is there; a whole number stays whole. */
function scaleNumber(
  obj: Record<string, unknown>,
  key: string,
  factor: number,
  lo: number,
  hi: number,
): void {
  const n = obj[key]
  // A size already outside the range is left alone rather than pulled in.
  if (typeof n !== 'number' || !Number.isFinite(n) || n < lo || n > hi) return
  const scaled = Math.min(Math.max(n * factor, lo), hi)
  obj[key] = Number.isInteger(n) ? Math.round(scaled) : Math.round(scaled * 10) / 10
}
