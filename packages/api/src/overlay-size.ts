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
 * Moves and resizes widgets from a `from` canvas to a `to` canvas, each axis in proportion
 * (the engine's `scale_widgets`, same rounding). Both edges are scaled and rounded so
 * neighbours that touched still touch; a widget keeps at least 1 px and stays inside the
 * canvas. Only the box changes: text sizes and other settings stay.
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
  return widgets.map((w) => {
    const [x, nw] = axis(w.x, w.w, from.width, to.width)
    const [y, nh] = axis(w.y, w.h, from.height, to.height)
    return { ...structuredClone(w), x, y, w: nw, h: nh }
  })
}
