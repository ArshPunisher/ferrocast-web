import {
  layoutMain,
  MAX_REEL,
  MIN_SEGMENT,
  segmentLen,
  type AudioItem,
  type CaptionMode,
  type Colour,
  type Crop,
  type Hex,
  type Key,
  type Layout,
  type Ms,
  type Pane,
  type Place,
  type Rect,
  type ReelDoc,
  type ReelOverlay,
  type Segment,
  type TextItem,
  type TextStyle,
  type Transition,
  type Word,
  type Zoom,
} from '@ferrocast/api'
import { MAX_SOURCE_MS, MIN_TRANSITION_MS, validateReelDoc } from './validate'

export type EditResult = { ok: true; doc: ReelDoc } | { ok: false; reason: string }

export interface SourceSize {
  w: number
  h: number
}

export type LayoutPreset = 'split' | 'face' | 'full' | 'pip'

export interface RippleOpts {
  ripple?: boolean
}

export interface StylePatch {
  id: string
  captionStyle?: TextStyle
  captionMode?: CaptionMode
  captionActive?: Hex
  captionKey?: Hex
  captionX?: number
  captionY?: number
  captionMaxWords?: number
  textStyle?: TextStyle
  colour?: Colour | null
  back?: Layout['back']
  transition?: Transition | null
}

function ok(doc: ReelDoc): EditResult {
  const err = validateReelDoc(doc)
  return err ? { ok: false, reason: err } : { ok: true, doc }
}

function err(reason: string): EditResult {
  return { ok: false, reason }
}

function cloneDoc(doc: ReelDoc): ReelDoc {
  return structuredClone(doc)
}

function collectUsedIds(doc: ReelDoc): Set<string> {
  const used = new Set<string>()
  for (const s of doc.main) used.add(s.id)
  for (const o of doc.overlays) used.add(o.id)
  for (const t of doc.texts) used.add(t.id)
  for (const a of doc.audio) used.add(a.id)
  return used
}

function nextId(doc: ReelDoc, prefix: string, preferred?: string): string {
  const used = collectUsedIds(doc)
  if (preferred && /^[A-Za-z0-9_-]{1,40}$/.test(preferred) && !used.has(preferred)) {
    return preferred
  }
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'item'
  let n = 1
  while (used.has(`${cleanPrefix}_${n}`) || used.has(`${cleanPrefix}${n}`)) {
    n++
  }
  const candidate = `${cleanPrefix}_${n}`
  return candidate.length <= 40 ? candidate : `id_${n}`
}

function clampTransitions(main: Segment[]): Segment[] {
  return main.map((s, i) => {
    if (i === 0 || !s.transition) {
      return i === 0 && s.transition !== null ? { ...s, transition: null } : s
    }
    const prev = main[i - 1]!
    const room = Math.floor(Math.min(segmentLen(prev), segmentLen(s)) / 2)
    if (room < MIN_TRANSITION_MS) {
      return { ...s, transition: null }
    }
    const dur = Math.min(room, Math.max(MIN_TRANSITION_MS, Math.round(s.transition.dur)))
    return dur === s.transition.dur ? s : { ...s, transition: { ...s.transition, dur } }
  })
}

function clampFadePair(a: Ms, b: Ms, dur: Ms): [Ms, Ms] {
  const outB = Math.min(Math.max(0, Math.round(b)), dur)
  const outA = Math.min(Math.max(0, Math.round(a)), Math.max(0, dur - outB))
  return [outA, outB]
}

function clampOverlayKeys(keys: readonly Key[], shiftMs: number, newDur: Ms): Key[] {
  const shifted: Key[] = []
  for (const k of keys) {
    const rawAt = k.at + shiftMs
    const at = Math.min(newDur, Math.max(0, Math.round(rawAt)))
    const prev = shifted[shifted.length - 1]
    if (prev && prev.at === at) {
      // Keep the later keyframe when two collapse onto the boundary.
      shifted[shifted.length - 1] = { ...k, at }
    } else if (!prev || at > prev.at) {
      shifted.push({ ...k, at })
    }
  }
  return shifted
}

function clampOverlayToDur(o: ReelOverlay, newDur: Ms, shiftKeysMs = 0): ReelOverlay {
  const [fade_in, fade_out] = clampFadePair(o.fade_in, o.fade_out, newDur)
  const keys = clampOverlayKeys(o.keys, shiftKeysMs, newDur)
  return { ...o, dur: newDur, fade_in, fade_out, keys }
}

function clampTextToDur(t: TextItem, newDur: Ms): TextItem {
  const [enter_dur, exit_dur] = clampFadePair(t.enter_dur, t.exit_dur, newDur)
  return { ...t, dur: newDur, enter_dur, exit_dur }
}

function clampAudioToDur(a: AudioItem, newDur: Ms): AudioItem {
  const [fade_in, fade_out] = clampFadePair(a.fade_in, a.fade_out, newDur)
  return { ...a, dur: newDur, fade_in, fade_out }
}

function shiftAndClampZooms(zooms: readonly Zoom[], deltaMs: number, segLen: Ms): Zoom[] {
  const out: Zoom[] = []
  for (const z of zooms) {
    const rawStart = z.at + deltaMs
    const rawEnd = rawStart + z.dur
    const start = Math.max(0, Math.round(rawStart))
    const end = Math.min(segLen, Math.round(rawEnd))
    const dur = end - start
    if (dur <= 0) continue
    const [in_dur, out_dur] = clampFadePair(z.in_dur, z.out_dur, dur)
    const prev = out[out.length - 1]
    const safeStart = prev ? Math.max(start, prev.at + prev.dur) : start
    const safeDur = end - safeStart
    if (safeDur <= 0) continue
    const [si, so] = clampFadePair(in_dur, out_dur, safeDur)
    out.push({ ...z, at: safeStart, dur: safeDur, in_dur: si, out_dur: so })
  }
  return out
}

function splitZoomsAt(
  zooms: readonly Zoom[],
  splitLocal: Ms,
  leftLen: Ms,
  rightLen: Ms,
): { left: Zoom[]; right: Zoom[] } {
  const left = shiftAndClampZooms(zooms, 0, Math.min(splitLocal, leftLen))
  const rightRaw: Zoom[] = []
  for (const z of zooms) {
    const zEnd = z.at + z.dur
    if (zEnd <= splitLocal) continue
    const start = Math.max(0, z.at - splitLocal)
    const end = Math.min(rightLen, zEnd - splitLocal)
    const dur = end - start
    if (dur <= 0) continue
    const [in_dur, out_dur] = clampFadePair(z.in_dur, z.out_dur, dur)
    rightRaw.push({ ...z, at: start, dur, in_dur, out_dur })
  }
  return { left, right: shiftAndClampZooms(rightRaw, 0, rightLen) }
}

interface SegPiece {
  oldStart: Ms
  oldIn: Ms
  oldSpeed: number
  oldSegEnd: Ms
  keptOldStart: number
  keptOldEnd: number
  newStart: Ms
  newIn: Ms
  newSpeed: number
}

interface TimelineRegion {
  rStart: number
  rEnd: number
  piece: SegPiece
}

function makeSegPiece(
  oldSeg: Segment,
  oldStart: Ms,
  newSeg: Segment,
  newStart: Ms,
  keptSrcIn = Math.max(oldSeg.in, newSeg.in),
  keptSrcOut = Math.min(oldSeg.out, newSeg.out),
): SegPiece | null {
  if (keptSrcOut <= keptSrcIn) return null
  return {
    oldStart,
    oldIn: oldSeg.in,
    oldSpeed: oldSeg.speed,
    oldSegEnd: oldStart + segmentLen(oldSeg),
    keptOldStart: oldStart + (keptSrcIn - oldSeg.in) / oldSeg.speed,
    keptOldEnd: oldStart + (keptSrcOut - oldSeg.in) / oldSeg.speed,
    newStart,
    newIn: newSeg.in,
    newSpeed: newSeg.speed,
  }
}

// Split overlapping transition zones at their midpoint so each timeline moment has one owner.
function buildRegions(pieces: readonly SegPiece[]): TimelineRegion[] {
  const bounds = pieces.map((p) => ({ start: p.keptOldStart, end: p.keptOldEnd, piece: p }))
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i]!
    const b = bounds[i + 1]!
    if (a.end > b.start) {
      const trMid = (b.piece.oldStart + a.piece.oldSegEnd) / 2
      const split = Math.max(b.start, Math.min(a.end, trMid))
      a.end = Math.min(a.end, split)
      b.start = Math.max(b.start, split)
    }
  }
  return bounds
    .filter((b) => b.end > b.start)
    .map((b) => ({ rStart: b.start, rEnd: b.end, piece: b.piece }))
}

function mapPieceTime(p: SegPiece, t: number): number {
  const src = p.oldIn + (t - p.oldStart) * p.oldSpeed
  return p.newStart + (src - p.newIn) / p.newSpeed
}

function mapTimelineSpan(
  regions: readonly TimelineRegion[],
  at: Ms,
  end: Ms,
  oldTotal: Ms,
  newTotal: Ms,
): { at: Ms; end: Ms; head: number } | null {
  if (end <= at || regions.length === 0) return null
  let firstOldStart = 0
  let firstMappedStart = 0
  let lastMappedEnd = 0
  let prevMappedEnd = 0
  let hasDiscontinuity = false
  let bestLen = -1
  let bestMappedStart = 0
  let bestMappedEnd = 0
  let bestOldStart = 0
  let hitCount = 0

  for (const r of regions) {
    if (r.rEnd <= at) continue
    if (r.rStart >= end) break
    const iStart = Math.max(at, r.rStart)
    const iEnd = Math.min(end, r.rEnd)
    if (iEnd <= iStart) continue
    const mStart = mapPieceTime(r.piece, iStart)
    const mEnd = mapPieceTime(r.piece, iEnd)
    if (hitCount === 0) {
      firstOldStart = iStart
      firstMappedStart = mStart
    } else if (mStart > prevMappedEnd + 4) {
      hasDiscontinuity = true
    }
    prevMappedEnd = mEnd
    lastMappedEnd = mEnd
    hitCount++
    const segMappedLen = mEnd - mStart
    if (segMappedLen > bestLen) {
      bestLen = segMappedLen
      bestOldStart = iStart
      bestMappedStart = mStart
      bestMappedEnd = mEnd
    }
  }

  if (hitCount === 0) return null

  const tailKept = regions[regions.length - 1]!.rEnd >= oldTotal - 0.5
  const overshoot = tailKept && end > oldTotal ? end - oldTotal : 0

  let rawStart: number
  let rawEnd: number
  let head: number
  if (!hasDiscontinuity && lastMappedEnd + overshoot > firstMappedStart) {
    rawStart = firstMappedStart
    rawEnd = lastMappedEnd + overshoot
    head = firstOldStart - at
  } else {
    // When a newly added transition overlap or segment reorder splits the span, keep the dominant slice.
    rawStart = bestMappedStart
    rawEnd = bestMappedEnd
    head = bestOldStart - at
  }

  const mappedAt = Math.max(0, Math.round(rawStart))
  if (mappedAt >= newTotal) return null
  const mappedEnd = Math.max(mappedAt + 1, Math.round(rawEnd))
  return { at: mappedAt, end: mappedEnd, head: Math.max(0, Math.round(head)) }
}

function remapDocTimeline(
  doc: ReelDoc,
  next: ReelDoc,
  pieces: readonly SegPiece[],
  ripple: boolean,
): void {
  const oldTotal = layoutMain(doc.main).total
  const newTotal = layoutMain(next.main).total

  if (!ripple) {
    next.overlays = next.overlays.filter((o) => o.at < newTotal).map((o) => ({ ...o }))
    next.texts = next.texts.filter((t) => t.at < newTotal).map((t) => ({ ...t }))
    next.audio = next.audio.filter((a) => a.at < newTotal).map((a) => ({ ...a }))
    return
  }

  const regions = buildRegions(pieces)

  next.overlays = next.overlays.flatMap((o) => {
    const m = mapTimelineSpan(regions, o.at, o.at + o.dur, oldTotal, newTotal)
    if (!m) return []
    const dur = Math.min(MAX_REEL, m.end - m.at)
    return [{ ...clampOverlayToDur(o, dur, -m.head), at: m.at }]
  })

  next.texts = next.texts.flatMap((t) => {
    const m = mapTimelineSpan(regions, t.at, t.at + t.dur, oldTotal, newTotal)
    if (!m) return []
    const dur = Math.min(MAX_REEL, m.end - m.at)
    return [{ ...clampTextToDur(t, dur), at: m.at }]
  })

  next.audio = next.audio.flatMap((a) => {
    const m = mapTimelineSpan(regions, a.at, a.at + a.dur, oldTotal, newTotal)
    if (!m) return []
    const dur = Math.min(MAX_REEL, m.end - m.at)
    const { loop_offset: prevOffset, ...clamped } = clampAudioToDur(a, dur)
    if (a.loop) {
      const nextOffset = Math.min(MAX_SOURCE_MS, (prevOffset ?? 0) + m.head)
      return [{ ...clamped, at: m.at, ...(nextOffset !== 0 ? { loop_offset: nextOffset } : {}) }]
    }
    return [{ ...clamped, at: m.at, in: a.in + m.head }]
  })

  if (next.captions) {
    const mappedWords = next.captions.words.flatMap((w) => {
      const m = mapTimelineSpan(regions, w.at, w.end, oldTotal, newTotal)
      if (!m) return []
      return [{ ...w, at: m.at, end: Math.max(m.at + 1, m.end) }]
    })
    mappedWords.sort((a, b) => a.at - b.at || a.end - b.end)
    next.captions = { ...next.captions, words: mappedWords }
  }
}

function remap1to1(
  doc: ReelDoc,
  next: ReelDoc,
  oldLayout: ReturnType<typeof layoutMain>,
  ripple: boolean,
): void {
  const newLayout = layoutMain(next.main)
  const pieces = doc.main
    .map((oldSeg, i) =>
      makeSegPiece(oldSeg, oldLayout.starts[i]!, next.main[i]!, newLayout.starts[i]!),
    )
    .filter((p): p is SegPiece => p !== null)
  remapDocTimeline(doc, next, pieces, ripple)
}

// --------------------------------------------------------------------------- Main track edits

/** Splits the segment covering `atMs` into two segments. */
export function splitSegment(doc: ReelDoc, atMs: Ms, newId?: string): EditResult {
  if (!Number.isFinite(atMs)) return err('Pick a valid time to split.')
  const t = Math.round(atMs)
  if (doc.main.length >= 200) return err('A reel has 1 to 200 parts.')

  const { starts, total: oldTotal } = layoutMain(doc.main)
  const hits: number[] = []
  for (let i = 0; i < doc.main.length; i++) {
    const start = starts[i]!
    const end = start + segmentLen(doc.main[i]!)
    if (t > start && t < end) hits.push(i)
  }

  if (hits.length === 0) return err('Move inside a part to split it.')
  if (hits.length > 1) return err('Move outside the transition to split here.')

  const idx = hits[0]!
  const s = doc.main[idx]!
  const start = starts[idx]!
  const localMs = t - start
  const splitSrc = Math.round(s.in + localMs * s.speed)
  if (splitSrc <= s.in || splitSrc >= s.out) {
    return err('Each part must be at least 100 ms long.')
  }

  const leftDraft: Segment = { ...s, out: splitSrc }
  const rightDraft: Segment = {
    ...structuredClone(s),
    id: nextId(doc, `${s.id}_b`, newId),
    in: splitSrc,
    transition: null,
  }
  const leftLen = segmentLen(leftDraft)
  const rightLen = segmentLen(rightDraft)
  if (leftLen < MIN_SEGMENT || rightLen < MIN_SEGMENT) {
    return err('Each part must be at least 100 ms long.')
  }

  const { left: leftZooms, right: rightZooms } = splitZoomsAt(s.zooms, localMs, leftLen, rightLen)
  leftDraft.zooms = leftZooms
  rightDraft.zooms = rightZooms

  const next = cloneDoc(doc)
  const oldNextTrDur = doc.main[idx + 1]?.transition?.dur ?? null
  next.main.splice(idx, 1, leftDraft, rightDraft)
  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)
  const leftTrChanged =
    (leftDraft.transition?.dur ?? null) !== (next.main[idx]!.transition?.dur ?? null)
  const rightTrChanged =
    idx + 2 < next.main.length && oldNextTrDur !== (next.main[idx + 2]!.transition?.dur ?? null)
  if (leftTrChanged || rightTrChanged || newLayout.total !== oldTotal) {
    const pieces: SegPiece[] = []
    for (let i = 0; i < doc.main.length; i++) {
      const oldSeg = doc.main[i]!
      const oldStart = starts[i]!
      if (i < idx) {
        const p = makeSegPiece(oldSeg, oldStart, next.main[i]!, newLayout.starts[i]!)
        if (p) pieces.push(p)
      } else if (i === idx) {
        const pl = makeSegPiece(oldSeg, oldStart, next.main[idx]!, newLayout.starts[idx]!)
        const pr = makeSegPiece(oldSeg, oldStart, next.main[idx + 1]!, newLayout.starts[idx + 1]!)
        if (pl) pieces.push(pl)
        if (pr) pieces.push(pr)
      } else {
        const p = makeSegPiece(oldSeg, oldStart, next.main[i + 1]!, newLayout.starts[i + 1]!)
        if (p) pieces.push(p)
      }
    }
    remapDocTimeline(doc, next, pieces, true)
  }
  return ok(next)
}

/** Trims either the `in` or `out` source edge of `segmentId`, with optional ripple on top items. */
export function trimSegment(
  doc: ReelDoc,
  segmentId: string,
  edge: 'in' | 'out',
  sourceMs: Ms,
  opts: RippleOpts & { maxSourceMs?: Ms } = {},
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  if (!Number.isFinite(sourceMs)) return err('Enter a whole time for the edge.')

  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)
  const s = doc.main[idx]!
  const oldLen = segmentLen(s)
  const targetSrc = Math.round(sourceMs)

  if (edge === 'in') {
    if (targetSrc < 0) return err('The start can not be before the recording.')
    if (targetSrc >= s.out) return err('A part ends before it starts.')
  } else {
    if (opts.maxSourceMs !== undefined && targetSrc > opts.maxSourceMs) {
      return err('That goes past the end of the recording.')
    }
    if (targetSrc <= s.in) return err('A part ends before it starts.')
  }

  const next = cloneDoc(doc)
  const seg = next.main[idx]!
  if (edge === 'in') seg.in = targetSrc
  else seg.out = targetSrc

  const newLen = segmentLen(seg)
  if (newLen < MIN_SEGMENT) return err('A part is too short to show.')

  const deltaLen = newLen - oldLen
  seg.zooms =
    edge === 'in'
      ? shiftAndClampZooms(seg.zooms, deltaLen, newLen)
      : shiftAndClampZooms(seg.zooms, 0, newLen)

  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)
  if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')

  remap1to1(doc, next, oldLayout, ripple)

  return ok(next)
}

/** Moves `segmentId` to `toIndex` on the magnetic main track. */
export function moveSegment(doc: ReelDoc, segmentId: string, toIndex: number): EditResult {
  const from = doc.main.findIndex((s) => s.id === segmentId)
  if (from === -1) return err("That part isn't in this reel.")
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= doc.main.length) {
    return err("Can't move the part there.")
  }

  const oldLayout = layoutMain(doc.main)
  const next = cloneDoc(doc)
  const order = doc.main.map((_, i) => i)
  if (from !== toIndex) {
    const [moved] = next.main.splice(from, 1)
    next.main.splice(toIndex, 0, moved!)
    const [movedIdx] = order.splice(from, 1)
    order.splice(toIndex, 0, movedIdx!)
  }
  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)
  if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')

  const newIdxByOld = new Array<number>(doc.main.length)
  for (let newIdx = 0; newIdx < order.length; newIdx++) {
    newIdxByOld[order[newIdx]!] = newIdx
  }

  const pieces = doc.main
    .map((oldSeg, oldIdx) => {
      const newIdx = newIdxByOld[oldIdx]!
      return makeSegPiece(
        oldSeg,
        oldLayout.starts[oldIdx]!,
        next.main[newIdx]!,
        newLayout.starts[newIdx]!,
      )
    })
    .filter((p): p is SegPiece => p !== null)
  remapDocTimeline(doc, next, pieces, true)
  return ok(next)
}

/** Deletes `segmentId` from the main track, rippling later items by default. */
export function deleteSegment(doc: ReelDoc, segmentId: string, opts: RippleOpts = {}): EditResult {
  if (doc.main.length <= 1) return err('A reel needs at least one part.')
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")

  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)
  const next = cloneDoc(doc)
  next.main.splice(idx, 1)
  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)

  const pieces: SegPiece[] = []
  for (let i = 0; i < doc.main.length; i++) {
    if (i === idx) continue
    const j = i < idx ? i : i - 1
    const p = makeSegPiece(doc.main[i]!, oldLayout.starts[i]!, next.main[j]!, newLayout.starts[j]!)
    if (p) pieces.push(p)
  }
  remapDocTimeline(doc, next, pieces, ripple)

  return ok(next)
}

/** Duplicates `segmentId` immediately after itself on the main track. */
export function duplicateSegment(
  doc: ReelDoc,
  segmentId: string,
  opts: RippleOpts & { newId?: string } = {},
): EditResult {
  if (doc.main.length >= 200) return err('A reel has 1 to 200 parts.')
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")

  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)

  const next = cloneDoc(doc)
  const copy: Segment = {
    ...structuredClone(next.main[idx]!),
    id: nextId(doc, `${segmentId}_copy`, opts.newId),
    transition: null,
  }
  next.main.splice(idx + 1, 0, copy)
  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)
  if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')

  if (ripple) {
    const pieces = doc.main
      .map((oldSeg, i) => {
        const j = i <= idx ? i : i + 1
        return makeSegPiece(oldSeg, oldLayout.starts[i]!, next.main[j]!, newLayout.starts[j]!)
      })
      .filter((p): p is SegPiece => p !== null)
    remapDocTimeline(doc, next, pieces, true)
  }
  return ok(next)
}

/** Changes playback speed (0.25 to 4) of `segmentId`, rescaling zooms and clamping neighbours. */
export function setSegmentSpeed(
  doc: ReelDoc,
  segmentId: string,
  speed: number,
  opts: RippleOpts = {},
): EditResult {
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) return err('Speed: 0.25 to 4.')
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")

  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)
  const oldLen = segmentLen(doc.main[idx]!)

  const next = cloneDoc(doc)
  const seg = next.main[idx]!
  seg.speed = speed
  const newLen = segmentLen(seg)
  if (newLen < MIN_SEGMENT) return err('A part is too short to show.')

  const ratio = newLen / oldLen
  const scaledZooms: Zoom[] = []
  for (const z of seg.zooms) {
    const at = Math.round(z.at * ratio)
    const end = Math.round((z.at + z.dur) * ratio)
    const dur = end - at
    if (dur <= 0 || at >= newLen) continue
    const clampedDur = Math.min(dur, newLen - at)
    const [in_dur, out_dur] = clampFadePair(
      Math.round(z.in_dur * ratio),
      Math.round(z.out_dur * ratio),
      clampedDur,
    )
    scaledZooms.push({ ...z, at, dur: clampedDur, in_dur, out_dur })
  }
  seg.zooms = shiftAndClampZooms(scaledZooms, 0, newLen)
  next.main = clampTransitions(next.main)

  const newLayout = layoutMain(next.main)
  if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')

  remap1to1(doc, next, oldLayout, ripple)

  return ok(next)
}

/** Sets segment volume (0 to 200 percent). */
export function setSegmentVolume(doc: ReelDoc, segmentId: string, volume: number): EditResult {
  if (!Number.isFinite(volume) || volume < 0 || volume > 200) return err('Volume: 0 to 200.')
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  next.main[idx]!.volume = volume
  return ok(next)
}

function mergeCutRanges(ranges: readonly { at: Ms; end: Ms }[], total: Ms): { at: Ms; end: Ms }[] {
  const clean = ranges
    .map((r) => ({
      at: Math.max(0, Math.min(total, Math.round(r.at))),
      end: Math.max(0, Math.min(total, Math.round(r.end))),
    }))
    .filter((r) => r.end > r.at)
    .sort((a, b) => a.at - b.at || a.end - b.end)

  const merged: { at: Ms; end: Ms }[] = []
  for (const r of clean) {
    const prev = merged[merged.length - 1]
    if (prev && r.at <= prev.end) {
      prev.end = Math.max(prev.end, r.end)
    } else {
      merged.push({ ...r })
    }
  }
  return merged
}

/** Cuts one or more timeline `[at, end)` intervals out of the main track as a single edit. */
export function cutTimelineRanges(
  doc: ReelDoc,
  ranges: readonly { at: Ms; end: Ms }[],
  opts: RippleOpts = {},
): EditResult {
  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)
  const cuts = mergeCutRanges(ranges, oldLayout.total)
  if (cuts.length === 0) return err('Pick a non-empty part to cut.')

  const starts = oldLayout.starts
  const ends = doc.main.map((s, i) => starts[i]! + segmentLen(s))
  const nextMain: Segment[] = []
  const keptMeta: { oldIdx: number; keptSrcIn: Ms; keptSrcOut: Ms }[] = []
  let prevSegEndKept = true

  for (let i = 0; i < doc.main.length; i++) {
    const s = doc.main[i]!
    const sStart = starts[i]!
    const sEnd = ends[i]!

    const rawSegCuts: { at: Ms; end: Ms }[] = []
    let dropIncomingTr = i > 0 && s.transition !== null && !prevSegEndKept
    for (const c of cuts) {
      if (i > 0 && s.transition !== null && c.end === sStart) {
        dropIncomingTr = true
      }
      if (c.end <= sStart || c.at >= sEnd) continue
      const touchesPrevTr = i > 0 && s.transition !== null && c.at < ends[i - 1]! && c.end > sStart
      const touchesNextTr =
        i + 1 < doc.main.length &&
        doc.main[i + 1]!.transition !== null &&
        c.end >= starts[i + 1]! &&
        c.at < sEnd
      if (touchesPrevTr) dropIncomingTr = true
      rawSegCuts.push({
        at: touchesPrevTr ? sStart : Math.max(sStart, c.at),
        end: touchesNextTr ? sEnd : Math.min(sEnd, c.end),
      })
    }

    const segCuts = mergeCutRanges(rawSegCuts, sEnd)
    if (segCuts.length === 0) {
      const seg = structuredClone(s)
      if (dropIncomingTr) seg.transition = null
      nextMain.push(seg)
      keptMeta.push({ oldIdx: i, keptSrcIn: s.in, keptSrcOut: s.out })
      prevSegEndKept = true
      continue
    }

    const keptSpans: { at: Ms; end: Ms }[] = []
    let cursor = sStart
    for (const sc of segCuts) {
      if (sc.at > cursor) keptSpans.push({ at: cursor, end: sc.at })
      cursor = Math.max(cursor, sc.end)
    }
    if (cursor < sEnd) keptSpans.push({ at: cursor, end: sEnd })
    prevSegEndKept = keptSpans.length > 0 && keptSpans[keptSpans.length - 1]!.end === sEnd

    for (let k = 0; k < keptSpans.length; k++) {
      const span = keptSpans[k]!
      const isHead = k === 0 && span.at === sStart
      const isTail = span.end === sEnd
      const newIn = isHead ? s.in : Math.round(s.in + (span.at - sStart) * s.speed)
      const newOut = isTail ? s.out : Math.round(s.in + (span.end - sStart) * s.speed)
      const piece: Segment = {
        ...structuredClone(s),
        id: k === 0 ? s.id : nextId({ ...doc, main: [...doc.main, ...nextMain] }, `${s.id}_b`),
        in: newIn,
        out: newOut,
        transition: isHead && !dropIncomingTr ? s.transition : null,
      }
      const pieceLen = segmentLen(piece)
      if (pieceLen < MIN_SEGMENT) {
        return err('Cutting here would leave a part shorter than 100 ms.')
      }
      piece.zooms = shiftAndClampZooms(s.zooms, -(span.at - sStart), pieceLen)
      nextMain.push(piece)
      keptMeta.push({ oldIdx: i, keptSrcIn: piece.in, keptSrcOut: piece.out })
    }
  }

  if (nextMain.length === 0) return err('A reel needs at least one part.')
  if (nextMain.length > 200) return err('A reel has 1 to 200 parts.')

  const next = cloneDoc(doc)
  next.main = clampTransitions(nextMain)
  const newLayout = layoutMain(next.main)
  if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')

  const pieces = keptMeta
    .map((m, j) =>
      makeSegPiece(
        doc.main[m.oldIdx]!,
        starts[m.oldIdx]!,
        next.main[j]!,
        newLayout.starts[j]!,
        m.keptSrcIn,
        m.keptSrcOut,
      ),
    )
    .filter((p): p is SegPiece => p !== null)
  remapDocTimeline(doc, next, pieces, ripple)
  return ok(next)
}

// --------------------------------------------------------------------------- Overlays / Texts / Audio

function addTrackItem<T extends { id: string }>(
  doc: ReelDoc,
  pickList: (d: ReelDoc) => T[],
  prefix: string,
  item: Omit<T, 'id'> & { id?: string },
): EditResult {
  const next = cloneDoc(doc)
  pickList(next).push({ ...structuredClone(item), id: nextId(doc, prefix, item.id) } as T)
  return ok(next)
}

function deleteTrackItem<T extends { id: string }>(
  doc: ReelDoc,
  pickList: (d: ReelDoc) => T[],
  id: string,
  missingMsg: string,
): EditResult {
  const idx = pickList(doc).findIndex((item) => item.id === id)
  if (idx === -1) return err(missingMsg)
  const next = cloneDoc(doc)
  pickList(next).splice(idx, 1)
  return ok(next)
}

function trimTrackSpan<T extends { id: string; at: Ms; dur: Ms }>(
  doc: ReelDoc,
  pickList: (d: ReelDoc) => T[],
  id: string,
  edge: 'start' | 'end',
  boundaryMs: Ms,
  missingMsg: string,
  applyTrim: (cur: T, nextDur: Ms, newAt: Ms, deltaStart: Ms) => T | EditResult,
): EditResult {
  const list = pickList(doc)
  const idx = list.findIndex((item) => item.id === id)
  if (idx === -1) return err(missingMsg)
  if (!Number.isFinite(boundaryMs)) return err('Enter a whole time.')
  const b = Math.round(boundaryMs)
  const cur = list[idx]!
  const end = cur.at + cur.dur
  if (edge === 'start') {
    if (b < 0 || b >= end) return err('An item is outside the reel.')
    const res = applyTrim(cur, end - b, b, b - cur.at)
    if ('ok' in res) return res
    const next = cloneDoc(doc)
    pickList(next)[idx] = res
    return ok(next)
  }
  if (b <= cur.at) return err('An item is outside the reel.')
  const res = applyTrim(cur, b - cur.at, cur.at, 0)
  if ('ok' in res) return res
  const next = cloneDoc(doc)
  pickList(next)[idx] = res
  return ok(next)
}

export function addOverlay(
  doc: ReelDoc,
  item: Omit<ReelOverlay, 'id'> & { id?: string },
): EditResult {
  return addTrackItem<ReelOverlay>(doc, (d) => d.overlays, 'ov', item)
}

export function moveOverlay(
  doc: ReelDoc,
  id: string,
  patch: { at?: Ms; lane?: number; place?: Partial<Place> },
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === id)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const next = cloneDoc(doc)
  const o = next.overlays[idx]!
  if (patch.at !== undefined) o.at = Math.round(patch.at)
  if (patch.lane !== undefined) o.lane = Math.round(patch.lane)
  if (patch.place !== undefined) o.place = { ...o.place, ...patch.place }
  return ok(next)
}

export function trimOverlay(
  doc: ReelDoc,
  id: string,
  edge: 'start' | 'end',
  boundaryMs: Ms,
): EditResult {
  return trimTrackSpan<ReelOverlay>(
    doc,
    (d) => d.overlays,
    id,
    edge,
    boundaryMs,
    "That overlay isn't in this reel.",
    (cur, dur, at, delta) => ({ ...clampOverlayToDur(cur, dur, -delta), at }),
  )
}

export function deleteOverlay(doc: ReelDoc, id: string): EditResult {
  return deleteTrackItem(doc, (d) => d.overlays, id, "That overlay isn't in this reel.")
}

export function addText(doc: ReelDoc, item: Omit<TextItem, 'id'> & { id?: string }): EditResult {
  return addTrackItem<TextItem>(doc, (d) => d.texts, 'tx', item)
}

export function moveText(
  doc: ReelDoc,
  id: string,
  patch: { at?: Ms; lane?: number; place?: Partial<Place>; text?: string },
): EditResult {
  const idx = doc.texts.findIndex((t) => t.id === id)
  if (idx === -1) return err("That text isn't in this reel.")
  const next = cloneDoc(doc)
  const t = next.texts[idx]!
  if (patch.at !== undefined) t.at = Math.round(patch.at)
  if (patch.lane !== undefined) t.lane = Math.round(patch.lane)
  if (patch.place !== undefined) t.place = { ...t.place, ...patch.place }
  if (patch.text !== undefined) t.text = patch.text
  return ok(next)
}

export function trimText(
  doc: ReelDoc,
  id: string,
  edge: 'start' | 'end',
  boundaryMs: Ms,
): EditResult {
  return trimTrackSpan<TextItem>(
    doc,
    (d) => d.texts,
    id,
    edge,
    boundaryMs,
    "That text isn't in this reel.",
    (cur, dur, at) => ({ ...clampTextToDur(cur, dur), at }),
  )
}

export function deleteText(doc: ReelDoc, id: string): EditResult {
  return deleteTrackItem(doc, (d) => d.texts, id, "That text isn't in this reel.")
}

export function addAudio(doc: ReelDoc, item: Omit<AudioItem, 'id'> & { id?: string }): EditResult {
  return addTrackItem<AudioItem>(doc, (d) => d.audio, 'au', item)
}

export function moveAudio(
  doc: ReelDoc,
  id: string,
  patch: { at?: Ms; lane?: number; volume?: number },
): EditResult {
  const idx = doc.audio.findIndex((a) => a.id === id)
  if (idx === -1) return err("That sound isn't in this reel.")
  const next = cloneDoc(doc)
  const a = next.audio[idx]!
  if (patch.at !== undefined) a.at = Math.round(patch.at)
  if (patch.lane !== undefined) a.lane = Math.round(patch.lane)
  if (patch.volume !== undefined) a.volume = patch.volume
  return ok(next)
}

export function trimAudio(
  doc: ReelDoc,
  id: string,
  edge: 'start' | 'end',
  boundaryMs: Ms,
): EditResult {
  return trimTrackSpan<AudioItem>(
    doc,
    (d) => d.audio,
    id,
    edge,
    boundaryMs,
    "That sound isn't in this reel.",
    (cur, dur, at, delta) => {
      const { loop_offset: prevOffset, ...clamped } = clampAudioToDur(cur, dur)
      if (cur.loop) {
        // Below 0: the start was pulled earlier, and what plays after it stays where it was.
        const nextOffset = (prevOffset ?? 0) + delta
        if (Math.abs(nextOffset) > MAX_SOURCE_MS)
          return err("Can't trim past the end of the sound.")
        return { ...clamped, at, ...(nextOffset !== 0 ? { loop_offset: nextOffset } : {}) }
      }
      const nextIn = cur.in + delta
      if (nextIn < 0) return err("Can't trim before the start of the sound.")
      return { ...clamped, at, in: nextIn }
    },
  )
}

export function deleteAudio(doc: ReelDoc, id: string): EditResult {
  return deleteTrackItem(doc, (d) => d.audio, id, "That sound isn't in this reel.")
}

// --------------------------------------------------------------------------- Transitions & Zooms

/** Adds, updates, or removes (`null`) the transition entering `segmentId`, clamped to half the shorter neighbour. */
export function setTransition(
  doc: ReelDoc,
  segmentId: string,
  transition: Transition | null,
  opts: RippleOpts = {},
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  if (idx === 0 && transition !== null) {
    return err("The first part can't have a transition before it.")
  }

  const ripple = opts.ripple !== false
  const oldLayout = layoutMain(doc.main)
  const next = cloneDoc(doc)

  if (transition === null) {
    next.main[idx]!.transition = null
  } else {
    const prevLen = segmentLen(next.main[idx - 1]!)
    const currLen = segmentLen(next.main[idx]!)
    const room = Math.floor(Math.min(prevLen, currLen) / 2)
    if (room < MIN_TRANSITION_MS) return err('A transition is longer than the parts allow.')
    const dur = Math.min(room, Math.max(MIN_TRANSITION_MS, Math.round(transition.dur)))
    next.main[idx]!.transition = { kind: transition.kind, dur }
  }

  remap1to1(doc, next, oldLayout, ripple)
  return ok(next)
}

export function addZoom(doc: ReelDoc, segmentId: string, zoom: Zoom): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  const seg = next.main[idx]!
  const len = segmentLen(seg)
  if (!Number.isFinite(zoom.at) || !Number.isFinite(zoom.dur)) {
    return err('A zoom goes past its part.')
  }
  const at = Math.round(zoom.at)
  const dur = Math.round(zoom.dur)
  if (at < 0 || dur <= 0 || at + dur > len) return err('A zoom goes past its part.')
  const [in_dur, out_dur] = clampFadePair(zoom.in_dur, zoom.out_dur, dur)
  const candidate: Zoom = { ...zoom, at, dur, in_dur, out_dur }
  seg.zooms = [...seg.zooms, candidate].sort((a, b) => a.at - b.at)
  return ok(next)
}

export function updateZoom(
  doc: ReelDoc,
  segmentId: string,
  zoomIndex: number,
  patch: Partial<Zoom>,
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const seg = doc.main[idx]!
  if (!Number.isInteger(zoomIndex) || zoomIndex < 0 || zoomIndex >= seg.zooms.length) {
    return err("That zoom isn't in this part.")
  }
  const next = cloneDoc(doc)
  const nextSeg = next.main[idx]!
  const cur = nextSeg.zooms[zoomIndex]!
  const merged = { ...cur, ...patch }
  const at = Math.round(merged.at)
  const dur = Math.round(merged.dur)
  const [in_dur, out_dur] = clampFadePair(merged.in_dur, merged.out_dur, Math.max(0, dur))
  nextSeg.zooms[zoomIndex] = { ...merged, at, dur, in_dur, out_dur }
  nextSeg.zooms.sort((a, b) => a.at - b.at)
  return ok(next)
}

export function removeZoom(doc: ReelDoc, segmentId: string, zoomIndex: number): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const seg = doc.main[idx]!
  if (!Number.isInteger(zoomIndex) || zoomIndex < 0 || zoomIndex >= seg.zooms.length) {
    return err("That zoom isn't in this part.")
  }
  const next = cloneDoc(doc)
  next.main[idx]!.zooms.splice(zoomIndex, 1)
  return ok(next)
}

// --------------------------------------------------------------------------- Layout & Camera crop

function roundCrop(c: Crop): Crop {
  const w = Math.min(1, Math.max(0.02, Math.round(c.w * 100000) / 100000))
  const h = Math.min(1, Math.max(0.02, Math.round(c.h * 100000) / 100000))
  const x = Math.min(1 - w, Math.max(0, Math.round(c.x * 100000) / 100000))
  const y = Math.min(1 - h, Math.max(0, Math.round(c.y * 100000) / 100000))
  return { x, y, w, h }
}

const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 }

/** The part of `area` (0 to 1 of `src`) that fills `dst` without stretching. */
function coverCrop(src: SourceSize, dst: { w: number; h: number }, area: Crop = WHOLE): Crop {
  if (src.w <= 0 || src.h <= 0 || dst.w <= 0 || dst.h <= 0) return { ...area }
  const have = (src.w * area.w) / (src.h * area.h)
  const want = dst.w / dst.h
  const w = have > want ? (area.w * want) / have : area.w
  const h = have > want ? area.h : (area.h * have) / want
  return roundCrop({ x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h })
}

function containRect(src: SourceSize, canvas: { w: number; h: number }): Rect {
  if (src.w <= 0 || src.h <= 0) return { x: 0, y: 0, w: canvas.w, h: canvas.h }
  const scale = Math.min(canvas.w / src.w, canvas.h / src.h)
  const w = Math.max(2, Math.round(src.w * scale))
  const h = Math.max(2, Math.round(src.h * scale))
  return {
    x: Math.round((canvas.w - w) / 2),
    y: Math.round((canvas.h - h) / 2),
    w,
    h,
  }
}

/**
 * Builds a valid `Layout` for a preset (`split`, `face`, `full`, `pip`) for any canvas and source
 * sizes. `camArea`: where the webcam is inside the main picture, for a recording without a camera
 * file of its own. The engine's `draft.rs` gives the same numbers (`reels-fixtures/layouts.json`).
 */
export function buildLayoutForPreset(
  preset: LayoutPreset,
  canvas: { w: number; h: number },
  sizes: { main: SourceSize; cam?: SourceSize | null },
  existing?: Layout,
  camArea?: Crop | null,
): Layout {
  const cw = canvas.w
  const ch = canvas.h
  const hasCam = Boolean(sizes.cam && sizes.cam.w > 0 && sizes.cam.h > 0)
  const camSrc = hasCam ? sizes.cam! : sizes.main
  const camFrom: Pane['from'] = hasCam ? 'cam' : 'main'
  const area = hasCam ? WHOLE : (camArea ?? WHOLE)
  const colorBack: Layout['back'] =
    existing?.back.kind === 'color' ? existing.back : { kind: 'color', color: '#0a0b0d' }

  switch (preset) {
    case 'split': {
      const camH = Math.max(2, Math.round(ch * 0.375))
      const mainH = Math.max(2, ch - camH)
      const mainDst: Rect = { x: 0, y: camH, w: cw, h: mainH }
      const camDst: Rect = { x: 0, y: 0, w: cw, h: camH }
      return {
        kind: 'split',
        back: colorBack,
        panes: [
          { from: 'main', crop: coverCrop(sizes.main, mainDst), dst: mainDst, radius: 0 },
          { from: camFrom, crop: coverCrop(camSrc, camDst, area), dst: camDst, radius: 0 },
        ],
      }
    }
    case 'face': {
      const dst: Rect = { x: 0, y: 0, w: cw, h: ch }
      return {
        kind: 'face',
        back: colorBack,
        panes: [{ from: camFrom, crop: coverCrop(camSrc, dst, area), dst, radius: 0 }],
      }
    }
    case 'full': {
      const dst = containRect(sizes.main, { w: cw, h: ch })
      const radius = dst.w === cw && dst.h === ch ? 0 : Math.round(cw * 0.022)
      return {
        kind: 'full',
        back: { kind: 'blur' },
        panes: [{ from: 'main', crop: { x: 0, y: 0, w: 1, h: 1 }, dst, radius }],
      }
    }
    case 'pip': {
      const mainDst: Rect = { x: 0, y: 0, w: cw, h: ch }
      const pipW = Math.max(2, Math.round(cw * 0.34))
      const pipH = Math.max(2, Math.round(pipW * 1.15))
      const margin = Math.round(cw * 0.04)
      const pipDst: Rect = { x: cw - pipW - margin, y: margin, w: pipW, h: pipH }
      const radius = Math.round(cw * 0.025)
      return {
        kind: 'pip',
        back: colorBack,
        panes: [
          { from: 'main', crop: coverCrop(sizes.main, mainDst), dst: mainDst, radius: 0 },
          { from: camFrom, crop: coverCrop(camSrc, pipDst, area), dst: pipDst, radius },
        ],
      }
    }
  }
}

/** Changes a segment's layout preset for the given source video sizes. */
export function setSegmentLayout(
  doc: ReelDoc,
  segmentId: string,
  preset: LayoutPreset,
  sizes: { main: SourceSize; cam?: SourceSize | null },
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  const seg = next.main[idx]!
  const camSize = seg.cam ? (sizes.cam ?? sizes.main) : null
  seg.layout = buildLayoutForPreset(
    preset,
    next.canvas,
    { main: sizes.main, cam: camSize },
    seg.layout,
    seg.cam_area,
  )
  return ok(next)
}

function findCameraPaneIndex(seg: Segment): number {
  const explicitCam = seg.layout.panes.findIndex((p) => p.from === 'cam')
  if (explicitCam !== -1) return explicitCam
  if (seg.layout.kind === 'face' && seg.layout.panes.length >= 1) return 0
  if ((seg.layout.kind === 'split' || seg.layout.kind === 'pip') && seg.layout.panes.length >= 2) {
    return seg.layout.panes.length - 1
  }
  return -1
}

/** Changes camera pane crop on `segmentId`, or across all parts that show a camera pane. */
export function setCameraCrop(
  doc: ReelDoc,
  segmentId: string,
  crop: Crop,
  opts: { allParts?: boolean } = {},
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)

  if (opts.allParts) {
    let updated = 0
    for (const seg of next.main) {
      const paneIdx = findCameraPaneIndex(seg)
      if (paneIdx !== -1) {
        seg.layout.panes[paneIdx]!.crop = { ...crop }
        updated++
      }
    }
    if (updated === 0) return err('No part shows a camera pane.')
    return ok(next)
  }

  const target = next.main[idx]!
  const paneIdx = findCameraPaneIndex(target)
  if (paneIdx === -1) return err("This part doesn't show a camera pane.")
  target.layout.panes[paneIdx]!.crop = { ...crop }
  return ok(next)
}

// --------------------------------------------------------------------------- Captions & Styles

export function editCaptionWordText(
  doc: ReelDoc,
  index: number,
  text: string,
  key?: boolean,
): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (!Number.isInteger(index) || index < 0 || index >= doc.captions.words.length) {
    return err("That word isn't in the captions.")
  }
  const next = cloneDoc(doc)
  const w = next.captions!.words[index]!
  const updated: Word = { at: w.at, end: w.end, text }
  if (key ?? w.key) updated.key = true
  next.captions!.words[index] = updated
  return ok(next)
}

export function setCaptionWordTime(doc: ReelDoc, index: number, at: Ms, end: Ms): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (!Number.isInteger(index) || index < 0 || index >= doc.captions.words.length) {
    return err("That word isn't in the captions.")
  }
  const next = cloneDoc(doc)
  const w = next.captions!.words[index]!
  const updated: Word = { at: Math.round(at), end: Math.round(end), text: w.text }
  if (w.key) updated.key = true
  next.captions!.words[index] = updated
  return ok(next)
}

export function mergeCaptionWords(
  doc: ReelDoc,
  fromIndex: number,
  toIndex = fromIndex + 1,
): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  const words = doc.captions.words
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex >= words.length ||
    fromIndex >= toIndex
  ) {
    return err('Pick at least two adjacent words to merge.')
  }
  const slice = words.slice(fromIndex, toIndex + 1)
  const merged: Word = {
    at: slice[0]!.at,
    end: Math.max(...slice.map((w) => w.end)),
    text: slice.map((w) => w.text.trim()).join(' '),
  }
  if (slice.some((w) => w.key)) merged.key = true

  const next = cloneDoc(doc)
  next.captions!.words.splice(fromIndex, slice.length, merged)
  return ok(next)
}

export function splitCaptionWord(
  doc: ReelDoc,
  index: number,
  opts: { charIndex?: number; splitMs?: Ms; parts?: [string, string] } = {},
): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  const words = doc.captions.words
  if (!Number.isInteger(index) || index < 0 || index >= words.length) {
    return err("That word isn't in the captions.")
  }
  const w = words[index]!
  if (w.end - w.at < 2) return err('This word is too short to split.')

  let leftText: string
  let rightText: string
  if (opts.parts) {
    leftText = opts.parts[0].trim()
    rightText = opts.parts[1].trim()
  } else if (opts.charIndex !== undefined) {
    const chars = [...w.text]
    const cut = Math.max(0, Math.min(chars.length, Math.round(opts.charIndex)))
    leftText = chars.slice(0, cut).join('').trim()
    rightText = chars.slice(cut).join('').trim()
  } else {
    const trimmed = w.text.trim()
    const space = trimmed.indexOf(' ')
    if (space !== -1) {
      leftText = trimmed.slice(0, space).trim()
      rightText = trimmed.slice(space + 1).trim()
    } else {
      const chars = [...trimmed]
      if (chars.length < 2) return err("Can't split a single-character word.")
      const mid = Math.ceil(chars.length / 2)
      leftText = chars.slice(0, mid).join('')
      rightText = chars.slice(mid).join('')
    }
  }

  if (!leftText || !rightText) return err("Can't split into an empty word.")

  const leftCount = [...leftText].length
  const totalCount = leftCount + [...rightText].length
  const midMs =
    opts.splitMs !== undefined
      ? Math.round(opts.splitMs)
      : Math.min(
          w.end - 1,
          Math.max(w.at + 1, w.at + Math.round(((w.end - w.at) * leftCount) / totalCount)),
        )
  if (midMs <= w.at || midMs >= w.end) return err('This word is too short to split.')

  const leftWord: Word = { at: w.at, end: midMs, text: leftText }
  const rightWord: Word = { at: midMs, end: w.end, text: rightText }
  if (w.key) {
    leftWord.key = true
    rightWord.key = true
  }

  const next = cloneDoc(doc)
  next.captions!.words.splice(index, 1, leftWord, rightWord)
  return ok(next)
}

/** Deletes caption words by index, optionally also cutting those intervals out of the video. */
export function deleteCaptionWords(
  doc: ReelDoc,
  indices: readonly number[],
  opts: { cutVideo?: boolean; ripple?: boolean } = {},
): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  const valid = new Set(
    indices.filter((i) => Number.isInteger(i) && i >= 0 && i < doc.captions!.words.length),
  )
  if (valid.size === 0) return err('Pick at least one word to delete.')

  if (opts.cutVideo) {
    const ranges = [...valid].map((i) => ({
      at: doc.captions!.words[i]!.at,
      end: doc.captions!.words[i]!.end,
    }))
    const base = cloneDoc(doc)
    base.captions!.words = base.captions!.words.filter((_, i) => !valid.has(i))
    return cutTimelineRanges(base, ranges, { ripple: opts.ripple !== false })
  }

  const next = cloneDoc(doc)
  next.captions!.words = next.captions!.words.filter((_, i) => !valid.has(i))
  return ok(next)
}

/** Applies a style preset to the reel's captions, text items, colour looks, and/or backgrounds. */
export function applyStyle(doc: ReelDoc, style: StylePatch): EditResult {
  const next = cloneDoc(doc)
  next.style = style.id

  if (next.captions) {
    if (style.captionStyle) next.captions.style = structuredClone(style.captionStyle)
    if (style.captionMode !== undefined) next.captions.mode = style.captionMode
    if (style.captionActive !== undefined) next.captions.active = style.captionActive
    if (style.captionKey !== undefined) next.captions.key = style.captionKey
    if (style.captionX !== undefined) next.captions.x = style.captionX
    if (style.captionY !== undefined) next.captions.y = style.captionY
    if (style.captionMaxWords !== undefined) next.captions.max_words = style.captionMaxWords
  }

  if (style.textStyle) {
    next.texts = next.texts.map((t) => ({ ...t, style: structuredClone(style.textStyle!) }))
  }

  if (style.colour !== undefined) {
    next.main = next.main.map((s) => ({
      ...s,
      colour: style.colour ? structuredClone(style.colour) : null,
    }))
  }

  if (style.back) {
    next.main = next.main.map((s) => ({
      ...s,
      layout: { ...s.layout, back: structuredClone(style.back!) },
    }))
  }

  if (style.transition !== undefined) {
    const oldLayout = layoutMain(doc.main)
    next.main = clampTransitions(
      next.main.map((s, i) => ({
        ...s,
        transition: i > 0 && style.transition ? { ...style.transition } : null,
      })),
    )
    remap1to1(doc, next, oldLayout, true)
  }

  return ok(next)
}
