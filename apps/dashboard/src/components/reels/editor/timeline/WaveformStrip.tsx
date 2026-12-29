import { memo, useEffect, useRef } from 'react'
import type { Ms } from '@ferrocast/api'
import { Skeleton } from '@ferrocast/ui'
import type { MediaPeaks } from '../../core/silence'
import {
  computeVirtualSlices,
  drawWaveformCanvas,
  sampleAudioBars,
  sampleSegmentBars,
  type CanvasSlice,
} from './waveform'

export interface WaveformStripProps {
  peaks: MediaPeaks | undefined
  widthPx: number
  heightPx: number
  pxPerMs: number
  visLeftPx: number
  visRightPx: number
  selected?: boolean | undefined
  kind: 'segment' | 'audio'
  inMs: Ms
  outMs?: Ms | undefined
  speed?: number | undefined
  durMs?: Ms | undefined
  loop?: boolean | undefined
  loopOffsetMs?: Ms | undefined
  volume?: number | undefined
}

function WaveformSliceCanvas({
  slice,
  peaks,
  heightPx,
  pxPerMs,
  selected,
  kind,
  inMs,
  outMs,
  speed,
  durMs,
  loop,
  loopOffsetMs,
  volume,
  boxRef,
}: {
  slice: CanvasSlice
  peaks: MediaPeaks | undefined
  heightPx: number
  pxPerMs: number
  selected: boolean
  kind: 'segment' | 'audio'
  inMs: Ms
  outMs: Ms
  speed: number
  durMs: Ms
  loop: boolean
  loopOffsetMs: Ms
  volume: number
  boxRef: React.RefObject<HTMLDivElement | null>
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { sliceStartPx, sliceWidthPx } = slice
  const barStepPx = pxPerMs >= 0.6 ? 2 : pxPerMs >= 0.25 || heightPx >= 56 ? 3 : 4
  const barWidthPx = barStepPx === 2 ? 1.5 : 2

  useEffect(() => {
    if (!peaks || !canvasRef.current || !boxRef.current) return
    const canvas = canvasRef.current
    const computedColor =
      typeof getComputedStyle === 'function' ? getComputedStyle(boxRef.current).color : ''
    const color = computedColor || 'currentColor'

    const bars =
      kind === 'segment'
        ? sampleSegmentBars({
            peaks,
            inMs,
            outMs,
            speed,
            sliceStartPx,
            sliceWidthPx,
            pxPerMs,
            barStepPx,
          })
        : sampleAudioBars({
            peaks,
            inMs,
            durMs,
            loop,
            loopOffsetMs,
            volume,
            sliceStartPx,
            sliceWidthPx,
            pxPerMs,
            barStepPx,
          })

    drawWaveformCanvas(canvas, bars, {
      sliceStartPx,
      widthPx: sliceWidthPx,
      heightPx,
      color,
      barWidthPx,
      barStepPx,
    })
  }, [
    peaks,
    sliceStartPx,
    sliceWidthPx,
    heightPx,
    pxPerMs,
    barStepPx,
    barWidthPx,
    selected,
    kind,
    inMs,
    outMs,
    speed,
    durMs,
    loop,
    loopOffsetMs,
    volume,
    boxRef,
  ])

  return (
    <canvas
      ref={canvasRef}
      className="tl-wave-canvas"
      aria-hidden="true"
      style={{
        transform: `translateX(${sliceStartPx}px)`,
        width: `${sliceWidthPx}px`,
        height: `${heightPx}px`,
      }}
    />
  )
}

/** Virtualized canvas waveform slice driven from `ctx.peaks`. */
export const WaveformStrip = memo(function WaveformStrip({
  peaks,
  widthPx,
  heightPx,
  pxPerMs,
  visLeftPx,
  visRightPx,
  selected = false,
  kind,
  inMs,
  outMs = 0,
  speed = 1,
  durMs = 0,
  loop = false,
  loopOffsetMs = 0,
  volume = 100,
}: WaveformStripProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const barStepPx = pxPerMs >= 0.6 ? 2 : pxPerMs >= 0.25 || heightPx >= 56 ? 3 : 4
  const slices = computeVirtualSlices(widthPx, visLeftPx, visRightPx, barStepPx)

  if (!peaks) {
    return (
      <div className="tl-wave-box" aria-busy="true" data-peaks="loading">
        <Skeleton className="tl-wave-skeleton" />
      </div>
    )
  }

  return (
    <div ref={boxRef} className="tl-wave-box" data-peaks="ready">
      {slices.map((slice) => (
        <WaveformSliceCanvas
          key={slice.sliceStartPx}
          slice={slice}
          peaks={peaks}
          heightPx={heightPx}
          pxPerMs={pxPerMs}
          selected={selected}
          kind={kind}
          inMs={inMs}
          outMs={outMs}
          speed={speed}
          durMs={durMs}
          loop={loop}
          loopOffsetMs={loopOffsetMs}
          volume={volume}
          boxRef={boxRef}
        />
      ))}
    </div>
  )
})
