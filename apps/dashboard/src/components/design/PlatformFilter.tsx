// "Show alerts for": a dropdown that limits the editor's event list to what one platform can
// fire (the owner's mock of 6 Dec). Each row has the platform's mark and how many alerts it has.
// A listbox that works from the keyboard: arrows, Home and End move, Enter picks, Escape closes.

import { useEffect, useId, useRef, useState } from 'react'
import { Asterisk, CaretDown } from '@phosphor-icons/react'
import { PlatformMark, cx } from '@ferrocast/ui'
import {
  FILTERS,
  FILTER_LABEL,
  alertCount,
  type PlatformFilter as Filter,
} from '../../lib/event-platforms'

export function FilterMark({ filter, size = 16 }: { filter: Filter; size?: number }) {
  if (filter === 'all')
    return <Asterisk size={size} weight="bold" aria-hidden="true" className="shrink-0 text-icon" />
  return <PlatformMark platform={filter} size={size} />
}

export function PlatformFilter({
  value,
  onChange,
}: {
  value: Filter
  onChange: (f: Filter) => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const listId = `${id}-list`

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const show = () => {
    setActive(Math.max(0, FILTERS.indexOf(value)))
    setOpen(true)
  }
  const pick = (f: Filter) => {
    onChange(f)
    setOpen(false)
    button.current?.focus()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        show()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(FILTERS.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(0, i - 1))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(FILTERS.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const f = FILTERS[active]
      if (f) pick(f)
    } else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div ref={root} className="relative px-3 pt-3 pb-1">
      <span id={`${id}-label`} className="mb-1.5 block text-[13px] font-semibold text-text-3">
        Show alerts for
      </span>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        // The label and the picked platform: the name is all a combobox button announces.
        aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={open ? `${id}-${FILTERS[active]}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className="fc-press flex h-11 w-full items-center gap-2.5 rounded-control border-[1.5px] border-accent-line bg-surface-1 px-3 text-left text-[15px] font-semibold text-text"
      >
        <FilterMark filter={value} />
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate">
          {FILTER_LABEL[value]}
        </span>
        <CaretDown size={14} aria-hidden="true" className="shrink-0 text-text-3" />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={`${id}-label`}
          className="absolute inset-x-3 top-[calc(100%-2px)] z-30 m-0 flex list-none flex-col gap-0.5 rounded-panel border border-line bg-surface-1 p-1.5 shadow-pop"
        >
          {FILTERS.map((f, i) => {
            const n = alertCount(f)
            return (
              <li
                key={f}
                id={`${id}-${f}`}
                role="option"
                aria-selected={f === value}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(f)}
                className={cx(
                  'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 text-[15px]',
                  f === value ? 'font-bold text-accent-text' : 'font-medium text-text',
                  i === active && 'bg-surface-3',
                )}
              >
                <FilterMark filter={f} />
                <span className="min-w-0 flex-1 truncate">{FILTER_LABEL[f]}</span>
                <span className="shrink-0 text-[13px] font-medium text-text-3">
                  {f === 'all' ? `${n} alerts` : n}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
