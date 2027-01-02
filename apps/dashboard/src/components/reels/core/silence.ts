import {
  layoutMain,
  MIN_SEGMENT,
  segmentLen,
  type Ms,
  type ReelDoc,
  type Word,
} from '@ferrocast/api'
import { cutTimelineRanges, type EditResult } from './ops'

export const DEFAULT_SILENCE_MARGIN_MS: Ms = 120
export const DEFAULT_MIN_PAUSE_MS: Ms = 400
export const DEFAULT_PEAK_THRESHOLD = 0.05

export interface MediaPeaks {
  /** Samples per second (Hz). */
  rate: number
  /** Normalized peak levels (0..1). */
  peaks: readonly number[]
  /** Optional source start offset (ms, default 0) for `peaks[0]`. */
  startMs?: Ms
}

export interface SilenceOptions {
  /** Words to keep (defaults to `doc.captions?.words ?? []`). */
  words?: readonly Word[]
  /** Waveform peaks per media id (`doc.media` key). */
  peaksByMedia?: Readonly<Record<string, MediaPeaks>>
  /** Padding around speech/loud peaks (ms, default 120). */
  marginMs?: Ms
  /** Shortest pause to cut (ms, default 400). */
  minPauseMs?: Ms
  /** Linear peak threshold for non-silence (default 0.05). */
  peakThreshold?: number
  /** Whether top items move with cuts (default true). */
  ripple?: boolean
}

export interface SilenceRange {
  at: Ms
  end: Ms
}

function mergeIntervals(intervals: readonly SilenceRange[]): SilenceRange[] {
  if (intervals.length === 0) return []
  const sorted = [...intervals].sort((a, b) => a.at - b.at || a.end - b.end)
  const merged: SilenceRange[] = [{ ...sorted[0]! }]
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i]!
    const prev = merged[merged.length - 1]!
    if (cur.at <= prev.end) {
      prev.end = Math.max(prev.end, cur.end)
    } else {
      merged.push({ ...cur })
    }
  }
  return merged
}

function guardSegmentEdges(
  at: Ms,
  end: Ms,
  starts: readonly Ms[],
  ends: readonly Ms[],
): SilenceRange | null {
  let lo = at
  let hi = end
  for (let i = 0; i < starts.length; i++) {
    const sStart = starts[i]!
    const sEnd = ends[i]!
    if (lo > sStart && lo < sEnd && lo - sStart < MIN_SEGMENT) {
      lo = sStart + MIN_SEGMENT
    }
    if (hi > sStart && hi < sEnd && sEnd - hi < MIN_SEGMENT) {
      hi = sEnd - MIN_SEGMENT
    }
  }
  return hi > lo ? { at: lo, end: hi } : null
}

/** Finds quiet timeline ranges from word timings and waveform peaks, padded by `marginMs`. */
export function findSilences(doc: ReelDoc, opts: SilenceOptions = {}): SilenceRange[] {
  const { starts, total } = layoutMain(doc.main)
  if (total <= MIN_SEGMENT) return []

  const marginMs = Math.max(0, Math.round(opts.marginMs ?? DEFAULT_SILENCE_MARGIN_MS))
  const minPauseMs = Math.max(MIN_SEGMENT, Math.round(opts.minPauseMs ?? DEFAULT_MIN_PAUSE_MS))
  const peakThreshold = opts.peakThreshold ?? DEFAULT_PEAK_THRESHOLD
  const words = opts.words ?? doc.captions?.words ?? []
  const peaksByMedia = opts.peaksByMedia ?? {}

  const hasWords = words.length > 0
  const hasAnyPeaks = doc.main.some((s) => (peaksByMedia[s.media]?.peaks.length ?? 0) > 0)
  if (!hasWords && !hasAnyPeaks) return []

  const activeRaw: SilenceRange[] = []
  for (const w of words) {
    const at = Math.max(0, Math.round(w.at - marginMs))
    const end = Math.min(total, Math.round(w.end + marginMs))
    if (end > at) activeRaw.push({ at, end })
  }

  const ends = doc.main.map((s, i) => starts[i]! + segmentLen(s))
  // Only fall back to raw waveform peaks when Whisper word timestamps aren't present: unioning
  // peaks with words marks loud game gunfire/BGM as "speech" and prevents cutting spoken pauses.
  if (!hasWords) {
    for (let i = 0; i < doc.main.length; i++) {
      const s = doc.main[i]!
      const segStart = starts[i]!
      const segEnd = ends[i]!
      const mp = peaksByMedia[s.media]
      if (!mp || mp.rate <= 0 || mp.peaks.length === 0) {
        activeRaw.push({ at: segStart, end: segEnd })
        continue
      }

      const binMs = 1000 / mp.rate
      const baseSrc = mp.startMs ?? 0
      const covEnd = baseSrc + mp.peaks.length * binMs
      if (s.in < baseSrc) {
        const end = Math.min(segEnd, Math.ceil(segStart + (baseSrc - s.in) / s.speed))
        if (end > segStart) activeRaw.push({ at: segStart, end })
      }
      if (s.out > covEnd) {
        const at = Math.max(segStart, Math.floor(segStart + (covEnd - s.in) / s.speed))
        if (segEnd > at) activeRaw.push({ at, end: segEnd })
      }
      const k0 = Math.max(0, Math.floor((s.in - baseSrc) / binMs))
      const k1 = Math.min(mp.peaks.length - 1, Math.floor((s.out - baseSrc) / binMs))

      for (let k = k0; k <= k1; k++) {
        if ((mp.peaks[k] ?? 0) < peakThreshold) continue
        const srcA = Math.max(s.in, baseSrc + k * binMs)
        const srcB = Math.min(s.out, baseSrc + (k + 1) * binMs)
        if (srcB <= srcA) continue
        const tlA = segStart + (srcA - s.in) / s.speed
        const tlB = segStart + (srcB - s.in) / s.speed
        const at = Math.max(0, Math.floor(tlA) - marginMs)
        const end = Math.min(total, Math.ceil(tlB) + marginMs)
        if (end > at) activeRaw.push({ at, end })
      }
    }
  }

  const active = mergeIntervals(activeRaw)
  if (active.length === 0) return []

  const rawGaps: SilenceRange[] = []
  let cursor = 0
  for (const a of active) {
    if (a.at > cursor) rawGaps.push({ at: cursor, end: a.at })
    cursor = Math.max(cursor, a.end)
  }
  if (cursor < total) rawGaps.push({ at: cursor, end: total })

  const safeCuts: SilenceRange[] = []
  for (const g of rawGaps) {
    const guarded = guardSegmentEdges(g.at, g.end, starts, ends)
    if (guarded && guarded.end - guarded.at >= minPauseMs) {
      safeCuts.push(guarded)
    }
  }

  const cutTotal = safeCuts.reduce((sum, c) => sum + (c.end - c.at), 0)
  if (total - cutTotal < MIN_SEGMENT) return []

  return safeCuts
}

/** Cuts all detected quiet pauses out of `doc` as a single undoable edit. */
export function cutPauses(doc: ReelDoc, opts: SilenceOptions = {}): EditResult {
  const words = opts.words ?? doc.captions?.words ?? []
  const peaksByMedia = opts.peaksByMedia ?? {}
  const hasWords = words.length > 0
  const hasAnyPeaks = doc.main.some((s) => (peaksByMedia[s.media]?.peaks.length ?? 0) > 0)
  if (!hasWords && !hasAnyPeaks) {
    return { ok: false, reason: 'Add captions or audio peaks to find pauses.' }
  }

  const cuts = findSilences(doc, opts)
  if (cuts.length === 0) {
    return { ok: false, reason: 'No pauses long enough to cut.' }
  }

  return cutTimelineRanges(doc, cuts, { ripple: opts.ripple !== false })
}
