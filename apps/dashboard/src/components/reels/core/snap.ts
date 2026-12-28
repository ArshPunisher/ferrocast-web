import { layoutMain, segmentLen, type Ms, type ReelDoc } from '@ferrocast/api'

export const DEFAULT_SNAP_THRESHOLD_PX = 8

export type SnapTargetKind = 'edge' | 'playhead' | 'word' | 'marker'

export interface SnapTarget {
  time: Ms
  kind: SnapTargetKind
  id?: string
}

export interface SnapResult {
  time: Ms
  snapped: boolean
  target: SnapTarget | null
}

export interface SnapSpanResult {
  at: Ms
  snapped: boolean
  edge: 'start' | 'end' | null
  target: SnapTarget | null
}

export interface CollectSnapOptions {
  playheadMs?: Ms
  markers?: readonly Ms[]
  excludeIds?: ReadonlySet<string>
  kinds?: ReadonlySet<SnapTargetKind>
}

export interface SnapOptions {
  pxPerMs: number
  thresholdPx?: number
  fps?: number
  minMs?: Ms
  maxMs?: Ms
}

/** Length of one frame in milliseconds for `fps`. */
export function frameDuration(fps: number): number {
  return fps > 0 && Number.isFinite(fps) ? 1000 / fps : 1
}

/** Nearest frame index for timeline time `ms` at `fps`. */
export function frameAt(ms: Ms, fps: number): number {
  if (!Number.isFinite(ms) || !Number.isFinite(fps) || fps <= 0) return 0
  return Math.max(0, Math.round((ms * fps) / 1000))
}

/** Timeline milliseconds (integer) for `frame` at `fps`. */
export function msAtFrame(frame: number, fps: number): Ms {
  if (!Number.isFinite(frame) || !Number.isFinite(fps) || fps <= 0) return 0
  return Math.max(0, Math.round((frame * 1000) / fps))
}

/** Rounds `ms` to the nearest integer-ms frame boundary at `fps`. */
export function roundToFrame(ms: Ms, fps: number): Ms {
  return msAtFrame(frameAt(ms, fps), fps)
}

/** Collects snap targets from segment/item edges, playhead, caption words, and markers. */
export function collectSnapTargets(doc: ReelDoc, opts: CollectSnapOptions = {}): SnapTarget[] {
  const targets: SnapTarget[] = []
  const want = (k: SnapTargetKind) => !opts.kinds || opts.kinds.has(k)
  const excluded = opts.excludeIds

  if (want('edge')) {
    const { starts, total } = layoutMain(doc.main)
    targets.push({ time: 0, kind: 'edge' })
    targets.push({ time: total, kind: 'edge' })

    for (let i = 0; i < doc.main.length; i++) {
      const s = doc.main[i]!
      if (excluded?.has(s.id)) continue
      const start = starts[i]!
      const end = start + segmentLen(s)
      targets.push({ time: start, kind: 'edge', id: s.id })
      targets.push({ time: end, kind: 'edge', id: s.id })
    }

    for (const o of doc.overlays) {
      if (excluded?.has(o.id)) continue
      targets.push({ time: o.at, kind: 'edge', id: o.id })
      targets.push({ time: o.at + o.dur, kind: 'edge', id: o.id })
    }
    for (const t of doc.texts) {
      if (excluded?.has(t.id)) continue
      targets.push({ time: t.at, kind: 'edge', id: t.id })
      targets.push({ time: t.at + t.dur, kind: 'edge', id: t.id })
    }
    for (const a of doc.audio) {
      if (excluded?.has(a.id)) continue
      targets.push({ time: a.at, kind: 'edge', id: a.id })
      targets.push({ time: a.at + a.dur, kind: 'edge', id: a.id })
    }
  }

  if (want('playhead') && opts.playheadMs !== undefined && Number.isFinite(opts.playheadMs)) {
    targets.push({ time: Math.max(0, Math.round(opts.playheadMs)), kind: 'playhead' })
  }

  if (want('word') && doc.captions) {
    for (const w of doc.captions.words) {
      targets.push({ time: w.at, kind: 'word' })
      targets.push({ time: w.end, kind: 'word' })
    }
  }

  if (want('marker')) {
    if (doc.markers) {
      for (const m of doc.markers) {
        if (excluded?.has(m.id)) continue
        targets.push({ time: m.at, kind: 'marker', id: m.id })
      }
    }
    if (opts.markers) {
      for (const m of opts.markers) {
        if (Number.isFinite(m)) targets.push({ time: Math.max(0, Math.round(m)), kind: 'marker' })
      }
    }
  }

  return targets
}

function clampRange(v: number, minMs: Ms, maxMs: Ms | undefined): Ms {
  const hi = maxMs !== undefined && Number.isFinite(maxMs) ? Math.max(minMs, maxMs) : Infinity
  return Math.min(hi, Math.max(minMs, v))
}

function nearestTarget(
  ms: number,
  targets: readonly SnapTarget[],
  thresholdMs: number,
  minMs: Ms,
  maxMs: Ms | undefined,
): { target: SnapTarget; dist: number } | null {
  if (thresholdMs <= 0 || targets.length === 0) return null
  let best: SnapTarget | null = null
  let bestDist = Infinity
  for (const t of targets) {
    if (t.time < minMs || (maxMs !== undefined && t.time > maxMs)) continue
    const dist = Math.abs(t.time - ms)
    if (dist <= thresholdMs && dist < bestDist) {
      bestDist = dist
      best = t
    }
  }
  return best ? { target: best, dist: bestDist } : null
}

/** Snaps `rawMs` to the nearest target within `thresholdPx` at the current `pxPerMs` zoom. */
export function snapTime(rawMs: Ms, targets: readonly SnapTarget[], opts: SnapOptions): SnapResult {
  const minMs = opts.minMs ?? 0
  const maxMs = opts.maxMs
  const clamped = clampRange(Number.isFinite(rawMs) ? rawMs : minMs, minMs, maxMs)
  const pxPerMs = opts.pxPerMs
  const thresholdPx = opts.thresholdPx ?? DEFAULT_SNAP_THRESHOLD_PX
  const thresholdMs =
    Number.isFinite(pxPerMs) && pxPerMs > 0 && Number.isFinite(thresholdPx) && thresholdPx > 0
      ? thresholdPx / pxPerMs
      : 0

  const hit = nearestTarget(clamped, targets, thresholdMs, minMs, maxMs)
  if (hit) {
    return { time: hit.target.time, snapped: true, target: hit.target }
  }
  const rounded = opts.fps ? roundToFrame(clamped, opts.fps) : Math.round(clamped)
  return {
    time: clampRange(rounded, minMs, maxMs),
    snapped: false,
    target: null,
  }
}

/** Snaps either the start or end edge of a dragged `[rawAt, rawAt + dur)` span. */
export function snapSpan(
  rawAt: Ms,
  dur: Ms,
  targets: readonly SnapTarget[],
  opts: SnapOptions,
): SnapSpanResult {
  const minMs = opts.minMs ?? 0
  const maxStart =
    opts.maxMs !== undefined && Number.isFinite(opts.maxMs)
      ? Math.max(minMs, opts.maxMs - dur)
      : undefined
  const clampedAt = clampRange(Number.isFinite(rawAt) ? rawAt : minMs, minMs, maxStart)
  const pxPerMs = opts.pxPerMs
  const thresholdPx = opts.thresholdPx ?? DEFAULT_SNAP_THRESHOLD_PX
  const thresholdMs =
    Number.isFinite(pxPerMs) && pxPerMs > 0 && Number.isFinite(thresholdPx) && thresholdPx > 0
      ? thresholdPx / pxPerMs
      : 0

  const startHit = nearestTarget(clampedAt, targets, thresholdMs, minMs, maxStart)
  const endHit = nearestTarget(
    clampedAt + dur,
    targets,
    thresholdMs,
    minMs + dur,
    maxStart !== undefined ? maxStart + dur : undefined,
  )

  if (startHit && (!endHit || startHit.dist <= endHit.dist)) {
    return { at: startHit.target.time, snapped: true, edge: 'start', target: startHit.target }
  }
  if (endHit) {
    return {
      at: clampRange(endHit.target.time - dur, minMs, maxStart),
      snapped: true,
      edge: 'end',
      target: endHit.target,
    }
  }

  const rounded = opts.fps ? roundToFrame(clampedAt, opts.fps) : Math.round(clampedAt)
  return {
    at: clampRange(rounded, minMs, maxStart),
    snapped: false,
    edge: null,
    target: null,
  }
}
