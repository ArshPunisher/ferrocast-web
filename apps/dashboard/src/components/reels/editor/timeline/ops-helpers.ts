import {
  layoutMain,
  segmentLen,
  type AudioItem,
  type MediaRef,
  type Ms,
  type PackAsset,
  type ReelDoc,
  type ReelOverlay,
  type Segment,
  type TextItem,
  type Word,
} from '@ferrocast/api'
import {
  addAudio,
  addOverlay,
  addText,
  deleteAudio,
  deleteCaptionWords,
  deleteOverlay,
  deleteSegment,
  deleteText,
  duplicateSegment,
  moveAudio,
  moveOverlay,
  moveSegment,
  moveText,
  removeZoom,
  setCaptionWordTime,
  setTransition,
  splitCaptionWord,
  splitSegment,
  trimAudio,
  trimOverlay,
  trimSegment,
  trimText,
  type EditResult,
} from '../../core/ops'
import { msAtFrame } from '../../core/snap'
import type { SelectionItem } from '../../core/store'
import { findNonOverlappingPlacement } from './layout'

/** Formats milliseconds into seconds for screen-reader labels (e.g. `1.2`). */
export function formatSecondsLabel(ms: Ms): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0)
  return (safe / 1000).toFixed(1)
}

/** What the streamer's own files are called, by the id a reel keeps for them. */
export type FileNames = Readonly<Record<string, string>>

/** Extracts a concise human name for a media entry in `doc.media`. */
export function mediaShortName(doc: ReelDoc, mediaId: string, names: FileNames): string {
  const media = doc.media[mediaId]
  if (!media) return mediaId
  if (media.kind === 'import') return names[media.ref] ?? 'Your file'
  const ref = media.ref
  const tail = ref.split('/').pop() ?? ref
  const stem = tail.replace(/\.[a-z0-9]+$/i, '')
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(stem)
  if (m) {
    const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return `Stream, ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  }
  return stem
}

/** Accessible label for a main track part button. */
export function segmentAriaLabel(
  doc: ReelDoc,
  seg: Segment,
  idx: number,
  start: Ms,
  names: FileNames,
): string {
  const end = start + segmentLen(seg)
  return `Part ${idx + 1}, ${mediaShortName(doc, seg.media, names)}, ${formatSecondsLabel(start)} to ${formatSecondsLabel(end)} seconds`
}

/** Accessible label for an overlay button. */
export function overlayAriaLabel(doc: ReelDoc, item: ReelOverlay, names: FileNames): string {
  return `Overlay, ${mediaShortName(doc, item.media, names)}, ${formatSecondsLabel(item.at)} to ${formatSecondsLabel(item.at + item.dur)} seconds`
}

/** Accessible label for a title/text button. */
export function textAriaLabel(item: TextItem): string {
  const label = item.text.replace(/\s+/g, ' ').trim() || 'Empty'
  return `Title, ${label}, ${formatSecondsLabel(item.at)} to ${formatSecondsLabel(item.at + item.dur)} seconds`
}

/** Accessible label for a caption word chip button. */
export function wordAriaLabel(word: Word): string {
  return `Caption, ${word.text}, ${formatSecondsLabel(word.at)} to ${formatSecondsLabel(word.end)} seconds`
}

/** Accessible label for a joined caption phrase chip button. */
export function phraseAriaLabel(text: string, at: Ms, end: Ms): string {
  return `Caption phrase, ${text}, ${formatSecondsLabel(at)} to ${formatSecondsLabel(end)} seconds`
}

function nextMediaKey(doc: ReelDoc, ref: MediaRef, hint?: string): { doc: ReelDoc; key: string } {
  for (const [k, v] of Object.entries(doc.media)) {
    if (v.kind === ref.kind && v.ref === ref.ref) return { doc, key: k }
  }
  const base =
    (hint ?? ref.ref.split('/').pop() ?? 'media')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 24) || 'm'
  let key = base
  let n = 1
  while (Object.hasOwn(doc.media, key)) key = `${base.slice(0, 20)}_${++n}`
  const next = structuredClone(doc)
  next.media[key] = { ...ref }
  return { doc: next, key }
}

/** Adds a default centered title overlay at `playheadMs` (`at`) on a free lane. */
export function addTextAtPlayhead(
  doc: ReelDoc,
  playheadMs: Ms,
): { res: EditResult; addedId: string | null } {
  const { total } = layoutMain(doc.main)
  if (total < 100) return { res: { ok: false, reason: 'This reel is too short.' }, addedId: null }
  const at = Math.min(Math.max(0, Math.round(playheadMs)), Math.max(0, total - 100))
  const dur = Math.min(2500, Math.max(100, total - at))
  const occupied = new Set(
    doc.texts.filter((t) => t.at < at + dur && t.at + t.dur > at).map((t) => t.lane),
  )
  let lane = 0
  while (occupied.has(lane) && lane < 20) lane++
  const before = new Set(doc.texts.map((t) => t.id))
  const res = addText(doc, {
    lane: Math.min(20, lane),
    at,
    dur,
    text: 'Title',
    place: {
      x: Math.round(doc.canvas.w / 2),
      y: Math.round(doc.canvas.h * 0.25),
      scale: 1,
      rotation: 0,
    },
    align: 'center',
    enter: 'pop',
    enter_dur: 200,
    exit: 'fade',
    exit_dur: 200,
    style: {
      font: { kind: 'builtin', ref: 'Anton' },
      size: 132,
      colour: '#ffffff',
      outline: 8,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: null,
      spacing: 0,
      upper: false,
    },
  })
  const addedId = res.ok ? (res.doc.texts.find((t) => !before.has(t.id))?.id ?? null) : null
  return { res, addedId }
}

/** Adds an overlay/sticker (`pack` or `import`) at `playheadMs` on a free lane. */
export function addStickerAtPlayhead(
  doc: ReelDoc,
  ref: MediaRef,
  playheadMs: Ms,
  asset?: Pick<PackAsset, 'title' | 'w' | 'h' | 'sprite'>,
): { res: EditResult; addedId: string | null } {
  const { total } = layoutMain(doc.main)
  if (total < 100) return { res: { ok: false, reason: 'This reel is too short.' }, addedId: null }
  const { doc: withMedia, key } = nextMediaKey(doc, ref, asset?.title)
  const at = Math.min(Math.max(0, Math.round(playheadMs)), Math.max(0, total - 100))
  const dur = Math.min(2500, Math.max(100, total - at))
  const occupied = new Set(
    withMedia.overlays.filter((o) => o.at < at + dur && o.at + o.dur > at).map((o) => o.lane),
  )
  let lane = 0
  while (occupied.has(lane) && lane < 20) lane++
  const before = new Set(withMedia.overlays.map((o) => o.id))
  const res = addOverlay(withMedia, {
    media: key,
    lane: Math.min(20, lane),
    at,
    dur,
    w: Math.max(24, Math.round(asset?.w ?? 240)),
    h: Math.max(24, Math.round(asset?.h ?? 240)),
    place: {
      x: Math.round(withMedia.canvas.w / 2),
      y: Math.round(withMedia.canvas.h / 2),
      scale: 1,
      rotation: 0,
    },
    opacity: 100,
    sprite: asset?.sprite ?? null,
    keys: [],
    fade_in: 0,
    fade_out: 0,
  })
  const addedId = res.ok ? (res.doc.overlays.find((o) => !before.has(o.id))?.id ?? null) : null
  return { res, addedId }
}

/** Accessible label for an audio item button. */
export function audioAriaLabel(doc: ReelDoc, item: AudioItem, names: FileNames): string {
  return `Audio, ${mediaShortName(doc, item.media, names)}, ${formatSecondsLabel(item.at)} to ${formatSecondsLabel(item.at + item.dur)} seconds`
}

/** Accessible label for a transition handle between parts. */
export function transitionAriaLabel(seg: Segment, idx: number): string {
  if (!seg.transition) return `Add transition before part ${idx + 1}`
  return `Transition before part ${idx + 1}, ${seg.transition.kind.replace('_', ' ')}, ${formatSecondsLabel(seg.transition.dur)} seconds`
}

/** Accessible label for a zoom mark inside a part. */
export function zoomAriaLabel(
  segIdx: number,
  segStart: Ms,
  at: Ms,
  dur: Ms,
  scale: number,
): string {
  return `Zoom ${scale.toFixed(1)}x on part ${segIdx + 1}, ${formatSecondsLabel(segStart + at)} to ${formatSecondsLabel(segStart + at + dur)} seconds`
}

export function selectionKey(item: SelectionItem): string {
  switch (item.kind) {
    case 'word':
      return `word:${item.index}`
    case 'transition':
      return `transition:${item.segmentId}`
    case 'zoom':
      return `zoom:${item.segmentId}:${item.index}`
    default:
      return `${item.kind}:${item.id}`
  }
}

export function isSameSelectionItem(a: SelectionItem, b: SelectionItem): boolean {
  return selectionKey(a) === selectionKey(b)
}

function splitOverlayAt(doc: ReelDoc, id: string, playheadMs: Ms): EditResult {
  const item = doc.overlays.find((o) => o.id === id)
  if (!item) return { ok: false, reason: "That overlay isn't in this reel." }
  const t = Math.round(playheadMs)
  if (t <= item.at || t >= item.at + item.dur) {
    return { ok: false, reason: 'Move the playhead inside the selected item to split it.' }
  }
  const offset = t - item.at
  const rightDur = item.at + item.dur - t
  const leftRes = trimOverlay(doc, id, 'end', t)
  if (!leftRes.ok) return leftRes
  const shiftedKeys = item.keys
    .map((k) => ({ ...k, at: k.at - offset }))
    .filter((k) => k.at >= 0 && k.at <= rightDur)
  const rightFadeOut = Math.min(item.fade_out, rightDur)
  const rightFadeIn = Math.min(item.fade_in, Math.max(0, rightDur - rightFadeOut))
  const { id: _ignored, ...rest } = item
  return addOverlay(leftRes.doc, {
    ...rest,
    at: t,
    dur: rightDur,
    fade_in: rightFadeIn,
    fade_out: rightFadeOut,
    keys: shiftedKeys,
  })
}

function splitTextAt(doc: ReelDoc, id: string, playheadMs: Ms): EditResult {
  const item = doc.texts.find((x) => x.id === id)
  if (!item) return { ok: false, reason: "That text isn't in this reel." }
  const t = Math.round(playheadMs)
  if (t <= item.at || t >= item.at + item.dur) {
    return { ok: false, reason: 'Move the playhead inside the selected item to split it.' }
  }
  const rightDur = item.at + item.dur - t
  const leftRes = trimText(doc, id, 'end', t)
  if (!leftRes.ok) return leftRes
  const rightExit = Math.min(item.exit_dur, rightDur)
  const rightEnter = Math.min(item.enter_dur, Math.max(0, rightDur - rightExit))
  const { id: _ignored, ...rest } = item
  return addText(leftRes.doc, {
    ...rest,
    at: t,
    dur: rightDur,
    enter_dur: rightEnter,
    exit_dur: rightExit,
  })
}

function splitAudioAt(doc: ReelDoc, id: string, playheadMs: Ms): EditResult {
  const item = doc.audio.find((a) => a.id === id)
  if (!item) return { ok: false, reason: "That sound isn't in this reel." }
  const t = Math.round(playheadMs)
  if (t <= item.at || t >= item.at + item.dur) {
    return { ok: false, reason: 'Move the playhead inside the selected item to split it.' }
  }
  const offset = t - item.at
  const rightDur = item.at + item.dur - t
  const leftRes = trimAudio(doc, id, 'end', t)
  if (!leftRes.ok) return leftRes
  const rightFadeOut = Math.min(item.fade_out, rightDur)
  const rightFadeIn = Math.min(item.fade_in, Math.max(0, rightDur - rightFadeOut))
  const { id: _ignored, loop_offset: prevOffset, ...rest } = item
  const nextOffset = item.loop ? (prevOffset ?? 0) + offset : 0
  return addAudio(leftRes.doc, {
    ...rest,
    at: t,
    in: item.loop ? item.in : item.in + offset,
    ...(item.loop && nextOffset !== 0 ? { loop_offset: nextOffset } : {}),
    dur: rightDur,
    fade_in: rightFadeIn,
    fade_out: rightFadeOut,
  })
}

/** Splits the current selection (or the main part under `playheadMs` when nothing is selected). */
export function splitSelectedAtPlayhead(
  doc: ReelDoc,
  selection: readonly SelectionItem[],
  playheadMs: Ms,
): EditResult {
  if (selection.length === 0) {
    return splitSegment(doc, playheadMs)
  }
  if (selection.length > 1) {
    return { ok: false, reason: 'Pick one item to split.' }
  }
  const item = selection[0]!
  switch (item.kind) {
    case 'segment': {
      const idx = doc.main.findIndex((s) => s.id === item.id)
      if (idx === -1) return { ok: false, reason: "That part isn't in this reel." }
      const { starts } = layoutMain(doc.main)
      const start = starts[idx]!
      const end = start + segmentLen(doc.main[idx]!)
      if (playheadMs <= start || playheadMs >= end) {
        return { ok: false, reason: 'Move inside the selected part to split it.' }
      }
      return splitSegment(doc, playheadMs)
    }
    case 'word': {
      const w = doc.captions?.words[item.index]
      if (!w) return { ok: false, reason: "That word isn't in the captions." }
      const t = Math.round(playheadMs)
      if (t > w.at && t < w.end) {
        return splitCaptionWord(doc, item.index, { splitMs: t })
      }
      return splitCaptionWord(doc, item.index)
    }
    case 'overlay':
      return splitOverlayAt(doc, item.id, playheadMs)
    case 'text':
      return splitTextAt(doc, item.id, playheadMs)
    case 'audio':
      return splitAudioAt(doc, item.id, playheadMs)
    case 'transition':
    case 'zoom':
      return { ok: false, reason: 'Pick a part, caption word, or item to split.' }
  }
}

/** Duplicates the selected item(s) cleanly through core ops. */
export function duplicateSelected(
  doc: ReelDoc,
  selection: readonly SelectionItem[],
  ripple: boolean,
): { res: EditResult; created: SelectionItem[] } {
  if (selection.length === 0) {
    return { res: { ok: false, reason: 'Pick an item to duplicate.' }, created: [] }
  }
  let cur = doc
  const created: SelectionItem[] = []

  for (const item of selection) {
    if (item.kind === 'segment') {
      const beforeIds = new Set(cur.main.map((s) => s.id))
      const res = duplicateSegment(cur, item.id, { ripple })
      if (!res.ok) return { res, created: [] }
      cur = res.doc
      const added = cur.main.find((s) => !beforeIds.has(s.id))
      if (added) created.push({ kind: 'segment', id: added.id })
    } else if (item.kind === 'overlay') {
      const orig = cur.overlays.find((o) => o.id === item.id)
      if (!orig)
        return { res: { ok: false, reason: "That overlay isn't in this reel." }, created: [] }
      const { total } = layoutMain(cur.main)
      const place = findNonOverlappingPlacement(cur.overlays, orig, total)
      const beforeIds = new Set(cur.overlays.map((o) => o.id))
      const { id: _id, ...rest } = orig
      const res = addOverlay(cur, { ...rest, at: place.at, lane: place.lane })
      if (!res.ok) return { res, created: [] }
      cur = res.doc
      const added = cur.overlays.find((o) => !beforeIds.has(o.id))
      if (added) created.push({ kind: 'overlay', id: added.id })
    } else if (item.kind === 'text') {
      const orig = cur.texts.find((t) => t.id === item.id)
      if (!orig) return { res: { ok: false, reason: "That text isn't in this reel." }, created: [] }
      const { total } = layoutMain(cur.main)
      const place = findNonOverlappingPlacement(cur.texts, orig, total)
      const beforeIds = new Set(cur.texts.map((t) => t.id))
      const { id: _id, ...rest } = orig
      const res = addText(cur, { ...rest, at: place.at, lane: place.lane })
      if (!res.ok) return { res, created: [] }
      cur = res.doc
      const added = cur.texts.find((t) => !beforeIds.has(t.id))
      if (added) created.push({ kind: 'text', id: added.id })
    } else if (item.kind === 'audio') {
      const orig = cur.audio.find((a) => a.id === item.id)
      if (!orig)
        return { res: { ok: false, reason: "That sound isn't in this reel." }, created: [] }
      const { total } = layoutMain(cur.main)
      const place = findNonOverlappingPlacement(cur.audio, orig, total)
      const beforeIds = new Set(cur.audio.map((a) => a.id))
      const { id: _id, ...rest } = orig
      const res = addAudio(cur, { ...rest, at: place.at, lane: place.lane })
      if (!res.ok) return { res, created: [] }
      cur = res.doc
      const added = cur.audio.find((a) => !beforeIds.has(a.id))
      if (added) created.push({ kind: 'audio', id: added.id })
    }
  }

  if (created.length === 0) {
    return { res: { ok: false, reason: "This item can't be duplicated." }, created: [] }
  }
  return { res: { ok: true, doc: cur }, created }
}

/** Deletes all selected items as a single atomic `EditResult`. */
export function deleteSelected(
  doc: ReelDoc,
  selection: readonly SelectionItem[],
  ripple: boolean,
): EditResult {
  if (selection.length === 0) return { ok: false, reason: 'Pick an item to delete.' }

  let cur = doc
  const wordIndices: number[] = []
  const zoomDrops: { segmentId: string; index: number }[] = []
  const overlayIds: string[] = []
  const textIds: string[] = []
  const audioIds: string[] = []
  const transitionSegIds: string[] = []
  const segmentIds: string[] = []

  for (const item of selection) {
    if (item.kind === 'word') wordIndices.push(item.index)
    else if (item.kind === 'zoom') zoomDrops.push({ segmentId: item.segmentId, index: item.index })
    else if (item.kind === 'overlay') overlayIds.push(item.id)
    else if (item.kind === 'text') textIds.push(item.id)
    else if (item.kind === 'audio') audioIds.push(item.id)
    else if (item.kind === 'transition') transitionSegIds.push(item.segmentId)
    else if (item.kind === 'segment') segmentIds.push(item.id)
  }

  // Delete words and zooms using original indices before main-track ripples shift them.
  if (wordIndices.length > 0) {
    const res = deleteCaptionWords(cur, wordIndices, { cutVideo: false })
    if (!res.ok) return res
    cur = res.doc
  }

  if (zoomDrops.length > 0) {
    zoomDrops.sort((a, b) => b.index - a.index)
    for (const z of zoomDrops) {
      const res = removeZoom(cur, z.segmentId, z.index)
      if (!res.ok) return res
      cur = res.doc
    }
  }

  for (const id of overlayIds) {
    const res = deleteOverlay(cur, id)
    if (!res.ok) return res
    cur = res.doc
  }
  for (const id of textIds) {
    const res = deleteText(cur, id)
    if (!res.ok) return res
    cur = res.doc
  }
  for (const id of audioIds) {
    const res = deleteAudio(cur, id)
    if (!res.ok) return res
    cur = res.doc
  }
  for (const segId of transitionSegIds) {
    const res = setTransition(cur, segId, null, { ripple })
    if (!res.ok) return res
    cur = res.doc
  }
  for (const segId of segmentIds) {
    const res = deleteSegment(cur, segId, { ripple })
    if (!res.ok) return res
    cur = res.doc
  }

  return { ok: true, doc: cur }
}

/** Moves a focused item horizontally by `frameDelta` frames (or reorders a main part by 1 slot). */
export function moveItemByFrames(
  doc: ReelDoc,
  item: SelectionItem,
  frameDelta: number,
): EditResult {
  const deltaMs = msAtFrame(Math.abs(frameDelta), doc.canvas.fps) * Math.sign(frameDelta)
  const { total } = layoutMain(doc.main)

  switch (item.kind) {
    case 'segment': {
      const idx = doc.main.findIndex((s) => s.id === item.id)
      if (idx === -1) return { ok: false, reason: "That part isn't in this reel." }
      const targetIdx = idx + Math.sign(frameDelta)
      return moveSegment(doc, item.id, targetIdx)
    }
    case 'overlay': {
      const found = doc.overlays.find((o) => o.id === item.id)
      if (!found) return { ok: false, reason: "That overlay isn't in this reel." }
      const at = Math.max(0, Math.min(Math.max(0, total - 1), found.at + deltaMs))
      return moveOverlay(doc, item.id, { at })
    }
    case 'text': {
      const found = doc.texts.find((t) => t.id === item.id)
      if (!found) return { ok: false, reason: "That text isn't in this reel." }
      const at = Math.max(0, Math.min(Math.max(0, total - 1), found.at + deltaMs))
      return moveText(doc, item.id, { at })
    }
    case 'audio': {
      const found = doc.audio.find((a) => a.id === item.id)
      if (!found) return { ok: false, reason: "That sound isn't in this reel." }
      const at = Math.max(0, Math.min(Math.max(0, total - 1), found.at + deltaMs))
      return moveAudio(doc, item.id, { at })
    }
    case 'word': {
      const words = doc.captions?.words
      const found = words?.[item.index]
      if (!words || !found) return { ok: false, reason: "That word isn't in the captions." }
      const span = found.end - found.at
      const prev = words[item.index - 1]
      const next = words[item.index + 1]
      const minAt = prev ? prev.at : 0
      const maxAt = next ? next.at : Math.max(minAt, total - span)
      const at = Math.max(minAt, Math.min(maxAt, found.at + deltaMs))
      return setCaptionWordTime(doc, item.index, at, at + span)
    }
    case 'transition':
    case 'zoom':
      return { ok: false, reason: "This item can't be nudged in time." }
  }
}

/** Trims an item's `start` (`[`) or `end` (`]`) edge to `playheadMs`. */
export function trimItemToPlayhead(
  doc: ReelDoc,
  item: SelectionItem,
  edge: 'start' | 'end',
  playheadMs: Ms,
  ripple: boolean,
): EditResult {
  const t = Math.round(playheadMs)
  switch (item.kind) {
    case 'segment': {
      const idx = doc.main.findIndex((s) => s.id === item.id)
      if (idx === -1) return { ok: false, reason: "That part isn't in this reel." }
      const seg = doc.main[idx]!
      const { starts } = layoutMain(doc.main)
      const segStart = starts[idx]!
      const sourceMs = Math.round(seg.in + (t - segStart) * seg.speed)
      return trimSegment(doc, item.id, edge === 'start' ? 'in' : 'out', sourceMs, { ripple })
    }
    case 'overlay':
      return trimOverlay(doc, item.id, edge, t)
    case 'text':
      return trimText(doc, item.id, edge, t)
    case 'audio':
      return trimAudio(doc, item.id, edge, t)
    case 'word': {
      const w = doc.captions?.words[item.index]
      if (!w) return { ok: false, reason: "That word isn't in the captions." }
      return edge === 'start'
        ? setCaptionWordTime(doc, item.index, t, w.end)
        : setCaptionWordTime(doc, item.index, w.at, t)
    }
    case 'transition':
    case 'zoom':
      return { ok: false, reason: "This item can't be trimmed." }
  }
}
