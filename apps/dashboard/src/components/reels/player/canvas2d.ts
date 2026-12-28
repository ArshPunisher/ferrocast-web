// The plain fallback when there is no WebGL2: same frame, drawn with a 2D canvas. Colour looks
// are left out, and the circle and zoom transitions are close rather than exact.

import { quad } from './geometry'
import type { Renderer } from './gl'
import type { Frame, LayerDraw } from './scene'
import { cut, EXPORT_BG, smoothstep } from './xfade'

export function create2dRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  const scratch = new Map<string, HTMLCanvasElement>()
  const surface = (name: string, w: number, h: number) => {
    let c = scratch.get(name)
    if (!c) {
      c = document.createElement('canvas')
      scratch.set(name, c)
    }
    if (c.width !== w) c.width = w
    if (c.height !== h) c.height = h
    return c
  }

  const layer = (name: string, draw: LayerDraw, w: number, h: number) => {
    const work = surface(`${name}-work`, w, h)
    const g = work.getContext('2d')!
    g.fillStyle = draw.back && 'color' in draw.back ? draw.back.color : '#000000'
    g.fillRect(0, 0, w, h)
    if (draw.back && 'blur' in draw.back) {
      // Canvas filters are missing in Safari: shrinking far and growing again blurs enough.
      const { blur, src } = draw.back
      const small = surface('small', Math.ceil(w / 32), Math.ceil(h / 32))
      small
        .getContext('2d')!
        .drawImage(
          blur.el as CanvasImageSource,
          src.x,
          src.y,
          src.w,
          src.h,
          0,
          0,
          small.width,
          small.height,
        )
      g.imageSmoothingQuality = 'high'
      g.drawImage(small, 0, 0, w, h)
    }
    for (const { picture, src, dst, radius } of draw.panes) {
      g.save()
      if (radius > 0 && g.roundRect) {
        g.beginPath()
        g.roundRect(dst.x, dst.y, dst.w, dst.h, Math.min(radius, dst.w / 2, dst.h / 2))
        g.clip()
      }
      g.drawImage(
        picture.el as CanvasImageSource,
        src.x,
        src.y,
        src.w,
        src.h,
        dst.x,
        dst.y,
        dst.w,
        dst.h,
      )
      g.restore()
    }
    const out = surface(name, w, h)
    const z = draw.zoom
    out.getContext('2d')!.drawImage(work, z.x, z.y, z.w, z.h, 0, 0, w, h)
    return out
  }

  const transition = (
    kind: NonNullable<Frame['transition']>['kind'],
    p: number,
    a: HTMLCanvasElement,
    b: HTMLCanvasElement,
  ) => {
    const { width: w, height: h } = a
    /** Sums weighted pictures, which is what a mix of two is. */
    const sum = (parts: [HTMLCanvasElement | string, number][]) => {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (const [what, weight] of parts) {
        ctx.globalAlpha = Math.min(1, Math.max(0, weight))
        if (typeof what === 'string') {
          ctx.fillStyle = what
          ctx.fillRect(0, 0, w, h)
        } else ctx.drawImage(what, 0, 0)
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    const part = (s: HTMLCanvasElement, x: number, y: number, pw: number, ph: number) => {
      if (pw > 0 && ph > 0) ctx.drawImage(s, x, y, pw, ph, x, y, pw, ph)
    }
    switch (kind) {
      case 'fade':
        sum([
          [a, p],
          [b, 1 - p],
        ])
        break
      case 'fade_black':
      case 'fade_white': {
        const sa = smoothstep(0.8, 1, p)
        const sb = smoothstep(0.2, 1, p)
        const bg = (1 - sa) * p + sb * (1 - p)
        const parts: [HTMLCanvasElement | string, number][] = [
          [a, sa * p],
          [b, (1 - sb) * (1 - p)],
        ]
        if (kind === 'fade_white') parts.push(['#ffffff', (bg * EXPORT_BG[1]) / 255])
        sum(parts)
        if (kind === 'fade_black') {
          // ffmpeg's black is below zero: invert, add, invert again takes it off.
          const invert = () => {
            ctx.globalCompositeOperation = 'difference'
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(0, 0, w, h)
          }
          invert()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = (bg * -EXPORT_BG[0]) / 255
          ctx.fillRect(0, 0, w, h)
          ctx.globalAlpha = 1
          invert()
          ctx.globalCompositeOperation = 'source-over'
        }
        break
      }
      case 'slide_left':
      case 'slide_right': {
        const z = cut(w, kind === 'slide_left' ? -p : p)
        const side = kind === 'slide_left' ? 1 : -1
        ctx.drawImage(a, -z - side * w, 0)
        ctx.drawImage(b, -z, 0)
        break
      }
      case 'slide_up':
      case 'slide_down': {
        const z = cut(h, kind === 'slide_up' ? -p : p)
        const side = kind === 'slide_up' ? 1 : -1
        ctx.drawImage(a, 0, -z - side * h)
        ctx.drawImage(b, 0, -z)
        break
      }
      case 'wipe_left':
      case 'wipe_right': {
        const z = cut(w, kind === 'wipe_left' ? p : 1 - p) + 1
        const [left, right] = kind === 'wipe_left' ? [a, b] : [b, a]
        part(left, 0, 0, Math.min(z, w), h)
        part(right, z, 0, w - z, h)
        break
      }
      case 'wipe_up':
      case 'wipe_down': {
        const z = cut(h, kind === 'wipe_up' ? p : 1 - p) + 1
        const [top, bottom] = kind === 'wipe_up' ? [a, b] : [b, a]
        part(top, 0, 0, w, Math.min(z, h))
        part(bottom, 0, z, w, h - z)
        break
      }
      case 'circle_open':
      case 'circle_close': {
        const open = kind === 'circle_open'
        const [under, over] = open ? [a, b] : [b, a]
        const q = (open ? p : 1 - p) - 0.5
        const mask = surface('mask', w, h)
        const g = mask.getContext('2d')!
        g.globalCompositeOperation = 'source-over'
        g.clearRect(0, 0, w, h)
        g.drawImage(over, 0, 0)
        g.globalCompositeOperation = 'destination-in'
        const r = Math.hypot(w / 2, h / 2)
        const fade = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r)
        for (let i = 0; i <= 16; i++) {
          // What is left of `over` is 1 minus the weight ffmpeg gives `under`.
          const weight = 1 - smoothstep(0, 1, i / 16 + q * 3)
          fade.addColorStop(i / 16, `rgba(0,0,0,${weight.toFixed(4)})`)
        }
        g.fillStyle = fade
        g.fillRect(0, 0, w, h)
        ctx.drawImage(under, 0, 0)
        ctx.drawImage(mask, 0, 0)
        break
      }
      case 'zoom_in': {
        const zf = Math.max(0.001, smoothstep(0.5, 1, p))
        ctx.drawImage(b, 0, 0)
        ctx.globalAlpha = smoothstep(0, 0.5, p)
        ctx.drawImage(a, (w - w * zf) / 2, (h - h * zf) / 2, w * zf, h * zf, 0, 0, w, h)
        ctx.globalAlpha = 1
        break
      }
    }
  }

  return {
    kind: '2d',
    draw(frame) {
      const { w, h } = frame
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      const [first, second] = frame.layers
      if (first && second && frame.transition) {
        const a = layer('a', first, w, h)
        const b = layer('b', second, w, h)
        transition(frame.transition.kind, frame.transition.p, a, b)
      } else if (first) ctx.drawImage(layer('a', first, w, h), 0, 0)
      else {
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, w, h)
      }
      for (const o of frame.overlays) {
        const sw = o.picture.w * o.uv.w
        const sh = o.picture.h * o.uv.h
        const [tl] = quad(o.x, o.y, o.w, o.h, o.rotation)
        ctx.save()
        ctx.globalAlpha = o.alpha
        ctx.translate(tl![0], tl![1])
        ctx.rotate((o.rotation * Math.PI) / 180)
        ctx.drawImage(
          o.picture.el as CanvasImageSource,
          o.picture.w * o.uv.x,
          o.picture.h * o.uv.y,
          sw,
          sh,
          0,
          0,
          o.w,
          o.h,
        )
        ctx.restore()
      }
    },
    dispose() {
      for (const c of scratch.values()) c.width = c.height = 0
      scratch.clear()
    },
  }
}
