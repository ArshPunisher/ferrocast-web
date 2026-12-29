import { memo, useCallback, useEffect, useRef } from 'react'
import type { Ms } from '@ferrocast/api'
import type { ThumbCache } from './thumbs'
import { computeVirtualSlices, type CanvasSlice } from './waveform'

export interface ThumbStripProps {
  cache: ThumbCache | undefined
  media: string
  widthPx: number
  heightPx: number
  pxPerMs: number
  visLeftPx: number
  visRightPx: number
  inMs: Ms
  outMs: Ms
  speed: number
}

function tileWidthForHeight(heightPx: number): number {
  return Math.max(48, Math.min(120, Math.round(heightPx * 1.15)))
}

function ThumbSliceCanvas({
  slice,
  cache,
  media,
  heightPx,
  tileW,
  pxPerMs,
  inMs,
  outMs,
  speed,
}: {
  slice: CanvasSlice
  cache: ThumbCache
  media: string
  heightPx: number
  tileW: number
  pxPerMs: number
  inMs: Ms
  outMs: Ms
  speed: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { sliceStartPx, sliceWidthPx } = slice

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || pxPerMs <= 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    const w = Math.max(1, Math.round(sliceWidthPx))
    const h = Math.max(1, Math.round(heightPx))
    const targetW = Math.round(w * dpr)
    const targetH = Math.round(h * dpr)
    if (canvas.width !== targetW) canvas.width = targetW
    if (canvas.height !== targetH) canvas.height = targetH

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingEnabled = true
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high'
    ctx.clearRect(0, 0, w, h)

    const startCol = Math.floor(sliceStartPx / tileW)
    const endX = sliceStartPx + w

    for (let col = startCol; ; col++) {
      const x = col * tileW
      if (x >= endX) break
      const localX = x - sliceStartPx
      const sampleTimeMs = Math.min(outMs, inMs + ((x + tileW / 2) / pxPerMs) * speed)
      const frame = cache.getFrame(media, sampleTimeMs)
      if (!frame) continue

      // Center-crop frame aspect into the tile box without stretching.
      const srcRatio = frame.width / Math.max(1, frame.height)
      const dstRatio = tileW / Math.max(1, h)
      let sx = 0
      let sy = 0
      let sw = frame.width
      let sh = frame.height
      if (srcRatio > dstRatio) {
        sw = Math.round(frame.height * dstRatio)
        sx = Math.max(0, Math.round((frame.width - sw) / 2))
      } else {
        sh = Math.round(frame.width / dstRatio)
        sy = Math.max(0, Math.round((frame.height - sh) / 2))
      }
      ctx.drawImage(frame, sx, sy, sw, sh, localX, 0, tileW, h)
    }
  }, [cache, media, sliceStartPx, sliceWidthPx, heightPx, tileW, pxPerMs, inMs, outMs, speed])

  useEffect(() => {
    paint()
    return cache.subscribe(media, paint)
  }, [cache, media, paint])

  return (
    <canvas
      ref={canvasRef}
      className="tl-thumb-canvas"
      aria-hidden="true"
      style={{
        transform: `translateX(${sliceStartPx}px)`,
        width: `${sliceWidthPx}px`,
        height: `${heightPx}px`,
      }}
    />
  )
}

/** Virtualized thumbnail filmstrip rendered behind the main segment label & waveform. */
export const ThumbStrip = memo(function ThumbStrip({
  cache,
  media,
  widthPx,
  heightPx,
  pxPerMs,
  visLeftPx,
  visRightPx,
  inMs,
  outMs,
  speed,
}: ThumbStripProps) {
  const tileW = tileWidthForHeight(heightPx)
  const slices = computeVirtualSlices(widthPx, visLeftPx, visRightPx)
  const firstSlice = slices[0]
  const lastSlice = slices[slices.length - 1]
  const firstStartPx = firstSlice?.sliceStartPx ?? 0
  const lastEndPx = lastSlice ? lastSlice.sliceStartPx + lastSlice.sliceWidthPx : 0

  useEffect(() => {
    if (!cache || !firstSlice || pxPerMs <= 0) return
    const firstCol = Math.floor(firstStartPx / tileW)
    const lastCol = Math.floor(Math.max(firstStartPx, lastEndPx - 1) / tileW)
    const firstSampleX = Math.min(firstStartPx, firstCol * tileW + tileW / 2)
    const lastSampleX = Math.max(lastEndPx, lastCol * tileW + tileW / 2)
    const rangeStart = Math.min(outMs, Math.max(inMs, inMs + (firstSampleX / pxPerMs) * speed))
    const rangeEnd = Math.min(outMs, Math.max(inMs, inMs + (lastSampleX / pxPerMs) * speed))
    const ensure = () => cache.ensureRange(media, rangeStart, rangeEnd)
    ensure()
    return cache.subscribe(media, ensure)
  }, [cache, firstSlice, media, firstStartPx, lastEndPx, tileW, pxPerMs, inMs, outMs, speed])

  if (!cache || slices.length === 0) return null

  return (
    <>
      {slices.map((slice) => (
        <ThumbSliceCanvas
          key={slice.sliceStartPx}
          slice={slice}
          cache={cache}
          media={media}
          heightPx={heightPx}
          tileW={tileW}
          pxPerMs={pxPerMs}
          inMs={inMs}
          outMs={outMs}
          speed={speed}
        />
      ))}
    </>
  )
})
