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
  type MarkerColour,
  type Ms,
  type Pane,
  type Place,
  type Rect,
  type ReelDoc,
  type ReelOverlay,
  type Segment,
  type TextItem,
  type TextStyle,
  type Track,
  type TrackId,
  type Transition,
  type Word,
  type Zoom,
} from '@ferrocast/api'
import { groupCaptionLines, overlayPlaceAt } from './time'
import { isSoundTrackId, MAX_SOURCE_MS, MIN_TRANSITION_MS, validateReelDoc } from './validate'

type ReelMarker = NonNullable<ReelDoc['markers']>[number]

export type EditResult = { ok: true; doc: ReelDoc } | { ok: false; reason: string }

export interface SourceSize {
  w: number
  h: number
}

export type LayoutPreset = 'split' | 'face' | 'full' | 'pip'

export interface ChainOpts {
  chain?: boolean
}

export interface RippleOpts extends ChainOpts {
  ripple?: boolean
}

export interface SyncOffset {
  outOfSync: boolean
  offsetMs: Ms
  frames: number
  segmentId: string
  audioId: string
}

export interface TimelineClipboard {
  segments: Segment[]
  overlays: ReelOverlay[]
  texts: TextItem[]
  audio: AudioItem[]
  /** Where each copied part began when it was copied. */
  starts?: Record<string, Ms>
}

export type TrackPropsPatch = Partial<Omit<Track, 'id'>>

export type SelectionTarget =
  | { kind: 'segment'; id: string }
  | { kind: 'overlay'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'audio'; id: string }
  | { kind: 'word'; index: number }
  | { kind: 'transition'; segmentId: string }
  | { kind: 'zoom'; segmentId: string; index: number }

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
  for (const m of doc.markers ?? []) used.add(m.id)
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

/** The movement inside a new span: what lies outside goes, and a key at each cut keeps the place it had there. */
function clampOverlayKeys(o: ReelOverlay, shiftMs: number, newDur: Ms): Key[] {
  const { keys } = o
  if (keys.length === 0) return []
  const from = -Math.round(shiftMs)
  const to = from + newDur
  const out = keys.filter((k) => k.at >= from && k.at <= to).map((k) => ({ ...k, at: k.at - from }))
  const before = keys.filter((k) => k.at < from).at(-1)
  if (before && out[0]?.at !== 0) {
    out.unshift({ ...overlayPlaceAt(o, from), at: 0, ease: before.ease })
  }
  const after = keys.find((k) => k.at > to)
  if (after && out.at(-1)?.at !== newDur) {
    out.push({ ...overlayPlaceAt(o, to), at: newDur, ease: after.ease })
  }
  return out
}

function clampOverlayToDur(o: ReelOverlay, newDur: Ms, shiftKeysMs = 0): ReelOverlay {
  const [fade_in, fade_out] = clampFadePair(o.fade_in, o.fade_out, newDur)
  return { ...o, dur: newDur, fade_in, fade_out, keys: clampOverlayKeys(o, shiftKeysMs, newDur) }
}

function clampTextToDur(t: TextItem, newDur: Ms): TextItem {
  const [enter_dur, exit_dur] = clampFadePair(t.enter_dur, t.exit_dur, newDur)
  return { ...t, dur: newDur, enter_dur, exit_dur }
}

/** A copy that starts its loop from the beginning. */
function withoutLoopOffset(a: AudioItem): AudioItem {
  const { loop_offset: _offset, ...rest } = structuredClone(a)
  return rest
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

interface RemapContext {
  touchedSegId?: string
  chain?: boolean
  handledAudioIds?: ReadonlySet<string>
}

function translateLinkedAudioItem(a: AudioItem, deltaMs: Ms, newTotal: Ms): AudioItem | null {
  if (deltaMs === 0 && a.at < newTotal) return { ...a }
  let at = a.at + deltaMs
  let dur = a.dur
  let nextIn = a.in
  let loop: { loop_offset?: Ms } = {}
  if (at < 0) {
    const cutHead = -at
    if (cutHead >= dur) return null
    at = 0
    dur = dur - cutHead
    if (a.loop) {
      loop = { loop_offset: (a.loop_offset ?? 0) + cutHead }
    } else {
      nextIn = Math.min(MAX_SOURCE_MS, a.in + Math.round(cutHead * (a.speed ?? 1)))
    }
  }
  if (at >= newTotal) {
    at = Math.max(0, newTotal - 1)
  }
  dur = Math.min(MAX_REEL, Math.max(1, dur))
  const clamped = clampAudioToDur({ ...a, ...loop, in: nextIn }, dur)
  return { ...clamped, at }
}

function remapDocTimeline(
  doc: ReelDoc,
  next: ReelDoc,
  pieces: readonly SegPiece[],
  ripple: boolean,
  ctx: RemapContext = {},
): void {
  const oldLayout = layoutMain(doc.main)
  const newLayout = layoutMain(next.main)
  const oldTotal = oldLayout.total
  const newTotal = newLayout.total

  const regions = buildRegions(pieces)
  const oldStartById = new Map<string, { seg: Segment; start: Ms }>()
  for (let i = 0; i < doc.main.length; i++) {
    oldStartById.set(doc.main[i]!.id, { seg: doc.main[i]!, start: oldLayout.starts[i]! })
  }
  const newStartById = new Map<string, { seg: Segment; start: Ms }>()
  for (let i = 0; i < next.main.length; i++) {
    newStartById.set(next.main[i]!.id, { seg: next.main[i]!, start: newLayout.starts[i]! })
  }

  const pieceCountsByOldStart = new Map<Ms, number>()
  for (const p of pieces) {
    pieceCountsByOldStart.set(p.oldStart, (pieceCountsByOldStart.get(p.oldStart) ?? 0) + 1)
  }

  const isIntactTranslation = (segId: string): { delta: Ms } | null => {
    const o = oldStartById.get(segId)
    const n = newStartById.get(segId)
    if (!o || !n) return null
    if (o.seg.in !== n.seg.in || o.seg.out !== n.seg.out || o.seg.speed !== n.seg.speed) return null
    if ((pieceCountsByOldStart.get(o.start) ?? 0) > 1) return null
    return { delta: n.start - o.start }
  }

  if (!ripple) {
    next.overlays = next.overlays.filter((o) => o.at < newTotal).map((o) => ({ ...o }))
    next.texts = next.texts.filter((t) => t.at < newTotal).map((t) => ({ ...t }))
    next.audio = next.audio.flatMap((a) => {
      if (ctx.handledAudioIds?.has(a.id)) return [{ ...a }]
      if (a.link && a.link === ctx.touchedSegId && ctx.chain === false) return [{ ...a }]
      // The chain is stronger than "leave the rest where it is": the picture moved, so its sound does.
      const follows = a.link ? isIntactTranslation(a.link) : null
      if (follows) {
        const moved = translateLinkedAudioItem(a, follows.delta, newTotal)
        return moved ? [moved] : []
      }
      return a.at < newTotal ? [{ ...a }] : []
    })
    return
  }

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
    if (ctx.handledAudioIds?.has(a.id)) return [{ ...a }]
    if (a.link) {
      if (a.link === ctx.touchedSegId && ctx.chain === false) {
        return a.at < newTotal ? [{ ...a }] : []
      }
      const tr = isIntactTranslation(a.link)
      if (tr) {
        const moved = translateLinkedAudioItem(a, tr.delta, newTotal)
        return moved ? [moved] : []
      }
    }
    const m = mapTimelineSpan(regions, a.at, a.at + a.dur, oldTotal, newTotal)
    if (!m) return []
    const dur = Math.min(MAX_REEL, m.end - m.at)
    const speed = a.speed ?? 1
    const { loop_offset: prevOffset, ...clamped } = clampAudioToDur(a, dur)
    if (a.loop) {
      const nextOffset = Math.min(MAX_SOURCE_MS, (prevOffset ?? 0) + m.head)
      return [{ ...clamped, at: m.at, ...(nextOffset !== 0 ? { loop_offset: nextOffset } : {}) }]
    }
    return [
      { ...clamped, at: m.at, in: Math.min(MAX_SOURCE_MS, a.in + Math.round(m.head * speed)) },
    ]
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
  ctx: RemapContext = {},
): void {
  const newLayout = layoutMain(next.main)
  const pieces = doc.main
    .map((oldSeg, i) =>
      makeSegPiece(oldSeg, oldLayout.starts[i]!, next.main[i]!, newLayout.starts[i]!),
    )
    .filter((p): p is SegPiece => p !== null)
  remapDocTimeline(doc, next, pieces, ripple, ctx)
}

const LOCKED = 'This track is locked.'

/** A linked edit needs both sides unlocked (D29): true when a sound tied to this part is on a locked track. */
function linkedSoundLocked(doc: ReelDoc, segId: string): boolean {
  return doc.audio.some(
    (a) => a.link === segId && isTrackLocked(doc, a.voice ? 'sound' : `audio:${a.lane}`),
  )
}

function applySplitLinkedAudio(
  next: ReelDoc,
  segId: string,
  rightSegId: string,
  atMs: Ms,
  preferredAudioId?: string,
): Set<string> {
  const handled = new Set<string>()
  const added: AudioItem[] = []
  const usedIds = collectUsedIds(next)
  const allocAudioId = (seed: string, pref?: string): string => {
    if (pref && /^[A-Za-z0-9_-]{1,40}$/.test(pref) && !usedIds.has(pref)) {
      usedIds.add(pref)
      return pref
    }
    const clean = seed.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'au'
    let n = 1
    while (usedIds.has(`${clean}_${n}`) || usedIds.has(`${clean}${n}`)) n++
    const out = `${clean}_${n}`.slice(0, 40)
    usedIds.add(out)
    return out
  }

  let firstSplit = true
  for (let i = 0; i < next.audio.length; i++) {
    const a = next.audio[i]!
    if (a.link !== segId) continue
    const end = a.at + a.dur
    if (atMs > a.at && atMs < end) {
      const leftDur = atMs - a.at
      const rightDur = end - atMs
      const speed = a.speed ?? 1
      const leftFadeIn = Math.min(a.fade_in, leftDur)
      const rightFadeOut = Math.min(a.fade_out, rightDur)
      const leftItem: AudioItem = {
        ...a,
        dur: leftDur,
        fade_in: leftFadeIn,
        fade_out: 0,
      }
      const rightIn = a.loop ? a.in : Math.min(MAX_SOURCE_MS, a.in + Math.round(leftDur * speed))
      const rightOffset = a.loop
        ? ((a.loop_offset ?? 0) + leftDur) % Math.max(1, MAX_SOURCE_MS)
        : undefined
      const rightItem: AudioItem = {
        ...withoutLoopOffset(a),
        id: allocAudioId(`${a.id}_b`, firstSplit ? preferredAudioId : undefined),
        at: atMs,
        dur: rightDur,
        in: rightIn,
        fade_in: 0,
        fade_out: rightFadeOut,
        ...(rightOffset ? { loop_offset: rightOffset } : {}),
        link: rightSegId,
      }
      firstSplit = false
      next.audio[i] = leftItem
      added.push(rightItem)
      handled.add(leftItem.id)
      handled.add(rightItem.id)
    } else if (a.at >= atMs) {
      next.audio[i] = { ...a, link: rightSegId }
      handled.add(a.id)
    } else {
      handled.add(a.id)
    }
  }
  if (added.length > 0) next.audio.push(...added)
  return handled
}

// --------------------------------------------------------------------------- Main track edits

/** Splits the segment covering `atMs` into two segments. */
export function splitSegment(
  doc: ReelDoc,
  atMs: Ms,
  newIdOrOpts?: string | (ChainOpts & { newId?: string; newAudioId?: string }),
): EditResult {
  const opts = typeof newIdOrOpts === 'string' ? { newId: newIdOrOpts } : (newIdOrOpts ?? {})
  const chain = opts.chain !== false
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
  if (chain && linkedSoundLocked(doc, s.id)) return err(LOCKED)
  const start = starts[idx]!
  const localMs = t - start
  const splitSrc = Math.round(s.in + localMs * s.speed)
  if (splitSrc <= s.in || splitSrc >= s.out) {
    return err('Each part must be at least 100 ms long.')
  }

  const leftDraft: Segment = { ...s, out: splitSrc }
  const rightDraft: Segment = {
    ...structuredClone(s),
    id: nextId(doc, `${s.id}_b`, opts.newId),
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
  const handledAudioIds = chain
    ? applySplitLinkedAudio(next, s.id, rightDraft.id, t, opts.newAudioId)
    : undefined

  const newLayout = layoutMain(next.main)
  // A short half can shorten the transition beside it, and then both halves start a little later.
  if (handledAudioIds?.size) {
    next.audio = next.audio.map((a) => {
      const by =
        a.link === s.id
          ? newLayout.starts[idx]! - start
          : a.link === rightDraft.id
            ? newLayout.starts[idx + 1]! - t
            : 0
      return by === 0 ? a : (translateLinkedAudioItem(a, by, newLayout.total) ?? a)
    })
  }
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
    remapDocTimeline(doc, next, pieces, true, {
      touchedSegId: s.id,
      chain,
      ...(handledAudioIds ? { handledAudioIds } : {}),
    })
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
  const chain = opts.chain !== false
  if (chain && linkedSoundLocked(doc, segmentId)) return err(LOCKED)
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

  const handledAudioIds = new Set<string>()
  if (chain) {
    const segShift = newLayout.starts[idx]! - oldLayout.starts[idx]!
    for (let i = 0; i < next.audio.length; i++) {
      const a = next.audio[i]!
      if (a.link !== segmentId) continue
      const aSpeed = a.speed ?? 1
      if (edge === 'in') {
        const dTime = Math.round((seg.in - s.in) / s.speed)
        const nextDur = a.dur - dTime
        const nextIn = a.loop ? a.in : a.in + Math.round(dTime * aSpeed)
        if (nextDur < 1) return err('A sound is too short to trim that far.')
        if (nextIn < 0) return err("Can't trim before the start of the sound.")
        if (nextIn + Math.round(nextDur * aSpeed) > MAX_SOURCE_MS) {
          return err('A sound starts past the end of its file.')
        }
        next.audio[i] = {
          ...clampAudioToDur({ ...a, in: nextIn }, nextDur),
          at: Math.max(0, a.at + segShift),
        }
      } else {
        const dDur = Math.round((seg.out - s.out) / s.speed)
        const nextDur = a.dur + dDur
        if (nextDur < 1) return err('A sound is too short to trim that far.')
        if (a.in + Math.round(nextDur * aSpeed) > MAX_SOURCE_MS) {
          return err('A sound starts past the end of its file.')
        }
        next.audio[i] = {
          ...clampAudioToDur(a, nextDur),
          at: Math.max(0, a.at + segShift),
        }
      }
      handledAudioIds.add(a.id)
    }
  }

  remap1to1(doc, next, oldLayout, ripple, {
    touchedSegId: segmentId,
    chain,
    handledAudioIds,
  })

  return ok(next)
}

/** Moves `segmentId` to `toIndex` on the magnetic main track. */
export function moveSegment(
  doc: ReelDoc,
  segmentId: string,
  toIndex: number,
  opts: ChainOpts = {},
): EditResult {
  const from = doc.main.findIndex((s) => s.id === segmentId)
  if (from === -1) return err("That part isn't in this reel.")
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= doc.main.length) {
    return err("Can't move the part there.")
  }

  const chain = opts.chain !== false
  if (chain && linkedSoundLocked(doc, segmentId)) return err(LOCKED)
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
  remapDocTimeline(doc, next, pieces, true, { touchedSegId: segmentId, chain })
  return ok(next)
}

/** Deletes `segmentId` from the main track, rippling later items by default. */
export function deleteSegment(doc: ReelDoc, segmentId: string, opts: RippleOpts = {}): EditResult {
  if (doc.main.length <= 1) return err('A reel needs at least one part.')
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")

  const ripple = opts.ripple !== false
  const chain = opts.chain !== false
  if (chain && linkedSoundLocked(doc, segmentId)) return err(LOCKED)
  const oldLayout = layoutMain(doc.main)
  const next = cloneDoc(doc)
  next.main.splice(idx, 1)
  next.main = clampTransitions(next.main)
  const newLayout = layoutMain(next.main)

  // Off the chain the part's sound stays exactly where it is, unless the reel now ends before it.
  const handledAudioIds = new Set<string>()
  next.audio = next.audio.flatMap((a) => {
    if (a.link !== segmentId) return [a]
    if (chain || a.at >= newLayout.total) return []
    const { link: _link, ...own } = a
    handledAudioIds.add(a.id)
    return [own]
  })

  const pieces: SegPiece[] = []
  for (let i = 0; i < doc.main.length; i++) {
    if (i === idx) continue
    const j = i < idx ? i : i - 1
    const p = makeSegPiece(doc.main[i]!, oldLayout.starts[i]!, next.main[j]!, newLayout.starts[j]!)
    if (p) pieces.push(p)
  }
  remapDocTimeline(doc, next, pieces, ripple, { touchedSegId: segmentId, chain, handledAudioIds })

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
  const chain = opts.chain !== false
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

  const pieces = doc.main
    .map((oldSeg, i) => {
      const j = i <= idx ? i : i + 1
      return makeSegPiece(oldSeg, oldLayout.starts[i]!, next.main[j]!, newLayout.starts[j]!)
    })
    .filter((p): p is SegPiece => p !== null)
  remapDocTimeline(doc, next, pieces, ripple, { chain })

  if (chain) {
    const oldStart = oldLayout.starts[idx]!
    const copyStart = newLayout.starts[idx + 1]!
    const clonedVoices: AudioItem[] = []
    for (const a of doc.audio) {
      if (a.link !== segmentId) continue
      const at = Math.max(0, Math.min(newLayout.total - 1, copyStart + (a.at - oldStart)))
      clonedVoices.push({
        ...structuredClone(a),
        id: nextId({ ...next, audio: [...next.audio, ...clonedVoices] }, `${a.id}_copy`),
        at,
        link: copy.id,
      })
    }
    if (clonedVoices.length > 0) next.audio.push(...clonedVoices)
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
  const chain = opts.chain !== false
  if (chain && linkedSoundLocked(doc, segmentId)) return err(LOCKED)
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

  const handledAudioIds = new Set<string>()
  if (chain) {
    // A sound that starts inside the part stays beside the same moment of the picture.
    const beside = doc.main[idx]!.speed / speed
    for (let i = 0; i < next.audio.length; i++) {
      const a = next.audio[i]!
      if (a.link !== segmentId || !a.voice) continue
      const oldSpeed = a.speed ?? 1
      const nextDur = Math.max(1, Math.round((a.dur * oldSpeed) / speed))
      const [fade_in, fade_out] = clampFadePair(
        Math.round(a.fade_in * (nextDur / a.dur)),
        Math.round(a.fade_out * (nextDur / a.dur)),
        nextDur,
      )
      next.audio[i] = {
        ...a,
        at: Math.max(
          0,
          newLayout.starts[idx]! + Math.round((a.at - oldLayout.starts[idx]!) * beside),
        ),
        dur: nextDur,
        ...(speed !== 1 ? { speed } : {}),
        fade_in,
        fade_out,
      }
      if (speed === 1) delete next.audio[i]!.speed
      handledAudioIds.add(a.id)
    }
  }

  remap1to1(doc, next, oldLayout, ripple, {
    touchedSegId: segmentId,
    chain,
    handledAudioIds,
  })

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
/**
 * Cuts the stream's sound exactly as its part was cut, so every piece of video keeps its own piece of
 * sound. Music is left to the general rule: it goes on playing under the cut.
 */
function cutVoices(
  doc: ReelDoc,
  next: ReelDoc,
  cuts: readonly { at: Ms; end: Ms }[],
  spans: readonly { oldIdx: number; id: string; at: Ms; end: Ms; newStart: Ms }[],
  pieces: readonly SegPiece[],
  ripple: boolean,
): Set<string> {
  const handled = new Set<string>()
  const oldTotal = layoutMain(doc.main).total
  const newTotal = layoutMain(next.main).total
  const regions = buildRegions(pieces)
  const used = collectUsedIds(next)
  const newId = (from: string): string => {
    let n = 1
    while (used.has(`${from.slice(0, 32)}_b_${n}`)) n++
    const id = `${from.slice(0, 32)}_b_${n}`
    used.add(id)
    return id
  }

  next.audio = next.audio.flatMap((a) => {
    if (!a.voice) return [a]
    const own = spans.filter((p) => doc.main[p.oldIdx]!.id === a.link)
    if (own.length === 0 && !ripple) return [a]
    const end = a.at + a.dur
    // What the part itself lost beside a transition goes too.
    const gaps = own.slice(1).map((p, i) => ({ at: own[i]!.end, end: p.at }))
    const kept: { at: Ms; end: Ms }[] = []
    let cursor = a.at
    for (const c of mergeCutRanges([...cuts, ...gaps], Math.max(oldTotal, end))) {
      if (c.end <= a.at || c.at >= end) continue
      if (c.at > cursor) kept.push({ at: cursor, end: c.at })
      cursor = Math.max(cursor, c.end)
    }
    if (cursor < end) kept.push({ at: cursor, end })

    let first = true
    const speed = a.speed ?? 1
    return kept.flatMap((k) => {
      const overlap = (p: { at: Ms; end: Ms }) => Math.min(k.end, p.end) - Math.max(k.at, p.at)
      const mine = own.filter((p) => overlap(p) > 0).sort((x, y) => overlap(y) - overlap(x))[0]
      let from = k.at
      let at: Ms
      let dur = k.end - k.at
      if (mine) {
        at = mine.newStart + (k.at - mine.at)
      } else {
        const m = mapTimelineSpan(regions, k.at, k.end, oldTotal, newTotal)
        if (!m) return []
        at = m.at
        from = k.at + m.head
        dur = m.end - m.at
      }
      if (at < 0) {
        from -= at
        dur += at
        at = 0
      }
      if (dur < 1 || at >= newTotal) return []
      const item: AudioItem = {
        ...clampAudioToDur(
          {
            ...a,
            in: Math.min(MAX_SOURCE_MS, a.in + Math.round((from - a.at) * speed)),
            fade_in: from === a.at ? a.fade_in : 0,
            fade_out: k.end === end ? a.fade_out : 0,
          },
          dur,
        ),
        id: first ? a.id : newId(a.id),
        at,
      }
      first = false
      if (mine) item.link = mine.id
      else delete item.link
      handled.add(item.id)
      return [item]
    })
  })
  return handled
}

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
  const keptMeta: { oldIdx: number; keptSrcIn: Ms; keptSrcOut: Ms; at: Ms; end: Ms }[] = []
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
    if (segCuts.length > 0 && linkedSoundLocked(doc, s.id)) return err(LOCKED)
    if (segCuts.length === 0) {
      const seg = structuredClone(s)
      if (dropIncomingTr) seg.transition = null
      nextMain.push(seg)
      keptMeta.push({ oldIdx: i, keptSrcIn: s.in, keptSrcOut: s.out, at: sStart, end: sEnd })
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
      keptMeta.push({
        oldIdx: i,
        keptSrcIn: piece.in,
        keptSrcOut: piece.out,
        at: span.at,
        end: span.end,
      })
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
  const spans = keptMeta.map((m, j) => ({
    oldIdx: m.oldIdx,
    id: next.main[j]!.id,
    at: m.at,
    end: m.end,
    newStart: newLayout.starts[j]!,
  }))
  const handledAudioIds = cutVoices(doc, next, cuts, spans, pieces, ripple)
  remapDocTimeline(doc, next, pieces, ripple, { handledAudioIds })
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
  patch: { at?: Ms; lane?: number; volume?: number; fade_in?: Ms; fade_out?: Ms; speed?: number },
  opts: ChainOpts = {},
): EditResult {
  const idx = doc.audio.findIndex((a) => a.id === id)
  if (idx === -1) return err("That sound isn't in this reel.")

  const chain = opts.chain !== false
  const cur = doc.audio[idx]!

  let baseDoc = doc
  if (chain && cur.link && patch.at !== undefined) {
    if (isTrackLocked(doc, 'video')) return err(LOCKED)
    const { starts } = layoutMain(doc.main)
    const segIdx = doc.main.findIndex((s) => s.id === cur.link)
    if (segIdx !== -1 && doc.main.length > 1) {
      const targetAt = Math.round(patch.at)
      let bestIdx = segIdx
      let bestDist = Infinity
      for (let i = 0; i < doc.main.length; i++) {
        const sStart = starts[i]!
        const sMid = sStart + segmentLen(doc.main[i]!) / 2
        if (Math.abs(targetAt - sMid) < bestDist) {
          bestDist = Math.abs(targetAt - sMid)
          bestIdx = i
        }
      }
      if (bestIdx !== segIdx) {
        const movedSeg = moveSegment(doc, cur.link, bestIdx, { chain: true })
        if (!movedSeg.ok) return movedSeg
        baseDoc = movedSeg.doc
      } else if (targetAt !== cur.at) {
        return err('Turn the chain off to move this sound on its own.')
      }
    }
  }

  const next = cloneDoc(baseDoc)
  const aIdx = next.audio.findIndex((x) => x.id === id)
  if (aIdx === -1) return ok(next)
  const a = next.audio[aIdx]!
  if (patch.at !== undefined && !(chain && cur.link)) {
    a.at = Math.round(patch.at)
  }
  if (patch.lane !== undefined) a.lane = Math.round(patch.lane)
  if (patch.volume !== undefined) a.volume = Math.min(200, Math.max(0, Math.round(patch.volume)))
  if (patch.speed !== undefined) a.speed = patch.speed
  if (patch.fade_in !== undefined) {
    a.fade_in = Math.min(a.dur, Math.max(0, Math.round(patch.fade_in)))
    a.fade_out = Math.min(a.fade_out, Math.max(0, a.dur - a.fade_in))
  }
  if (patch.fade_out !== undefined) {
    a.fade_out = Math.min(a.dur, Math.max(0, Math.round(patch.fade_out)))
    a.fade_in = Math.min(a.fade_in, Math.max(0, a.dur - a.fade_out))
  }
  return ok(next)
}

export function trimAudio(
  doc: ReelDoc,
  id: string,
  edge: 'start' | 'end',
  boundaryMs: Ms,
  opts: RippleOpts = {},
): EditResult {
  const cur = doc.audio.find((a) => a.id === id)
  if (!cur) return err("That sound isn't in this reel.")
  if (!Number.isFinite(boundaryMs)) return err('Enter a whole time.')

  const chain = opts.chain !== false
  if (chain && cur.link) {
    const seg = doc.main.find((s) => s.id === cur.link)
    if (seg) {
      if (isTrackLocked(doc, 'video')) return err(LOCKED)
      const b = Math.round(boundaryMs)
      if (edge === 'start') {
        const deltaMs = b - cur.at
        const newSrcIn = seg.in + Math.round(deltaMs * seg.speed)
        return trimSegment(doc, seg.id, 'in', newSrcIn, {
          ripple: opts.ripple !== false,
          chain: true,
        })
      }
      const deltaDur = b - (cur.at + cur.dur)
      const newSrcOut = seg.out + Math.round(deltaDur * seg.speed)
      return trimSegment(doc, seg.id, 'out', newSrcOut, {
        ripple: opts.ripple !== false,
        chain: true,
      })
    }
  }

  return trimTrackSpan<AudioItem>(
    doc,
    (d) => d.audio,
    id,
    edge,
    boundaryMs,
    "That sound isn't in this reel.",
    (item, dur, at, delta) => {
      const { loop_offset: prevOffset, ...clamped } = clampAudioToDur(item, dur)
      if (item.loop) {
        // Below 0: the start was pulled earlier, and what plays after it stays where it was.
        const nextOffset = (prevOffset ?? 0) + delta
        if (Math.abs(nextOffset) > MAX_SOURCE_MS) {
          return err("Can't trim past the end of the sound.")
        }
        return { ...clamped, at, ...(nextOffset !== 0 ? { loop_offset: nextOffset } : {}) }
      }
      const speed = item.speed ?? 1
      const nextIn = item.in + Math.round(delta * speed)
      if (nextIn < 0) return err("Can't trim before the start of the sound.")
      if (nextIn + Math.round(dur * speed) > MAX_SOURCE_MS) {
        return err("Can't trim past the end of the sound.")
      }
      return { ...clamped, at, in: nextIn }
    },
  )
}

/** Only the sound goes, chained or not: nobody who removes a sound wants to lose the video (D26). */
export function deleteAudio(doc: ReelDoc, id: string): EditResult {
  return deleteTrackItem(doc, (d) => d.audio, id, "That sound isn't in this reel.")
}

/** D24/D32: Takes a segment's own stream sound out onto the `sound` track as a linked `voice` item. */
export function detachSegmentSound(
  doc: ReelDoc,
  segmentId: string,
  opts: { newId?: string } = {},
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That part isn't in this reel.")
  const seg = doc.main[idx]!
  if (seg.detached) return err("This part's sound is already on its own track.")

  const { starts } = layoutMain(doc.main)
  const dur = segmentLen(seg)
  const rawFadeIn = idx > 0 && seg.transition ? seg.transition.dur : 0
  const nextSeg = doc.main[idx + 1]
  const rawFadeOut = nextSeg?.transition ? nextSeg.transition.dur : 0
  const [fade_in, fade_out] = clampFadePair(rawFadeIn, rawFadeOut, dur)

  const voiceItem: AudioItem = {
    id: nextId(doc, `${seg.id}_sound`, opts.newId),
    media: seg.media,
    lane: 0,
    at: starts[idx]!,
    in: seg.in,
    dur,
    ...(seg.speed !== 1 ? { speed: seg.speed } : {}),
    volume: seg.volume,
    fade_in,
    fade_out,
    loop: false,
    duck: false,
    voice: true,
    link: seg.id,
  }

  const next = cloneDoc(doc)
  next.main[idx]!.detached = true
  next.audio.push(voiceItem)
  return ok(next)
}

/** D25: Returns sync offset in ms and frames for a linked voice item, or null when unlinked / non-voice. */
export function getAudioSyncOffset(doc: ReelDoc, audioOrId: AudioItem | string): SyncOffset | null {
  const a = typeof audioOrId === 'string' ? doc.audio.find((x) => x.id === audioOrId) : audioOrId
  if (!a || !a.link) return null
  const segIdx = doc.main.findIndex((s) => s.id === a.link)
  if (segIdx === -1) return null
  const seg = doc.main[segIdx]!
  if (!a.voice || a.media !== seg.media) return null

  const { starts } = layoutMain(doc.main)
  const segStart = starts[segIdx]!
  const aSpeed = a.speed ?? 1
  const expectedAt = segStart + Math.round((a.in - seg.in) / aSpeed)
  const rawOffsetMs = a.at - expectedAt
  const speedMismatch = Math.abs(aSpeed - seg.speed) > 0.0001
  const outOfSync = speedMismatch || Math.abs(rawOffsetMs) > 2
  const fps = doc.canvas.fps || 30
  let frames = Math.round((rawOffsetMs * fps) / 1000)
  if (outOfSync && frames === 0 && rawOffsetMs !== 0) {
    frames = rawOffsetMs > 0 ? 1 : -1
  }
  return {
    outOfSync,
    offsetMs: outOfSync ? rawOffsetMs : 0,
    frames: outOfSync ? frames : 0,
    segmentId: seg.id,
    audioId: a.id,
  }
}

/** D25: Links an existing audio item to `segmentId`. */
export function linkAudioToSegment(doc: ReelDoc, audioId: string, segmentId: string): EditResult {
  const aIdx = doc.audio.findIndex((a) => a.id === audioId)
  if (aIdx === -1) return err("That sound isn't in this reel.")
  if (!doc.main.some((s) => s.id === segmentId)) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  next.audio[aIdx]!.link = segmentId
  return ok(next)
}

/** D25: Unlinks an audio item from its segment while keeping it on its track. */
export function unlinkAudio(doc: ReelDoc, audioId: string): EditResult {
  const aIdx = doc.audio.findIndex((a) => a.id === audioId)
  if (aIdx === -1) return err("That sound isn't in this reel.")
  const next = cloneDoc(doc)
  delete next.audio[aIdx]!.link
  return ok(next)
}

/** D25: Shifts an out-of-sync linked voice item back into sync with its segment. */
export function syncLinkedAudio(doc: ReelDoc, audioId: string): EditResult {
  const aIdx = doc.audio.findIndex((a) => a.id === audioId)
  if (aIdx === -1) return err("That sound isn't in this reel.")
  const a = doc.audio[aIdx]!
  if (!a.link) return err("This sound isn't linked to a part.")
  const segIdx = doc.main.findIndex((s) => s.id === a.link)
  if (segIdx === -1) return err("The linked part isn't in this reel.")
  const seg = doc.main[segIdx]!
  if (!a.voice || a.media !== seg.media) return ok(cloneDoc(doc))

  const { starts, total } = layoutMain(doc.main)
  const segStart = starts[segIdx]!
  const next = cloneDoc(doc)
  const target = next.audio[aIdx]!
  const speed = seg.speed
  if (speed !== 1) target.speed = speed
  else delete target.speed

  const idealAt = segStart + Math.round((target.in - seg.in) / speed)
  if (idealAt >= 0 && idealAt < total) {
    target.at = idealAt
  } else if (idealAt < 0) {
    const shiftTime = -idealAt
    target.at = 0
    target.in = Math.min(MAX_SOURCE_MS, target.in + Math.round(shiftTime * speed))
    const newDur = Math.max(1, target.dur - shiftTime)
    Object.assign(target, clampAudioToDur(target, newDur))
  } else {
    const clampedAt = Math.max(0, total - 1)
    const shiftTime = clampedAt - idealAt
    target.in = Math.max(0, target.in + Math.round(shiftTime * speed))
    target.at = Math.max(
      0,
      Math.min(total - 1, segStart + Math.round((target.in - seg.in) / speed)),
    )
  }

  const maxSrcDur = Math.floor((MAX_SOURCE_MS - target.in) / speed)
  if (target.dur > maxSrcDur && maxSrcDur >= 1) {
    Object.assign(target, clampAudioToDur(target, maxSrcDur))
  }

  return ok(next)
}

/** Splits an audio item (including `voice` items) at `atMs`; when linked with `chain: true`, splits both halves. */
export function splitAudio(
  doc: ReelDoc,
  id: string,
  atMs: Ms,
  opts: ChainOpts & { newId?: string; newSegmentId?: string } = {},
): EditResult {
  const aIdx = doc.audio.findIndex((a) => a.id === id)
  if (aIdx === -1) return err("That sound isn't in this reel.")
  if (!Number.isFinite(atMs)) return err('Pick a valid time to split.')

  const t = Math.round(atMs)
  const a = doc.audio[aIdx]!
  const end = a.at + a.dur
  if (t <= a.at || t >= end) return err('Move inside the sound to split it.')

  const chain = opts.chain !== false
  if (chain && a.link) {
    const { starts } = layoutMain(doc.main)
    const segIdx = doc.main.findIndex((s) => s.id === a.link)
    if (segIdx !== -1) {
      const sStart = starts[segIdx]!
      const sEnd = sStart + segmentLen(doc.main[segIdx]!)
      if (t > sStart && t < sEnd) {
        if (isTrackLocked(doc, 'video')) return err(LOCKED)
        return splitSegment(doc, t, {
          ...(opts.newSegmentId !== undefined ? { newId: opts.newSegmentId } : {}),
          ...(opts.newId !== undefined ? { newAudioId: opts.newId } : {}),
          chain: true,
        })
      }
    }
  }

  const leftDur = t - a.at
  const rightDur = end - t
  if (leftDur < 1 || rightDur < 1) return err('Each part must be longer than 0 ms.')

  const speed = a.speed ?? 1
  const leftItem: AudioItem = {
    ...a,
    dur: leftDur,
    fade_in: Math.min(a.fade_in, leftDur),
    fade_out: 0,
  }
  const rightIn = a.loop ? a.in : Math.min(MAX_SOURCE_MS, a.in + Math.round(leftDur * speed))
  const rightOffset = a.loop
    ? ((a.loop_offset ?? 0) + leftDur) % Math.max(1, MAX_SOURCE_MS)
    : undefined
  const rightItem: AudioItem = {
    ...withoutLoopOffset(a),
    id: nextId(doc, `${a.id}_b`, opts.newId),
    at: t,
    dur: rightDur,
    in: rightIn,
    fade_in: 0,
    fade_out: Math.min(a.fade_out, rightDur),
    ...(rightOffset ? { loop_offset: rightOffset } : {}),
  }

  const next = cloneDoc(doc)
  next.audio.splice(aIdx, 1, leftItem, rightItem)
  return ok(next)
}

/** Slip: the clip stays where it is and shows another moment of its recording; its sound goes along. */
export function slipClip(
  doc: ReelDoc,
  target: { kind: 'segment' | 'audio'; id: string },
  byMs: Ms,
  opts: ChainOpts = {},
): EditResult {
  const chain = opts.chain !== false
  const next = cloneDoc(doc)
  const seg =
    target.kind === 'segment'
      ? next.main.find((x) => x.id === target.id)
      : chain
        ? next.main.find((x) => x.id === next.audio.find((a) => a.id === target.id)?.link)
        : undefined
  const sounds = next.audio.filter((a) =>
    seg && chain ? a.link === seg.id : target.kind === 'audio' && a.id === target.id,
  )
  if (!seg && sounds.length === 0) return err("That clip isn't in this reel.")
  if (seg && isTrackLocked(doc, 'video')) return err(LOCKED)
  if (sounds.some((a) => isTrackLocked(doc, a.voice ? 'sound' : `audio:${a.lane}`))) {
    return err(LOCKED)
  }
  // As far as the start of the recording lets every one of them go, so they stay together.
  let by = Math.round(byMs)
  if (seg) by = Math.max(by, -Math.floor(seg.in / seg.speed))
  for (const a of sounds) by = Math.max(by, -Math.floor(a.in / (a.speed ?? 1)))
  if (seg) {
    const d = Math.round(by * seg.speed)
    if (seg.out + d > MAX_SOURCE_MS) return err("Can't go past the end of the recording.")
    seg.in += d
    seg.out += d
  }
  for (const a of sounds) {
    const d = Math.round(by * (a.speed ?? 1))
    if (a.in + d + Math.round(a.dur * (a.speed ?? 1)) > MAX_SOURCE_MS) {
      return err("Can't go past the end of the recording.")
    }
    a.in += d
  }
  return ok(next)
}

/** Splits an overlay at `atMs` into two adjacent overlays. */
export function splitOverlay(doc: ReelDoc, id: string, atMs: Ms): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === id)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const t = Math.round(atMs)
  const o = doc.overlays[idx]!
  if (t <= o.at || t >= o.at + o.dur) return err('Move inside the overlay to split it.')
  const leftDur = t - o.at
  const rightDur = o.at + o.dur - t
  const left = clampOverlayToDur({ ...o, fade_out: 0 }, leftDur, 0)
  const right = {
    ...clampOverlayToDur(
      { ...structuredClone(o), id: nextId(doc, `${o.id}_b`), at: t },
      rightDur,
      -leftDur,
    ),
    fade_in: 0,
  }
  const next = cloneDoc(doc)
  next.overlays.splice(idx, 1, left, right)
  return ok(next)
}

/** Splits a text item at `atMs` into two adjacent text items. */
export function splitText(doc: ReelDoc, id: string, atMs: Ms): EditResult {
  const idx = doc.texts.findIndex((x) => x.id === id)
  if (idx === -1) return err("That text isn't in this reel.")
  const t = Math.round(atMs)
  const x = doc.texts[idx]!
  if (t <= x.at || t >= x.at + x.dur) return err('Move inside the text to split it.')
  const leftDur = t - x.at
  const rightDur = x.at + x.dur - t
  const left = clampTextToDur({ ...x, exit_dur: 0 }, leftDur)
  const right = {
    ...clampTextToDur({ ...structuredClone(x), id: nextId(doc, `${x.id}_b`), at: t }, rightDur),
    enter_dur: 0,
  }
  const next = cloneDoc(doc)
  next.texts.splice(idx, 1, left, right)
  return ok(next)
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
  if (w.line) updated.line = w.line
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
  if (w.line) updated.line = w.line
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
  if (slice[0]!.line) merged.line = slice[0]!.line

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
  if (w.line) leftWord.line = w.line
  if (w.line === 'same') rightWord.line = 'same'

  const next = cloneDoc(doc)
  next.captions!.words.splice(index, 1, leftWord, rightWord)
  return ok(next)
}

/** The words that stay. A line that was started by hand still starts there when its first word goes. */
function withoutWords(words: readonly Word[], gone: ReadonlySet<number>): Word[] {
  const kept: Word[] = []
  let starts = false
  words.forEach((w, i) => {
    if (gone.has(i)) {
      starts ||= w.line === 'new'
      return
    }
    kept.push(starts ? { ...w, line: 'new' } : w)
    starts = false
  })
  return kept
}

const VIRAL_HOOK_WORDS = new Set([
  'clutch',
  'ace',
  'insane',
  'crazy',
  'unreal',
  'goat',
  'cracked',
  'godlike',
  'headshot',
  'wallbang',
  'noscope',
  'flick',
  'onetap',
  'beamed',
  'melted',
  'wiped',
  'penta',
  'quadra',
  'comeback',
  'choke',
  'legendary',
  'impossible',
  'broken',
  'nerf',
  'mvp',
  'gg',
  'wtf',
  'omg',
  'sheesh',
  'boom',
  'chat',
  'clip',
  'raid',
  'boss',
  'gajab',
  'bawal',
  'khatam',
  'op',
  'zabardast',
  'गजब',
  'बवाल',
  'खत्म',
  'ओपी',
  'क्लच',
  'हेडशॉट',
  'शॉट',
  'मज़ा',
  'मजा',
  'ज़बरदस्त',
  'जबरदस्त',
])

function isTranscriptAllCaps(words: readonly Word[]): boolean {
  let cased = 0
  let upper = 0
  for (const w of words) {
    const casedLetters = w.text.match(/\p{Lu}|\p{Ll}/gu)
    if (casedLetters && casedLetters.length >= 2) {
      cased++
      if (!/\p{Ll}/u.test(w.text)) upper++
    }
  }
  return cased >= 2 && upper / cased >= 0.6
}

function keywordEmphasisScore(text: string, allowAllCaps: boolean): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  if (/\p{N}/u.test(trimmed)) return 3
  const core = trimmed.replace(/^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu, '')
  const letterCount = (core.match(/\p{L}/gu) ?? []).length
  if (
    allowAllCaps &&
    core.length >= 3 &&
    letterCount >= 3 &&
    /\p{Lu}/u.test(core) &&
    !/\p{Ll}/u.test(core)
  ) {
    return 2
  }
  const withoutClosing = trimmed.replace(/[\uFEFF"'”’)\]}»]+$/u, '')
  if (withoutClosing.endsWith('!') || withoutClosing.endsWith('?')) return 2
  if (VIRAL_HOOK_WORDS.has(core.toLowerCase())) return 1
  return 0
}

/**
 * Flags high-impact caption words with `key: true` while preserving user-marked key words and
 * capping emphasis per line so highlights stay selective.
 */
export function autoHighlightCaptionKeywords(doc: ReelDoc): EditResult {
  if (!doc.captions || doc.captions.words.length === 0) {
    return err('No new key words found.')
  }
  if (isTrackLocked(doc, 'captions')) {
    return err('The captions track is locked.')
  }

  const words = doc.captions.words
  const allowAllCaps = !isTranscriptAllCaps(words)
  const lines = groupCaptionLines(words, doc.captions.max_words)
  const next = cloneDoc(doc)
  const nextWords = next.captions!.words
  let added = 0

  for (const line of lines) {
    const cap = Math.max(1, Math.floor(line.words.length * 0.35))
    let existing = 0
    const candidates: { idx: number; score: number }[] = []

    for (let j = 0; j < line.words.length; j++) {
      const w = line.words[j]!
      if (w.key) {
        existing++
        continue
      }
      const score = keywordEmphasisScore(w.text, allowAllCaps)
      if (score > 0) {
        candidates.push({ idx: line.startIndex + j, score })
      }
    }

    const budget = Math.max(0, cap - existing)
    if (budget === 0 || candidates.length === 0) continue

    candidates.sort((a, b) => b.score - a.score || a.idx - b.idx)
    for (const c of candidates.slice(0, budget)) {
      nextWords[c.idx] = { ...nextWords[c.idx]!, key: true }
      added++
    }
  }

  if (added === 0) {
    return err('No new key words found.')
  }
  return ok(next)
}

/** Deletes caption words by index, optionally also cutting those intervals out of the video. */
export function deleteCaptionWords(
  doc: ReelDoc,
  indices: readonly number[],
  opts: { cutVideo?: boolean; ripple?: boolean } = {},
): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (isTrackLocked(doc, 'captions')) return err('The captions track is locked.')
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
    base.captions!.words = withoutWords(base.captions!.words, valid)
    return cutTimelineRanges(base, ranges, { ripple: opts.ripple !== false })
  }

  const next = cloneDoc(doc)
  next.captions!.words = withoutWords(next.captions!.words, valid)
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

// --------------------------------------------------------------------------- D29 Tracks & D31 Markers & Clipboard

/** Returns the stored Track config for `id`, or undefined. */
export function getTrackMeta(doc: ReelDoc, id: TrackId): Track | undefined {
  return doc.tracks?.find((t) => t.id === id)
}

/** True when `id` is explicitly locked in `doc.tracks`. */
export function isTrackLocked(doc: ReelDoc, id: TrackId): boolean {
  return doc.tracks?.some((t) => t.id === id && t.locked === true) ?? false
}

/** Updates a track's settings (`name`, `mute`, `hidden`, `locked`, `volume`), omitting defaults cleanly. */
export function updateTrackProps(doc: ReelDoc, id: TrackId, patch: TrackPropsPatch): EditResult {
  const next = cloneDoc(doc)
  const tracks = [...(next.tracks ?? [])]
  const idx = tracks.findIndex((t) => t.id === id)
  const cur: Track = idx >= 0 ? { ...tracks[idx]! } : { id }
  const sound = isSoundTrackId(id)

  if (patch.name !== undefined) {
    if (patch.name === '') delete cur.name
    else cur.name = patch.name
  }
  if (patch.locked !== undefined) {
    if (patch.locked) cur.locked = true
    else delete cur.locked
  }
  if (patch.mute !== undefined) {
    if (patch.mute || !sound) cur.mute = patch.mute
    else delete cur.mute
  }
  if (patch.hidden !== undefined) {
    if (patch.hidden || sound) cur.hidden = patch.hidden
    else delete cur.hidden
  }
  if (patch.volume !== undefined) {
    const vol = Math.round(patch.volume)
    if (sound && vol === 100) delete cur.volume
    else cur.volume = vol
  }

  const hasNonDefault =
    cur.name !== undefined ||
    cur.mute !== undefined ||
    cur.hidden !== undefined ||
    cur.locked !== undefined ||
    cur.volume !== undefined

  if (hasNonDefault) {
    if (idx >= 0) tracks[idx] = cur
    else tracks.push(cur)
  } else if (idx >= 0) {
    tracks.splice(idx, 1)
  }

  if (tracks.length > 0) next.tracks = tracks
  else delete next.tracks

  return ok(next)
}

/** Adds a timeline marker (D31), sorted by time. */
export function addMarker(
  doc: ReelDoc,
  input: { id?: string; at: Ms; colour?: MarkerColour; label?: string },
): EditResult {
  if (!Number.isFinite(input.at)) return err('Enter a whole time for the marker.')
  const next = cloneDoc(doc)
  const markers = [...(next.markers ?? [])]
  const marker: ReelMarker = {
    id: nextId(next, 'mk', input.id),
    at: Math.max(0, Math.min(MAX_REEL, Math.round(input.at))),
    colour: input.colour ?? 'orange',
    label: input.label ?? '',
  }
  markers.push(marker)
  markers.sort((a, b) => a.at - b.at)
  next.markers = markers
  return ok(next)
}

/** Updates a timeline marker's time, colour, or label. */
export function updateMarker(
  doc: ReelDoc,
  id: string,
  patch: { at?: Ms; colour?: MarkerColour; label?: string },
): EditResult {
  const idx = doc.markers?.findIndex((m) => m.id === id) ?? -1
  if (idx === -1) return err("That marker isn't in this reel.")
  const next = cloneDoc(doc)
  const markers = [...(next.markers ?? [])]
  const cur = { ...markers[idx]! }
  if (patch.at !== undefined) {
    if (!Number.isFinite(patch.at)) return err('Enter a whole time for the marker.')
    cur.at = Math.max(0, Math.min(MAX_REEL, Math.round(patch.at)))
  }
  if (patch.colour !== undefined) cur.colour = patch.colour
  if (patch.label !== undefined) cur.label = patch.label
  markers[idx] = cur
  markers.sort((a, b) => a.at - b.at)
  next.markers = markers
  return ok(next)
}

/** Deletes a timeline marker by id. */
export function deleteMarker(doc: ReelDoc, id: string): EditResult {
  const idx = doc.markers?.findIndex((m) => m.id === id) ?? -1
  if (idx === -1) return err("That marker isn't in this reel.")
  const next = cloneDoc(doc)
  const markers = [...(next.markers ?? [])]
  markers.splice(idx, 1)
  if (markers.length > 0) next.markers = markers
  else delete next.markers
  return ok(next)
}

/** Snapshots the selected items into a copy/paste payload. */
export function buildClipboardFromSelection(
  doc: ReelDoc,
  selection: readonly SelectionTarget[],
  opts: ChainOpts = {},
): TimelineClipboard {
  const segIds = new Set(
    selection
      .filter((s): s is { kind: 'segment'; id: string } => s.kind === 'segment')
      .map((s) => s.id),
  )
  const ovIds = new Set(
    selection
      .filter((s): s is { kind: 'overlay'; id: string } => s.kind === 'overlay')
      .map((s) => s.id),
  )
  const txIds = new Set(
    selection.filter((s): s is { kind: 'text'; id: string } => s.kind === 'text').map((s) => s.id),
  )
  const auIds = new Set(
    selection
      .filter((s): s is { kind: 'audio'; id: string } => s.kind === 'audio')
      .map((s) => s.id),
  )
  if (opts.chain !== false) {
    for (const a of doc.audio) {
      if (a.link && segIds.has(a.link)) auIds.add(a.id)
    }
  }
  const { starts } = layoutMain(doc.main)
  return {
    segments: structuredClone(doc.main.filter((s) => segIds.has(s.id))),
    overlays: structuredClone(doc.overlays.filter((o) => ovIds.has(o.id))),
    texts: structuredClone(doc.texts.filter((t) => txIds.has(t.id))),
    audio: structuredClone(doc.audio.filter((a) => auIds.has(a.id))),
    starts: Object.fromEntries(
      doc.main.flatMap((s, i) => (segIds.has(s.id) ? [[s.id, starts[i]!]] : [])),
    ),
  }
}

/** Pastes copied items relative to `atMs` as a single undoable edit. */
export function pasteClipboardItems(
  doc: ReelDoc,
  payload: TimelineClipboard,
  atMs: Ms,
  opts: ChainOpts = {},
): EditResult {
  const hasSegs = payload.segments.length > 0
  const hasTop = payload.overlays.length > 0 || payload.texts.length > 0 || payload.audio.length > 0
  if (!hasSegs && !hasTop) return err('Copy an item first.')

  const next = cloneDoc(doc)
  const oldLayout = layoutMain(doc.main)
  const segIdMap = new Map<string, string>()

  if (hasSegs) {
    const { starts } = layoutMain(next.main)
    let insertIdx = next.main.length - 1
    for (let i = 0; i < next.main.length; i++) {
      if (atMs >= starts[i]! && atMs <= starts[i]! + segmentLen(next.main[i]!)) {
        insertIdx = i
        break
      }
    }
    const copies: Segment[] = []
    for (const s of payload.segments) {
      const id = nextId(next, `${s.id}_copy`)
      segIdMap.set(s.id, id)
      const c: Segment = { ...structuredClone(s), id, transition: null }
      copies.push(c)
      next.main.splice(insertIdx + copies.length, 0, c)
    }
    next.main = clampTransitions(next.main)
    const newLayout = layoutMain(next.main)
    if (next.main.length > 200) return err('A reel has 1 to 200 parts.')
    if (newLayout.total > MAX_REEL) return err('A reel can be up to 3 minutes long.')
    const pieces = doc.main
      .map((oldSeg, i) => {
        const j = i <= insertIdx ? i : i + copies.length
        return makeSegPiece(oldSeg, oldLayout.starts[i]!, next.main[j]!, newLayout.starts[j]!)
      })
      .filter((p): p is SegPiece => p !== null)
    remapDocTimeline(doc, next, pieces, true)
  }

  const { starts: newStarts, total } = layoutMain(next.main)
  const topStarts = [
    ...payload.overlays.map((o) => o.at),
    ...payload.texts.map((t) => t.at),
    ...payload.audio.map((a) => a.at),
  ]
  const anchor = topStarts.length > 0 ? Math.min(...topStarts) : Math.max(0, Math.round(atMs))
  const shift = Math.round(atMs) - anchor

  for (const o of payload.overlays) {
    const at = Math.max(0, Math.min(total - 1, o.at + shift))
    const dur = Math.min(o.dur, MAX_REEL)
    next.overlays.push({
      ...clampOverlayToDur(structuredClone(o), dur, 0),
      id: nextId(next, 'ov'),
      at,
    })
  }
  for (const t of payload.texts) {
    const at = Math.max(0, Math.min(total - 1, t.at + shift))
    const dur = Math.min(t.dur, MAX_REEL)
    next.texts.push({ ...clampTextToDur(structuredClone(t), dur), id: nextId(next, 'tx'), at })
  }
  // Beside its copied part as it was beside the first one.
  const soundAt = (a: AudioItem, i: number): Ms => {
    const seg = payload.segments.find((x) => x.id === a.link)!
    const from = payload.starts?.[seg.id]
    const offset = from !== undefined ? a.at - from : Math.round((a.in - seg.in) / (a.speed ?? 1))
    return Math.max(0, Math.min(total - 1, newStarts[i]! + offset))
  }
  for (const a of payload.audio) {
    const copy = structuredClone(a)
    copy.id = nextId(next, 'au')
    const mappedSegId = copy.link ? segIdMap.get(copy.link) : undefined
    if (mappedSegId && opts.chain !== false) {
      const mappedIdx = next.main.findIndex((s) => s.id === mappedSegId)
      copy.link = mappedSegId
      copy.at =
        mappedIdx >= 0 ? soundAt(a, mappedIdx) : Math.max(0, Math.min(total - 1, a.at + shift))
    } else {
      delete copy.link
      copy.at = Math.max(0, Math.min(total - 1, a.at + shift))
    }
    next.audio.push(copy)
  }

  return ok(next)
}

/** Duplicates the selected clips/items in one undoable edit (`Cmd+D`). */
export function duplicateSelection(
  doc: ReelDoc,
  selection: readonly SelectionTarget[],
  opts: ChainOpts = {},
): EditResult {
  const segs = selection.filter((s): s is { kind: 'segment'; id: string } => s.kind === 'segment')
  const ovIds = new Set(
    selection
      .filter((s): s is { kind: 'overlay'; id: string } => s.kind === 'overlay')
      .map((s) => s.id),
  )
  const txIds = new Set(
    selection.filter((s): s is { kind: 'text'; id: string } => s.kind === 'text').map((s) => s.id),
  )
  const auIds = new Set(
    selection
      .filter((s): s is { kind: 'audio'; id: string } => s.kind === 'audio')
      .map((s) => s.id),
  )

  if (segs.length === 0 && ovIds.size === 0 && txIds.size === 0 && auIds.size === 0) {
    return err('Select a clip to duplicate.')
  }

  let cur = doc
  for (const s of segs) {
    const res = duplicateSegment(cur, s.id, opts)
    if (!res.ok) return res
    cur = res.doc
  }

  const next = cloneDoc(cur)
  const { total } = layoutMain(next.main)
  const placeAfter = (at: Ms, dur: Ms): Ms => {
    const candidate = at + dur
    return candidate < total ? candidate : Math.max(0, Math.min(total - 1, at))
  }

  for (const o of doc.overlays) {
    if (!ovIds.has(o.id)) continue
    next.overlays.push({
      ...structuredClone(o),
      id: nextId(next, 'ov'),
      at: placeAfter(o.at, o.dur),
    })
  }
  for (const t of doc.texts) {
    if (!txIds.has(t.id)) continue
    next.texts.push({
      ...structuredClone(t),
      id: nextId(next, 'tx'),
      at: placeAfter(t.at, t.dur),
    })
  }
  const segIds = new Set(segs.map((x) => x.id))
  for (const a of doc.audio) {
    if (!auIds.has(a.id)) continue
    // The part's copy already has it.
    if (opts.chain !== false && a.link && segIds.has(a.link)) continue
    const copy = structuredClone(a)
    copy.id = nextId(next, 'au')
    copy.at = placeAfter(a.at, a.dur)
    delete copy.link
    next.audio.push(copy)
  }

  return ok(next)
}
