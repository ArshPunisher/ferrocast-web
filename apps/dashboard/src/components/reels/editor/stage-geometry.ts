import type { Captions, Crop, Rect, TextItem, TextStyle } from '@ferrocast/api'
import type { CaptionLine } from '../core/time'
import { drawnFonts } from '../player/fonts'
import { cssSize, isJoined, splitNormalizedLines } from '../player/textlayout'

export interface CanvasBounds {
  w: number
  h: number
}

export interface CanvasBox {
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  rotation: number
}

export interface SnapGuideResult {
  dx: number
  dy: number
  guidesX: number[]
  guidesY: number[]
}

const GUIDE_EPS = 0.6

let measureCtx: CanvasRenderingContext2D | null = null
function measureWidth(text: string, style: TextStyle): number {
  const { size } = style
  if (!text) return size * 0.3
  if (!measureCtx && typeof document !== 'undefined') {
    measureCtx = document.createElement('canvas').getContext('2d')
  }
  const spacing = isJoined(text) ? 0 : style.spacing * [...text].length
  if (!measureCtx) return text.length * size * 0.5 + spacing
  const font = drawnFonts.get(style.font)
  // `size` is the height of a line; the letters of most fonts are drawn a good deal smaller.
  measureCtx.font = font
    ? `${cssSize(size, font.metrics)}px ${font.family}`
    : `${size * 0.6}px sans-serif`
  return measureCtx.measureText(text).width + spacing
}

/** What is drawn around the letters. Like the export, it does not grow with the text's scale. */
const edgeOf = (style: TextStyle) => Math.max(style.plate?.pad ?? 0, style.outline) + 6

export function measureTextItemBox(item: TextItem): CanvasBox {
  const lines = splitNormalizedLines(item.style.upper ? item.text.toUpperCase() : item.text)
  const { x: px, y: py, scale, rotation } = item.place
  const edge = edgeOf(item.style)
  const textW = Math.max(...lines.map((l) => measureWidth(l, item.style))) * scale
  const textH = lines.length * item.style.size * scale
  const w = Math.max(48, Math.round(textW + edge * 2))
  const h = Math.max(40, Math.round(textH + edge * 2))
  let x = px - w / 2
  if (item.align === 'left') x = px - edge
  else if (item.align === 'right') x = px - w + edge
  const y = py - h / 2
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, rotation }
}

export function measureCaptionsBox(captions: Captions, line: CaptionLine | null): CanvasBox {
  const sample = line ? line.words.map((w) => w.text).join(' ') : 'Sample captions'
  const { style } = captions
  const edge = edgeOf(style)
  const text = style.upper ? sample.toUpperCase() : sample
  const w = Math.max(96, Math.round(measureWidth(text, style) + edge * 2))
  const h = Math.max(48, Math.round(style.size + edge * 2))
  const x = captions.x - w / 2
  const y = captions.y - h / 2
  return { x, y, w, h, cx: captions.x, cy: captions.y, rotation: 0 }
}

export function rectToBox(r: Rect): CanvasBox {
  return {
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    cx: r.x + r.w / 2,
    cy: r.y + r.h / 2,
    rotation: 0,
  }
}

/**
 * Snaps a moving axis-aligned bounding box (or center point) to canvas centre and edges,
 * plus any sibling boxes. Returns delta adjustments and active guide coordinates in canvas px.
 */
export function snapBoxMove(
  box: Pick<CanvasBox, 'x' | 'y' | 'w' | 'h'>,
  canvas: CanvasBounds,
  siblings: readonly Pick<CanvasBox, 'x' | 'y' | 'w' | 'h'>[],
  thresholdCanvasPx: number,
): SnapGuideResult {
  const candX = [0, canvas.w / 2, canvas.w]
  const candY = [0, canvas.h / 2, canvas.h]
  for (const s of siblings) {
    candX.push(s.x, s.x + s.w / 2, s.x + s.w)
    candY.push(s.y, s.y + s.h / 2, s.y + s.h)
  }

  const snapAxis = (pos: number, len: number, candidates: number[]) => {
    const anchors = [0, len / 2, len]
    let bestDelta = 0
    let bestDist = Infinity
    for (const c of candidates) {
      for (const a of anchors) {
        const d = c - (pos + a)
        const dist = Math.abs(d)
        if (dist <= thresholdCanvasPx && dist < bestDist - 0.001) {
          bestDist = dist
          bestDelta = d
        }
      }
    }
    if (bestDist === Infinity) return { delta: 0, guides: [] as number[] }
    const snappedPos = pos + bestDelta
    const guides = new Set<number>()
    for (const c of candidates) {
      for (const a of anchors) {
        if (Math.abs(snappedPos + a - c) <= GUIDE_EPS) guides.add(c)
      }
    }
    return { delta: bestDelta, guides: [...guides].sort((a, b) => a - b) }
  }

  const rx = snapAxis(box.x, box.w, candX)
  const ry = snapAxis(box.y, box.h, candY)
  return { dx: rx.delta, dy: ry.delta, guidesX: rx.guides, guidesY: ry.guides }
}

export function clientDeltaToCanvas(
  dxClient: number,
  dyClient: number,
  displayW: number,
  displayH: number,
  canvasW: number,
  canvasH: number,
): { dx: number; dy: number } {
  const sx = displayW > 0 ? canvasW / displayW : 1
  const sy = displayH > 0 ? canvasH / displayH : 1
  return { dx: dxClient * sx, dy: dyClient * sy }
}

export function clampPaneCropPan(startCrop: Crop, dCropX: number, dCropY: number): Crop {
  const x = Math.min(1 - startCrop.w, Math.max(0, startCrop.x + dCropX))
  const y = Math.min(1 - startCrop.h, Math.max(0, startCrop.y + dCropY))
  return { ...startCrop, x, y }
}

export function fitStageSize(
  availW: number,
  availH: number,
  canvasW: number,
  canvasH: number,
  pad = 24,
): { w: number; h: number; scale: number } {
  if (availW <= 0 || availH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { w: 0, h: 0, scale: 1 }
  }
  const usableW = Math.max(60, availW - pad * 2)
  const usableH = Math.max(60, availH - pad * 2)
  const scale = Math.min(usableW / canvasW, usableH / canvasH)
  return {
    w: Math.max(1, Math.round(canvasW * scale)),
    h: Math.max(1, Math.round(canvasH * scale)),
    scale,
  }
}
