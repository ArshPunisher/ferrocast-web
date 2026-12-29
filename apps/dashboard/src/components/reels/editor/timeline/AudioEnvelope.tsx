import { useEffect, useRef, useState } from 'react'
import type { Ms } from '@ferrocast/api'
import { formatVolDb, lineYToVol, volToLineY } from './math'

export interface AudioEnvelopeProps {
  clipId: string
  widthPx: number
  heightPx: number
  durMs: Ms
  fadeInMs: Ms
  fadeOutMs: Ms
  volume: number
  locked?: boolean
  pxPerMs: number
  onPreviewStart?: () => string
  onCommitVolume: (volume: number) => void
  onCommitFade: (edge: 'in' | 'out', durMs: Ms) => void
}

const DRAG_THRESHOLD_PX = 3

/** Precision corner fade handles, shaded fade curves, and threshold-guarded dB volume rubber band. */
export function AudioEnvelope({
  clipId,
  widthPx,
  heightPx,
  durMs,
  fadeInMs,
  fadeOutMs,
  volume,
  locked = false,
  pxPerMs,
  onPreviewStart,
  onCommitVolume,
  onCommitFade,
}: AudioEnvelopeProps) {
  const [liveVol, setLiveVol] = useState<{ vol: number; tipX: number; tipY: number } | null>(null)
  const [liveFade, setLiveFade] = useState<{ edge: 'in' | 'out'; ms: Ms } | null>(null)
  const liveVolRef = useRef(liveVol)
  liveVolRef.current = liveVol
  const liveFadeRef = useRef(liveFade)
  liveFadeRef.current = liveFade

  const activeCleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => () => activeCleanupRef.current?.(), [])

  const effFadeIn = liveFade?.edge === 'in' ? liveFade.ms : fadeInMs
  const effFadeOut = liveFade?.edge === 'out' ? liveFade.ms : fadeOutMs
  const effVol = liveVol ? liveVol.vol : volume

  const safeW = Math.max(1, widthPx)
  const safeH = Math.max(16, heightPx)
  const fiPx = Math.min(safeW, Math.max(0, effFadeIn * pxPerMs))
  const foPx = Math.min(Math.max(0, safeW - fiPx), Math.max(0, effFadeOut * pxPerMs))
  const lineY = volToLineY(effVol, safeH)
  const showHandles = safeW >= 18

  const fadeInGripX = Math.max(1, Math.min(safeW - 9, Math.round(fiPx - 4)))
  const fadeOutGripX = Math.max(1, Math.min(safeW - 9, Math.round(safeW - foPx - 4)))

  // Cubic S-curve fading from bottom corners cleanly up to the top-edge/volume curve.
  const leftEnd = fiPx
  const rightStart = safeW - foPx
  const topY = lineY
  const leftCurvePath =
    fiPx > 0.5
      ? `M 0 ${safeH} C ${(fiPx * 0.45).toFixed(1)} ${safeH}, ${(fiPx * 0.55).toFixed(1)} ${topY}, ${leftEnd.toFixed(1)} ${topY}`
      : ''
  const leftShadePath =
    fiPx > 0.5
      ? `M 0 0 L 0 ${safeH} C ${(fiPx * 0.45).toFixed(1)} ${safeH}, ${(fiPx * 0.55).toFixed(1)} ${topY}, ${leftEnd.toFixed(1)} ${topY} L ${leftEnd.toFixed(1)} 0 Z`
      : ''
  const rightCurvePath =
    foPx > 0.5
      ? `M ${rightStart.toFixed(1)} ${topY} C ${(safeW - foPx * 0.55).toFixed(1)} ${topY}, ${(safeW - foPx * 0.45).toFixed(1)} ${safeH}, ${safeW.toFixed(1)} ${safeH}`
      : ''
  const rightShadePath =
    foPx > 0.5
      ? `M ${rightStart.toFixed(1)} 0 L ${rightStart.toFixed(1)} ${topY} C ${(safeW - foPx * 0.55).toFixed(1)} ${topY}, ${(safeW - foPx * 0.45).toFixed(1)} ${safeH}, ${safeW.toFixed(1)} ${safeH} L ${safeW.toFixed(1)} 0 Z`
      : ''

  const startFadeDrag = (edge: 'in' | 'out', e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || locked || pxPerMs <= 0) return
    e.stopPropagation()
    e.preventDefault()

    const startX = e.clientX
    const startMs = edge === 'in' ? fadeInMs : fadeOutMs
    const otherMs = edge === 'in' ? fadeOutMs : fadeInMs
    const maxAllowedMs = Math.max(0, durMs - otherMs)
    let started = false
    onPreviewStart?.()

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (!started && Math.abs(dx) < DRAG_THRESHOLD_PX) return
      started = true
      const deltaMs = Math.round((edge === 'in' ? dx : -dx) / pxPerMs)
      const nextMs = Math.max(0, Math.min(maxAllowedMs, startMs + deltaMs))
      // The release may come before the next render: it reads the newest value from the ref.
      liveFadeRef.current = { edge, ms: nextMs }
      setLiveFade(liveFadeRef.current)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      activeCleanupRef.current = null
    }

    const onUp = () => {
      cleanup()
      const final = liveFadeRef.current
      setLiveFade(null)
      if (started && final && final.ms !== startMs) {
        onCommitFade(edge, final.ms)
      }
    }

    const onCancel = () => {
      cleanup()
      setLiveFade(null)
    }

    activeCleanupRef.current?.()
    activeCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  const startVolumeDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || locked) return
    // Do NOT stopPropagation() so horizontal drags near center pass cleanly to startItemDrag.

    const band = e.currentTarget
    const parentRect = band.parentElement?.getBoundingClientRect()
    const startY = e.clientY
    const startX = e.clientX
    let started = false

    const computeNext = (clientY: number) => {
      const relY = parentRect ? clientY - parentRect.top : lineY + (clientY - startY)
      return lineYToVol(relY, safeH)
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      if (!started) {
        if (Math.abs(dx) >= DRAG_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
          cleanup()
          return
        }
        if (Math.abs(dy) < DRAG_THRESHOLD_PX) return
        started = true
        onPreviewStart?.()
      }
      const vol = computeNext(ev.clientY)
      const tipX = parentRect
        ? Math.max(18, Math.min(safeW - 18, ev.clientX - parentRect.left))
        : startX
      liveVolRef.current = { vol, tipX, tipY: Math.max(8, volToLineY(vol, safeH) - 18) }
      setLiveVol(liveVolRef.current)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      activeCleanupRef.current = null
    }

    const onUp = () => {
      cleanup()
      const final = liveVolRef.current
      setLiveVol(null)
      if (started && final && final.vol !== volume) {
        onCommitVolume(final.vol)
      }
    }

    const onCancel = () => {
      cleanup()
      setLiveVol(null)
    }

    activeCleanupRef.current?.()
    activeCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  return (
    <div className="tl-env" data-tl-env={clipId}>
      <svg
        className="tl-env-svg"
        viewBox={`0 0 ${safeW} ${safeH}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {leftShadePath && <path className="tl-fade-dim" d={leftShadePath} />}
        {rightShadePath && <path className="tl-fade-dim" d={rightShadePath} />}
        {leftCurvePath && <path className="tl-fade-curve" d={leftCurvePath} />}
        {rightCurvePath && <path className="tl-fade-curve" d={rightCurvePath} />}
        <line
          className="tl-vol-stroke"
          x1={leftEnd}
          y1={lineY}
          x2={Math.max(leftEnd, rightStart)}
          y2={lineY}
        />
      </svg>

      {showHandles && !locked && (
        <>
          <div
            className="tl-vol-band"
            data-tl-vol={clipId}
            role="slider"
            tabIndex={-1}
            aria-label={`Volume ${formatVolDb(effVol)}`}
            aria-valuemin={0}
            aria-valuemax={200}
            aria-valuenow={effVol}
            title={`Drag volume · double-click 0 dB (${formatVolDb(effVol)})`}
            style={{
              top: `${Math.max(8, Math.min(safeH - 6, lineY - 3))}px`,
              left: `${Math.min(safeW - 8, Math.round(fiPx))}px`,
              right: `${Math.min(safeW - 8, Math.round(foPx))}px`,
            }}
            onPointerDown={startVolumeDrag}
            onDoubleClick={(e) => {
              e.stopPropagation()
              onCommitVolume(100)
            }}
          />

          <button
            type="button"
            tabIndex={-1}
            className="tl-fade-grip tl-fade-grip-in"
            data-tl-fade-in={clipId}
            aria-label="Fade in"
            title={`Fade in: ${effFadeIn} ms`}
            style={{ left: `${fadeInGripX}px` }}
            onPointerDown={(e) => startFadeDrag('in', e)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation()
              onCommitFade('in', 0)
            }}
          />

          <button
            type="button"
            tabIndex={-1}
            className="tl-fade-grip tl-fade-grip-out"
            data-tl-fade-out={clipId}
            aria-label="Fade out"
            title={`Fade out: ${effFadeOut} ms`}
            style={{ left: `${fadeOutGripX}px` }}
            onPointerDown={(e) => startFadeDrag('out', e)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation()
              onCommitFade('out', 0)
            }}
          />
        </>
      )}

      {liveVol && (
        <div
          className="tl-vol-tip"
          role="status"
          aria-live="off"
          style={{ left: `${liveVol.tipX}px`, top: `${liveVol.tipY}px` }}
        >
          {formatVolDb(liveVol.vol)}
        </div>
      )}

      {liveFade && (
        <div
          className="tl-vol-tip"
          role="status"
          aria-live="off"
          style={{
            left: `${liveFade.edge === 'in' ? Math.max(20, fadeInGripX + 4) : Math.min(safeW - 20, fadeOutGripX + 4)}px`,
            top: '2px',
          }}
        >
          {liveFade.ms} ms
        </div>
      )}
    </div>
  )
}
