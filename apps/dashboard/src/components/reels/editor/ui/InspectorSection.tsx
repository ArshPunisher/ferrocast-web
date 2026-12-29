import { useState, type ReactNode } from 'react'
import { ArrowCounterClockwise, CaretRight } from '@phosphor-icons/react'
import { cx } from '@ferrocast/ui'
import { loadSectionOpenMap, setSectionOpenPref } from '../layout-prefs'

export interface InspectorSectionProps {
  id: string
  title: string
  dirty?: boolean | undefined
  onReset?: (() => void) | undefined
  defaultOpen?: boolean | undefined
  badge?: string | undefined
  children: ReactNode
}

/** Collapsible inspector section whose open/closed state persists across sessions. */
export function InspectorSection({
  id,
  title,
  dirty = false,
  onReset,
  defaultOpen = true,
  badge,
  children,
}: InspectorSectionProps) {
  const [open, setOpen] = useState<boolean>(() => {
    const map = loadSectionOpenMap()
    return Object.hasOwn(map, id) ? Boolean(map[id]) : defaultOpen
  })

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev
      setSectionOpenPref(id, next)
      return next
    })
  }

  return (
    <section className={cx('re-sec', open && 're-sec-open')} data-section={id}>
      <div className="re-sec-head">
        <button type="button" className="re-sec-toggle" aria-expanded={open} onClick={toggle}>
          <CaretRight size={13} className="re-sec-caret" aria-hidden="true" />
          <span className="re-sec-title">{title}</span>
          {badge && <span className="re-sec-badge">{badge}</span>}
        </button>
        {dirty && onReset && (
          <button
            type="button"
            className="re-mini-reset"
            aria-label={`Reset ${title}`}
            title={`Reset ${title}`}
            onClick={(e) => {
              e.stopPropagation()
              onReset()
            }}
          >
            <ArrowCounterClockwise size={12} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && <div className="re-sec-body">{children}</div>}
    </section>
  )
}
