import { useEffect, useId, useRef, useState } from 'react'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { cx } from '@ferrocast/ui'
import { useEditor } from '../context'

export interface NumericScrubProps {
  id?: string
  label: string
  value: number
  defaultValue?: number
  min: number
  max: number
  step?: number
  bigStep?: number
  unit?: string
  decimals?: number
  showSlider?: boolean
  compact?: boolean
  disabled?: boolean
  dragLabel?: string
  displayOverride?: string
  onChange: (next: number) => void
  onDragStart?: () => void
  onDragEnd?: () => void
}

function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(v * f) / f
}

/**
 * Two-column inspector numeric control with:
 * - scrubbable label (pointer drag horizontally + double-click reset)
 * - range slider for continuous dragging (single undo step)
 * - editable text box supporting direct typing and ArrowUp/Down (Shift = bigger step)
 * - per-value reset icon when modified from `defaultValue`
 */
export function NumericScrub({
  id,
  label,
  value,
  defaultValue,
  min,
  max,
  step = 1,
  bigStep = step * 10,
  unit = '',
  decimals = 0,
  showSlider = true,
  compact = false,
  disabled = false,
  dragLabel,
  displayOverride,
  onChange,
  onDragStart,
  onDragEnd,
}: NumericScrubProps) {
  const autoId = useId()
  const sliderId = id ?? autoId
  const { store } = useEditor()

  const clampedVal = Math.min(max, Math.max(min, value))
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [scrubbing, setScrubbing] = useState(false)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const rangeDraggingRef = useRef(false)

  useEffect(() => () => dragCleanupRef.current?.(), [])

  const formatNum = (v: number) => (decimals > 0 ? v.toFixed(decimals) : String(Math.round(v)))

  const clampAndRound = (raw: number) => {
    const snapped = Math.min(max, Math.max(min, raw))
    return roundTo(snapped, decimals)
  }

  const startHistoryDrag = () => {
    if (onDragStart) onDragStart()
    else store.getState().beginDrag(dragLabel ?? label)
  }

  const finishHistoryDrag = () => {
    if (onDragEnd) onDragEnd()
    else store.getState().endDrag()
  }

  const diffThreshold = 10 ** -(decimals + 1) * 0.5
  const isDirty = defaultValue !== undefined && Math.abs(clampedVal - defaultValue) > diffThreshold

  const pct =
    max > min ? `${Math.min(100, Math.max(0, ((clampedVal - min) / (max - min)) * 100))}%` : '0%'

  const cancelledRef = useRef(false)
  const commitDraft = () => {
    setEditing(false)
    // Leaving the box after Escape, or with nothing in it, keeps the value.
    const cancelled = cancelledRef.current
    cancelledRef.current = false
    const parsed = Number(draft.trim().replace(',', '.'))
    if (!cancelled && draft.trim() !== '' && Number.isFinite(parsed)) {
      const next = clampAndRound(parsed)
      if (Math.abs(next - clampedVal) > diffThreshold) onChange(next)
    }
  }

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return
    e.preventDefault()
    dragCleanupRef.current?.()
    const startX = e.clientX
    const startVal = clampedVal
    const span = Math.max(1e-6, max - min)
    let started = false
    setScrubbing(true)

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (!started && Math.abs(dx) < 2) return
      if (!started) {
        started = true
        startHistoryDrag()
      }
      const mult = ev.shiftKey ? 3 : ev.altKey ? 0.25 : 1
      const delta = (dx / 160) * span * mult
      const rawStep = Math.round((startVal + delta) / step) * step
      onChange(clampAndRound(rawStep))
    }

    const cleanup = () => {
      setScrubbing(false)
      if (started) finishHistoryDrag()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      dragCleanupRef.current = null
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
    dragCleanupRef.current = cleanup
  }

  const inputValueText = editing ? draft : formatNum(clampedVal)

  const numberPill = (
    <span className="re-num-pill">
      <input
        type="text"
        inputMode="decimal"
        className="re-num-input"
        aria-label={showSlider ? `${label} number` : label}
        disabled={disabled}
        data-override={displayOverride && !editing ? 'true' : undefined}
        value={displayOverride && !editing ? displayOverride : inputValueText}
        onFocus={(e) => {
          setEditing(true)
          setDraft(formatNum(clampedVal))
          e.currentTarget.select()
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            cancelledRef.current = true
            e.currentTarget.blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? bigStep : step)
            const next = clampAndRound(clampedVal + delta)
            setDraft(formatNum(next))
            onChange(next)
          }
        }}
      />
      {(!displayOverride || editing) && unit && <span className="re-num-unit">{unit}</span>}
    </span>
  )

  const resetBtn = isDirty ? (
    <button
      type="button"
      className="re-mini-reset"
      aria-label={`Reset ${label}`}
      title={`Reset ${label}`}
      disabled={disabled}
      onClick={() => onChange(clampAndRound(defaultValue!))}
    >
      <ArrowCounterClockwise size={12} aria-hidden="true" />
    </button>
  ) : null

  if (compact) {
    return (
      <div className={cx('re-scrub-compact', scrubbing && 're-scrubbing')}>
        <span
          className="re-scrub-label re-scrub-chip"
          title="Drag to adjust"
          onPointerDown={handleLabelPointerDown}
          onDoubleClick={() => {
            if (!disabled && defaultValue !== undefined) onChange(clampAndRound(defaultValue))
          }}
        >
          {label}
        </span>
        {numberPill}
        {resetBtn}
      </div>
    )
  }

  return (
    <div className={cx('re-ins-row', scrubbing && 're-scrubbing')}>
      <span
        className="re-scrub-label"
        title="Drag sideways to adjust · Double-click to reset"
        onPointerDown={handleLabelPointerDown}
        onDoubleClick={() => {
          if (!disabled && defaultValue !== undefined) onChange(clampAndRound(defaultValue))
        }}
      >
        {label}
      </span>
      <div className="re-scrub-ctrl">
        {showSlider && (
          <input
            id={sliderId}
            type="range"
            className="fc-range re-slider"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={clampedVal}
            aria-label={label}
            style={{ '--fill': pct } as React.CSSProperties}
            onPointerDown={() => {
              if (!rangeDraggingRef.current) {
                rangeDraggingRef.current = true
                startHistoryDrag()
                const done = () => {
                  if (rangeDraggingRef.current) {
                    rangeDraggingRef.current = false
                    finishHistoryDrag()
                  }
                  window.removeEventListener('pointerup', done)
                  window.removeEventListener('pointercancel', done)
                }
                window.addEventListener('pointerup', done)
                window.addEventListener('pointercancel', done)
              }
            }}
            onPointerUp={() => {
              if (rangeDraggingRef.current) {
                rangeDraggingRef.current = false
                finishHistoryDrag()
              }
            }}
            onPointerCancel={() => {
              if (rangeDraggingRef.current) {
                rangeDraggingRef.current = false
                finishHistoryDrag()
              }
            }}
            onBlur={() => {
              if (rangeDraggingRef.current) {
                rangeDraggingRef.current = false
                finishHistoryDrag()
              }
            }}
            onChange={(e) => {
              onChange(clampAndRound(Number(e.currentTarget.value)))
            }}
          />
        )}
        {numberPill}
        {resetBtn}
      </div>
    </div>
  )
}
