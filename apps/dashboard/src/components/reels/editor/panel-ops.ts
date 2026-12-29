import { layoutMain } from '@ferrocast/api'
import type {
  AudioItem,
  Crop,
  Ease,
  Key,
  Layout,
  Ms,
  PackAsset,
  Pane,
  Rect,
  ReelDoc,
  ReelOverlay,
  ReelTextAnim,
  Segment,
  TextItem,
  TextStyle,
  TrackId,
} from '@ferrocast/api'
import { isTrackLocked, type EditResult, type SourceSize } from '../core/ops'
import { groupCaptionLines, overlayPlaceAt } from '../core/time'
import { MAX_KEYS, MAX_LANE, validateReelDoc } from '../core/validate'
import { measureTextItemBox } from './stage-geometry'

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const cloneDoc = (doc: ReelDoc): ReelDoc => structuredClone(doc)

function validateResult(next: ReelDoc): EditResult {
  const errMsg = validateReelDoc(next)
  return errMsg ? { ok: false, reason: errMsg } : { ok: true, doc: next }
}

function err(reason: string): EditResult {
  return { ok: false, reason }
}

function resolveSize(
  doc: ReelDoc,
  sizes: Readonly<Record<string, SourceSize>>,
  mediaKey: string,
  fallback: SourceSize = { w: 1920, h: 1080 },
): SourceSize {
  const ref = doc.media[mediaKey]?.ref
  return sizes[mediaKey] ?? (ref ? sizes[ref] : undefined) ?? fallback
}

export function coverCropForRect(
  src: SourceSize,
  dst: Rect,
  area: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: 1, h: 1 },
) {
  const aw = Math.max(0.02, Math.min(1, area.w))
  const ah = Math.max(0.02, Math.min(1, area.h))
  const subW = Math.max(1, src.w * aw)
  const subH = Math.max(1, src.h * ah)
  const srcRatio = subW / subH
  const dstRatio = Math.max(1, dst.w) / Math.max(1, dst.h)
  let cw = aw
  let ch = ah
  if (srcRatio > dstRatio) cw = Math.max(0.02, aw * (dstRatio / srcRatio))
  else ch = Math.max(0.02, ah * (srcRatio / dstRatio))
  cw = Math.min(cw, 1)
  ch = Math.min(ch, 1)
  const cx = clamp(area.x + (aw - cw) / 2, 0, Math.max(0, 1 - cw))
  const cy = clamp(area.y + (ah - ch) / 2, 0, Math.max(0, 1 - ch))
  return {
    x: Number(cx.toFixed(4)),
    y: Number(cy.toFixed(4)),
    w: Number(cw.toFixed(4)),
    h: Number(ch.toFixed(4)),
  }
}

/* -------------------------------------------------------------------------- */
/* Volume (dB <-> %) & Speed helpers                                          */
/* -------------------------------------------------------------------------- */

export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const

/** Converts reel percent volume (0..200) to dB (-Infinity..+6.02). */
export function percentToDb(percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) return -Infinity
  return Number((20 * Math.log10(percent / 100)).toFixed(2))
}

/** Converts dB back to integer percent volume (0..200). */
export function dbToPercent(db: number): number {
  if (!Number.isFinite(db) || db <= -60) return 0
  return Math.round(clamp(100 * 10 ** (db / 20), 0, 200))
}

export function formatDb(percent: number): string {
  if (percent <= 0) return '-∞ dB'
  const db = percentToDb(percent)
  const rounded = Math.abs(db) < 0.05 ? 0 : Number(db.toFixed(1))
  return `${rounded > 0 ? '+' : ''}${rounded} dB`
}

/* -------------------------------------------------------------------------- */
/* Audio start offset                                                         */
/* -------------------------------------------------------------------------- */

export function setAudioStartInFile(doc: ReelDoc, audioId: string, inMs: Ms): EditResult {
  const idx = doc.audio.findIndex((a) => a.id === audioId)
  if (idx === -1) return err("That sound isn't in this reel.")
  const item = doc.audio[idx]!
  const trackId = item.voice ? ('sound' as const) : (`audio:${item.lane}` as const)
  if (isTrackLocked(doc, trackId)) return err('This track is locked.')
  const next = cloneDoc(doc)
  next.audio[idx]!.in = Math.max(0, Math.round(inMs))
  return validateResult(next)
}

/* -------------------------------------------------------------------------- */
/* Overlays: keyframes, lanes, alignment, copy/paste look                     */
/* -------------------------------------------------------------------------- */

export function addOverlayKeyframeAtPlayhead(
  doc: ReelDoc,
  overlayId: string,
  playheadMs: Ms,
  ease: Ease = 'out',
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const o = doc.overlays[idx]!
  if (isTrackLocked(doc, `overlay:${o.lane}`)) return err('This overlay track is locked.')
  const localAt = Math.round(clamp(playheadMs - o.at, 0, o.dur))
  const next = cloneDoc(doc)
  const target = next.overlays[idx]!
  // Already a key here: the list shows it.
  if (target.keys.some((k) => Math.abs(k.at - localAt) <= 20)) return { ok: true, doc }
  if (target.keys.length >= MAX_KEYS) return err('An item has too many keyframes.')
  // Where the picture is now, eased the way it was moving, so adding a key moves nothing.
  const before = target.keys.filter((k) => k.at < localAt).at(-1)
  target.keys.push({ ...overlayPlaceAt(target, localAt), at: localAt, ease: before?.ease ?? ease })
  target.keys.sort((x, y) => x.at - y.at)
  return validateResult(next)
}

export function updateOverlayKeyframe(
  doc: ReelDoc,
  overlayId: string,
  keyIndex: number,
  patch: Partial<Key>,
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const o = doc.overlays[idx]!
  if (isTrackLocked(doc, `overlay:${o.lane}`)) return err('This overlay track is locked.')
  if (keyIndex < 0 || keyIndex >= o.keys.length) return err("That keyframe isn't there.")
  const next = cloneDoc(doc)
  const target = next.overlays[idx]!
  const prev = target.keys[keyIndex]!
  const nextAt = patch.at !== undefined ? Math.round(clamp(patch.at, 0, target.dur)) : prev.at
  if (target.keys.some((k, ki) => ki !== keyIndex && k.at === nextAt)) {
    return err('Two keyframes cannot sit on the same frame.')
  }
  target.keys[keyIndex] = {
    at: nextAt,
    x: patch.x !== undefined ? Math.round(patch.x) : prev.x,
    y: patch.y !== undefined ? Math.round(patch.y) : prev.y,
    scale: patch.scale !== undefined ? Number(clamp(patch.scale, 0.05, 10).toFixed(3)) : prev.scale,
    rotation:
      patch.rotation !== undefined
        ? Number(clamp(patch.rotation, -360, 360).toFixed(1))
        : prev.rotation,
    ease: patch.ease ?? prev.ease,
  }
  target.keys.sort((a, b) => a.at - b.at)
  return validateResult(next)
}

export function removeOverlayKeyframe(
  doc: ReelDoc,
  overlayId: string,
  keyIndex: number,
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const o = doc.overlays[idx]!
  if (isTrackLocked(doc, `overlay:${o.lane}`)) return err('This overlay track is locked.')
  if (keyIndex < 0 || keyIndex >= o.keys.length) return err("That keyframe isn't there.")
  const next = cloneDoc(doc)
  next.overlays[idx]!.keys.splice(keyIndex, 1)
  return validateResult(next)
}

export function moveOverlayLane(doc: ReelDoc, overlayId: string, delta: -1 | 1): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const curLane = doc.overlays[idx]!.lane
  const nextLane = clamp(curLane + delta, 0, MAX_LANE)
  if (nextLane === curLane) {
    return err(delta < 0 ? 'Already at the bottom layer.' : 'Already at the top layer.')
  }
  if (isTrackLocked(doc, `overlay:${curLane}`) || isTrackLocked(doc, `overlay:${nextLane}`)) {
    return err('One of those layers is locked.')
  }
  const next = cloneDoc(doc)
  next.overlays[idx]!.lane = nextLane
  return validateResult(next)
}

export function moveTextLane(doc: ReelDoc, textId: string, delta: -1 | 1): EditResult {
  const idx = doc.texts.findIndex((t) => t.id === textId)
  if (idx === -1) return err("That text isn't in this reel.")
  const curLane = doc.texts[idx]!.lane
  const nextLane = clamp(curLane + delta, 0, MAX_LANE)
  if (nextLane === curLane) {
    return err(delta < 0 ? 'Already at the bottom layer.' : 'Already at the top layer.')
  }
  if (isTrackLocked(doc, `text:${curLane}`) || isTrackLocked(doc, `text:${nextLane}`)) {
    return err('One of those layers is locked.')
  }
  const next = cloneDoc(doc)
  next.texts[idx]!.lane = nextLane
  return validateResult(next)
}

export type AlignH = 'left' | 'center' | 'right'
export type AlignV = 'top' | 'middle' | 'bottom'

export function alignOverlayToFrame(
  doc: ReelDoc,
  overlayId: string,
  horizontal?: AlignH,
  vertical?: AlignV,
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  const o = doc.overlays[idx]!
  if (isTrackLocked(doc, `overlay:${o.lane}`)) return err('This overlay track is locked.')
  const cw = doc.canvas.w
  const ch = doc.canvas.h
  const boxW = Math.max(20, o.w * o.place.scale)
  const boxH = Math.max(20, o.h * o.place.scale)
  let nextX = o.place.x
  let nextY = o.place.y
  if (horizontal === 'left') nextX = Math.round(boxW / 2)
  else if (horizontal === 'center') nextX = Math.round(cw / 2)
  else if (horizontal === 'right') nextX = Math.round(cw - boxW / 2)
  if (vertical === 'top') nextY = Math.round(boxH / 2)
  else if (vertical === 'middle') nextY = Math.round(ch / 2)
  else if (vertical === 'bottom') nextY = Math.round(ch - boxH / 2)
  const next = cloneDoc(doc)
  const target = next.overlays[idx]!
  const dx = nextX - target.place.x
  const dy = nextY - target.place.y
  target.place.x = nextX
  target.place.y = nextY
  if (target.keys.length > 0) {
    target.keys = target.keys.map((k) => ({ ...k, x: k.x + dx, y: k.y + dy }))
  }
  return validateResult(next)
}

export function alignTextToFrame(
  doc: ReelDoc,
  textId: string,
  horizontal?: AlignH,
  vertical?: AlignV,
): EditResult {
  const idx = doc.texts.findIndex((t) => t.id === textId)
  if (idx === -1) return err("That text isn't in this reel.")
  const t = doc.texts[idx]!
  if (isTrackLocked(doc, `text:${t.lane}`)) return err('This text track is locked.')
  const cw = doc.canvas.w
  const ch = doc.canvas.h
  const safeX = Math.round(cw * 0.1)
  const safeY = Math.round(ch * 0.12)
  const next = cloneDoc(doc)
  const target = next.texts[idx]!
  // By what is drawn: `place` is the middle of a centred text, not its edge.
  const box = measureTextItemBox({ ...t, place: { ...t.place, rotation: 0 } })
  const dx =
    horizontal === 'left'
      ? safeX - box.x
      : horizontal === 'center'
        ? cw / 2 - box.cx
        : horizontal === 'right'
          ? cw - safeX - (box.x + box.w)
          : 0
  const dy =
    vertical === 'top'
      ? safeY - box.y
      : vertical === 'middle'
        ? ch / 2 - box.cy
        : vertical === 'bottom'
          ? ch - safeY - (box.y + box.h)
          : 0
  target.place.x = Math.round(t.place.x + dx)
  target.place.y = Math.round(t.place.y + dy)
  return validateResult(next)
}

export interface CopiedOverlayLook {
  kind: 'overlay'
  opacity: number
  fade_in: Ms
  fade_out: Ms
  scale: number
  rotation: number
}

export interface CopiedTextLook {
  kind: 'text'
  style: TextStyle
  align: TextItem['align']
  enter: ReelTextAnim
  enter_dur: Ms
  exit: ReelTextAnim
  exit_dur: Ms
}

export function copyOverlayLook(item: ReelOverlay): CopiedOverlayLook {
  return {
    kind: 'overlay',
    opacity: item.opacity,
    fade_in: item.fade_in,
    fade_out: item.fade_out,
    scale: item.place.scale,
    rotation: item.place.rotation,
  }
}

export function applyCopiedOverlayLook(
  doc: ReelDoc,
  overlayId: string,
  look: CopiedOverlayLook,
): EditResult {
  const idx = doc.overlays.findIndex((o) => o.id === overlayId)
  if (idx === -1) return err("That overlay isn't in this reel.")
  if (isTrackLocked(doc, `overlay:${doc.overlays[idx]!.lane}`))
    return err('This overlay track is locked.')
  const next = cloneDoc(doc)
  const target = next.overlays[idx]!
  target.opacity = clamp(Math.round(look.opacity), 0, 100)
  const scale = clamp(look.scale, 0.05, 10)
  const rotation = clamp(look.rotation, -360, 360)
  // The key frames draw over `place`, so they take the new size and turn too and keep their moves.
  const grow = scale / target.place.scale
  const turn = rotation - target.place.rotation
  target.keys = target.keys.map((k) => ({
    ...k,
    scale: clamp(k.scale * grow, 0.05, 20),
    rotation: k.rotation + turn,
  }))
  target.place.scale = scale
  target.place.rotation = rotation
  const fi = Math.min(target.dur, Math.max(0, Math.round(look.fade_in)))
  const fo = Math.min(Math.max(0, target.dur - fi), Math.max(0, Math.round(look.fade_out)))
  target.fade_in = fi
  target.fade_out = fo
  return validateResult(next)
}

export function copyTextLook(item: TextItem): CopiedTextLook {
  return {
    kind: 'text',
    style: structuredClone(item.style),
    align: item.align,
    enter: item.enter,
    enter_dur: item.enter_dur,
    exit: item.exit,
    exit_dur: item.exit_dur,
  }
}

export function applyCopiedTextLook(
  doc: ReelDoc,
  textId: string,
  look: CopiedTextLook,
): EditResult {
  const idx = doc.texts.findIndex((t) => t.id === textId)
  if (idx === -1) return err("That text isn't in this reel.")
  if (isTrackLocked(doc, `text:${doc.texts[idx]!.lane}`)) return err('This text track is locked.')
  const next = cloneDoc(doc)
  const target = next.texts[idx]!
  target.style = structuredClone(look.style)
  target.align = look.align
  target.enter = look.enter
  target.exit = look.exit
  const enterDur = Math.min(target.dur, Math.max(0, Math.round(look.enter_dur)))
  const exitDur = Math.min(
    Math.max(0, target.dur - enterDur),
    Math.max(0, Math.round(look.exit_dur)),
  )
  target.enter_dur = enterDur
  target.exit_dur = exitDur
  return validateResult(next)
}

/* -------------------------------------------------------------------------- */
/* Layout advanced controls                                                   */
/* -------------------------------------------------------------------------- */

export type LayoutTarget = string | 'all'
export type CamShape = 'square' | 'rounded' | 'circle'
export type PipCorner = 'tl' | 'tr' | 'bl' | 'br'

function targetIndices(doc: ReelDoc, target: LayoutTarget): number[] {
  if (target === 'all') return doc.main.map((_, i) => i)
  const idx = doc.main.findIndex((s) => s.id === target)
  return idx === -1 ? [] : [idx]
}

export function findCameraPaneIndexForSeg(seg: Segment): number {
  const explicit = seg.layout.panes.findIndex((p) => p.from === 'cam')
  if (explicit !== -1) return explicit
  if (seg.layout.kind === 'face' && seg.layout.panes.length >= 1) return 0
  if ((seg.layout.kind === 'split' || seg.layout.kind === 'pip') && seg.layout.panes.length >= 2) {
    return seg.layout.panes.length - 1
  }
  return -1
}

export function findMainPaneIndexForSeg(seg: Segment): number {
  const camIdx = findCameraPaneIndexForSeg(seg)
  const idx = seg.layout.panes.findIndex((_, i) => i !== camIdx)
  return idx !== -1 ? idx : 0
}

export interface DerivedLayoutState {
  kind: Layout['kind']
  camSharePct: number
  gapPx: number
  cornerRadius: number
  shape: CamShape
  pipCorner: PipCorner
  camOnTop: boolean
}

/** Extracts visual layout parameters from a segment so sliders and pills reflect the real doc. */
export function deriveLayoutControls(
  seg: Segment,
  canvas: { w: number; h: number },
): DerivedLayoutState {
  const camIdx = findCameraPaneIndexForSeg(seg)
  const mainIdx = findMainPaneIndexForSeg(seg)
  const camPane = camIdx >= 0 ? seg.layout.panes[camIdx] : undefined
  const mainPane = seg.layout.panes[mainIdx]
  const radiusPane = camPane ?? mainPane
  const cornerRadius = radiusPane?.radius ?? 0

  let shape: CamShape = 'square'
  if (radiusPane) {
    const halfMin = Math.min(radiusPane.dst.w, radiusPane.dst.h) / 2
    if (cornerRadius > 0 && cornerRadius >= halfMin - 1 && halfMin >= 20) shape = 'circle'
    else if (cornerRadius > 0) shape = 'rounded'
  }

  let camSharePct = 38
  let gapPx = 0
  let pipCorner: PipCorner = 'tr'
  let camOnTop = true

  if (seg.layout.kind === 'split' && camPane && mainPane) {
    const camFirst = camPane.dst.y <= mainPane.dst.y
    camOnTop = camFirst
    const topPane = camFirst ? camPane : mainPane
    const botPane = camFirst ? mainPane : camPane
    gapPx = Math.max(0, Math.round(botPane.dst.y - (topPane.dst.y + topPane.dst.h)))
    const availH = Math.max(2, camPane.dst.h + mainPane.dst.h)
    camSharePct = Math.round((camPane.dst.h / availH) * 100)
  } else if (seg.layout.kind === 'pip' && camPane) {
    camSharePct = Math.round((camPane.dst.w / Math.max(1, canvas.w)) * 100)
    const isLeft = camPane.dst.x + camPane.dst.w / 2 < canvas.w / 2
    const isTop = camPane.dst.y + camPane.dst.h / 2 < canvas.h / 2
    pipCorner = isTop ? (isLeft ? 'tl' : 'tr') : isLeft ? 'bl' : 'br'
    gapPx = Math.max(
      0,
      Math.round(
        Math.min(
          camPane.dst.x,
          camPane.dst.y,
          canvas.w - (camPane.dst.x + camPane.dst.w),
          canvas.h - (camPane.dst.y + camPane.dst.h),
        ),
      ),
    )
  } else if (mainPane) {
    gapPx = Math.max(
      0,
      Math.round(
        Math.min(mainPane.dst.x, Math.max(0, canvas.w - (mainPane.dst.x + mainPane.dst.w))),
      ),
    )
  }

  return {
    kind: seg.layout.kind,
    camSharePct: clamp(camSharePct, 15, 70),
    gapPx: clamp(gapPx, 0, 96),
    cornerRadius: clamp(cornerRadius, 0, 4000),
    shape,
    pipCorner,
    camOnTop,
  }
}

/** The crop for a pane that gets the shape `dst`, as far zoomed in and around the same spot as before. */
function sameView(
  was: Pick<Pane, 'crop' | 'dst'>,
  dst: Pane['dst'],
  src: SourceSize,
  area?: Crop,
): Crop {
  const before = coverCropForRect(src, was.dst, area)
  const seen = coverCropForRect(src, was.dst, was.crop)
  const full = coverCropForRect(src, dst, area)
  const part = Math.min(seen.w / before.w, 1 / full.w, 1 / full.h)
  const w = Math.max(0.02, full.w * part)
  const h = Math.max(0.02, full.h * part)
  // A view inside the camera's own corner stays there; one moved out of it by hand may stay out.
  const e = 0.001
  const inside =
    area &&
    seen.x >= area.x - e &&
    seen.y >= area.y - e &&
    seen.x + seen.w <= area.x + area.w + e &&
    seen.y + seen.h <= area.y + area.h + e
  const box = inside ? area : { x: 0, y: 0, w: 1, h: 1 }
  return {
    x: clamp(seen.x + seen.w / 2 - w / 2, box.x, Math.max(box.x, box.x + box.w - w)),
    y: clamp(seen.y + seen.h / 2 - h / 2, box.y, Math.max(box.y, box.y + box.h - h)),
    w,
    h,
  }
}

export function setLayoutCameraShare(
  doc: ReelDoc,
  target: LayoutTarget,
  shareRatio: number,
  sizes: Readonly<Record<string, SourceSize>>,
): EditResult {
  const indices = targetIndices(doc, target)
  if (indices.length === 0) return err("That part isn't in this reel.")
  const ratio = clamp(shareRatio, 0.18, 0.65)
  const next = cloneDoc(doc)
  const cw = next.canvas.w
  const ch = next.canvas.h

  for (const idx of indices) {
    const seg = next.main[idx]!
    const camIdx = findCameraPaneIndexForSeg(seg)
    const mainIdx = findMainPaneIndexForSeg(seg)
    if (camIdx === -1) continue
    const camPane = seg.layout.panes[camIdx]!
    const mainPane = seg.layout.panes[mainIdx]
    const mainSize = resolveSize(next, sizes, seg.media)
    const camSize = seg.cam ? resolveSize(next, sizes, seg.cam.media, mainSize) : mainSize
    const area =
      camPane.from === 'cam'
        ? { x: 0, y: 0, w: 1, h: 1 }
        : (seg.cam_area ?? { x: 0, y: 0, w: 1, h: 1 })

    if (seg.layout.kind === 'split' && mainPane && camIdx !== mainIdx) {
      const camWas = { ...camPane }
      const mainWas = { ...mainPane }
      const derived = deriveLayoutControls(seg, next.canvas)
      const gap = derived.gapPx
      const inset = Math.round(gap > 0 ? Math.min(camPane.dst.x, mainPane.dst.x) : 0)
      const w = Math.max(2, cw - inset * 2)
      const availH = Math.max(4, ch - inset * 2 - gap)
      const camH = Math.max(2, Math.min(availH - 2, Math.round(availH * ratio)))
      const mainH = Math.max(2, availH - camH)
      if (derived.camOnTop) {
        camPane.dst = { x: inset, y: inset, w, h: camH }
        mainPane.dst = { x: inset, y: inset + camH + gap, w, h: mainH }
      } else {
        mainPane.dst = { x: inset, y: inset, w, h: mainH }
        camPane.dst = { x: inset, y: inset + mainH + gap, w, h: camH }
      }
      camPane.crop = sameView(camWas, camPane.dst, camSize, area)
      mainPane.crop = sameView(mainWas, mainPane.dst, mainSize)
    } else if (seg.layout.kind === 'pip') {
      const derived = deriveLayoutControls(seg, next.canvas)
      const isSquare = derived.shape === 'circle' || Math.abs(camPane.dst.w - camPane.dst.h) <= 2
      const tall = isSquare ? 1 : 1.15
      const margin = derived.gapPx > 0 ? derived.gapPx : Math.round(Math.min(cw, ch) * 0.04)
      // On a wide canvas the height runs out before the width does.
      const pipW = Math.max(
        2,
        Math.round(Math.min(cw * clamp(ratio, 0.18, 0.52), (ch - margin * 2) / tall)),
      )
      const pipH = Math.max(2, Math.round(pipW * tall))
      const x = derived.pipCorner.endsWith('l') ? margin : cw - pipW - margin
      const y = derived.pipCorner.startsWith('t') ? margin : ch - pipH - margin
      const camWas = { ...camPane }
      camPane.dst = { x, y, w: pipW, h: pipH }
      if (derived.shape === 'circle') camPane.radius = Math.min(4000, Math.round(pipW / 2))
      camPane.crop = sameView(camWas, camPane.dst, camSize, area)
    }
  }
  return validateResult(next)
}

/** `dst` in a corner of the canvas. A picture too big for the margin stays on the canvas. */
function inCorner(
  dst: Pane['dst'],
  corner: PipCorner,
  margin: number,
  canvas: { w: number; h: number },
): Pane['dst'] {
  const right = Math.max(0, canvas.w - dst.w - margin)
  const bottom = Math.max(0, canvas.h - dst.h - margin)
  return {
    ...dst,
    x: corner.endsWith('l') ? Math.min(margin, Math.max(0, canvas.w - dst.w)) : right,
    y: corner.startsWith('t') ? Math.min(margin, Math.max(0, canvas.h - dst.h)) : bottom,
  }
}

export function setLayoutGap(doc: ReelDoc, target: LayoutTarget, gapPx: number): EditResult {
  const indices = targetIndices(doc, target)
  if (indices.length === 0) return err("That part isn't in this reel.")
  const gap = Math.round(clamp(gapPx, 0, 80))
  const next = cloneDoc(doc)
  const cw = next.canvas.w
  const ch = next.canvas.h

  for (const idx of indices) {
    const seg = next.main[idx]!
    const camIdx = findCameraPaneIndexForSeg(seg)
    const mainIdx = findMainPaneIndexForSeg(seg)
    const camPane = camIdx >= 0 ? seg.layout.panes[camIdx] : undefined
    const mainPane = seg.layout.panes[mainIdx]

    if (seg.layout.kind === 'split' && camPane && mainPane && camIdx !== mainIdx) {
      const derived = deriveLayoutControls(seg, next.canvas)
      const ratio = camPane.dst.h / Math.max(2, camPane.dst.h + mainPane.dst.h)
      const inset = gap > 0 ? Math.min(24, Math.round(gap * 0.5)) : 0
      const w = Math.max(2, cw - inset * 2)
      const availH = Math.max(4, ch - inset * 2 - gap)
      const camH = Math.max(2, Math.min(availH - 2, Math.round(availH * ratio)))
      const mainH = Math.max(2, availH - camH)
      if (derived.camOnTop) {
        camPane.dst = { x: inset, y: inset, w, h: camH }
        mainPane.dst = { x: inset, y: inset + camH + gap, w, h: mainH }
      } else {
        mainPane.dst = { x: inset, y: inset, w, h: mainH }
        camPane.dst = { x: inset, y: inset + mainH + gap, w, h: camH }
      }
    } else if (seg.layout.kind === 'pip' && camPane) {
      const derived = deriveLayoutControls(seg, next.canvas)
      const margin = Math.max(8, gap)
      camPane.dst = inCorner(camPane.dst, derived.pipCorner, margin, next.canvas)
    } else if (mainPane) {
      const inset = gap
      const availW = Math.max(2, cw - inset * 2)
      const availH = Math.max(2, ch - inset * 2)
      const { dst } = mainPane
      // A picture as tall as the canvas allows stays so; any other keeps its shape.
      const near = (a: number, b: number) => Math.abs(a - b) <= 1
      const fills = near(dst.y, dst.x) && near(dst.w, cw - dst.x * 2) && near(dst.h, ch - dst.x * 2)
      const h = fills
        ? availH
        : Math.min(availH, Math.max(2, Math.round((availW * dst.h) / Math.max(1, dst.w))))
      const y = Math.round((ch - h) / 2)
      mainPane.dst = { x: inset, y, w: availW, h }
    }
  }
  return validateResult(next)
}

export function setLayoutCorners(
  doc: ReelDoc,
  target: LayoutTarget,
  radiusPx: number,
  shape?: CamShape,
): EditResult {
  const indices = targetIndices(doc, target)
  if (indices.length === 0) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  const cw = next.canvas.w
  const ch = next.canvas.h

  for (const idx of indices) {
    const seg = next.main[idx]!
    const camIdx = findCameraPaneIndexForSeg(seg)
    const targetIdx = camIdx >= 0 ? camIdx : 0
    const pane = seg.layout.panes[targetIdx]
    if (!pane) continue

    if (shape === 'square') {
      pane.radius = 0
    } else if (shape === 'circle') {
      if (seg.layout.kind === 'pip') {
        const side = Math.max(40, Math.min(pane.dst.w, pane.dst.h))
        const margin = Math.min(
          Math.max(
            12,
            Math.min(
              pane.dst.x,
              pane.dst.y,
              cw - pane.dst.x - pane.dst.w,
              ch - pane.dst.y - pane.dst.h,
            ),
          ),
          Math.round(cw * 0.08),
        )
        const isLeft = pane.dst.x + pane.dst.w / 2 < cw / 2
        const isTop = pane.dst.y + pane.dst.h / 2 < ch / 2
        pane.dst = {
          x: isLeft ? margin : cw - side - margin,
          y: isTop ? margin : ch - side - margin,
          w: side,
          h: side,
        }
        pane.radius = Math.min(4000, Math.round(side / 2))
      } else {
        pane.radius = Math.min(4000, Math.round(Math.min(pane.dst.w, pane.dst.h) / 2))
      }
    } else {
      pane.radius = Math.round(clamp(radiusPx, 0, 4000))
    }
  }
  return validateResult(next)
}

export function setLayoutPipCorner(
  doc: ReelDoc,
  target: LayoutTarget,
  corner: PipCorner,
  marginPx?: number,
): EditResult {
  const indices = targetIndices(doc, target)
  if (indices.length === 0) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  const cw = next.canvas.w

  for (const idx of indices) {
    const seg = next.main[idx]!
    if (seg.layout.kind !== 'pip') continue
    const camIdx = findCameraPaneIndexForSeg(seg)
    if (camIdx === -1) continue
    const camPane = seg.layout.panes[camIdx]!
    const derived = deriveLayoutControls(seg, next.canvas)
    const margin = Math.max(8, Math.round(marginPx ?? (derived.gapPx || cw * 0.04)))
    camPane.dst = inCorner(camPane.dst, corner, margin, next.canvas)
  }
  return validateResult(next)
}

export function swapLayoutSplitOrder(doc: ReelDoc, target: LayoutTarget): EditResult {
  const indices = targetIndices(doc, target)
  if (indices.length === 0) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  const ch = next.canvas.h

  for (const idx of indices) {
    const seg = next.main[idx]!
    if (seg.layout.kind !== 'split' || seg.layout.panes.length < 2) continue
    const camIdx = findCameraPaneIndexForSeg(seg)
    const mainIdx = findMainPaneIndexForSeg(seg)
    if (camIdx === -1 || camIdx === mainIdx) continue
    const camPane = seg.layout.panes[camIdx]!
    const mainPane = seg.layout.panes[mainIdx]!
    const gap = Math.max(
      0,
      camPane.dst.y <= mainPane.dst.y
        ? mainPane.dst.y - (camPane.dst.y + camPane.dst.h)
        : camPane.dst.y - (mainPane.dst.y + mainPane.dst.h),
    )
    const topInset = Math.min(camPane.dst.y, mainPane.dst.y)
    const camWasTop = camPane.dst.y <= mainPane.dst.y
    const camH = camPane.dst.h
    const mainH = mainPane.dst.h
    if (camWasTop) {
      mainPane.dst = { ...mainPane.dst, y: topInset, h: mainH }
      camPane.dst = {
        ...camPane.dst,
        y: Math.min(ch - camH, topInset + mainH + gap),
        h: camH,
      }
    } else {
      camPane.dst = { ...camPane.dst, y: topInset, h: camH }
      mainPane.dst = {
        ...mainPane.dst,
        y: Math.min(ch - mainH, topInset + camH + gap),
        h: mainH,
      }
    }
  }
  return validateResult(next)
}

export function applyLayoutToAllSegments(
  doc: ReelDoc,
  sourceSegmentId: string,
  sizes: Readonly<Record<string, SourceSize>> = {},
): EditResult {
  const src = doc.main.find((s) => s.id === sourceSegmentId)
  if (!src) return err("That part isn't in this reel.")
  const next = cloneDoc(doc)
  // The pane that shows the camera, whether it has a file of its own or sits inside the main picture.
  const camIdx = findCameraPaneIndexForSeg(src)
  for (const seg of next.main) {
    if (seg.id === src.id) continue
    seg.layout = structuredClone(src.layout)
    seg.layout.panes.forEach((pane, i) => {
      if (i !== camIdx && pane.from !== 'cam') {
        const a = resolveSize(next, sizes, src.media)
        const b = resolveSize(next, sizes, seg.media)
        // The same crop of a picture with another shape would show a different, zoomed-in part.
        if (Math.abs(a.w / a.h - b.w / b.h) > 0.01)
          pane.crop = defaultPaneCrop(next, seg, pane, false, sizes)
        return
      }
      const sameCamera =
        seg.media === src.media &&
        seg.cam?.media === src.cam?.media &&
        JSON.stringify(seg.cam_area ?? null) === JSON.stringify(src.cam_area ?? null)
      if (sameCamera) return
      pane.from = seg.cam ? 'cam' : 'main'
      pane.crop = defaultPaneCrop(next, seg, pane, true, sizes)
    })
  }
  return validateResult(next)
}

/** The whole picture for a main pane; the camera's own corner for a camera inside the main picture. */
export function defaultPaneCrop(
  doc: ReelDoc,
  seg: Segment,
  pane: Pick<Pane, 'from' | 'dst'>,
  isCamera: boolean,
  sizes: Readonly<Record<string, SourceSize>> = {},
): Crop {
  const size = paneSourceSize(doc, seg, pane, sizes)
  const area = isCamera && !seg.cam && seg.cam_area ? seg.cam_area : undefined
  return coverCropForRect(size, pane.dst, area)
}

export function paneSourceSize(
  doc: ReelDoc,
  seg: Segment,
  pane: Pick<Pane, 'from'>,
  sizes: Readonly<Record<string, SourceSize>> = {},
): SourceSize {
  const main = resolveSize(doc, sizes, seg.media)
  return pane.from === 'cam' && seg.cam ? resolveSize(doc, sizes, seg.cam.media, main) : main
}

/** How far a pane is zoomed in: 100 shows as much of the source as its shape allows. */
export function paneZoomPercent(pane: Pick<Pane, 'crop' | 'dst'>, src: SourceSize): number {
  const full = coverCropForRect(src, pane.dst)
  const seen = coverCropForRect(src, pane.dst, pane.crop)
  return Math.round((full.w / Math.max(0.001, seen.w)) * 100)
}

/** The crop for `percent` zoom around what the pane shows now. */
export function paneCropForZoom(
  pane: Pick<Pane, 'crop' | 'dst'>,
  src: SourceSize,
  percent: number,
): Crop {
  const full = coverCropForRect(src, pane.dst)
  const factor = Math.max(1, percent / 100)
  const w = Math.max(0.02, full.w / factor)
  const h = Math.max(0.02, full.h / factor)
  const cx = pane.crop.x + pane.crop.w / 2
  const cy = pane.crop.y + pane.crop.h / 2
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h }
}

/* -------------------------------------------------------------------------- */
/* Stream sound and locked tracks                                             */
/* -------------------------------------------------------------------------- */

/** The part a separated stream sound belongs to: the one that uses most of the same recording, then the closest in time. */
export function findSourceSegment(
  doc: ReelDoc,
  item: Pick<AudioItem, 'media' | 'at' | 'in' | 'dur' | 'speed'>,
): Segment | null {
  const { starts } = layoutMain(doc.main)
  const itemEnd = item.in + item.dur * (item.speed ?? 1)
  const ranked = doc.main
    .map((seg, i) => ({
      seg,
      shared: Math.max(0, Math.min(itemEnd, seg.out) - Math.max(item.in, seg.in)),
      off: Math.abs(item.at - starts[i]! - (item.in - seg.in) / seg.speed),
    }))
    .filter((c) => c.seg.media === item.media)
    .sort((a, b) => b.shared - a.shared || a.off - b.off)
  return ranked[0]?.seg ?? null
}

/** Where an item sits and how long it is. A cut in the video may change these on a locked track. */
const TIMING = new Set([
  'at',
  'dur',
  'in',
  'loop_offset',
  'fade_in',
  'fade_out',
  'keys',
  'enter_dur',
  'exit_dur',
])

/** True when going from `prev` to `next` changes something on a locked track. */
export function touchesLockedTrack(prev: ReelDoc, next: ReelDoc): boolean {
  if (!prev.tracks?.some((t) => t.locked)) return false
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const videoChanged = !same(prev.main, next.main)
  if (videoChanged && isTrackLocked(prev, 'video')) return true
  if (isTrackLocked(prev, 'captions') && !prev.captions && next.captions) return true
  if (isTrackLocked(prev, 'captions') && prev.captions) {
    if (!videoChanged && !same(prev.captions, next.captions)) return true
    const look = (c: ReelDoc['captions']) => c && { ...c, words: [] }
    if (!same(look(prev.captions), look(next.captions))) return true
  }
  const bare = (item: object) =>
    videoChanged ? Object.fromEntries(Object.entries(item).filter(([k]) => !TIMING.has(k))) : item
  const changed = <T extends { id: string }>(
    before: readonly T[],
    after: readonly T[],
    trackOf: (item: T) => TrackId,
  ) =>
    before.some((item) => {
      if (!isTrackLocked(prev, trackOf(item))) return false
      const now = after.find((x) => x.id === item.id)
      return now ? !same(bare(item), bare(now)) : !videoChanged
    }) ||
    // Something new, or moved here from another track.
    (!videoChanged &&
      after.some(
        (item) =>
          isTrackLocked(prev, trackOf(item)) &&
          !before.some((x) => x.id === item.id && trackOf(x) === trackOf(item)),
      ))
  return (
    changed(prev.overlays, next.overlays, (o) => `overlay:${o.lane}`) ||
    changed(prev.texts, next.texts, (t) => `text:${t.lane}`) ||
    changed(prev.audio, next.audio, (a) => (a.voice ? 'sound' : `audio:${a.lane}`))
  )
}

/* -------------------------------------------------------------------------- */
/* Captions: key words, split line, merge lines                               */
/* -------------------------------------------------------------------------- */

export function toggleCaptionWordKey(doc: ReelDoc, wordIndex: number): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (isTrackLocked(doc, 'captions')) return err('The captions track is locked.')
  if (wordIndex < 0 || wordIndex >= doc.captions.words.length) {
    return err("That word isn't in the captions.")
  }
  const next = cloneDoc(doc)
  const w = next.captions!.words[wordIndex]!
  if (w.key) delete w.key
  else w.key = true
  return validateResult(next)
}

/** Starts a new caption line at `wordIndex`. No word changes its time, and the lines after it stay as they are. */
export function splitCaptionLineBeforeWord(doc: ReelDoc, wordIndex: number): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (isTrackLocked(doc, 'captions')) return err('The captions track is locked.')
  const line = groupCaptionLines(doc.captions.words, doc.captions.max_words).find(
    (l) => wordIndex > l.startIndex && wordIndex < l.startIndex + l.words.length,
  )
  if (!line) return err('Pick a word inside a line to split before it.')
  const next = cloneDoc(doc)
  const words = next.captions!.words
  words[wordIndex]!.line = 'new'
  const after = words[line.startIndex + line.words.length]
  if (after) after.line = 'new'
  return validateResult(next)
}

/** Joins caption line `lineIndex` with the one after it. No word changes its time. */
export function mergeCaptionLines(doc: ReelDoc, lineIndex: number): EditResult {
  if (!doc.captions) return err('This reel has no captions yet.')
  if (isTrackLocked(doc, 'captions')) return err('The captions track is locked.')
  const lines = groupCaptionLines(doc.captions.words, doc.captions.max_words)
  const a = lines[lineIndex]
  const b = lines[lineIndex + 1]
  if (!a || !b) return err('Pick a line that has another line after it.')
  if (a.words.length + b.words.length > 8) {
    return err('Those two lines together have more than 8 words.')
  }
  const next = cloneDoc(doc)
  const words = next.captions!.words
  // Its own mark, so the joined line stays where it is when its first words are deleted.
  if (a.startIndex > 0) words[a.startIndex]!.line = 'new'
  const end = b.startIndex + b.words.length
  for (let i = b.startIndex; i < end; i++) words[i]!.line = 'same'
  const after = words[end]
  if (after) after.line = 'new'
  return validateResult(next)
}

/* -------------------------------------------------------------------------- */
/* Asset grouping tags (always single priority group tag, else top tags)      */
/* -------------------------------------------------------------------------- */

/** The groups of these assets, biggest first. The first tag of every pack asset names its group. */
export function deriveAssetFilterTags(assets: readonly PackAsset[], limit = 14): string[] {
  const counts = new Map<string, number>()
  for (const a of assets) {
    const group = a.tags[0]?.trim().toLowerCase()
    if (group) counts.set(group, (counts.get(group) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag]) => tag)
}
