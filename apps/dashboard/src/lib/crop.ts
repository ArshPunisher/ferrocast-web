export const AVATAR_MAX_PX = 1024
export const BANNER_MAX_WIDTH = 2400
export const BANNER_MAX_HEIGHT = 800
export const AVATAR_ASPECT = 1
export const BANNER_ASPECT = 3
export const MIN_CROP_PX = 64

const FLOAT_EPS = 1e-6

export type CropKind = 'avatar' | 'banner'
export type Corner = 'nw' | 'ne' | 'sw' | 'se'

export interface Size {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface SourceRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 }

function cleanZero(v: number): number {
  return v === 0 ? 0 : v
}

function clamp(v: number, lo: number, hi: number): number {
  const safeHi = hi < lo ? lo : hi
  const out = !Number.isFinite(v) ? (lo <= 0 && safeHi >= 0 ? 0 : lo) : Math.min(safeHi, Math.max(lo, v))
  return cleanZero(out)
}

function validSize(s: Size): boolean {
  return Number.isFinite(s.width) && Number.isFinite(s.height) && s.width > 0 && s.height > 0
}

function validRect(r: Rect): boolean {
  return (
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    Number.isFinite(r.width) &&
    Number.isFinite(r.height) &&
    r.width > 0 &&
    r.height > 0
  )
}

function validAspect(aspect: number): boolean {
  return Number.isFinite(aspect) && aspect > 0
}

/** Locked width/height ratio for each tip image kind. */
export function cropAspect(kind: CropKind): number {
  return kind === 'avatar' ? AVATAR_ASPECT : BANNER_ASPECT
}

/** Centred `object-fit: contain` rectangle of `img` inside `stage`. */
export function fitImageRect(img: Size, stage: Size): Rect {
  if (!validSize(img) || !validSize(stage)) return { ...ZERO_RECT }
  const scale = Math.min(stage.width / img.width, stage.height / img.height)
  const width = cleanZero(img.width * scale)
  const height = cleanZero(img.height * scale)
  const x = cleanZero((stage.width - width) / 2)
  const y = cleanZero((stage.height - height) / 2)
  return { x, y, width, height }
}

/** Min and max box dimensions (locked ratio) inside `bounds`, honouring the picture's own limit. */
export function boxSizeBounds(
  bounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): { minW: number; minH: number; maxW: number; maxH: number } {
  if (!validRect(bounds) || !validAspect(aspect)) {
    return { minW: 0, minH: 0, maxW: 0, maxH: 0 }
  }
  const maxW = cleanZero(Math.min(bounds.width, bounds.height * aspect))
  const maxH = cleanZero(maxW / aspect)
  const floor = Number.isFinite(minSize) && minSize > 0 ? minSize : MIN_CROP_PX
  const desiredMinW = aspect >= 1 ? floor * aspect : floor
  const minW = cleanZero(Math.min(maxW, desiredMinW))
  const minH = cleanZero(minW / aspect)
  return { minW, minH, maxW, maxH }
}

/** Largest centred crop box of ratio `aspect` that fits inside `bounds`. */
export function initialCropBox(bounds: Rect, aspect: number): Rect {
  if (!validRect(bounds) || !validAspect(aspect)) return { ...ZERO_RECT }
  const { maxW, maxH } = boxSizeBounds(bounds, aspect)
  return {
    x: cleanZero(bounds.x + (bounds.width - maxW) / 2),
    y: cleanZero(bounds.y + (bounds.height - maxH) / 2),
    width: maxW,
    height: maxH,
  }
}

/** Clamps `box` to locked `aspect`, size bounds, and inside `bounds`. */
export function clampCropBox(
  box: Rect,
  bounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): Rect {
  if (!validRect(bounds) || !validAspect(aspect)) return { ...ZERO_RECT }
  if (
    !Number.isFinite(box.x) ||
    !Number.isFinite(box.y) ||
    !Number.isFinite(box.width) ||
    !Number.isFinite(box.height)
  ) {
    return initialCropBox(bounds, aspect)
  }
  const { minW, maxW } = boxSizeBounds(bounds, aspect, minSize)
  const rawW = box.width > 0 ? box.width : box.height > 0 ? box.height * aspect : maxW
  const width = clamp(rawW, minW, maxW)
  const height = cleanZero(width / aspect)
  const x = clamp(box.x, bounds.x, bounds.x + bounds.width - width)
  const y = clamp(box.y, bounds.y, bounds.y + bounds.height - height)
  return { x, y, width, height }
}

/** Translates `box` by `delta` while keeping its size fixed and staying inside `bounds`. */
export function moveCropBox(
  box: Rect,
  delta: Point,
  bounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): Rect {
  const base = clampCropBox(box, bounds, aspect, minSize)
  if (!validRect(base)) return base
  const dx = Number.isFinite(delta.x) ? delta.x : 0
  const dy = Number.isFinite(delta.y) ? delta.y : 0
  return {
    x: clamp(base.x + dx, bounds.x, bounds.x + bounds.width - base.width),
    y: clamp(base.y + dy, bounds.y, bounds.y + bounds.height - base.height),
    width: base.width,
    height: base.height,
  }
}

/** Returns the stage-space coordinates of one corner of `box`. */
export function cornerPoint(box: Rect, corner: Corner): Point {
  const isWest = corner === 'nw' || corner === 'sw'
  const isNorth = corner === 'nw' || corner === 'ne'
  return {
    x: cleanZero(isWest ? box.x : box.x + box.width),
    y: cleanZero(isNorth ? box.y : box.y + box.height),
  }
}

/** Resizes `startBox` by dragging `corner` toward `pointer`, keeping the opposite corner fixed. */
export function resizeCropBoxFromCorner(
  startBox: Rect,
  corner: Corner,
  pointer: Point,
  bounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): Rect {
  const base = clampCropBox(startBox, bounds, aspect, minSize)
  if (!validRect(base) || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) {
    return base
  }
  const isWest = corner === 'nw' || corner === 'sw'
  const isNorth = corner === 'nw' || corner === 'ne'
  const ax = isWest ? base.x + base.width : base.x
  const ay = isNorth ? base.y + base.height : base.y
  const dx = isWest ? ax - pointer.x : pointer.x - ax
  const dy = isNorth ? ay - pointer.y : pointer.y - ay
  const availW = isWest ? ax - bounds.x : bounds.x + bounds.width - ax
  const availH = isNorth ? ay - bounds.y : bounds.y + bounds.height - ay

  const { minW, maxW } = boxSizeBounds(bounds, aspect, minSize)
  const cornerMaxW = Math.max(minW, Math.min(maxW, availW, availH * aspect))
  const width = clamp((dx + dy * aspect) / 2, minW, cornerMaxW)
  const height = cleanZero(width / aspect)

  const x = isWest
    ? Math.max(bounds.x, ax - width)
    : Math.min(bounds.x + bounds.width - width, ax)
  const y = isNorth
    ? Math.max(bounds.y, ay - height)
    : Math.min(bounds.y + bounds.height - height, ay)
  return { x: cleanZero(x), y: cleanZero(y), width, height }
}

/** Scales `box` by `factor` around its centre, clamping size and shifting inward at image edges. */
export function scaleCropBoxAroundCenter(
  box: Rect,
  factor: number,
  bounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): Rect {
  const base = clampCropBox(box, bounds, aspect, minSize)
  if (!validRect(base) || !Number.isFinite(factor) || factor <= 0) return base
  const { minW, maxW } = boxSizeBounds(bounds, aspect, minSize)
  const width = clamp(base.width * factor, minW, maxW)
  const height = cleanZero(width / aspect)
  const cx = base.x + base.width / 2
  const cy = base.y + base.height / 2
  return {
    x: clamp(cx - width / 2, bounds.x, bounds.x + bounds.width - width),
    y: clamp(cy - height / 2, bounds.y, bounds.y + bounds.height - height),
    width,
    height,
  }
}

/** Re-projects `box` from `oldBounds` to `newBounds` so the cropped image region stays put on resize. */
export function rescaleCropBox(
  box: Rect,
  oldBounds: Rect,
  newBounds: Rect,
  aspect: number,
  minSize = MIN_CROP_PX,
): Rect {
  if (!validRect(oldBounds) || !validRect(newBounds) || !validAspect(aspect)) {
    return initialCropBox(newBounds, aspect)
  }
  const base = clampCropBox(box, oldBounds, aspect, minSize)
  const relX = (base.x - oldBounds.x) / oldBounds.width
  const relY = (base.y - oldBounds.y) / oldBounds.height
  const relW = base.width / oldBounds.width
  const width = relW * newBounds.width
  return clampCropBox(
    {
      x: newBounds.x + relX * newBounds.width,
      y: newBounds.y + relY * newBounds.height,
      width,
      height: width / aspect,
    },
    newBounds,
    aspect,
    minSize,
  )
}

/** Maps a stage-space crop `box` inside `bounds` back to source image pixel coordinates. */
export function boxToSourceRect(
  box: Rect,
  bounds: Rect,
  img: Size,
  aspect: number,
  minSize = MIN_CROP_PX,
): SourceRect {
  if (!validSize(img) || !validRect(bounds) || !validAspect(aspect)) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 }
  }
  const c = clampCropBox(box, bounds, aspect, minSize)
  const sw = Math.min(img.width, Math.max(0, (c.width / bounds.width) * img.width))
  const sh = Math.min(img.height, Math.max(0, (c.height / bounds.height) * img.height))
  const rawSx = ((c.x - bounds.x) / bounds.width) * img.width
  const rawSy = ((c.y - bounds.y) / bounds.height) * img.height
  return {
    sx: clamp(rawSx, 0, Math.max(0, img.width - sw)),
    sy: clamp(rawSy, 0, Math.max(0, img.height - sh)),
    sw: cleanZero(sw),
    sh: cleanZero(sh),
  }
}

/** Computes canvas export dimensions without ever upscaling beyond available source pixels. */
export function outputSize(kind: CropKind, rect: Pick<SourceRect, 'sw' | 'sh'>): Size {
  const sw = Math.max(0, rect.sw)
  const sh = Math.max(0, rect.sh)
  if (kind === 'avatar') {
    const side = Math.max(1, Math.min(AVATAR_MAX_PX, Math.floor(Math.min(sw, sh) + FLOAT_EPS)))
    return { width: side, height: side }
  }
  if (sw >= 3 && sh >= 1) {
    const h = Math.max(1, Math.min(BANNER_MAX_HEIGHT, Math.floor(Math.min(sw / 3, sh) + FLOAT_EPS)))
    return { width: h * 3, height: h }
  }
  return {
    width: Math.max(1, Math.min(BANNER_MAX_WIDTH, Math.floor(sw + FLOAT_EPS))),
    height: Math.max(1, Math.min(BANNER_MAX_HEIGHT, Math.floor(sh + FLOAT_EPS))),
  }
}
