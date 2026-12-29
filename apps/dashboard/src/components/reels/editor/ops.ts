import {
  layoutMain,
  segmentLen,
  type AudioItem,
  type CaptionMode,
  type Captions,
  type Colour,
  type Crop,
  type Ease,
  type FontRef,
  type Hex,
  type Layout,
  type MediaRef,
  type Ms,
  type Place,
  type Rect,
  type ReelDoc,
  type ReelOverlay,
  type ReelStyle,
  type ReelTextAnim,
  type Segment,
  type TextItem,
  type TextStyle,
  type Word,
  type Zoom,
} from '@ferrocast/api'
import {
  addAudio,
  addOverlay,
  addText,
  addZoom,
  applyStyle,
  buildLayoutForPreset,
  type EditResult,
  type LayoutPreset,
  type SourceSize,
} from '../core/ops'
import type { MediaPeaks } from '../core/silence'
import { validateReelDoc } from '../core/validate'
import { withCaptionLook, type CaptionLook } from '../review/looks'
import type { TitlePreset } from './presets/titles'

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

function roundCrop(c: Crop): Crop {
  const w = Math.min(1, Math.max(0.02, Math.round(c.w * 100000) / 100000))
  const h = Math.min(1, Math.max(0.02, Math.round(c.h * 100000) / 100000))
  const x = Math.min(1 - w, Math.max(0, Math.round(c.x * 100000) / 100000))
  const y = Math.min(1 - h, Math.max(0, Math.round(c.y * 100000) / 100000))
  return { x, y, w, h }
}

function clampFadePair(a: Ms, b: Ms, dur: Ms): [Ms, Ms] {
  const outB = Math.min(Math.max(0, Math.round(b)), dur)
  const outA = Math.min(Math.max(0, Math.round(a)), Math.max(0, dur - outB))
  return [outA, outB]
}

export function ensureMediaRef(
  doc: ReelDoc,
  ref: MediaRef,
  hint?: string,
): { doc: ReelDoc; key: string } {
  for (const [k, v] of Object.entries(doc.media)) {
    if (v.kind === ref.kind && v.ref === ref.ref) return { doc, key: k }
  }
  const rawBase = (hint ?? ref.ref.split('/').pop() ?? 'media')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 24)
  const base = rawBase || 'm'
  let key = base
  let n = 1
  while (Object.hasOwn(doc.media, key)) {
    key = `${base.slice(0, 20)}_${++n}`
  }
  const next = cloneDoc(doc)
  next.media[key] = { ...ref }
  return { doc: next, key }
}

export function setReelTitle(doc: ReelDoc, title: string): EditResult {
  const next = cloneDoc(doc)
  next.title = title
  return ok(next)
}

export function setReelHashtags(doc: ReelDoc, hashtags: string[]): EditResult {
  const next = cloneDoc(doc)
  next.hashtags = [...hashtags]
  return ok(next)
}

export function setReelLoudness(doc: ReelDoc, loudness: boolean): EditResult {
  const next = cloneDoc(doc)
  next.loudness = loudness
  return ok(next)
}

export function setCanvasShape(
  doc: ReelDoc,
  w: number,
  h: number,
  fps: 30 | 60,
  sizes: Readonly<Record<string, SourceSize>>,
): EditResult {
  const next = cloneDoc(doc)
  const oldW = next.canvas.w
  const oldH = next.canvas.h
  const sx = w / oldW
  const sy = h / oldH
  next.canvas = { w, h, fps }

  for (const seg of next.main) {
    if (seg.layout.kind !== 'custom') {
      const mainSize = sizes[seg.media] ?? { w: 1920, h: 1080 }
      const camSize = seg.cam ? (sizes[seg.cam.media] ?? mainSize) : null
      seg.layout = buildLayoutForPreset(
        seg.layout.kind,
        next.canvas,
        { main: mainSize, cam: camSize },
        seg.layout,
        seg.cam_area,
      )
    } else {
      seg.layout.panes = seg.layout.panes.map((p) => ({
        ...p,
        dst: {
          x: Math.round(p.dst.x * sx),
          y: Math.round(p.dst.y * sy),
          w: Math.max(2, Math.round(p.dst.w * sx)),
          h: Math.max(2, Math.round(p.dst.h * sy)),
        },
      }))
    }
  }

  for (const o of next.overlays) {
    o.place = {
      ...o.place,
      x: Math.round(o.place.x * sx),
      y: Math.round(o.place.y * sy),
    }
    o.keys = o.keys.map((k) => ({
      ...k,
      x: Math.round(k.x * sx),
      y: Math.round(k.y * sy),
    }))
  }

  for (const t of next.texts) {
    t.place = {
      ...t.place,
      x: Math.round(t.place.x * sx),
      y: Math.round(t.place.y * sy),
    }
  }

  if (next.captions) {
    next.captions.x = Math.min(w, Math.max(0, Math.round(next.captions.x * sx)))
    next.captions.y = Math.min(h, Math.max(0, Math.round(next.captions.y * sy)))
  }

  return ok(next)
}

export function setCaptionsOn(doc: ReelDoc, on: boolean): EditResult {
  if (!doc.captions) {
    if (!on) return ok(cloneDoc(doc))
    return ok(withCaptionLook(doc, 'punch'))
  }
  const next = cloneDoc(doc)
  next.captions!.on = on
  return ok(next)
}

export function setCaptionsProps(
  doc: ReelDoc,
  patch: Partial<Omit<Captions, 'style' | 'words'>> & {
    style?: Partial<TextStyle>
    words?: Word[]
  },
): EditResult {
  const base = doc.captions ? cloneDoc(doc) : withCaptionLook(doc, 'punch')
  const c = base.captions!
  if (patch.on !== undefined) c.on = patch.on
  if (patch.mode !== undefined) c.mode = patch.mode
  if (patch.active !== undefined) c.active = patch.active
  if (patch.key !== undefined) c.key = patch.key
  if (patch.x !== undefined) c.x = Math.min(base.canvas.w, Math.max(0, Math.round(patch.x)))
  if (patch.y !== undefined) c.y = Math.min(base.canvas.h, Math.max(0, Math.round(patch.y)))
  if (patch.max_words !== undefined) c.max_words = Math.round(patch.max_words)
  if (patch.words !== undefined) c.words = structuredClone(patch.words)
  if (patch.style) {
    c.style = { ...c.style, ...structuredClone(patch.style) }
  }
  return ok(base)
}

export type ExtendedCaptionLook = CaptionLook | 'sticker' | 'desi' | 'typewriter'

export function applyCaptionLookPreset(doc: ReelDoc, look: ExtendedCaptionLook): EditResult {
  if (look === 'punch' || look === 'hype' || look === 'clean' || look === 'plate') {
    return ok(withCaptionLook(doc, look))
  }
  const old = doc.captions
  const base = old ? cloneDoc(doc) : withCaptionLook(doc, 'clean')
  const c = base.captions!
  c.on = true
  if (look === 'sticker') {
    c.mode = 'plate'
    c.active = '#ffffff'
    c.style = {
      font: { kind: 'builtin', ref: 'Anton' },
      size: 136,
      colour: '#0c1218',
      outline: 0,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: { colour: '#0c1218', opacity: 85, pad: 12 },
      spacing: 0,
      upper: false,
    }
  } else if (look === 'desi') {
    c.mode = 'colour'
    c.active = '#ffa424'
    c.style = {
      font: { kind: 'builtin', ref: 'Mukta' },
      size: 132,
      colour: '#ffffff',
      outline: 8,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: null,
      spacing: 0,
      upper: false,
    }
  } else {
    c.mode = 'build'
    c.active = '#5fdcff'
    c.style = {
      font: { kind: 'builtin', ref: 'Mukta' },
      size: 124,
      colour: '#ffffff',
      outline: 6,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: null,
      spacing: 0,
      upper: false,
    }
  }
  return ok(base)
}

export function setSegmentCamArea(
  doc: ReelDoc,
  segmentId: string,
  area: Crop,
  sizes: Readonly<Record<string, SourceSize>>,
  allParts = false,
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const next = cloneDoc(doc)
  const cleanArea = roundCrop(area)
  const targets = allParts ? next.main : [next.main[idx]!]
  for (const seg of targets) {
    seg.cam_area = { ...cleanArea }
    if (!seg.cam && seg.layout.kind !== 'custom') {
      const mainSize = sizes[seg.media] ?? { w: 1920, h: 1080 }
      seg.layout = buildLayoutForPreset(
        seg.layout.kind,
        next.canvas,
        { main: mainSize, cam: null },
        seg.layout,
        cleanArea,
      )
    }
  }
  return ok(next)
}

export function setSegmentLayoutBack(
  doc: ReelDoc,
  segmentId: string,
  back: Layout['back'],
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const next = cloneDoc(doc)
  next.main[idx]!.layout.back = structuredClone(back)
  return ok(next)
}

export function setPaneDst(
  doc: ReelDoc,
  segmentId: string,
  paneIndex: number,
  dst: Rect,
  radius?: number,
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const seg = doc.main[idx]!
  if (paneIndex < 0 || paneIndex >= seg.layout.panes.length) {
    return err("That picture isn't in this clip.")
  }
  const next = cloneDoc(doc)
  const target = next.main[idx]!
  target.layout.kind = 'custom'
  target.layout.panes[paneIndex]!.dst = {
    x: Math.round(dst.x),
    y: Math.round(dst.y),
    w: Math.max(2, Math.round(dst.w)),
    h: Math.max(2, Math.round(dst.h)),
  }
  if (radius !== undefined) {
    target.layout.panes[paneIndex]!.radius = Math.max(0, Math.round(radius))
  }
  return ok(next)
}

export function setPaneCrop(
  doc: ReelDoc,
  segmentId: string,
  paneIndex: number,
  crop: Crop,
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const seg = doc.main[idx]!
  if (paneIndex < 0 || paneIndex >= seg.layout.panes.length) {
    return err("That picture isn't in this clip.")
  }
  const next = cloneDoc(doc)
  next.main[idx]!.layout.panes[paneIndex]!.crop = roundCrop(crop)
  return ok(next)
}

export function setPaneRadius(
  doc: ReelDoc,
  segmentId: string,
  paneIndex: number,
  radius: number,
): EditResult {
  const pane = doc.main.find((s) => s.id === segmentId)?.layout.panes[paneIndex]
  if (!pane) return err("That picture isn't in this clip.")
  const next = cloneDoc(doc)
  next.main.find((s) => s.id === segmentId)!.layout.panes[paneIndex]!.radius = Math.max(
    0,
    Math.round(radius),
  )
  return ok(next)
}

export function setSegmentColour(
  doc: ReelDoc,
  segmentId: string,
  colour: Colour | null,
  allParts = false,
): EditResult {
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const next = cloneDoc(doc)
  if (allParts) {
    for (const seg of next.main) seg.colour = colour ? structuredClone(colour) : null
  } else {
    next.main[idx]!.colour = colour ? structuredClone(colour) : null
  }
  return ok(next)
}

export function setOverlayProps(
  doc: ReelDoc,
  id: string,
  patch: Partial<Pick<ReelOverlay, 'opacity' | 'fade_in' | 'fade_out' | 'w' | 'h'>> & {
    place?: Partial<Place>
  },
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === id)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const next = cloneDoc(doc)
  const o = next.overlays[idx]!
  if (patch.opacity !== undefined) o.opacity = Math.min(100, Math.max(0, Math.round(patch.opacity)))
  if (patch.w !== undefined) o.w = Math.max(1, Math.round(patch.w))
  if (patch.h !== undefined) o.h = Math.max(1, Math.round(patch.h))
  if (patch.place) {
    const nextPlace = { ...o.place, ...patch.place }
    const dx = nextPlace.x - o.place.x
    const dy = nextPlace.y - o.place.y
    const scaleFactor = o.place.scale > 0 ? nextPlace.scale / o.place.scale : 1
    const drot = nextPlace.rotation - o.place.rotation
    o.place = nextPlace
    if (o.keys.length > 0) {
      o.keys = o.keys.map((k) => ({
        ...k,
        x: k.x + dx,
        y: k.y + dy,
        scale: k.scale * scaleFactor,
        rotation: k.rotation + drot,
      }))
    }
  }
  const nextIn = patch.fade_in ?? o.fade_in
  const nextOut = patch.fade_out ?? o.fade_out
  if (patch.fade_in !== undefined || patch.fade_out !== undefined) {
    const [fi, fo] = clampFadePair(nextIn, nextOut, o.dur)
    if (patch.fade_in !== undefined && patch.fade_out === undefined) {
      o.fade_in = Math.min(o.dur, Math.max(0, Math.round(patch.fade_in)))
      o.fade_out = Math.min(o.fade_out, Math.max(0, o.dur - o.fade_in))
    } else if (patch.fade_out !== undefined && patch.fade_in === undefined) {
      o.fade_out = Math.min(o.dur, Math.max(0, Math.round(patch.fade_out)))
      o.fade_in = Math.min(o.fade_in, Math.max(0, o.dur - o.fade_out))
    } else {
      o.fade_in = fi
      o.fade_out = fo
    }
  }
  return ok(next)
}

export function setTextProps(
  doc: ReelDoc,
  id: string,
  patch: Partial<Pick<TextItem, 'text' | 'align' | 'enter' | 'enter_dur' | 'exit' | 'exit_dur'>> & {
    style?: Partial<TextStyle>
    place?: Partial<Place>
  },
): EditResult {
  const idx = doc.texts.findIndex((t) => t.id === id)
  if (idx === -1) return err("That text isn't in this reel.")
  const next = cloneDoc(doc)
  const t = next.texts[idx]!
  if (patch.text !== undefined) t.text = patch.text
  if (patch.align !== undefined) t.align = patch.align
  if (patch.enter !== undefined) t.enter = patch.enter
  if (patch.exit !== undefined) t.exit = patch.exit
  if (patch.enter_dur !== undefined) {
    t.enter_dur = Math.min(t.dur, Math.max(0, Math.round(patch.enter_dur)))
    t.exit_dur = Math.min(t.exit_dur, Math.max(0, t.dur - t.enter_dur))
  }
  if (patch.exit_dur !== undefined) {
    t.exit_dur = Math.min(t.dur, Math.max(0, Math.round(patch.exit_dur)))
    t.enter_dur = Math.min(t.enter_dur, Math.max(0, t.dur - t.exit_dur))
  }
  // An animation with no time for it would not be seen.
  if (patch.enter && patch.enter !== 'none' && t.enter_dur === 0) {
    t.enter_dur = Math.min(220, Math.floor(t.dur / 2), t.dur - t.exit_dur)
  }
  if (patch.exit && patch.exit !== 'none' && t.exit_dur === 0) {
    t.exit_dur = Math.min(180, Math.floor(t.dur / 2), t.dur - t.enter_dur)
  }
  if (patch.style) t.style = { ...t.style, ...structuredClone(patch.style) }
  if (patch.place) t.place = { ...t.place, ...patch.place }
  return ok(next)
}

export function setAudioProps(
  doc: ReelDoc,
  id: string,
  patch: Partial<Pick<AudioItem, 'volume' | 'fade_in' | 'fade_out' | 'loop' | 'duck' | 'speed'>>,
): EditResult {
  const idx = doc.audio.findIndex((a) => a.id === id)
  if (idx === -1) return err("That sound isn't in this reel.")
  const next = cloneDoc(doc)
  const a = next.audio[idx]!
  if (patch.volume !== undefined) a.volume = Math.min(200, Math.max(0, Math.round(patch.volume)))
  if (patch.loop !== undefined) {
    a.loop = patch.loop
    if (!patch.loop) delete a.loop_offset
  }
  if (patch.duck !== undefined) a.duck = patch.duck
  if (patch.speed !== undefined) {
    if (patch.speed === 1) delete a.speed
    else a.speed = patch.speed
  }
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

/** Lanes whose track is locked, also when they are empty: nothing new goes there. */
function lockedLanes(doc: ReelDoc, kind: 'overlay' | 'text' | 'audio'): number[] {
  return (doc.tracks ?? [])
    .filter((t) => t.locked && t.id.startsWith(`${kind}:`))
    .map((t) => Number(t.id.slice(kind.length + 1)))
}

export function addOverlayAt(
  doc: ReelDoc,
  ref: MediaRef,
  playheadMs: Ms,
  opts: {
    w?: number
    h?: number
    x?: number
    y?: number
    sprite?: ReelOverlay['sprite']
    hint?: string
  } = {},
): { res: EditResult; addedId: string | null } {
  const { total } = layoutMain(doc.main)
  if (total < 100) return { res: err('This reel is too short.'), addedId: null }
  const { doc: withMedia, key } = ensureMediaRef(doc, ref, opts.hint)
  const at = Math.min(Math.max(0, Math.round(playheadMs)), Math.max(0, total - 100))
  const dur = Math.min(2500, Math.max(100, total - at))
  const usedLanes = new Set([
    ...withMedia.overlays.map((o) => o.lane),
    ...lockedLanes(doc, 'overlay'),
  ])
  let lane = 0
  while (usedLanes.has(lane) && lane < 20) lane++
  const usedIds = new Set([
    ...withMedia.main.map((s) => s.id),
    ...withMedia.overlays.map((o) => o.id),
    ...withMedia.texts.map((t) => t.id),
    ...withMedia.audio.map((a) => a.id),
    ...(withMedia.markers ?? []).map((m) => m.id),
  ])
  let n = withMedia.overlays.length + 1
  while (usedIds.has(`ov${n}`)) n++
  const id = `ov${n}`
  const res = addOverlay(withMedia, {
    id,
    media: key,
    lane: Math.min(20, lane),
    at,
    dur,
    w: Math.max(24, Math.round(opts.w ?? 240)),
    h: Math.max(24, Math.round(opts.h ?? 240)),
    place: {
      x: Math.round(opts.x ?? withMedia.canvas.w / 2),
      y: Math.round(opts.y ?? withMedia.canvas.h / 2),
      scale: 1,
      rotation: 0,
    },
    opacity: 100,
    sprite: opts.sprite ?? null,
    keys: [],
    fade_in: 0,
    fade_out: 0,
  })
  return { res, addedId: res.ok ? id : null }
}

export function addAudioAt(
  doc: ReelDoc,
  ref: MediaRef,
  playheadMs: Ms,
  opts: { dur?: Ms; hint?: string } = {},
): { res: EditResult; addedId: string | null } {
  const { total } = layoutMain(doc.main)
  if (total < 100) return { res: err('This reel is too short.'), addedId: null }
  const { doc: withMedia, key } = ensureMediaRef(doc, ref, opts.hint)
  const at = Math.min(Math.max(0, Math.round(playheadMs)), Math.max(0, total - 100))
  const dur = Math.min(opts.dur ?? 1200, Math.max(100, total - at))
  const usedLanes = new Set([
    ...withMedia.audio.filter((a) => !a.voice).map((a) => a.lane),
    ...lockedLanes(doc, 'audio'),
  ])
  let lane = 0
  while (usedLanes.has(lane) && lane < 20) lane++
  const usedIds = new Set([
    ...withMedia.main.map((s) => s.id),
    ...withMedia.overlays.map((o) => o.id),
    ...withMedia.texts.map((t) => t.id),
    ...withMedia.audio.map((a) => a.id),
    ...(withMedia.markers ?? []).map((m) => m.id),
  ])
  let n = withMedia.audio.length + 1
  while (usedIds.has(`au${n}`)) n++
  const id = `au${n}`
  const res = addAudio(withMedia, {
    id,
    media: key,
    lane: Math.min(20, lane),
    at,
    in: 0,
    dur,
    volume: 100,
    fade_in: 0,
    fade_out: Math.min(100, Math.floor(dur / 4)),
    loop: false,
    duck: false,
  })
  return { res, addedId: res.ok ? id : null }
}

/** A plain text to start from; the ready-made titles are in `presets/titles.ts`. */
export const PLAIN_TEXT: TitlePreset = {
  id: 'plain',
  label: 'Text',
  lane: 0,
  dur: 2400,
  text: 'Your text',
  align: 'center',
  place: { x: 0.5, y: 0.25, scale: 1, rotation: 0 },
  enter: 'pop',
  enter_dur: 250,
  exit: 'fade',
  exit_dur: 200,
  style: {
    font: { kind: 'builtin', ref: 'Anton' },
    size: 160,
    colour: '#ffffff',
    outline: 10,
    outline_colour: '#0b0e14',
    shadow: 0,
    shadow_colour: '#000000',
    plate: null,
    spacing: 0,
    upper: false,
  },
}

/** Titles are drawn for a canvas 1080 wide on its short side. */
const TITLE_CANVAS = 1080

/** `y` for something `height` tall that would cover the captions: below them, or above when that
 * would put it under the buttons of a phone app. It always stays on the canvas. */
function clearOfCaptions(doc: ReelDoc, y: number, height: number): number {
  const { captions, canvas } = doc
  if (!captions?.on) return y
  const gap = canvas.h * 0.015
  const apart = (captions.style.size * 1.2 + height) / 2 + gap
  if (Math.abs(y - captions.y) >= apart) return y
  const below = captions.y + apart
  const above = captions.y - apart
  if (below + height / 2 <= canvas.h * 0.8) return below
  if (above - height / 2 >= 0) return above
  return below + height / 2 <= canvas.h ? below : y
}

/** Puts a ready-made text at the playhead, on a lane of its own, sized to the canvas. */
export function addTitleAt(
  doc: ReelDoc,
  preset: TitlePreset,
  playheadMs: Ms,
): { res: EditResult; addedId: string | null } {
  const { total } = layoutMain(doc.main)
  if (total < 100) return { res: err('This reel is too short.'), addedId: null }
  const at = Math.min(Math.max(0, Math.round(playheadMs)), Math.max(0, total - 100))
  const dur = Math.min(preset.dur, Math.max(100, total - at))
  const time = (kind: ReelTextAnim, ms: Ms) =>
    kind === 'none' ? 0 : Math.min(ms, Math.floor(dur / 3))
  const usedLanes = new Set([...doc.texts.map((t) => t.lane), ...lockedLanes(doc, 'text')])
  let lane = 0
  while (usedLanes.has(lane) && lane < 20) lane++
  const usedIds = new Set([
    ...doc.main.map((s) => s.id),
    ...doc.overlays.map((o) => o.id),
    ...doc.texts.map((t) => t.id),
    ...doc.audio.map((a) => a.id),
    ...(doc.markers ?? []).map((m) => m.id),
  ])
  let n = doc.texts.length + 1
  while (usedIds.has(`tx${n}`)) n++
  const id = `tx${n}`
  const { place, style } = preset
  const scale = (place.scale * Math.min(doc.canvas.w, doc.canvas.h)) / TITLE_CANVAS
  const height = preset.text.split('\n').length * style.size * scale + (style.plate?.pad ?? 0) * 2
  const res = addText(doc, {
    id,
    lane,
    at,
    dur,
    text: preset.text,
    style: structuredClone(preset.style),
    place: {
      x: Math.round(doc.canvas.w * place.x),
      y: Math.round(clearOfCaptions(doc, doc.canvas.h * place.y, height)),
      scale,
      rotation: place.rotation,
    },
    align: preset.align,
    enter: preset.enter,
    enter_dur: time(preset.enter, preset.enter_dur),
    exit: preset.exit,
    exit_dur: time(preset.exit, preset.exit_dur),
  })
  return { res, addedId: res.ok ? id : null }
}

export function computeLoudestWordZooms(
  doc: ReelDoc,
  segmentId: string,
  peaksByMedia: Readonly<Record<string, MediaPeaks>>,
): EditResult {
  const { starts } = layoutMain(doc.main)
  const idx = doc.main.findIndex((s) => s.id === segmentId)
  if (idx === -1) return err("That clip isn't in this reel.")
  const seg = doc.main[idx]!
  const segStart = starts[idx]!
  const segLen = segmentLen(seg)
  const segEnd = segStart + segLen
  const words = (doc.captions?.words ?? []).filter((w) => w.end > segStart && w.at < segEnd)
  const mp = peaksByMedia[seg.media]
  const hasPeaks = Boolean(mp && mp.rate > 0 && mp.peaks.length > 0)

  if (words.length === 0 && !hasPeaks) {
    return err('Add captions or audio peaks to find the loudest words.')
  }

  const peakScore = (tlAt: Ms, tlEnd: Ms): number => {
    if (!mp || mp.rate <= 0 || mp.peaks.length === 0) return 0
    const binMs = 1000 / mp.rate
    const baseSrc = mp.startMs ?? 0
    const srcA = seg.in + (Math.max(segStart, tlAt) - segStart) * seg.speed
    const srcB = seg.in + (Math.min(segEnd, tlEnd) - segStart) * seg.speed
    const k0 = Math.max(0, Math.floor((srcA - baseSrc) / binMs))
    const k1 = Math.min(mp.peaks.length - 1, Math.floor((srcB - baseSrc) / binMs))
    let maxP = 0
    for (let k = k0; k <= k1; k++) {
      const v = mp.peaks[k] ?? 0
      if (v > maxP) maxP = v
    }
    return maxP
  }

  type Candidate = { localAt: Ms; score: number }
  const candidates: Candidate[] = []

  if (words.length > 0) {
    for (const w of words) {
      const localAt = Math.max(0, Math.round(w.at - segStart))
      const sc = peakScore(w.at, w.end) + (w.key ? 0.4 : 0)
      candidates.push({ localAt, score: sc })
    }
  } else if (mp) {
    const binMs = 1000 / mp.rate
    const baseSrc = mp.startMs ?? 0
    const k0 = Math.max(0, Math.floor((seg.in - baseSrc) / binMs))
    const k1 = Math.min(mp.peaks.length - 1, Math.floor((seg.out - baseSrc) / binMs))
    for (let k = k0; k <= k1; k++) {
      const v = mp.peaks[k] ?? 0
      if (v < 0.35) continue
      const srcMs = baseSrc + k * binMs
      const localAt = Math.max(0, Math.round((srcMs - seg.in) / seg.speed))
      candidates.push({ localAt, score: v })
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.localAt - b.localAt)
  let curr = cloneDoc(doc)
  let added = 0
  const maxAdds = 3
  const minGap = 1100

  for (const c of candidates) {
    if (added >= maxAdds) break
    const dur = Math.min(650, segLen - c.localAt)
    if (dur < 180) continue
    const existing = curr.main[idx]!.zooms
    const overlaps = existing.some((z) => {
      const zStart = z.at - minGap
      const zEnd = z.at + z.dur + minGap
      return c.localAt < zEnd && c.localAt + dur > zStart
    })
    if (overlaps) continue
    const zoom: Zoom = {
      at: c.localAt,
      dur,
      in_dur: Math.min(120, Math.floor(dur / 3)),
      out_dur: Math.min(180, Math.floor(dur / 2)),
      scale: 1.25,
      cx: 0.5,
      cy: 0.5,
      ease: 'out' satisfies Ease,
    }
    const r = addZoom(curr, segmentId, zoom)
    if (r.ok) {
      curr = r.doc
      added++
    }
  }

  if (added === 0) return err('No free space in this clip for zooms.')
  return ok(curr)
}

export function applyFullReelStyle(
  doc: ReelDoc,
  style: ReelStyle,
  sizes: Readonly<Record<string, SourceSize>>,
): EditResult {
  const baseDoc = doc.captions
    ? cloneDoc(doc)
    : {
        ...cloneDoc(doc),
        captions: {
          on: true,
          ...structuredClone(style.captions),
          words: [],
        },
      }
  const patched = applyStyle(baseDoc, {
    id: style.id,
    captionStyle: style.captions.style,
    captionMode: style.captions.mode,
    captionActive: style.captions.active,
    captionKey: style.captions.key,
    captionX: style.captions.x,
    captionY: style.captions.y,
    captionMaxWords: style.captions.max_words,
    colour: style.look,
    transition: style.transition,
  })
  if (!patched.ok) return patched
  if (style.layout === 'custom') return patched
  const next = cloneDoc(patched.doc)
  for (const seg of next.main) {
    const mainSize = sizes[seg.media] ?? { w: 1920, h: 1080 }
    const camSize = seg.cam ? (sizes[seg.cam.media] ?? mainSize) : null
    seg.layout = buildLayoutForPreset(
      style.layout as LayoutPreset,
      next.canvas,
      { main: mainSize, cam: camSize },
      seg.layout,
      seg.cam_area,
    )
  }
  return ok(next)
}

export function appendImportedVideoSegment(
  doc: ReelDoc,
  mediaId: string,
  durMs: Ms,
  sizes: Readonly<Record<string, SourceSize>>,
): EditResult {
  const { doc: withMedia, key } = ensureMediaRef(doc, { kind: 'import', ref: mediaId }, mediaId)
  const next = cloneDoc(withMedia)
  const used = new Set(next.main.map((s) => s.id))
  let n = next.main.length + 1
  while (used.has(`s${n}`)) n++
  const size = sizes[key] ?? { w: 1920, h: 1080 }
  const out = Math.max(100, Math.round(durMs))
  const seg: Segment = {
    id: `s${n}`,
    media: key,
    cam: null,
    in: 0,
    out,
    speed: 1,
    volume: 100,
    layout: buildLayoutForPreset('full', next.canvas, { main: size }),
    zooms: [],
    colour: null,
    transition: null,
  }
  next.main.push(seg)
  return ok(next)
}

export function setFontRefForCaptions(doc: ReelDoc, font: FontRef): EditResult {
  const base = doc.captions ? cloneDoc(doc) : withCaptionLook(doc, 'clean')
  base.captions!.style.font = { ...font }
  return ok(base)
}

export function setTextAlignOrAnim(
  doc: ReelDoc,
  id: string,
  patch: {
    align?: TextItem['align']
    enter?: ReelTextAnim
    exit?: ReelTextAnim
    enter_dur?: Ms
    exit_dur?: Ms
    mode?: CaptionMode
    colour?: Hex
  },
): EditResult {
  return setTextProps(doc, id, patch)
}
