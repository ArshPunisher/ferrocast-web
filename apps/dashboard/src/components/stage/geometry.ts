export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Bounds {
  width: number
  height: number
}

export interface FittedCanvas {
  width: number
  height: number
  scale: number
}

export type ZoomMode = 'fit' | number

export const ZOOM_PRESETS = ['fit', 0.5, 1, 2] as const
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3] as const
export const MIN_ZOOM = 0.25
export const MAX_ZOOM = 3

const DEFAULT_FIT_PADDING = 16
const DEFAULT_SNAP_THRESHOLD = 8
const GUIDE_EPSILON = 0.51
const STEP_EPSILON = 0.015

export const MIN_LAYER_WIDTH = 40
export const MIN_LAYER_HEIGHT = 32

/** Clamp an explicit numeric zoom factor into safe editor bounds. */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/**
 * Compute the largest integer pixel dimensions that fit a canvas of natural size
 * inside an available board viewport while preserving its aspect ratio.
 */
export function fitCanvasSize(
  availWidth: number,
  availHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  padding: number = DEFAULT_FIT_PADDING,
): FittedCanvas {
  if (
    !Number.isFinite(availWidth) ||
    !Number.isFinite(availHeight) ||
    !Number.isFinite(canvasWidth) ||
    !Number.isFinite(canvasHeight) ||
    availWidth <= 0 ||
    availHeight <= 0 ||
    canvasWidth <= 0 ||
    canvasHeight <= 0
  ) {
    return { width: 0, height: 0, scale: 0 }
  }

  const pad = Math.max(0, padding)
  const usableW = Math.max(availWidth * 0.25, availWidth - pad * 2)
  const usableH = Math.max(availHeight * 0.25, availHeight - pad * 2)
  const scale = Math.min(usableW / canvasWidth, usableH / canvasHeight)

  return {
    width: Math.max(1, Math.round(canvasWidth * scale)),
    height: Math.max(1, Math.round(canvasHeight * scale)),
    scale,
  }
}

export interface CanvasMetrics {
  displayWidth: number
  displayHeight: number
  scale: number
  fitScale: number
  percent: number
}

/**
 * Resolve displayed canvas dimensions and effective scale from available board space
 * and current zoom setting ('fit' or explicit scale factor like 0.5, 1, 2).
 */
export function resolveCanvasMetrics(
  availWidth: number,
  availHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  zoom: ZoomMode,
  padding: number = DEFAULT_FIT_PADDING,
): CanvasMetrics {
  const fitted = fitCanvasSize(availWidth, availHeight, canvasWidth, canvasHeight, padding)
  if (zoom === 'fit') {
    return {
      displayWidth: fitted.width,
      displayHeight: fitted.height,
      scale: fitted.scale,
      fitScale: fitted.scale,
      percent: Math.round(fitted.scale * 100),
    }
  }

  const s = clampZoom(zoom)
  if (canvasWidth <= 0 || canvasHeight <= 0) {
    return {
      displayWidth: 0,
      displayHeight: 0,
      scale: s,
      fitScale: fitted.scale,
      percent: Math.round(s * 100),
    }
  }

  return {
    displayWidth: Math.max(1, Math.round(canvasWidth * s)),
    displayHeight: Math.max(1, Math.round(canvasHeight * s)),
    scale: s,
    fitScale: fitted.scale,
    percent: Math.round(s * 100),
  }
}

/**
 * Step zoom up or down along ZOOM_STEPS starting from the effective scale.
 * In 'fit' mode, effective scale comes from fitScale so zooming feels continuous, and stepping
 * past an extreme bound (e.g. zooming out from Fit when fitScale <= MIN_ZOOM) stays in 'fit'.
 */
export function stepZoom(current: ZoomMode, direction: 'in' | 'out', fitScale: number): ZoomMode {
  const base =
    current === 'fit'
      ? Number.isFinite(fitScale) && fitScale > 0
        ? fitScale
        : 1
      : clampZoom(current)

  if (direction === 'in') {
    for (const step of ZOOM_STEPS) {
      if (step > base + STEP_EPSILON) return step
    }
    if (Number.isFinite(fitScale) && fitScale > base + STEP_EPSILON) {
      return 'fit'
    }
    return current === 'fit' && base >= MAX_ZOOM - STEP_EPSILON ? 'fit' : MAX_ZOOM
  }

  for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
    const step = ZOOM_STEPS[i]
    if (step !== undefined && step < base - STEP_EPSILON) return step
  }
  if (Number.isFinite(fitScale) && fitScale > 0 && fitScale < base - STEP_EPSILON) {
    return 'fit'
  }
  return current === 'fit' ? 'fit' : MIN_ZOOM
}

/** True when stepping zoom in `direction` changes the active zoom mode or factor. */
export function canStepZoom(current: ZoomMode, direction: 'in' | 'out', fitScale: number): boolean {
  return stepZoom(current, direction, fitScale) !== current
}

export interface ZoomShortcutInput {
  key: string
  code?: string | undefined
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** Parse Ctrl/Cmd + (+/=/-/0) keyboard shortcuts for stage zoom. */
export function parseZoomShortcut(e: ZoomShortcutInput): 'in' | 'out' | 'fit' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null
  if (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
    return 'in'
  }
  if (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
    return 'out'
  }
  if (!e.shiftKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
    return 'fit'
  }
  return null
}

/** Compute an overlay-space snap threshold corresponding to ~screenPixels CSS pixels. */
export function snapThresholdForScale(scale: number, screenPixels = 8): number {
  if (!Number.isFinite(scale) || scale <= 0) return DEFAULT_SNAP_THRESHOLD
  return Math.max(4, Math.min(24, Math.round(screenPixels / Math.max(scale, 0.2))))
}

export interface SnapTarget {
  id?: string | undefined
  rect: Rect
  visible?: boolean | undefined
}

export interface SnapOptions {
  threshold?: number | undefined
  snapCanvasCenter?: boolean | undefined
  snapCanvasEdges?: boolean | undefined
}

export interface SnapResult {
  x: number
  y: number
  guidesX: number[]
  guidesY: number[]
}

function clampAxis(pos: number, size: number, limit: number): number {
  const maxPos = Math.max(0, limit - size)
  return Math.min(Math.max(Math.round(pos), 0), maxPos)
}

function snapSingleAxis(
  rawPos: number,
  size: number,
  limit: number,
  candidates: number[],
  threshold: number,
): { pos: number; guides: number[] } {
  const anchors = [0, size / 2, size]
  const clampedRaw = clampAxis(rawPos, size, limit)

  let bestPos = clampedRaw
  let bestDist = Infinity

  for (const candidate of candidates) {
    for (const offset of anchors) {
      const snapped = clampAxis(candidate - offset, size, limit)
      // Ensure clamping didn't push the snapped anchor off the candidate guide.
      const anchorAfterClamp = snapped + offset
      if (Math.abs(anchorAfterClamp - candidate) > GUIDE_EPSILON) continue
      const dist = Math.abs(rawPos - snapped)
      if (dist <= threshold && dist < bestDist - 0.001) {
        bestDist = dist
        bestPos = snapped
      }
    }
  }

  if (bestDist === Infinity) {
    return { pos: clampedRaw, guides: [] }
  }

  const matched = new Set<number>()
  for (const candidate of candidates) {
    for (const offset of anchors) {
      if (Math.abs(bestPos + offset - candidate) <= GUIDE_EPSILON) {
        matched.add(candidate)
      }
    }
  }

  return { pos: bestPos, guides: [...matched].sort((a, b) => a - b) }
}

/**
 * Snap a dragged layer rectangle to canvas center/edges and to other visible layers'
 * edges and center lines, returning clamped coordinates and active guide positions.
 */
export function snapDragRect(
  moving: Rect,
  bounds: Bounds,
  targets: readonly SnapTarget[],
  options: SnapOptions = {},
): SnapResult {
  const threshold = Math.max(0, options.threshold ?? DEFAULT_SNAP_THRESHOLD)
  const snapCenter = options.snapCanvasCenter ?? true
  const snapEdges = options.snapCanvasEdges ?? true

  const candidatesX: number[] = []
  const candidatesY: number[] = []

  if (snapEdges) {
    candidatesX.push(0, bounds.width)
    candidatesY.push(0, bounds.height)
  }
  if (snapCenter) {
    candidatesX.push(bounds.width / 2)
    candidatesY.push(bounds.height / 2)
  }

  for (const t of targets) {
    if (t.visible === false) continue
    const { x, y, w, h } = t.rect
    candidatesX.push(x, x + w / 2, x + w)
    candidatesY.push(y, y + h / 2, y + h)
  }

  const xRes = snapSingleAxis(moving.x, moving.w, bounds.width, candidatesX, threshold)
  const yRes = snapSingleAxis(moving.y, moving.h, bounds.height, candidatesY, threshold)

  return {
    x: xRes.pos,
    y: yRes.pos,
    guidesX: xRes.guides,
    guidesY: yRes.guides,
  }
}

/**
 * Nudge a layer rectangle by 1 px (or 10 px when Shift is held) along arrow keys,
 * clamped within overlay bounds. Returns null for non-arrow keys.
 */
export function nudgeLayerRect(
  rect: Rect,
  bounds: Bounds,
  key: string,
  shiftKey: boolean,
): Rect | null {
  const step = shiftKey ? 10 : 1
  let dx = 0
  let dy = 0
  if (key === 'ArrowLeft') dx = -step
  else if (key === 'ArrowRight') dx = step
  else if (key === 'ArrowUp') dy = -step
  else if (key === 'ArrowDown') dy = step
  else return null

  return {
    ...rect,
    x: clampAxis(rect.x + dx, rect.w, bounds.width),
    y: clampAxis(rect.y + dy, rect.h, bounds.height),
  }
}

/**
 * Resize a layer rectangle by 1 px (or 10 px with Shift) along arrow keys,
 * respecting minimum size and overlay bounds. Returns null for non-arrow keys.
 */
export function resizeLayerRect(
  rect: Rect,
  bounds: Bounds,
  key: string,
  shiftKey: boolean,
): Rect | null {
  const step = shiftKey ? 10 : 1
  let dw = 0
  let dh = 0
  if (key === 'ArrowLeft') dw = -step
  else if (key === 'ArrowRight') dw = step
  else if (key === 'ArrowUp') dh = -step
  else if (key === 'ArrowDown') dh = step
  else return null

  const maxW = Math.max(MIN_LAYER_WIDTH, bounds.width - rect.x)
  const maxH = Math.max(MIN_LAYER_HEIGHT, bounds.height - rect.y)
  return {
    ...rect,
    w: Math.min(Math.max(Math.round(rect.w + dw), MIN_LAYER_WIDTH), maxW),
    h: Math.min(Math.max(Math.round(rect.h + dh), MIN_LAYER_HEIGHT), maxH),
  }
}
