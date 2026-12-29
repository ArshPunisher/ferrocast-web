import { useEffect, useRef, useState } from 'react'
import { parseCube, sampleCube, type Cube } from '../../player/lut'
import { useEditor } from '../context'

const cubeCache = new Map<string, Promise<Cube | null>>()

function loadCube(url: string): Promise<Cube | null> {
  let cached = cubeCache.get(url)
  if (!cached) {
    cached = fetch(url)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => (text ? parseCube(text) : null))
      .catch(() => null)
      .then((cube) => {
        // Asks again next time instead of staying without its colours.
        if (!cube) cubeCache.delete(url)
        return cube
      })
    cubeCache.set(url, cached)
  }
  return cached
}

function paintNeutralChart(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  if (typeof ctx.createLinearGradient === 'function') {
    const sky = ctx.createLinearGradient(0, 0, w, h)
    sky.addColorStop(0, '#2c5364')
    sky.addColorStop(0.55, '#4b79a1')
    sky.addColorStop(1, '#d89b6c')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
  } else {
    ctx.fillStyle = '#4b79a1'
    ctx.fillRect?.(0, 0, w, h)
  }

  if (typeof ctx.createRadialGradient === 'function') {
    const orb = ctx.createRadialGradient(w * 0.56, h * 0.44, 2, w * 0.56, h * 0.44, h * 0.42)
    orb.addColorStop(0, '#ffe3c4')
    orb.addColorStop(0.65, '#e09f73')
    orb.addColorStop(1, '#7a523c')
    ctx.fillStyle = orb
    ctx.beginPath()
    ctx.arc(w * 0.56, h * 0.44, h * 0.36, 0, Math.PI * 2)
    ctx.fill()
  }

  if (typeof ctx.fillRect === 'function') {
    const steps = ['#1f242c', '#5b6370', '#a9b1bd', '#f4f6f8']
    const sw = Math.floor(w / 7)
    steps.forEach((col, i) => {
      ctx.fillStyle = col
      ctx.fillRect(6 + i * (sw + 2), h - 12, sw, 6)
    })
  }
}

/**
 * Renders a Look `.cube` LUT over the reel's current picture, or a neutral color test
 * chart when no reel picture is loaded yet. Never leaves a tile black.
 */
export function LookSwatch({
  packId,
  path,
  title,
  thumbUrl,
}: {
  packId: string
  path: string
  title: string
  thumbUrl?: string | null | undefined
}) {
  const { api } = useEditor()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let canceled = false
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height

    const paintWithCube = (cube: Cube | null, img: HTMLImageElement | null) => {
      if (canceled) return
      ctx.clearRect(0, 0, w, h)
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const ir = img.naturalWidth / img.naturalHeight
        const cr = w / h
        let sx = 0
        let sy = 0
        let sw = img.naturalWidth
        let sh = img.naturalHeight
        if (ir > cr) {
          sw = img.naturalHeight * cr
          sx = (img.naturalWidth - sw) / 2
        } else {
          sh = img.naturalWidth / cr
          sy = (img.naturalHeight - sh) / 2
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
      } else {
        paintNeutralChart(ctx, w, h)
      }

      if (!cube) return
      try {
        const frame = ctx.getImageData(0, 0, w, h)
        const d = frame.data
        const out = [0, 0, 0]
        for (let i = 0; i < d.length; i += 4) {
          sampleCube(cube, d[i]! / 255, d[i + 1]! / 255, d[i + 2]! / 255, out)
          d[i] = Math.round(Math.min(1, Math.max(0, out[0]!)) * 255)
          d[i + 1] = Math.round(Math.min(1, Math.max(0, out[1]!)) * 255)
          d[i + 2] = Math.round(Math.min(1, Math.max(0, out[2]!)) * 255)
        }
        ctx.putImageData(frame, 0, 0)
      } catch {
        // Keep base painted neutral chart / thumb if pixel readback is restricted.
      }
    }

    // Immediate non-black base paint while resources resolve
    paintNeutralChart(ctx, w, h)

    const url = api.packUrl(packId, path)
    const cubePromise = loadCube(url)

    let loadedImg: HTMLImageElement | null = null
    let imgReady = !thumbUrl

    const finishPaint = async () => {
      const cube = await cubePromise
      if (!canceled) paintWithCube(cube, loadedImg)
    }

    if (thumbUrl) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        if (canceled) return
        loadedImg = img
        imgReady = true
        void finishPaint()
      }
      img.onerror = () => {
        if (canceled) return
        loadedImg = null
        imgReady = true
        void finishPaint()
      }
      img.src = thumbUrl
    }

    if (imgReady) void finishPaint()

    return () => {
      canceled = true
    }
  }, [api, packId, path, thumbUrl])

  return (
    <canvas ref={canvasRef} width={120} height={68} className="re-look-img" aria-label={title} />
  )
}

/**
 * Renders a sticker or overlay thumbnail inside an evenly padded square/box without
 * showing whole sprite sheets. Chooses a non-empty rest frame and steps frames on active hover/focus.
 */
export function SpriteThumb({
  src,
  alt,
  frames,
  cols,
  fps = 12,
  active,
}: {
  src: string
  alt: string
  frames?: number | undefined
  cols?: number | undefined
  fps?: number | undefined
  active: boolean
}) {
  const isSheet = Boolean(frames && frames > 1 && cols && cols >= 1)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const [stillFrame, setStillFrame] = useState(0)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!isSheet || !frames || !cols) return
    let canceled = false
    setLoaded(false)
    setStillFrame(0)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (canceled || img.naturalWidth === 0 || img.naturalHeight === 0) return
      imgRef.current = img
      const rows = Math.max(1, Math.ceil(frames / cols))
      const fw = img.naturalWidth / cols
      const fh = img.naturalHeight / rows

      let picked = 0
      try {
        const probe = document.createElement('canvas')
        probe.width = 24
        probe.height = 24
        const pctx = probe.getContext('2d', { willReadFrequently: true })
        if (pctx) {
          const candidates = [
            0,
            1,
            Math.min(frames - 1, Math.floor(frames * 0.25)),
            Math.min(frames - 1, Math.floor(frames * 0.5)),
          ]
          for (const fi of candidates) {
            const c = fi % cols
            const r = Math.floor(fi / cols)
            pctx.clearRect(0, 0, 24, 24)
            pctx.drawImage(img, c * fw, r * fh, fw, fh, 0, 0, 24, 24)
            const data = pctx.getImageData(0, 0, 24, 24).data
            let nonEmpty = false
            for (let p = 3; p < data.length; p += 16) {
              if (data[p]! > 16) {
                nonEmpty = true
                break
              }
            }
            if (nonEmpty) {
              picked = fi
              break
            }
          }
        }
      } catch {
        picked = Math.min(frames - 1, Math.floor(frames * 0.25))
      }

      if (!canceled) {
        setStillFrame(picked)
        setLoaded(true)
      }
    }
    img.src = src
    return () => {
      canceled = true
    }
  }, [isSheet, src, frames, cols])

  useEffect(() => {
    if (!isSheet || !loaded || !frames || !cols) return
    const canvas = canvasRef.current
    const img = imgRef.current
    if (!canvas || !img) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rows = Math.max(1, Math.ceil(frames / cols))
    const fw = img.naturalWidth / cols
    const fh = img.naturalHeight / rows

    const drawFrame = (frameIndex: number) => {
      const idx = ((frameIndex % frames) + frames) % frames
      const c = idx % cols
      const r = Math.floor(idx / cols)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const scale = Math.min(canvas.width / fw, canvas.height / fh)
      const dw = fw * scale
      const dh = fh * scale
      const dx = (canvas.width - dw) / 2
      const dy = (canvas.height - dh) / 2
      ctx.drawImage(img, c * fw, r * fh, fw, fh, dx, dy, dw, dh)
    }

    drawFrame(stillFrame)

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!active || reducedMotion) return

    let raf = 0
    const t0 = performance.now()
    const stepMs = 1000 / Math.max(1, fps)
    const tick = (now: number) => {
      const step = Math.floor((now - t0) / stepMs)
      drawFrame(stillFrame + step)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [isSheet, loaded, stillFrame, active, frames, cols, fps])

  if (!isSheet) {
    return <img src={src} alt={alt} loading="lazy" />
  }

  return (
    <canvas
      ref={canvasRef}
      width={96}
      height={72}
      aria-label={alt}
      data-sprite-frame={stillFrame}
    />
  )
}
