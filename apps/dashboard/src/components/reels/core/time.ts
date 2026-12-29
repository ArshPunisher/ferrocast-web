import {
  layoutMain,
  segmentLen,
  type AudioItem,
  type Captions,
  type Ease,
  type Ms,
  type Place,
  type ReelDoc,
  type ReelOverlay,
  type Segment,
  type TextItem,
  type TransitionKind,
  type Word,
} from '@ferrocast/api'

/** A gap between consecutive caption words strictly over this starts a new line. */
export const CAPTION_PAUSE_MS: Ms = 700

/**
 * Easing curves for Reels (stated in one place so preview and export stay aligned).
 * Input `u` is clamped to `[0, 1]` and output lies in `[0, 1]`:
 * - `linear`: `p`
 * - `out`: `1 - (1 - p)^3` (cubic ease-out)
 * - `in_out`: `p^2 * (3 - 2p)` (smoothstep, as the export draws it)
 * - `hold`: `p >= 1 ? 1 : 0` (step hold until end of span)
 */
export const EASING_FORMULAS: Record<Ease, (p: number) => number> = {
  linear: (p) => p,
  out: (p) => 1 - (1 - p) ** 3,
  in_out: (p) => p * p * (3 - 2 * p),
  hold: (p) => (p >= 1 ? 1 : 0),
}

export function ease(kind: Ease, u: number): number {
  if (!Number.isFinite(u)) return 0
  const p = Math.min(1, Math.max(0, u))
  return EASING_FORMULAS[kind](p)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export interface ActiveTransition {
  kind: TransitionKind
  dur: Ms
  progress: number
  role: 'outgoing' | 'incoming'
}

export interface ActiveSegment {
  segment: Segment
  index: number
  start: Ms
  end: Ms
  localMs: Ms
  sourceMs: number
  camSourceMs: number | null
  transition: ActiveTransition | null
}

export interface SourcePosition {
  segmentId: string
  index: number
  media: string
  sourceMs: number
  camSourceMs: number | null
}

export interface ZoomState {
  scale: number
  cx: number
  cy: number
  active: boolean
}

export interface CaptionLine {
  words: Word[]
  startIndex: number
  at: Ms
  end: Ms
}

export interface VisibleOverlay {
  item: ReelOverlay
  localMs: Ms
  place: Place
  opacity: number
  spriteFrame: number | null
}

export interface VisibleText {
  item: TextItem
  localMs: Ms
}

export interface VisibleAudio {
  item: AudioItem
  localMs: Ms
}

interface CachedMainLayout {
  starts: Ms[]
  ends: Ms[]
  total: Ms
  monotonic: boolean
}

interface CachedLines {
  lines: CaptionLine[]
  monotonic: boolean
}

interface WordMeta {
  sorted: boolean
  nonOverlapping: boolean
}

const mainLayoutCache = new WeakMap<readonly Segment[], CachedMainLayout>()
const captionLinesCache = new WeakMap<readonly Word[], Map<string, CachedLines>>()
const wordMetaCache = new WeakMap<readonly Word[], WordMeta>()

function cachedLayoutMain(main: readonly Segment[]): CachedMainLayout {
  let cached = mainLayoutCache.get(main)
  if (cached) return cached
  const { starts, total } = layoutMain(main as Segment[])
  const ends: Ms[] = []
  let monotonic = true
  for (let i = 0; i < main.length; i++) {
    const end = starts[i]! + segmentLen(main[i]!)
    ends.push(end)
    if (i > 0 && (starts[i]! < starts[i - 1]! || end < ends[i - 1]!)) {
      monotonic = false
    }
  }
  cached = { starts, ends, total, monotonic }
  mainLayoutCache.set(main, cached)
  return cached
}

function getWordMeta(words: readonly Word[]): WordMeta {
  let cached = wordMetaCache.get(words)
  if (cached) return cached
  let sorted = true
  let nonOverlapping = true
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1]!
    const cur = words[i]!
    if (cur.at < prev.at) {
      sorted = false
      nonOverlapping = false
      break
    }
    if (prev.end > cur.at) nonOverlapping = false
  }
  cached = { sorted, nonOverlapping }
  wordMetaCache.set(words, cached)
  return cached
}

function lastIndexAtOrBefore<T>(arr: readonly T[], getAt: (item: T) => number, t: Ms): number {
  let lo = 0
  let hi = arr.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    if (getAt(arr[mid]!) <= t) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function makeActiveSegment(s: Segment, index: number, start: Ms, end: Ms, t: Ms): ActiveSegment {
  const localMs = t - start
  const sourceMs = Math.min(s.out, s.in + localMs * s.speed)
  return {
    segment: s,
    index,
    start,
    end,
    localMs,
    sourceMs,
    camSourceMs: s.cam ? sourceMs - s.cam.offset : null,
    transition: null,
  }
}

export interface VisibleItems {
  main: (ActiveSegment & { zoom: ZoomState })[]
  overlays: VisibleOverlay[]
  texts: VisibleText[]
  audio: VisibleAudio[]
  captionLine: CaptionLine | null
  litWord: { index: number; word: Word } | null
}

/** Returns the 1 or 2 active main-track segments at timeline time `t` (2 during a transition). */
export function activeSegmentsAt(main: readonly Segment[], t: Ms): ActiveSegment[] {
  if (!Number.isFinite(t) || t < 0 || main.length === 0) return []
  const { starts, ends, monotonic } = cachedLayoutMain(main)
  const hits: ActiveSegment[] = []

  if (monotonic) {
    const hi = lastIndexAtOrBefore(starts, (v) => v, t)
    for (let i = hi; i >= 0; i--) {
      if (t >= ends[i]!) break
      hits.push(makeActiveSegment(main[i]!, i, starts[i]!, ends[i]!, t))
    }
    hits.reverse()
  } else {
    for (let i = 0; i < main.length; i++) {
      const start = starts[i]!
      const end = ends[i]!
      if (t >= start && t < end) {
        hits.push(makeActiveSegment(main[i]!, i, start, end, t))
      }
    }
  }

  if (hits.length === 2) {
    const outgoing = hits[0]!
    const incoming = hits[1]!
    const tr = incoming.segment.transition
    if (tr && tr.dur > 0) {
      const progress = Math.min(1, Math.max(0, (t - incoming.start) / tr.dur))
      outgoing.transition = { kind: tr.kind, dur: tr.dur, progress, role: 'outgoing' }
      incoming.transition = { kind: tr.kind, dur: tr.dur, progress, role: 'incoming' }
    }
  }

  return hits
}

/** Maps timeline time `t` to source media time (and camera time if any). */
export function timelineToSource(doc: ReelDoc, t: Ms, segmentId?: string): SourcePosition | null {
  if (!Number.isFinite(t) || t < 0 || doc.main.length === 0) return null
  const { starts, total } = cachedLayoutMain(doc.main)

  if (segmentId !== undefined) {
    const idx = doc.main.findIndex((s) => s.id === segmentId)
    if (idx === -1) return null
    const s = doc.main[idx]!
    const start = starts[idx]!
    const end = start + segmentLen(s)
    const atEnd = idx === doc.main.length - 1 && t === end
    if (t < start || (t >= end && !atEnd)) return null
    const localMs = t - start
    const sourceMs = Math.min(s.out, s.in + localMs * s.speed)
    return {
      segmentId: s.id,
      index: idx,
      media: s.media,
      sourceMs,
      camSourceMs: s.cam ? sourceMs - s.cam.offset : null,
    }
  }

  if (t > total) return null
  if (t === total && total > 0) {
    const idx = doc.main.length - 1
    const last = doc.main[idx]!
    return {
      segmentId: last.id,
      index: idx,
      media: last.media,
      sourceMs: last.out,
      camSourceMs: last.cam ? last.out - last.cam.offset : null,
    }
  }

  const hits = activeSegmentsAt(doc.main, t)
  if (hits.length === 0) return null
  const chosen =
    hits.length === 2 && hits[1]!.transition && hits[1]!.transition.progress < 0.5
      ? hits[0]!
      : hits[hits.length - 1]!
  return {
    segmentId: chosen.segment.id,
    index: chosen.index,
    media: chosen.segment.media,
    sourceMs: chosen.sourceMs,
    camSourceMs: chosen.camSourceMs,
  }
}

/** Maps a source time back to timeline ms within `segmentId` (or the first segment containing it). */
export function sourceToTimeline(doc: ReelDoc, sourceMs: Ms, segmentId?: string): Ms | null {
  if (!Number.isFinite(sourceMs) || doc.main.length === 0) return null
  const { starts } = cachedLayoutMain(doc.main)

  if (segmentId !== undefined) {
    const idx = doc.main.findIndex((s) => s.id === segmentId)
    if (idx === -1) return null
    const s = doc.main[idx]!
    if (sourceMs < s.in || sourceMs > s.out) return null
    return starts[idx]! + Math.round((sourceMs - s.in) / s.speed)
  }

  for (let i = 0; i < doc.main.length; i++) {
    const s = doc.main[i]!
    if (sourceMs >= s.in && sourceMs <= s.out) {
      return starts[i]! + Math.round((sourceMs - s.in) / s.speed)
    }
  }
  return null
}

/** Finds every timeline position where `mediaId` at `sourceMs` plays across `doc.main`. */
export function findSourceInTimeline(doc: ReelDoc, mediaId: string, sourceMs: Ms): Ms[] {
  if (!Number.isFinite(sourceMs) || doc.main.length === 0) return []
  const { starts } = cachedLayoutMain(doc.main)
  const out: Ms[] = []
  for (let i = 0; i < doc.main.length; i++) {
    const s = doc.main[i]!
    if (s.media === mediaId && sourceMs >= s.in && sourceMs <= s.out) {
      out.push(starts[i]! + Math.round((sourceMs - s.in) / s.speed))
    } else if (s.cam?.media === mediaId) {
      const mainSrc = sourceMs + s.cam.offset
      if (mainSrc >= s.in && mainSrc <= s.out) {
        out.push(starts[i]! + Math.round((mainSrc - s.in) / s.speed))
      }
    }
  }
  return out
}

/** Evaluates segment zoom at segment-local timeline time `localMs`. */
export function zoomAt(segment: Segment, localMs: Ms): ZoomState {
  for (const z of segment.zooms) {
    if (localMs >= z.at && localMs < z.at + z.dur) {
      const elapsed = localMs - z.at
      let factor = 1
      // A zoom that holds is there at once and stays to its end.
      if (z.ease === 'hold') factor = 1
      else if (z.in_dur > 0 && elapsed < z.in_dur) {
        factor = ease(z.ease, elapsed / z.in_dur)
      } else if (z.out_dur > 0 && elapsed > z.dur - z.out_dur) {
        const outElapsed = elapsed - (z.dur - z.out_dur)
        factor = 1 - ease(z.ease, outElapsed / z.out_dur)
      }
      return {
        scale: 1 + (z.scale - 1) * factor,
        cx: z.cx,
        cy: z.cy,
        active: true,
      }
    }
  }
  return { scale: 1, cx: 0.5, cy: 0.5, active: false }
}

/** Evaluates an overlay's eased keyframed placement at item-local time `localMs`. */
export function overlayPlaceAt(overlay: ReelOverlay, localMs: Ms): Place {
  const keys = overlay.keys
  if (keys.length === 0) return { ...overlay.place }
  const first = keys[0]!
  if (localMs <= first.at) {
    return { x: first.x, y: first.y, scale: first.scale, rotation: first.rotation }
  }
  const last = keys[keys.length - 1]!
  if (localMs >= last.at) {
    return { x: last.x, y: last.y, scale: last.scale, rotation: last.rotation }
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const k0 = keys[i]!
    const k1 = keys[i + 1]!
    if (localMs >= k0.at && localMs < k1.at) {
      const span = k1.at - k0.at
      // Keyframe `k0.ease` eases the segment `[k0, k1]` (matching CSS/WAAPI keyframes).
      const t = span > 0 ? ease(k0.ease, (localMs - k0.at) / span) : 1
      return {
        x: lerp(k0.x, k1.x, t),
        y: lerp(k0.y, k1.y, t),
        scale: lerp(k0.scale, k1.scale, t),
        rotation: lerp(k0.rotation, k1.rotation, t),
      }
    }
  }
  return { ...overlay.place }
}

/** Evaluates overlay opacity (`0..100`) at item-local time `localMs`, including fades. */
export function overlayOpacityAt(overlay: ReelOverlay, localMs: Ms): number {
  if (localMs < 0 || localMs >= overlay.dur) return 0
  let factor = 1
  if (overlay.fade_in > 0 && localMs < overlay.fade_in) {
    factor = Math.min(factor, localMs / overlay.fade_in)
  }
  const rem = overlay.dur - localMs
  if (overlay.fade_out > 0 && rem < overlay.fade_out) {
    factor = Math.min(factor, rem / overlay.fade_out)
  }
  return overlay.opacity * Math.max(0, Math.min(1, factor))
}

/** Evaluates the current frame index (`0..frames-1`) of a sprite overlay, or `null`. */
export function spriteFrameAt(overlay: ReelOverlay, localMs: Ms): number | null {
  if (!overlay.sprite || localMs < 0) return null
  const raw = Math.floor((localMs / 1000) * overlay.sprite.fps)
  return raw % overlay.sprite.frames
}

/** A caption line never holds more words than this, whatever its words ask for. */
const MAX_LINE_WORDS = 8

function cachedCaptionLines(
  words: readonly Word[],
  maxWords: number,
  pauseMs: Ms = CAPTION_PAUSE_MS,
): CachedLines {
  const cap = Math.max(1, Math.floor(maxWords))
  const key = `${cap}:${pauseMs}`
  let byParams = captionLinesCache.get(words)
  const hit = byParams?.get(key)
  if (hit) return hit

  if (words.length === 0) {
    const empty: CachedLines = { lines: [], monotonic: true }
    if (!byParams) captionLinesCache.set(words, (byParams = new Map()))
    byParams.set(key, empty)
    return empty
  }

  const lines: CaptionLine[] = []
  let current: Word[] = [words[0]!]
  let startIndex = 0
  let maxEnd = words[0]!.end
  let monotonic = true

  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1]!
    const w = words[i]!
    const gap = w.at - prev.end
    const breaks =
      w.line === 'same' ? false : w.line === 'new' || current.length >= cap || gap > pauseMs
    if (breaks || current.length >= MAX_LINE_WORDS) {
      const lineAt = current[0]!.at
      if (lines.length > 0 && lineAt < lines[lines.length - 1]!.at) monotonic = false
      lines.push({
        words: current,
        startIndex,
        at: lineAt,
        end: maxEnd,
      })
      current = [w]
      startIndex = i
      maxEnd = w.end
    } else {
      current.push(w)
      if (w.end > maxEnd) maxEnd = w.end
    }
  }

  const lastAt = current[0]!.at
  if (lines.length > 0 && lastAt < lines[lines.length - 1]!.at) monotonic = false
  lines.push({
    words: current,
    startIndex,
    at: lastAt,
    end: maxEnd,
  })

  const entry: CachedLines = { lines, monotonic }
  if (!byParams) captionLinesCache.set(words, (byParams = new Map()))
  byParams.set(key, entry)
  return entry
}

/** Groups sorted caption words into lines by `maxWords`, pauses strictly over `pauseMs` (700 ms) and each word's own `line` mark. */
export function groupCaptionLines(
  words: readonly Word[],
  maxWords: number,
  pauseMs: Ms = CAPTION_PAUSE_MS,
): CaptionLine[] {
  return cachedCaptionLines(words, maxWords, pauseMs).lines
}

function wordLitEnd(words: readonly Word[], i: number): Ms {
  const w = words[i]!
  const next = words[i + 1]
  return next && next.at - w.end <= CAPTION_PAUSE_MS ? Math.max(w.end, next.at) : w.end
}

/** The caption word lit at `t`, or `null`. A word stays lit through a short gap to the next one,
 * as in the export. */
export function wordLitAt(words: readonly Word[], t: Ms): { index: number; word: Word } | null {
  if (!Number.isFinite(t) || words.length === 0) return null
  const { sorted, nonOverlapping } = getWordMeta(words)
  if (sorted) {
    const hi = lastIndexAtOrBefore(words, (w) => w.at, t)
    if (hi < 0) return null
    if (nonOverlapping) {
      const w = words[hi]!
      return t >= w.at && t < wordLitEnd(words, hi) ? { index: hi, word: w } : null
    }
    for (let i = hi; i >= 0; i--) {
      const w = words[i]!
      if (t >= w.at && t < wordLitEnd(words, i)) {
        return { index: i, word: w }
      }
    }
    return null
  }
  let match: { index: number; word: Word } | null = null
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    if (t >= w.at && t < wordLitEnd(words, i)) {
      match = { index: i, word: w }
    }
  }
  return match
}

/** Returns the visible caption line at timeline time `t`, or `null` when off or silent. */
export function captionLineAt(captions: Captions | null, t: Ms): CaptionLine | null {
  if (!captions || !captions.on || !Number.isFinite(t)) return null
  const { lines, monotonic } = cachedCaptionLines(captions.words, captions.max_words)
  if (lines.length === 0) return null
  if (monotonic) {
    const hi = lastIndexAtOrBefore(lines, (line) => line.at, t)
    if (hi < 0) return null
    const line = lines[hi]!
    const next = lines[hi + 1]
    // Matches `ass.rs` (`until = last_end.min(next_at)`).
    const until = next ? Math.min(line.end, next.at) : line.end
    return t >= line.at && t < until ? line : null
  }
  let match: CaptionLine | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const next = lines[i + 1]
    const until = next ? Math.min(line.end, next.at) : line.end
    if (t >= line.at && t < until) {
      match = line
    }
  }
  return match
}

/** Returns everything visible/active on the timeline at `t`. */
export function visibleItemsAt(doc: ReelDoc, t: Ms): VisibleItems {
  const main = activeSegmentsAt(doc.main, t).map((seg) => ({
    ...seg,
    zoom: zoomAt(seg.segment, seg.localMs),
  }))
  const overlays: VisibleOverlay[] = []
  for (const o of doc.overlays) {
    if (t >= o.at && t < o.at + o.dur) {
      const localMs = t - o.at
      overlays.push({
        item: o,
        localMs,
        place: overlayPlaceAt(o, localMs),
        opacity: overlayOpacityAt(o, localMs),
        spriteFrame: spriteFrameAt(o, localMs),
      })
    }
  }
  const texts: VisibleText[] = []
  for (const tx of doc.texts) {
    if (t >= tx.at && t < tx.at + tx.dur) {
      texts.push({ item: tx, localMs: t - tx.at })
    }
  }
  const audio: VisibleAudio[] = []
  for (const a of doc.audio) {
    if (t >= a.at && t < a.at + a.dur) {
      audio.push({ item: a, localMs: t - a.at })
    }
  }
  const captionLine = captionLineAt(doc.captions, t)
  const litWord = doc.captions?.on ? wordLitAt(doc.captions.words, t) : null

  return { main, overlays, texts, audio, captionLine, litWord }
}
