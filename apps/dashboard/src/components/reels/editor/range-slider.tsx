import { useEffect, useRef, type CSSProperties } from 'react'
import { cx } from '@ferrocast/ui'
import { useEditor } from './context'

export interface RangeSliderProps {
  id?: string
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  className?: string
  unit?: string
}

/** Range slider using `.fc-range` styling that wraps pointer drags into one undo step. */
export function RangeSlider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  className,
  unit,
}: RangeSliderProps) {
  const { store } = useEditor()
  const draggingRef = useRef(false)
  useEffect(() => {
    return () => {
      if (draggingRef.current) {
        draggingRef.current = false
        store.getState().endDrag()
      }
    }
  }, [store])
  const clamped = Math.min(max, Math.max(min, value))
  const span = max - min
  const pct = span > 0 ? ((clamped - min) / span) * 100 : 0

  const startDrag = () => {
    if (!draggingRef.current) {
      draggingRef.current = true
      store.getState().beginDrag()
    }
  }

  const finishDrag = () => {
    if (draggingRef.current) {
      draggingRef.current = false
      store.getState().endDrag()
    }
  }

  return (
    <div className={cx('re-slider-wrap', className)}>
      <input
        id={id}
        type="range"
        className="fc-range re-slider"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onPointerDown={startDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onBlur={finishDrag}
        onChange={(e) => {
          const next = Number(e.target.value)
          if (Number.isFinite(next)) onChange(next)
        }}
      />
      {unit !== undefined && (
        <span className="re-val" aria-hidden="true">
          {Number.isInteger(step) ? Math.round(clamped) : clamped.toFixed(2).replace(/\.00$/, '')}
          {unit}
        </span>
      )}
    </div>
  )
}
