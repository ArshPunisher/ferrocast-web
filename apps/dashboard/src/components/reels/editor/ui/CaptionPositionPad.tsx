import { useEffect, useRef } from 'react'
import type { ReelDoc } from '@ferrocast/api'
import { useEditor } from '../context'
import { setCaptionsProps } from '../ops'
import { useApply } from '../use-store'

const PRESETS = [
  { label: 'Top', y: 0.18, on: (y: number) => y < 0.3 },
  { label: 'Middle', y: 0.5, on: (y: number) => y >= 0.3 && y <= 0.6 },
  { label: 'Bottom', y: 0.72, on: (y: number) => y > 0.6 },
]
const keepIn = (n: number) => Math.min(0.92, Math.max(0.08, n))

/** A small phone with the captions on it: drag it, use the arrow keys, or pick a preset. */
export function CaptionPositionPad({ doc }: { doc: ReelDoc }) {
  const { store } = useEditor()
  const apply = useApply()
  const boxRef = useRef<HTMLDivElement>(null)
  const stopRef = useRef<(() => void) | null>(null)
  useEffect(() => () => stopRef.current?.(), [])

  const caps = doc.captions
  if (!caps) return null
  const rx = caps.x / Math.max(1, doc.canvas.w)
  const ry = caps.y / Math.max(1, doc.canvas.h)
  const moveTo = (x: number, y: number) =>
    apply((d) =>
      setCaptionsProps(d, { x: Math.round(x * d.canvas.w), y: Math.round(y * d.canvas.h) }),
    )

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = boxRef.current
    if (!box || e.button !== 0) return
    e.preventDefault()
    box.focus()
    stopRef.current?.()
    store.getState().beginDrag('Caption position')
    const follow = (ev: { clientX: number; clientY: number }) => {
      const rect = box.getBoundingClientRect()
      moveTo(
        keepIn((ev.clientX - rect.left) / Math.max(1, rect.width)),
        keepIn((ev.clientY - rect.top) / Math.max(1, rect.height)),
      )
    }
    const stop = () => {
      stopRef.current = null
      store.getState().endDrag()
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    stopRef.current = stop
    window.addEventListener('pointermove', follow)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    follow(e)
  }

  return (
    <>
      <div
        ref={boxRef}
        className="re-pos-phone"
        role="slider"
        aria-label="Caption position"
        aria-orientation="vertical"
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(ry * 100)}
        aria-valuetext={`${Math.round(ry * 100)}% down, ${Math.round(rx * 100)}% across`}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.05 : 0.01
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
          if (!dx && !dy) return
          e.preventDefault()
          e.stopPropagation()
          moveTo(dx ? keepIn(rx + dx) : rx, dy ? keepIn(ry + dy) : ry)
        }}
      >
        <span className="re-pos-block" style={{ left: `${rx * 100}%`, top: `${ry * 100}%` }} />
      </div>
      <div className="re-pill-row" role="group" aria-label="Position presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="re-pill-btn"
            aria-pressed={p.on(ry)}
            onClick={() => moveTo(0.5, p.y)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </>
  )
}
