import { useEffect, useRef, useState } from 'react'

export interface SplitHandleProps {
  side: 'left' | 'right'
  label: string
  value: number
  min: number
  max: number
  hidden?: boolean
  onChange: (nextWidth: number) => void
  onReset: () => void
}

/** Vertical resize splitter between side drawers and the stage. Supports pointer drag, keyboard arrows, and double-click reset. */
export function SplitHandle({
  side,
  label,
  value,
  min,
  max,
  hidden = false,
  onChange,
  onReset,
}: SplitHandleProps) {
  const [dragging, setDragging] = useState(false)
  const cleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanupRef.current?.(), [])

  const clampVal = (v: number) => Math.min(max, Math.max(min, Math.round(v)))

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={hidden ? -1 : 0}
      data-splitter={side}
      data-dragging={dragging ? 'true' : undefined}
      className={`re-splitter re-splitter-${side}${hidden ? ' re-splitter-hidden' : ''}`}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 12
        const growKey = side === 'left' ? 'ArrowRight' : 'ArrowLeft'
        const shrinkKey = side === 'left' ? 'ArrowLeft' : 'ArrowRight'
        if (e.key === growKey) {
          e.preventDefault()
          onChange(clampVal(value + step))
        } else if (e.key === shrinkKey) {
          e.preventDefault()
          onChange(clampVal(value - step))
        } else if (e.key === 'Home') {
          e.preventDefault()
          onChange(min)
        } else if (e.key === 'End') {
          e.preventDefault()
          onChange(max)
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || hidden) return
        e.preventDefault()
        cleanupRef.current?.()
        const startX = e.clientX
        const startW = value
        setDragging(true)

        const move = (ev: PointerEvent) => {
          const dx = ev.clientX - startX
          const next = side === 'left' ? startW + dx : startW - dx
          onChange(clampVal(next))
        }
        const up = () => {
          setDragging(false)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          window.removeEventListener('pointercancel', up)
          cleanupRef.current = null
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        cleanupRef.current = up
      }}
    />
  )
}
