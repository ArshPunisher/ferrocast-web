import { useCallback, useEffect, useRef, useState } from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { cx } from '@ferrocast/ui'
import { useWheel } from '../use-wheel'

export interface ChipItem {
  id: string
  label: string
  count?: number
}

/**
 * Strictly single-row horizontally scrolling chip filter strip with dynamic edge fades
 * and hover/focus chevron scroll buttons. Never wraps onto two rows.
 */
export function ChipRail({
  label = 'Filter',
  chips,
  activeId,
  onSelect,
}: {
  label?: string
  chips: readonly ChipItem[]
  activeId: string
  onSelect: (id: string) => void
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [fadeLeft, setFadeLeft] = useState(false)
  const [fadeRight, setFadeRight] = useState(false)

  const measure = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    setFadeLeft(el.scrollLeft > 4)
    setFadeRight(maxScroll - el.scrollLeft > 4)
  }, [])

  useEffect(() => {
    measure()
    const el = scrollerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [chips, measure])

  // Up and down moves the chips, and the panel under the mouse once they are at their end.
  useWheel(scrollerRef, (e) => {
    const el = scrollerRef.current
    if (!el || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    const max = el.scrollWidth - el.clientWidth
    const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY))
    if (Math.abs(next - el.scrollLeft) < 1) return
    e.preventDefault()
    el.scrollTo({ left: next, behavior: 'instant' })
  })

  const nudge = (dir: -1 | 1) => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollBy({ left: dir * 150, behavior: 'smooth' })
  }

  return (
    <div
      className="re-chip-rail"
      data-fade-left={fadeLeft ? 'true' : undefined}
      data-fade-right={fadeRight ? 'true' : undefined}
    >
      {fadeLeft && (
        <button
          type="button"
          className="re-chip-arrow re-chip-arrow-l"
          aria-label="Scroll filters left"
          tabIndex={-1}
          onClick={() => nudge(-1)}
        >
          <CaretLeft size={13} aria-hidden="true" />
        </button>
      )}
      <div
        ref={scrollerRef}
        role="toolbar"
        aria-label={label}
        className="re-chip-scroll"
        onScroll={measure}
      >
        {chips.map((c) => {
          const active = c.id === activeId
          return (
            <button
              key={c.id}
              type="button"
              className={cx('re-chip', active && 're-chip-on')}
              aria-pressed={active}
              onClick={() => onSelect(c.id)}
            >
              <span>{c.label}</span>
              {c.count !== undefined && <span className="re-chip-ct">{c.count}</span>}
            </button>
          )
        })}
      </div>
      {fadeRight && (
        <button
          type="button"
          className="re-chip-arrow re-chip-arrow-r"
          aria-label="Scroll filters right"
          tabIndex={-1}
          onClick={() => nudge(1)}
        >
          <CaretRight size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
