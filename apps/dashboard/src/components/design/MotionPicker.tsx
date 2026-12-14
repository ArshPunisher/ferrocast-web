import {
  useContext,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { CaretDown, Check } from '@phosphor-icons/react'
import { MotionConfigContext, useReducedMotion } from 'motion/react'
import { motionOf, type AlertLook, type MotionInfo } from '@ferrocast/api'
import { mountMotionSwatch, type MotionSwatch, type SwatchKind } from '@ferrocast/overlays'
import { PopoverSurface, cx } from '@ferrocast/ui'
import { useMediaQuery } from '../../lib/hooks'

export interface MotionPickerGroup<T extends string> {
  label?: string
  options: readonly T[]
}

const openPickers = new Set<string>()
const openPickerListeners = new Set<() => void>()

function setPickerOpenState(id: string, isOpen: boolean) {
  if (openPickers.has(id) === isOpen) return
  if (isOpen) openPickers.add(id)
  else openPickers.delete(id)
  for (const fn of openPickerListeners) fn()
}

function useAnyMotionPickerOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      openPickerListeners.add(cb)
      return () => openPickerListeners.delete(cb)
    },
    () => openPickers.size > 0,
    () => false,
  )
}

const SWATCH_DIMS = {
  xs: { w: 45, h: 28, scale: 0.5625, radius: 'rounded-[6px]' },
  sm: { w: 64, h: 40, scale: 0.8, radius: 'rounded-[8px]' },
  md: { w: 80, h: 50, scale: 1, radius: 'rounded-[9px]' },
} as const

/** Live or hover/focus-triggered motion swatch scaled from the 80x50 overlay canvas. */
export function MotionSwatchBox({
  kind,
  id,
  look,
  size = 'sm',
  playMode = 'visible',
  active = false,
  paused = false,
}: {
  kind: SwatchKind
  id: string
  look: AlertLook
  size?: keyof typeof SWATCH_DIMS
  playMode?: 'visible' | 'active'
  active?: boolean
  paused?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const swRef = useRef<MotionSwatch | null>(null)
  const intersectingRef = useRef(true)
  const osReduce = useReducedMotion() ?? false
  const motionConfig = useContext(MotionConfigContext)
  const reduce = motionConfig.reducedMotion === 'always' || osReduce
  const m = motionOf(look)
  const key = useDeferredValue(
    JSON.stringify([
      look.colors,
      m.bounce,
      m.speed,
      m.stagger,
      m.colors,
      m.custom_color,
      m.direction,
    ]),
  )
  const latest = useRef(look)
  latest.current = look
  const reduceRef = useRef(reduce)
  reduceRef.current = reduce
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    const box = ref.current
    if (!box) return
    const sw = mountMotionSwatch(box, kind, id, latest.current, {
      priority: playMode === 'active' ? 'high' : 'normal',
    })
    swRef.current = sw

    if (playMode !== 'visible' || typeof IntersectionObserver !== 'function') {
      intersectingRef.current = playMode === 'visible'
      return () => {
        swRef.current = null
        sw.destroy()
      }
    }
    intersectingRef.current = false
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        intersectingRef.current = e.isIntersecting
        if (e.isIntersecting && !reduceRef.current && !pausedRef.current) sw.start()
        else sw.stop()
      }
    })
    io.observe(box)
    return () => {
      io.disconnect()
      swRef.current = null
      sw.destroy()
    }
  }, [kind, id, key, playMode, reduce])

  useEffect(() => {
    const sw = swRef.current
    if (!sw) return
    if (reduce || paused) {
      sw.stop()
      return
    }
    if (playMode === 'active') {
      if (active) sw.start()
      else sw.stop()
    } else if (intersectingRef.current) {
      sw.start()
    }
  }, [active, paused, playMode, reduce, kind, id, key])

  const dims = SWATCH_DIMS[size]
  return (
    <span
      aria-hidden="true"
      data-swatch-playing={
        !reduce && !paused && ((playMode === 'active' && active) || playMode === 'visible')
          ? 'true'
          : undefined
      }
      style={{ width: dims.w, height: dims.h }}
      className={cx(
        'relative block shrink-0 overflow-hidden border border-[rgb(255_255_255/0.12)] bg-[#0b0d12]',
        dims.radius,
      )}
    >
      <span
        ref={ref}
        style={{
          width: 80,
          height: 50,
          transform: dims.scale === 1 ? undefined : `scale(${dims.scale})`,
          transformOrigin: 'top left',
        }}
        className="pointer-events-none relative block"
      />
    </span>
  )
}

function resolveInfo(info: Record<string, MotionInfo>, id: string): MotionInfo {
  return info[id] ?? { name: id, desc: '' }
}

/** Accessible grouped dropdown with live/hover motion swatches, keyboard type-ahead, and 375px bottom sheet. */
export function MotionPicker<T extends string>({
  label,
  value,
  groups,
  info,
  kind,
  look,
  onChange,
  tip,
  testId,
  triggerSwatch,
}: {
  label: string
  value: T
  groups: readonly MotionPickerGroup<T>[]
  info: Record<string, MotionInfo>
  kind: SwatchKind
  look: AlertLook
  onChange: (v: T) => void
  tip?: ReactNode
  testId?: string
  /** Optional override for the trigger swatch (e.g. when Recipes is "Custom"). */
  triggerSwatch?: { kind: SwatchKind; id: string } | undefined
}) {
  const base = useId()
  const labelId = `${base}-label`
  const valueId = `${base}-value`
  const listId = `${base}-list`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const sheetHeaderRef = useRef<HTMLDivElement>(null)
  const typeBufferRef = useRef('')
  const typeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isPhone = useMediaQuery('(max-width: 479px)')

  const flatOptions = useMemo(() => {
    const out: { id: T; meta: MotionInfo; groupIdx: number }[] = []
    groups.forEach((g, groupIdx) => {
      for (const id of g.options) {
        out.push({ id, meta: resolveInfo(info, id), groupIdx })
      }
    })
    return out
  }, [groups, info])

  const selectedIdx = flatOptions.findIndex((o) => o.id === value)
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(Math.max(0, selectedIdx))
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [kbActive, setKbActive] = useState(false)
  useEffect(() => {
    setPickerOpenState(base, open)
    return () => setPickerOpenState(base, false)
  }, [base, open])
  const anyPickerOpen = useAnyMotionPickerOpen()

  useEffect(
    () => () => {
      if (typeTimerRef.current) clearTimeout(typeTimerRef.current)
    },
    [],
  )

  const clearTypeBuffer = () => {
    typeBufferRef.current = ''
    if (typeTimerRef.current) {
      clearTimeout(typeTimerRef.current)
      typeTimerRef.current = null
    }
  }

  const ensureInView = (opt: HTMLElement | null) => {
    const box = listRef.current
    if (!opt || !box) return
    if (box.clientHeight > 0 && box.scrollHeight > box.clientHeight) {
      const headerH = sheetHeaderRef.current?.getBoundingClientRect().height ?? 0
      const br = box.getBoundingClientRect()
      const or = opt.getBoundingClientRect()
      const topEdge = br.top + headerH
      if (or.top < topEdge) box.scrollTop -= topEdge - or.top + 6
      else if (or.bottom > br.bottom) box.scrollTop += or.bottom - br.bottom + 6
    } else {
      opt.scrollIntoView?.({ block: 'nearest' })
    }
  }

  useEffect(() => {
    if (!open) return
    const idx = selectedIdx >= 0 ? selectedIdx : 0
    const raf = requestAnimationFrame(() => {
      ensureInView(document.getElementById(`${base}-opt-${idx}`))
    })
    return () => cancelAnimationFrame(raf)
  }, [open, base, selectedIdx])

  const openList = (keyboard = false) => {
    clearTypeBuffer()
    setHoveredIdx(null)
    setKbActive(keyboard)
    setActiveIdx(Math.max(0, selectedIdx))
    setOpen(true)
  }

  const dismiss = () => {
    clearTypeBuffer()
    setHoveredIdx(null)
    setKbActive(false)
    setOpen(false)
  }

  const choose = (idx: number) => {
    const item = flatOptions[idx]
    if (!item) return
    clearTypeBuffer()
    setActiveIdx(idx)
    setHoveredIdx(null)
    setKbActive(false)
    setOpen(false)
    onChange(item.id)
    triggerRef.current?.focus({ preventScroll: true })
  }

  const move = (idx: number) => {
    if (flatOptions.length === 0) return
    const clamped = Math.max(0, Math.min(flatOptions.length - 1, idx))
    setHoveredIdx(null)
    setKbActive(true)
    setActiveIdx(clamped)
    ensureInView(document.getElementById(`${base}-opt-${clamped}`))
  }

  const handleTypeAhead = (ch: string) => {
    if (flatOptions.length === 0) return
    const lower = ch.toLowerCase()
    const prev = typeBufferRef.current
    const query = prev + lower
    if (typeTimerRef.current) clearTimeout(typeTimerRef.current)
    typeTimerRef.current = setTimeout(() => {
      typeBufferRef.current = ''
      typeTimerRef.current = null
    }, 500)

    const findFrom = (start: number, prefix: string): number => {
      for (let offset = 0; offset < flatOptions.length; offset += 1) {
        const idx = (start + offset) % flatOptions.length
        if (flatOptions[idx]!.meta.name.toLowerCase().startsWith(prefix)) return idx
      }
      return -1
    }

    let match = findFrom(prev ? activeIdx : 0, query)
    if (match >= 0) {
      typeBufferRef.current = query
      move(match)
      return
    }
    // Repeated single character cycles through items starting with that letter.
    if (query.split('').every((c) => c === lower)) {
      match = findFrom((activeIdx + 1) % flatOptions.length, lower)
      if (match >= 0) {
        typeBufferRef.current = lower
        move(match)
        return
      }
    }
    typeBufferRef.current = query
  }

  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        openList(true)
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(activeIdx + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(activeIdx - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      move(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      move(flatOptions.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(activeIdx)
    } else if (e.key === ' ') {
      e.preventDefault()
      if (typeBufferRef.current.length > 0) handleTypeAhead(' ')
      else choose(activeIdx)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismiss()
      triggerRef.current?.focus({ preventScroll: true })
    } else if (e.key === 'Tab') {
      dismiss()
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      handleTypeAhead(e.key)
    }
  }

  const currentMeta = resolveInfo(info, value)
  const activeOptionId = flatOptions[activeIdx] ? `${base}-opt-${activeIdx}` : undefined
  const sheetHost =
    open && isPhone && typeof document !== 'undefined'
      ? (triggerRef.current?.closest('dialog') ?? document.body)
      : null

  let runningIdx = 0
  return (
    <div className="flex flex-col gap-1.5" data-motion-picker={testId}>
      <div className="flex min-h-6 items-center gap-1">
        <span id={labelId} className="text-[14.5px] font-medium text-text-2">
          {label}
        </span>
        {tip}
      </div>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        data-testid={testId ? `${testId}-trigger` : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelId} ${valueId}`}
        aria-activedescendant={open ? activeOptionId : undefined}
        onClick={() => (open ? dismiss() : openList(false))}
        onKeyDown={onKey}
        className={cx(
          'fc-press flex h-11 w-full items-center gap-2.5 rounded-control border border-line-strong bg-inset px-2.5 text-left text-[14.5px] text-text',
          'transition-[border-color,box-shadow] duration-150 hover:border-text-3',
          'focus-visible:border-accent-text focus-visible:shadow-[0_0_0_3px_var(--fc-accent-soft)] focus-visible:outline-none',
          open && 'border-accent-text shadow-[0_0_0_3px_var(--fc-accent-soft)]',
        )}
      >
        <MotionSwatchBox
          kind={triggerSwatch?.kind ?? kind}
          id={triggerSwatch?.id ?? value}
          look={look}
          size="xs"
          playMode="visible"
          paused={anyPickerOpen}
        />
        <span id={valueId} className="min-w-0 flex-1 truncate font-semibold text-text">
          {currentMeta.name}
        </span>
        <CaretDown
          size={15}
          aria-hidden="true"
          className={cx(
            'shrink-0 text-text-3 transition-transform duration-150 motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>

      {sheetHost &&
        createPortal(
          <div
            aria-hidden="true"
            data-motion-sheet-backdrop=""
            onClick={(e) => {
              e.stopPropagation()
              dismiss()
            }}
            className="fixed inset-0 z-[79] cursor-pointer bg-[var(--fc-backdrop)]"
          />,
          sheetHost,
        )}

      <PopoverSurface
        open={open}
        ignoreOutsideSelector="[data-motion-sheet-backdrop]"
        onClose={(reason) => {
          dismiss()
          if (reason === 'escape' || reason === 'tab') {
            triggerRef.current?.focus({ preventScroll: true })
          }
        }}
        anchorRef={triggerRef}
        surfaceRef={listRef}
        placement="bottom"
        align="start"
        matchAnchorWidth={!isPhone}
        closeOnScroll={!isPhone}
        gap={6}
        edgePadding={8}
        closeOnTab
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-labelledby={labelId}
        aria-activedescendant={activeOptionId}
        data-testid={testId ? `${testId}-listbox` : undefined}
        onKeyDown={onKey}
        onPointerLeave={() => setHoveredIdx(null)}
        style={
          isPhone
            ? {
                left: 8,
                right: 8,
                top: 'auto',
                bottom: 8,
                width: 'auto',
                maxWidth: 'none',
                maxHeight: '72dvh',
              }
            : undefined
        }
        className={cx(
          'fc-scroll z-[80] overflow-y-auto overscroll-contain border border-line-strong bg-surface-2 shadow-pop focus-visible:outline-none',
          isPhone
            ? 'rounded-[16px] px-1.5 pt-0 pb-[max(8px,env(safe-area-inset-bottom))]'
            : 'max-h-[340px] rounded-[12px] p-1.5',
        )}
      >
        {isPhone && (
          <div
            ref={sheetHeaderRef}
            aria-hidden="true"
            className="sticky top-0 z-10 -mx-1.5 mb-1 flex flex-col items-center gap-1.5 border-b border-line bg-surface-2 px-3.5 pt-2 pb-2"
          >
            <span className="block h-1 w-9 rounded-full bg-line-strong" />
            <span className="w-full text-left text-[14px] font-semibold text-text-2">{label}</span>
          </div>
        )}
        {groups.map((group, gi) => {
          const groupLabelId = `${base}-grp-${gi}`
          const renderedOptions = group.options.map((optId) => {
            const idx = runningIdx++
            const meta = resolveInfo(info, optId)
            const isSelected = optId === value
            const isActive = idx === activeIdx
            const isSwatchPlaying = hoveredIdx === idx || (kbActive && isActive)
            return (
              <div
                key={optId}
                id={`${base}-opt-${idx}`}
                role="option"
                aria-selected={isSelected}
                data-motion-option={optId}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'mouse') return
                  setHoveredIdx(idx)
                  setActiveIdx(idx)
                  setKbActive(false)
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType !== 'mouse') return
                  setHoveredIdx((cur) => (cur === idx ? null : cur))
                }}
                onClick={() => choose(idx)}
                className={cx(
                  'grid cursor-pointer grid-cols-[64px_minmax(0,1fr)_20px] items-center gap-2.5 rounded-[9px] px-2 py-1.5 transition-colors duration-100 motion-reduce:transition-none',
                  isSelected
                    ? 'bg-accent-soft shadow-[inset_0_0_0_1px_var(--fc-accent-line)]'
                    : isActive
                      ? 'bg-surface-3'
                      : 'hover:bg-surface-3/75',
                )}
              >
                <MotionSwatchBox
                  kind={kind}
                  id={optId}
                  look={look}
                  size="sm"
                  playMode="active"
                  active={isSwatchPlaying}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] leading-tight font-semibold text-text">
                    {meta.name}
                  </span>
                  {meta.desc && (
                    <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-text-2">
                      {meta.desc}
                    </span>
                  )}
                </span>
                <span className="flex items-center justify-center">
                  {isSelected && (
                    <Check
                      size={15}
                      weight="bold"
                      className="text-accent-text"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </div>
            )
          })

          if (!group.label) {
            return (
              <div key={`g-${gi}`} role="presentation" className="flex flex-col gap-0.5">
                {renderedOptions}
              </div>
            )
          }
          return (
            <div
              key={group.label}
              role="group"
              aria-labelledby={groupLabelId}
              className="flex flex-col gap-0.5 not-first:mt-1.5 not-first:border-t not-first:border-line/70 not-first:pt-1.5"
            >
              <div
                id={groupLabelId}
                role="presentation"
                className="px-2 pt-1 pb-0.5 text-[12px] font-semibold text-text-3"
              >
                {group.label}
              </div>
              {renderedOptions}
            </div>
          )
        })}
      </PopoverSurface>
    </div>
  )
}
