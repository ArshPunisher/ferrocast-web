// The plain fallback when there is no WebGL2: same frame, drawn with a 2D canvas. Colour looks
// are left out, and the circle and zoom transitions are close rather than exact.

import { quad } from './geometry'
import type { Renderer } from './gl'
import type { Frame, LayerDraw } from './scene'
import { cut, EXPORT_BG, frand, pixelizeStep, smoothstep } from './xfade'

const DIAG_GRID = 32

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

  let dissolveCache: { w: number; h: number; grid: Float32Array; img: ImageData } | null = null
  let diagImg: ImageData | null = null

  const transition = (
    kind: NonNullable<Frame['transition']>['kind'],
    p: number,
    a: HTMLCanvasElement,
    b: HTMLCanvasElement,
  ) => {
    const { width: w, height: h } = a
    const hw = Math.trunc(w / 2)
    const hh = Math.trunc(h / 2)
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
    /** Draws `base`, then `over` masked by `paintMask` (alpha 0 shows `base`, 1 shows `over`). */
    const drawMasked = (
      base: HTMLCanvasElement,
      over: HTMLCanvasElement,
      paintMask: (g: CanvasRenderingContext2D) => void,
    ) => {
      const mask = surface('mask', w, h)
      const g = mask.getContext('2d')!
      g.globalCompositeOperation = 'source-over'
      g.clearRect(0, 0, w, h)
      g.drawImage(over, 0, 0)
      g.globalCompositeOperation = 'destination-in'
      paintMask(g)
      g.globalCompositeOperation = 'source-over'
      ctx.drawImage(base, 0, 0)
      ctx.drawImage(mask, 0, 0)
    }
    const fillAlphaStops = (
      grad: CanvasGradient,
      stops: number,
      alphaAt: (t: number) => number,
    ) => {
      for (let i = 0; i <= stops; i++) {
        const t = i / stops
        const alpha = Math.min(1, Math.max(0, alphaAt(t)))
        grad.addColorStop(t, `rgba(0,0,0,${alpha.toFixed(4)})`)
      }
      return grad
    }
    const paintRect = (
      base: HTMLCanvasElement,
      over: HTMLCanvasElement,
      x: number,
      y: number,
      rw: number,
      rh: number,
    ) => {
      ctx.drawImage(base, 0, 0)
      const x0 = Math.max(0, x)
      const y0 = Math.max(0, y)
      const x1 = Math.min(w, x + rw)
      const y1 = Math.min(h, y + rh)
      part(over, x0, y0, x1 - x0, y1 - y0)
    }
    switch (kind) {
      case 'fade':
        sum([
          [a, p],
          [b, 1 - p],
        ])
        break
      case 'fade_fast': {
        const wA = p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(p, 1.55)
        sum([
          [a, wA],
          [b, 1 - wA],
        ])
        break
      }
      case 'fade_slow': {
        const wA = p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(p, 1.1)
        sum([
          [a, wA],
          [b, 1 - wA],
        ])
        break
      }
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
      case 'fade_grays': {
        const makeGray = (name: string, src: HTMLCanvasElement) => {
          const gCan = surface(name, w, h)
          const g = gCan.getContext('2d')!
          g.globalCompositeOperation = 'source-over'
          g.drawImage(src, 0, 0)
          g.globalCompositeOperation = 'color'
          g.fillStyle = '#808080'
          g.fillRect(0, 0, w, h)
          g.globalCompositeOperation = 'source-over'
          return gCan
        }
        const sa = smoothstep(0.8, 1, p)
        const sb = smoothstep(0.2, 1, p)
        sum([
          [a, sa * p],
          [makeGray('grayA', a), (1 - sa) * p],
          [makeGray('grayB', b), sb * (1 - p)],
          [b, (1 - sb) * (1 - p)],
        ])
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
      case 'wipe_tl': {
        const zx = cut(w, p) + 1
        const zy = cut(h, p) + 1
        paintRect(b, a, 0, 0, zx, zy)
        break
      }
      case 'wipe_tr': {
        const x0 = cut(w, 1 - p) + 1
        const zy = cut(h, p) + 1
        paintRect(b, a, x0, 0, w - x0, zy)
        break
      }
      case 'wipe_bl': {
        const zx = cut(w, p) + 1
        const y0 = cut(h, 1 - p) + 1
        paintRect(b, a, 0, y0, zx, h - y0)
        break
      }
      case 'wipe_br': {
        const x0 = cut(w, 1 - p) + 1
        const y0 = cut(h, 1 - p) + 1
        paintRect(b, a, x0, y0, w - x0, h - y0)
        break
      }
      case 'circle_open':
      case 'circle_close': {
        const open = kind === 'circle_open'
        const [under, over] = open ? [a, b] : [b, a]
        const q = (open ? p : 1 - p) - 0.5
        const r = Math.hypot(w / 2, h / 2)
        drawMasked(under, over, (g) => {
          g.fillStyle = fillAlphaStops(
            g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r),
            16,
            // What is left of `over` is 1 minus the weight ffmpeg gives `under`.
            (t) => 1 - smoothstep(0, 1, t + q * 3),
          )
          g.fillRect(0, 0, w, h)
        })
        break
      }
      case 'circle_crop': {
        const r = Math.hypot(hw, hh) * Math.pow(Math.abs(p - 0.5) * 2, 3)
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, w, h)
        if (r > 0) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(hw, hh, r, 0, Math.PI * 2)
          ctx.clip()
          ctx.drawImage(p >= 0.5 ? a : b, 0, 0)
          ctx.restore()
        }
        break
      }
      case 'rect_crop': {
        const q = Math.abs(Math.fround(p - 0.5)) * 2
        const rw = cut(hw, q)
        const rh = cut(hh, q)
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, w, h)
        if (rw > 0 && rh > 0) {
          part(
            p >= 0.5 ? a : b,
            hw - rw + 1,
            hh - rh + 1,
            Math.max(0, 2 * rw - 1),
            Math.max(0, 2 * rh - 1),
          )
        }
        break
      }
      case 'radial': {
        drawMasked(a, b, (g) => {
          if (typeof g.createConicGradient !== 'function') {
            g.fillStyle = `rgba(0,0,0,${(1 - p).toFixed(4)})`
            g.fillRect(0, 0, w, h)
            return
          }
          g.fillStyle = fillAlphaStops(g.createConicGradient(0, hw, hh), 64, (t) => {
            const theta = t * Math.PI * 2
            const ang = Math.atan2(Math.cos(theta), Math.sin(theta))
            return smoothstep(0, 1, ang - (p - 0.5) * Math.PI * 2.5)
          })
          g.fillRect(0, 0, w, h)
        })
        break
      }
      case 'dissolve': {
        if (!dissolveCache || dissolveCache.w !== w || dissolveCache.h !== h) {
          const grid = new Float32Array(w * h)
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grid[y * w + x] = frand(x, y)
          dissolveCache = {
            w,
            h,
            grid,
            img: ctx.createImageData(w, h),
          }
        }
        const pf = Math.fround(p)
        const { grid, img } = dissolveCache
        const data = img.data
        for (let i = 0; i < grid.length; i++) {
          const sm = Math.fround(Math.fround(grid[i]! * 2 + pf * 2) - 1.5)
          data[i * 4 + 3] = sm >= 0.5 ? 0 : 255
        }
        drawMasked(a, b, (g) => {
          const alphaMap = surface('alphaMap', w, h)
          alphaMap.getContext('2d')!.putImageData(img, 0, 0)
          g.drawImage(alphaMap, 0, 0)
        })
        break
      }
      case 'pixelize': {
        const sq = pixelizeStep(p, Math.min(w, h))
        if (sq <= 1) {
          sum([
            [a, p],
            [b, 1 - p],
          ])
          break
        }
        const pw = Math.max(1, Math.round(w / sq))
        const ph = Math.max(1, Math.round(h / sq))
        const mixCan = surface('pixMix', w, h)
        const mg = mixCan.getContext('2d')!
        mg.fillStyle = '#000000'
        mg.fillRect(0, 0, w, h)
        mg.globalCompositeOperation = 'lighter'
        mg.globalAlpha = Math.min(1, Math.max(0, p))
        mg.drawImage(a, 0, 0)
        mg.globalAlpha = Math.min(1, Math.max(0, 1 - p))
        mg.drawImage(b, 0, 0)
        mg.globalCompositeOperation = 'source-over'
        mg.globalAlpha = 1

        const tiny = surface('pixTiny', pw, ph)
        const tg = tiny.getContext('2d')!
        tg.imageSmoothingEnabled = false
        tg.clearRect(0, 0, pw, ph)
        tg.drawImage(mixCan, 0, 0, pw, ph)

        ctx.imageSmoothingEnabled = false
        ctx.drawImage(tiny, 0, 0, w, h)
        ctx.imageSmoothingEnabled = true
        break
      }
      case 'smooth_left':
      case 'smooth_right':
      case 'smooth_up':
      case 'smooth_down': {
        const coords: Record<
          'smooth_left' | 'smooth_right' | 'smooth_up' | 'smooth_down',
          [number, number, number, number]
        > = {
          smooth_left: [0, 0, w, 0],
          smooth_right: [w, 0, 0, 0],
          smooth_up: [0, 0, 0, h],
          smooth_down: [0, h, 0, 0],
        }
        const [x0, y0, x1, y1] = coords[kind]
        drawMasked(a, b, (g) => {
          g.fillStyle = fillAlphaStops(g.createLinearGradient(x0, y0, x1, y1), 16, (t) =>
            smoothstep(0, 1, 1 + t - p * 2),
          )
          g.fillRect(0, 0, w, h)
        })
        break
      }
      case 'vert_open':
      case 'vert_close':
      case 'horz_open':
      case 'horz_close': {
        const isVert = kind === 'vert_open' || kind === 'vert_close'
        const isOpen = kind === 'vert_open' || kind === 'horz_open'
        drawMasked(a, b, (g) => {
          const grad = g.createLinearGradient(0, 0, isVert ? w : 0, isVert ? 0 : h)
          g.fillStyle = fillAlphaStops(grad, 32, (t) => {
            const dist = Math.abs(t * 2 - 1)
            const sm = isOpen ? 2 * (1 - p) - dist : dist + 1 - 2 * p
            return smoothstep(0, 1, sm)
          })
          g.fillRect(0, 0, w, h)
        })
        break
      }
      case 'diag_tl':
      case 'diag_tr':
      case 'diag_bl':
      case 'diag_br': {
        const tiny = surface('diagTiny', DIAG_GRID, DIAG_GRID)
        const tg = tiny.getContext('2d')!
        if (!diagImg) diagImg = tg.createImageData(DIAG_GRID, DIAG_GRID)
        const flipX = kind === 'diag_tr' || kind === 'diag_br'
        const flipY = kind === 'diag_bl' || kind === 'diag_br'
        for (let gy = 0; gy < DIAG_GRID; gy++) {
          const v = flipY ? (DIAG_GRID - 1 - gy) / DIAG_GRID : gy / DIAG_GRID
          for (let gx = 0; gx < DIAG_GRID; gx++) {
            const u = flipX ? (DIAG_GRID - 1 - gx) / DIAG_GRID : gx / DIAG_GRID
            const alpha = smoothstep(0, 1, 1 + u * v - 2 * p)
            diagImg.data[(gy * DIAG_GRID + gx) * 4 + 3] = Math.round(alpha * 255)
          }
        }
        tg.putImageData(diagImg, 0, 0)
        drawMasked(a, b, (g) => g.drawImage(tiny, 0, 0, w, h))
        break
      }
      case 'slice_left':
      case 'slice_right':
      case 'slice_up':
      case 'slice_down': {
        ctx.drawImage(a, 0, 0)
        const horiz = kind === 'slice_left' || kind === 'slice_right'
        const rev = kind === 'slice_right' || kind === 'slice_down'
        const size = horiz ? w : h
        const sz = size / 10
        for (let i = 0; i < 10; i++) {
          const ratio = (i + 0.5) / 10
          const frac = smoothstep(0, 1, 1 + 2 * ratio - 3 * p)
          if (frac <= 0) continue
          const reveal = sz * frac
          const start = rev ? size - i * sz - reveal : i * sz
          if (horiz) part(b, start, 0, reveal, h)
          else part(b, 0, start, w, reveal)
        }
        break
      }
      case 'squeeze_h': {
        ctx.drawImage(b, 0, 0)
        const bandH = h * p
        if (bandH > 0.5) ctx.drawImage(a, 0, (h - bandH) * 0.5, w, bandH)
        break
      }
      case 'squeeze_v': {
        ctx.drawImage(b, 0, 0)
        const bandW = w * p
        if (bandW > 0.5) ctx.drawImage(a, (w - bandW) * 0.5, 0, bandW, h)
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
      dissolveCache = null
      diagImg = null
      for (const c of scratch.values()) c.width = c.height = 0
      scratch.clear()
    },
  }
}
