import { layoutMain, segmentLen, type Ms, type ReelDoc, type Word } from '@ferrocast/api'

export const MIN_PX_PER_MS = 0.005
export const MAX_PX_PER_MS = 2.8
export const DEFAULT_PX_PER_MS = 0.048
export const DESKTOP_PAD_LEFT = 24
export const DEFAULT_OVERSCAN_PX = 240

/** Maximum zoom ensuring at least 44 px per single frame at `fps`. */
export function maxPxPerMsForFps(fps: number): number {
  const safeFps = fps > 0 && Number.isFinite(fps) ? fps : 30
  return Math.max(MAX_PX_PER_MS, (44 * safeFps) / 1000)
}

export interface RulerTick {
  ms: Ms
  x: number
  major: boolean
  label: string | null
}

export interface VirtualWindow {
  startMs: Ms
  endMs: Ms
  startPx: number
  endPx: number
}

/** Clamps a zoom scale (`pxPerMs`) within safe timeline bounds. */
export function clampZoom(pxPerMs: number, minPx = MIN_PX_PER_MS, maxPx = MAX_PX_PER_MS): number {
  if (!Number.isFinite(pxPerMs) || pxPerMs <= 0) return DEFAULT_PX_PER_MS
  return Math.min(maxPx, Math.max(minPx, pxPerMs))
}

/** Converts timeline milliseconds to horizontal pixels from the track start (`t = 0`). */
export function msToPx(ms: Ms, pxPerMs: number): number {
  if (!Number.isFinite(ms) || !Number.isFinite(pxPerMs) || pxPerMs <= 0) return 0
  return ms * pxPerMs
}

/** Converts horizontal pixels from the track start (`t = 0`) to timeline milliseconds. */
export function pxToMs(px: number, pxPerMs: number): Ms {
  if (!Number.isFinite(px) || !Number.isFinite(pxPerMs) || pxPerMs <= 0) return 0
  return Math.max(0, Math.round(px / pxPerMs))
}

/** Computes a zoom scale that fits `totalMs` cleanly inside `viewportPx`. */
export function fitPxPerMs(totalMs: Ms, viewportPx: number, paddingPx = 48): number {
  const usable = Math.max(120, viewportPx - paddingPx)
  const span = Math.max(1000, totalMs)
  return clampZoom(usable / span)
}

/** Converts a logarithmic zoom slider value `[0, 100]` to `pxPerMs`. */
export function zoomFromSlider(
  sliderValue: number,
  minPx = MIN_PX_PER_MS,
  maxPx = MAX_PX_PER_MS,
): number {
  const t = Math.min(1, Math.max(0, sliderValue / 100))
  const lo = Math.max(1e-4, minPx)
  const hi = Math.max(lo * 1.1, maxPx)
  return clampZoom(lo * (hi / lo) ** t, lo, hi)
}

/** Converts `pxPerMs` to a logarithmic zoom slider value `[0, 100]`. */
export function sliderFromZoom(
  pxPerMs: number,
  minPx = MIN_PX_PER_MS,
  maxPx = MAX_PX_PER_MS,
): number {
  const lo = Math.max(1e-4, minPx)
  const hi = Math.max(lo * 1.1, maxPx)
  const clamped = clampZoom(pxPerMs, lo, hi)
  return Math.round((100 * Math.log(clamped / lo)) / Math.log(hi / lo))
}

/** Computes the new `scrollLeft` so timeline time under `pointerX` stays anchored while zooming. */
export function zoomAroundPoint(opts: {
  oldPxPerMs: number
  newPxPerMs: number
  pointerX: number
  scrollLeft: number
  padLeft: number
}): number {
  const { oldPxPerMs, newPxPerMs, pointerX, scrollLeft, padLeft } = opts
  if (oldPxPerMs <= 0 || newPxPerMs <= 0) return Math.max(0, scrollLeft)
  const anchorMs = Math.max(0, (scrollLeft + pointerX - padLeft) / oldPxPerMs)
  return Math.max(0, padLeft + anchorMs * newPxPerMs - pointerX)
}

/** Formats milliseconds as compact `M:SS.d` timecode for transport display. */
export function formatTimecode(ms: Ms): string {
  const safe = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0))
  const totalTenths = Math.floor(safe / 100)
  const tenths = totalTenths % 10
  const totalSec = Math.floor(totalTenths / 10)
  const sec = totalSec % 60
  const min = Math.floor(totalSec / 60)
  return `${min}:${String(sec).padStart(2, '0')}.${tenths}`
}

/** Formats milliseconds as `M:SS` duration display. */
export function formatDuration(ms: Ms): string {
  const safe = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0))
  const totalSec = Math.floor(safe / 1000)
  const sec = totalSec % 60
  const min = Math.floor(totalSec / 60)
  return `${min}:${String(sec).padStart(2, '0')}`
}

/** Formats a ruler tick label from `ms` and the current major tick interval. */
export function formatRulerLabel(ms: Ms, stepMs: Ms): string {
  const safe = Math.max(0, Math.round(ms))
  const totalSec = Math.floor(safe / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (stepMs < 1000) {
    const tenths = Math.floor((safe % 1000) / 100)
    return `${min}:${String(sec).padStart(2, '0')}.${tenths}`
  }
  return `${min}:${String(sec).padStart(2, '0')}`
}

/** Formats a ruler tick label in frame mode (`0:01+00` on seconds, `+05f` between seconds). */
export function formatFrameLabel(frameIndex: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps))
  const totalSec = Math.floor(frameIndex / safeFps)
  const frameInSec = frameIndex % safeFps
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (frameInSec === 0) return `${min}:${String(sec).padStart(2, '0')}+00`
  return `+${String(frameInSec).padStart(2, '0')}f`
}

const MAJOR_STEPS_MS: readonly Ms[] = [
  100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000,
]

const FRAME_MAJOR_STEPS = [1, 2, 5, 10, 15, 30, 60] as const

/** Computes visible major and minor ruler ticks for `[startMs, endMs]` (switches to frames at high zoom). */
export function computeRulerTicks(startMs: Ms, endMs: Ms, pxPerMs: number, fps = 30): RulerTick[] {
  if (!Number.isFinite(pxPerMs) || pxPerMs <= 0 || endMs < startMs) return []

  const safeFps = fps > 0 && Number.isFinite(fps) ? fps : 30
  const frameDurMs = 1000 / safeFps
  const framePx = frameDurMs * pxPerMs

  // Switch ruler to single-frame mode once each frame spans at least 24 px.
  if (framePx >= 24) {
    const majorFrames =
      FRAME_MAJOR_STEPS.find((n) => n * framePx >= (framePx >= 36 ? 36 : 56)) ??
      FRAME_MAJOR_STEPS[FRAME_MAJOR_STEPS.length - 1]!
    const firstFrame = Math.max(0, Math.floor(startMs / frameDurMs))
    const lastFrame = Math.ceil(endMs / frameDurMs)
    const ticks: RulerTick[] = []
    for (let f = firstFrame; f <= lastFrame; f++) {
      const ms = Math.round(f * frameDurMs)
      const major = f % majorFrames === 0
      ticks.push({
        ms,
        x: f * frameDurMs * pxPerMs,
        major,
        label: major ? formatFrameLabel(f, safeFps) : null,
      })
    }
    return ticks
  }

  const majorStep =
    MAJOR_STEPS_MS.find((step) => step * pxPerMs >= 72) ??
    MAJOR_STEPS_MS[MAJOR_STEPS_MS.length - 1]!

  let divisions = 1
  if (majorStep >= 10_000) divisions = 5
  else if (majorStep >= 2000) divisions = 4
  else if (majorStep >= 500) divisions = 2

  const minorStep = Math.max(50, Math.round(majorStep / divisions))
  const useMinor = minorStep < majorStep && minorStep * pxPerMs >= 12
  const step = useMinor ? minorStep : majorStep

  const first = Math.max(0, Math.floor(startMs / step) * step)
  const ticks: RulerTick[] = []
  for (let ms = first; ms <= endMs; ms += step) {
    const major = ms % majorStep === 0
    ticks.push({
      ms,
      x: ms * pxPerMs,
      major,
      label: major ? formatRulerLabel(ms, majorStep) : null,
    })
  }
  return ticks
}

/** Computes the visible timeline time window with horizontal pixel overscan. */
export function visibleTimeWindow(opts: {
  scrollLeft: number
  viewportWidth: number
  pxPerMs: number
  padLeft: number
  totalMs: Ms
  overscanPx?: number
}): VirtualWindow {
  const {
    scrollLeft,
    viewportWidth,
    pxPerMs,
    padLeft,
    totalMs,
    overscanPx = DEFAULT_OVERSCAN_PX,
  } = opts
  const safePx = Math.max(1e-4, pxPerMs)
  const viewW = Math.max(0, viewportWidth)
  const rawStartPx = scrollLeft - padLeft - overscanPx
  const rawEndPx = scrollLeft - padLeft + viewW + overscanPx
  const startMs = Math.max(0, Math.floor(rawStartPx / safePx))
  const endMs = Math.min(Math.max(0, totalMs), Math.ceil(rawEndPx / safePx))
  return {
    startMs,
    endMs,
    startPx: startMs * safePx,
    endPx: endMs * safePx,
  }
}

/** Returns indices of sorted `[at, end]` spans overlapping `[startMs, endMs]`, plus optional kept indices. */
export function visibleSpanIndices(
  spans: readonly { at: Ms; end: Ms }[],
  startMs: Ms,
  endMs: Ms,
  keepIndices?: ReadonlySet<number>,
): number[] {
  const n = spans.length
  if (n === 0 || endMs < startMs) return []

  // Binary search for the first span whose `end` could overlap `startMs`.
  let lo = 0
  let hi = n - 1
  let first = n
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (spans[mid]!.end >= startMs) {
      first = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  let scanFrom = Math.max(0, first - 4)
  while (scanFrom > 0 && spans[scanFrom - 1]!.end >= startMs) {
    scanFrom--
  }

  const out: number[] = []
  const seen = new Set<number>()

  for (let i = scanFrom; i < n; i++) {
    const w = spans[i]!
    if (w.at > endMs) break
    if (w.end >= startMs && w.at <= endMs) {
      out.push(i)
      seen.add(i)
    }
  }

  if (keepIndices && keepIndices.size > 0) {
    for (const idx of keepIndices) {
      if (idx >= 0 && idx < n && !seen.has(idx)) {
        out.push(idx)
        seen.add(idx)
      }
    }
    out.sort((a, b) => a - b)
  }

  return out
}

/** Returns indices of sorted caption words overlapping `[startMs, endMs]`, plus optional force-kept indices. */
export function visibleWordIndices(
  words: readonly Word[],
  startMs: Ms,
  endMs: Ms,
  keepIndices?: ReadonlySet<number>,
): number[] {
  return visibleSpanIndices(words, startMs, endMs, keepIndices)
}

/** Binary-searches sorted `[at, end]` spans for the item strictly under playhead `t` (`at <= t < end`). */
export function findSpanUnderPlayhead(spans: readonly { at: Ms; end: Ms }[], t: Ms): number {
  let lo = 0
  let hi = spans.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const w = spans[mid]!
    if (t >= w.at) {
      if (t < w.end) best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

/** Binary-searches the sorted word list for the word strictly under playhead `t` (`w.at <= t < w.end`). */
export function findWordUnderPlayhead(words: readonly Word[], t: Ms): number {
  return findSpanUnderPlayhead(words, t)
}

/** Computes sorted unique cut boundaries (`0`, segment starts/ends, `total`) on the main track. */
export function computeCutPoints(doc: ReelDoc): Ms[] {
  if (doc.main.length === 0) return [0]
  const { starts, total } = layoutMain(doc.main)
  const pts = new Set<Ms>([0, total])
  for (let i = 0; i < doc.main.length; i++) {
    const s = starts[i]!
    const e = s + segmentLen(doc.main[i]!)
    pts.add(s)
    pts.add(e)
  }
  return [...pts].sort((a, b) => a - b)
}

/** Finds the adjacent cut point before or after `currentMs`. */
export function adjacentCut(
  cuts: readonly Ms[],
  currentMs: Ms,
  direction: 'prev' | 'next',
  playing = false,
): Ms | null {
  if (cuts.length === 0) return null
  const cur = Math.round(currentMs)
  if (direction === 'prev') {
    const threshold = playing ? cur - 250 : cur
    for (let i = cuts.length - 1; i >= 0; i--) {
      if (cuts[i]! < threshold) return cuts[i]!
    }
    return cuts[0] ?? 0
  }
  for (let i = 0; i < cuts.length; i++) {
    if (cuts[i]! > cur) return cuts[i]!
  }
  return cuts[cuts.length - 1] ?? cur
}

/** Converts `[0..200]` percentage volume into decibels (`100` -> `0.0`, `200` -> `+6.0`, `0` -> `-Infinity`). */
export function volToDb(volume: number): number {
  if (!Number.isFinite(volume) || volume <= 0) return -Infinity
  return 20 * Math.log10(volume / 100)
}

/** Converts decibels (`-48..+6`) back to clamped integer volume percent `0..200`. */
export function dbToVol(db: number): number {
  if (!Number.isFinite(db) || db <= -42) return 0
  return Math.min(200, Math.max(0, Math.round(100 * 10 ** (db / 20))))
}

/** Formats volume percent `0..200` cleanly in dB for UI readouts. */
export function formatVolDb(volume: number): string {
  if (!Number.isFinite(volume) || volume <= 0) return '-∞ dB'
  const db = volToDb(volume)
  if (Math.abs(db) < 0.05) return '0.0 dB'
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`
}

/** Maps volume percent `[0..200]` to vertical pixel coordinate inside a sound clip body of height `h`. */
export function volToLineY(volume: number, h: number): number {
  const safeH = Math.max(12, h)
  const topY = 3
  const botY = safeH - 3
  const zeroDbY = Math.round(topY + (botY - topY) * 0.34)
  const v = Math.min(200, Math.max(0, Number.isFinite(volume) ? volume : 100))
  if (v >= 100) {
    const t = (v - 100) / 100
    return Math.round(zeroDbY - t * (zeroDbY - topY))
  }
  const t = Math.sqrt(v / 100)
  return Math.round(botY - t * (botY - zeroDbY))
}

/** Inverse of `volToLineY`: maps pointer Y coordinate inside clip body to integer volume `[0..200]`. */
export function lineYToVol(y: number, h: number): number {
  const safeH = Math.max(12, h)
  const topY = 3
  const botY = safeH - 3
  const zeroDbY = Math.round(topY + (botY - topY) * 0.34)
  const cy = Math.min(botY, Math.max(topY, y))
  if (cy <= zeroDbY) {
    const t = (zeroDbY - cy) / Math.max(1, zeroDbY - topY)
    return Math.min(200, Math.max(100, Math.round(100 + t * 100)))
  }
  const t = (botY - cy) / Math.max(1, botY - zeroDbY)
  return Math.min(100, Math.max(0, Math.round(t * t * 100)))
}
