// What one frame is made of, worked out from the document and the time. Both renderers draw this.

import type { ReelDoc, Rect, Segment, TrackId, TransitionKind } from '@ferrocast/api'
import { visibleItemsAt, type VisibleItems } from '../core/time'
import { paneSource, spriteRect, zoomRect } from './geometry'

/** A picture that is ready to draw. */
export interface Picture {
  /** Stays the same while it is the same element, so its texture can be kept. */
  key: string
  el: TexImageSource
  w: number
  h: number
  /** It changes under us (a video), so it is uploaded for every frame. */
  live: boolean
}

export interface Lut {
  key: string
  data: Float32Array
}

export interface PaneDraw {
  picture: Picture
  src: Rect
  dst: Rect
  radius: number
}
export interface LayerDraw {
  back: { color: string } | { blur: Picture; src: Rect } | null
  panes: PaneDraw[]
  lut: Lut | null
  zoom: Rect
}
export interface OverlayDraw {
  picture: Picture
  /** Fractions of the picture (a sprite's frame). */
  uv: Rect
  x: number
  y: number
  w: number
  h: number
  rotation: number
  alpha: number
}
export interface Frame {
  w: number
  h: number
  layers: LayerDraw[]
  /** ffmpeg's progress: 1 is all of the first layer, 0 all of the second. */
  transition: { kind: TransitionKind; p: number } | null
  overlays: OverlayDraw[]
}

export interface Pictures {
  /** `null` while it has nothing to show (loading, failed, or the camera wasn't rolling). */
  segment(segment: Segment, from: 'main' | 'cam'): Picture | null
  overlay(media: string): Picture | null
  lut(segment: Segment): Lut | null
}

export function buildFrame(doc: ReelDoc, visible: VisibleItems, pictures: Pictures): Frame {
  const { w, h } = doc.canvas
  const full: Rect = { x: 0, y: 0, w, h }
  const hidden = new Set((doc.tracks ?? []).filter((t) => t.hidden).map((t) => t.id))
  const videoHidden = hidden.has('video')
  const layers = visible.main.map((active): LayerDraw => {
    const { segment, zoom } = active
    const main = videoHidden ? null : pictures.segment(segment, 'main')
    const { back, panes } = segment.layout
    return {
      back:
        back.kind === 'color'
          ? { color: back.color }
          : videoHidden
            ? { color: '#0c1218' }
            : main
              ? { blur: main, src: paneSource({ x: 0, y: 0, w: 1, h: 1 }, full, main.w, main.h) }
              : null,
      panes: videoHidden
        ? []
        : panes.flatMap((pane) => {
            // A camera that is only a part of the main picture (D21).
            const area = pane.from === 'cam' && !segment.cam ? segment.cam_area : null
            const picture = pane.from === 'main' || area ? main : pictures.segment(segment, 'cam')
            if (!picture) return []
            const c = pane.crop
            const crop = area
              ? {
                  x: area.x + c.x * area.w,
                  y: area.y + c.y * area.h,
                  w: c.w * area.w,
                  h: c.h * area.h,
                }
              : c
            const src = paneSource(crop, pane.dst, picture.w, picture.h)
            return [{ picture, src, dst: pane.dst, radius: pane.radius }]
          }),
      lut: videoHidden ? null : pictures.lut(segment),
      zoom: zoomRect(zoom.scale, zoom.cx, zoom.cy, w, h),
    }
  })
  const tr = layers.length === 2 ? visible.main[1]!.transition : null
  const overlays = [...visible.overlays]
    .sort((a, b) => a.item.lane - b.item.lane)
    .flatMap(({ item, place, opacity, spriteFrame }): OverlayDraw[] => {
      if (hidden.has(`overlay:${item.lane}` as TrackId)) return []
      const picture = pictures.overlay(item.media)
      if (!picture || opacity <= 0) return []
      return [
        {
          picture,
          uv:
            item.sprite && spriteFrame !== null
              ? spriteRect(spriteFrame, item.sprite.frames, item.sprite.cols)
              : { x: 0, y: 0, w: 1, h: 1 },
          x: place.x,
          y: place.y,
          w: item.w * place.scale,
          h: item.h * place.scale,
          rotation: place.rotation,
          alpha: opacity / 100,
        },
      ]
    })
  return {
    w,
    h,
    // Two layers without a transition shouldn't happen; the later one wins.
    layers: tr ? layers : layers.slice(-1),
    transition: tr ? { kind: tr.kind, p: 1 - tr.progress } : null,
    overlays,
  }
}

export const frameAt = (doc: ReelDoc, t: number, pictures: Pictures): Frame =>
  buildFrame(doc, visibleItemsAt(doc, t), pictures)
