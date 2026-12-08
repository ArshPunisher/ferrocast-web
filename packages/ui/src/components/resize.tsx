import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { cx } from '../cx'

export type ResizeEdge = 'left' | 'right'

export interface ResizablePanelSpec {
  storageKey: string
  defaultWidth: number | (() => number)
  minWidth: number
  maxWidth: number
}

export interface ResizeHandleProps {
  label: string
  value: number
  min: number
  max: number
  edge?: ResizeEdge | undefined
  onResize: (nextWidth: number, opts?: { persist?: boolean }) => void
  onReset?: (() => void) | undefined
  step?: number | undefined
  shiftStep?: number | undefined
  title?: string | undefined
  className?: string | undefined
  'data-testid'?: string | undefined
  'data-resize-handle'?: string | undefined
}

export interface UseResizableWidthOptions extends ResizablePanelSpec {
  /**
   * Which edge of the panel has the handle:
   * - `'left'` (default, right-side drawer): dragging/ArrowLeft widens, ArrowRight narrows.
   * - `'right'` (left-side drawer): dragging/ArrowRight widens, ArrowLeft narrows.
   */
  edge?: ResizeEdge | undefined
  /** Dynamic ceiling preserving sibling/centre room, clamped to [minWidth, maxWidth]. */
  getMaxWidth?: (() => number) | undefined
  /** When false (e.g. stacked/mobile layouts <1024px), resize and window listeners pause. */
  enabled?: boolean | undefined
  /** Container element observed with ResizeObserver so maxWidth updates when layout shifts. */
  observeRef?: RefObject<HTMLElement | null> | undefined
  /** Extra window events that trigger re-clamping (e.g. `'fc:nav-width-change'`). */
  syncEvents?: readonly string[] | undefined
  step?: number | undefined
  shiftStep?: number | undefined
}

export interface UseResizableWidthResult {
  width: number
  preferredWidth: number
  maxWidth: number
  setWidth: (nextWidth: number, opts?: { persist?: boolean }) => void
  resetWidth: () => void
  handleProps: Omit<ResizeHandleProps, 'label'>
}

export interface UseResizableWidthPairOptions {
  left: ResizablePanelSpec
  right: ResizablePanelSpec
  minCenterWidth: number
  /** Returns total available width for left + centre + right (excluding fixed grid gaps). */
  getAvailableWidth: () => number
  enabled?: boolean | undefined
  observeRef?: RefObject<HTMLElement | null> | undefined
  syncEvents?: readonly string[] | undefined
  step?: number | undefined
  shiftStep?: number | undefined
}

export interface UseResizableWidthPairResult {
  left: UseResizableWidthResult
  right: UseResizableWidthResult
}

const DEFAULT_STEP = 16
const DEFAULT_SHIFT_STEP = 40

function resolveDefault(defaultWidth: number | (() => number), min: number, max: number): number {
  const raw = typeof defaultWidth === 'function' ? defaultWidth() : defaultWidth
  return clampWidth(raw, min, max)
}

/** Clamps a width to [min, effectiveMax], keeping min as the lower floor even if effectiveMax < min. */
export function clampWidth(width: number, min: number, max: number): number {
  const ceiling = Math.max(min, max)
  if (!Number.isFinite(width)) return Math.round(min)
  return Math.round(Math.min(ceiling, Math.max(min, width)))
}

/** Computes effective max width for a panel while preserving minCenterWidth and siblingWidth. */
export function computeAvailableMaxWidth(
  availableWidth: number,
  minWidth: number,
  maxWidth: number,
  minCenterWidth: number,
  siblingWidth = 0,
): number {
  if (!(availableWidth > 0)) return Math.round(Math.max(minWidth, maxWidth))
  const room = availableWidth - minCenterWidth - siblingWidth
  return Math.round(Math.max(minWidth, Math.min(maxWidth, room)))
}

/** Proportionally clamps two opposing panels so their sum leaves at least minCenterWidth. */
export function clampWidthPair(
  left: Pick<ResizablePanelSpec, 'minWidth' | 'maxWidth'>,
  right: Pick<ResizablePanelSpec, 'minWidth' | 'maxWidth'>,
  leftPreferred: number,
  rightPreferred: number,
  availableWidth: number,
  minCenterWidth: number,
): [number, number] {
  let l = clampWidth(leftPreferred, left.minWidth, left.maxWidth)
  let r = clampWidth(rightPreferred, right.minWidth, right.maxWidth)
  if (!(availableWidth > 0)) return [l, r]
  const excess = l + r - (availableWidth - minCenterWidth)
  if (excess <= 0) return [l, r]
  const lSlack = l - left.minWidth
  const rSlack = r - right.minWidth
  const totalSlack = lSlack + rSlack
  if (totalSlack <= 0 || excess >= totalSlack) {
    return [Math.round(left.minWidth), Math.round(right.minWidth)]
  }
  let lDrop = Math.min(lSlack, Math.round(excess * (lSlack / totalSlack)))
  const rDrop = Math.min(rSlack, excess - lDrop)
  const rem = excess - lDrop - rDrop
  if (rem > 0) lDrop = Math.min(lSlack, lDrop + rem)
  l -= lDrop
  r -= rDrop
  return [l, r]
}

export function readStoredWidth(
  storageKey: string,
  defaultWidth: number | (() => number),
  minWidth: number,
  maxWidth: number,
): number {
  const fallback = resolveDefault(defaultWidth, minWidth, maxWidth)
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage?.getItem(storageKey)
    if (raw !== null && raw.trim() !== '') {
      const parsed = Number(raw)
      if (Number.isFinite(parsed)) return clampWidth(parsed, minWidth, maxWidth)
    }
  } catch {
    // Ignore storage access errors in restricted or private browser contexts.
  }
  return fallback
}

export function writeStoredWidth(
  storageKey: string,
  width: number,
  minWidth: number,
  maxWidth: number,
): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage?.setItem(storageKey, String(clampWidth(width, minWidth, maxWidth)))
  } catch {
    // Ignore storage quota or sandbox errors.
  }
}

/** Maps separator keystrokes to a target width, or null for keys that do not resize. */
export function keyStepTarget(
  key: string,
  shift: boolean,
  current: number,
  min: number,
  max: number,
  edge: ResizeEdge = 'left',
  step = DEFAULT_STEP,
  shiftStep = DEFAULT_SHIFT_STEP,
): number | null {
  const delta = shift ? shiftStep : step
  const widensRight = edge === 'right' ? 1 : -1
  switch (key) {
    case 'ArrowRight':
      return current + delta * widensRight
    case 'ArrowLeft':
      return current - delta * widensRight
    case 'Home':
      return min
    case 'End':
      return Math.max(min, max)
    default:
      return null
  }
}

function useContainerSync(
  enabled: boolean,
  observeRef: RefObject<HTMLElement | null> | undefined,
  syncEvents: readonly string[] | undefined,
  onSync: () => void,
) {
  const syncRef = useRef(onSync)
  syncRef.current = onSync
  const eventsRef = useRef(syncEvents)
  eventsRef.current = syncEvents
  const eventsKey = syncEvents?.join('\0') ?? ''

  useLayoutEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const run = () => syncRef.current()
    run()
    window.addEventListener('resize', run)
    const extra = eventsRef.current ?? []
    for (const ev of extra) window.addEventListener(ev, run)
    const target = observeRef?.current
    const ro = target && typeof ResizeObserver === 'function' ? new ResizeObserver(run) : null
    if (ro && target) ro.observe(target)
    return () => {
      window.removeEventListener('resize', run)
      for (const ev of extra) window.removeEventListener(ev, run)
      ro?.disconnect()
    }
  }, [enabled, observeRef, eventsKey])
}

/** Manages a single panel's resizable width with localStorage persistence and dynamic clamping. */
export function useResizableWidth({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
  edge = 'left',
  getMaxWidth,
  enabled = true,
  observeRef,
  syncEvents,
  step = DEFAULT_STEP,
  shiftStep = DEFAULT_SHIFT_STEP,
}: UseResizableWidthOptions): UseResizableWidthResult {
  const resolveMax = useCallback(() => {
    if (!getMaxWidth) return Math.round(Math.max(minWidth, maxWidth))
    return clampWidth(getMaxWidth(), minWidth, maxWidth)
  }, [getMaxWidth, minWidth, maxWidth])

  const [preferredWidth, setPreferredWidth] = useState<number>(() =>
    readStoredWidth(storageKey, defaultWidth, minWidth, maxWidth),
  )
  const [effectiveMax, setEffectiveMax] = useState<number>(resolveMax)

  const width = clampWidth(preferredWidth, minWidth, effectiveMax)
  const stateRef = useRef({
    storageKey,
    defaultWidth,
    minWidth,
    maxWidth,
    resolveMax,
  })
  stateRef.current = { storageKey, defaultWidth, minWidth, maxWidth, resolveMax }

  const sync = useCallback(() => {
    const nextMax = stateRef.current.resolveMax()
    setEffectiveMax((prev) => (prev === nextMax ? prev : nextMax))
  }, [])

  useContainerSync(enabled, observeRef, syncEvents, sync)

  const setWidth = useCallback((nextWidth: number, opts?: { persist?: boolean }) => {
    const cur = stateRef.current
    const nextMax = cur.resolveMax()
    const clamped = clampWidth(nextWidth, cur.minWidth, nextMax)
    setEffectiveMax((prev) => (prev === nextMax ? prev : nextMax))
    setPreferredWidth(clamped)
    if (opts?.persist !== false) {
      writeStoredWidth(cur.storageKey, clamped, cur.minWidth, cur.maxWidth)
    }
  }, [])

  const resetWidth = useCallback(() => {
    const cur = stateRef.current
    const def = resolveDefault(cur.defaultWidth, cur.minWidth, cur.maxWidth)
    const nextMax = cur.resolveMax()
    setEffectiveMax((prev) => (prev === nextMax ? prev : nextMax))
    setPreferredWidth(def)
    writeStoredWidth(cur.storageKey, def, cur.minWidth, cur.maxWidth)
  }, [])

  return {
    width,
    preferredWidth,
    maxWidth: effectiveMax,
    setWidth,
    resetWidth,
    handleProps: {
      value: width,
      min: minWidth,
      max: effectiveMax,
      edge,
      onResize: setWidth,
      onReset: resetWidth,
      step,
      shiftStep,
    },
  }
}

/**
 * Coordinates two opposing side drawers sharing a single container and minimum centre width.
 * Temporary viewport squeezes trim both proportionally without overwriting saved preferences.
 */
export function useResizableWidthPair({
  left,
  right,
  minCenterWidth,
  getAvailableWidth,
  enabled = true,
  observeRef,
  syncEvents,
  step = DEFAULT_STEP,
  shiftStep = DEFAULT_SHIFT_STEP,
}: UseResizableWidthPairOptions): UseResizableWidthPairResult {
  const [preferred, setPreferred] = useState<[number, number]>(() => [
    readStoredWidth(left.storageKey, left.defaultWidth, left.minWidth, left.maxWidth),
    readStoredWidth(right.storageKey, right.defaultWidth, right.minWidth, right.maxWidth),
  ])
  const [availableWidth, setAvailableWidth] = useState<number>(() =>
    enabled ? getAvailableWidth() : 0,
  )
  const [rendered, setRendered] = useState<[number, number]>(() =>
    clampWidthPair(left, right, preferred[0], preferred[1], availableWidth, minCenterWidth),
  )

  const cfgRef = useRef({ left, right, minCenterWidth, getAvailableWidth })
  cfgRef.current = { left, right, minCenterWidth, getAvailableWidth }
  const prefRef = useRef(preferred)
  prefRef.current = preferred
  const rendRef = useRef(rendered)
  rendRef.current = rendered

  const sync = useCallback(() => {
    const { left: ls, right: rs, minCenterWidth: mc, getAvailableWidth: avail } = cfgRef.current
    const nextAvail = avail()
    const [pl, pr] = prefRef.current
    const [nl, nr] = clampWidthPair(ls, rs, pl, pr, nextAvail, mc)
    setAvailableWidth((prev) => (prev === nextAvail ? prev : nextAvail))
    setRendered(([cl, cr]) => (cl === nl && cr === nr ? [cl, cr] : [nl, nr]))
  }, [])

  useContainerSync(enabled, observeRef, syncEvents, sync)

  const avail = enabled ? availableWidth : 0
  const leftMax = computeAvailableMaxWidth(
    avail,
    left.minWidth,
    left.maxWidth,
    minCenterWidth,
    rendered[1],
  )
  const rightMax = computeAvailableMaxWidth(
    avail,
    right.minWidth,
    right.maxWidth,
    minCenterWidth,
    rendered[0],
  )

  const setLeft = useCallback((next: number, opts?: { persist?: boolean }) => {
    const { left: ls, minCenterWidth: mc, getAvailableWidth: ga } = cfgRef.current
    const max = computeAvailableMaxWidth(ga(), ls.minWidth, ls.maxWidth, mc, rendRef.current[1])
    const clamped = clampWidth(next, ls.minWidth, max)
    setPreferred(([, pr]) => [clamped, pr])
    setRendered(([, cr]) => [clamped, cr])
    if (opts?.persist !== false) {
      writeStoredWidth(ls.storageKey, clamped, ls.minWidth, ls.maxWidth)
    }
  }, [])

  const setRight = useCallback((next: number, opts?: { persist?: boolean }) => {
    const { right: rs, minCenterWidth: mc, getAvailableWidth: ga } = cfgRef.current
    const max = computeAvailableMaxWidth(ga(), rs.minWidth, rs.maxWidth, mc, rendRef.current[0])
    const clamped = clampWidth(next, rs.minWidth, max)
    setPreferred(([pl]) => [pl, clamped])
    setRendered(([cl]) => [cl, clamped])
    if (opts?.persist !== false) {
      writeStoredWidth(rs.storageKey, clamped, rs.minWidth, rs.maxWidth)
    }
  }, [])

  const resetLeft = useCallback(() => {
    const { left: ls, minCenterWidth: mc, getAvailableWidth: ga } = cfgRef.current
    const def = resolveDefault(ls.defaultWidth, ls.minWidth, ls.maxWidth)
    const max = computeAvailableMaxWidth(ga(), ls.minWidth, ls.maxWidth, mc, rendRef.current[1])
    setPreferred(([, pr]) => [def, pr])
    setRendered(([, cr]) => [clampWidth(def, ls.minWidth, max), cr])
    writeStoredWidth(ls.storageKey, def, ls.minWidth, ls.maxWidth)
  }, [])

  const resetRight = useCallback(() => {
    const { right: rs, minCenterWidth: mc, getAvailableWidth: ga } = cfgRef.current
    const def = resolveDefault(rs.defaultWidth, rs.minWidth, rs.maxWidth)
    const max = computeAvailableMaxWidth(ga(), rs.minWidth, rs.maxWidth, mc, rendRef.current[0])
    setPreferred(([pl]) => [pl, def])
    setRendered(([cl]) => [cl, clampWidth(def, rs.minWidth, max)])
    writeStoredWidth(rs.storageKey, def, rs.minWidth, rs.maxWidth)
  }, [])

  return {
    left: {
      width: rendered[0],
      preferredWidth: preferred[0],
      maxWidth: leftMax,
      setWidth: setLeft,
      resetWidth: resetLeft,
      handleProps: {
        value: rendered[0],
        min: left.minWidth,
        max: leftMax,
        edge: 'right',
        onResize: setLeft,
        onReset: resetLeft,
        step,
        shiftStep,
      },
    },
    right: {
      width: rendered[1],
      preferredWidth: preferred[1],
      maxWidth: rightMax,
      setWidth: setRight,
      resetWidth: resetRight,
      handleProps: {
        value: rendered[1],
        min: right.minWidth,
        max: rightMax,
        edge: 'left',
        onResize: setRight,
        onReset: resetRight,
        step,
        shiftStep,
      },
    },
  }
}

/**
 * Vertical drag separator with a centred rounded pill grip matching the Stage Inspector handle.
 * Hidden below `lg` (<1024 px) where side drawers stack or move into tabs/sheets.
 */
export function ResizeHandle({
  label,
  value,
  min,
  max,
  edge = 'left',
  onResize,
  onReset,
  step = DEFAULT_STEP,
  shiftStep = DEFAULT_SHIFT_STEP,
  title = 'Drag or use arrow keys to resize. Double-click to reset.',
  className,
  'data-testid': dataTestId,
  'data-resize-handle': dataResizeHandle,
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{
    pointerId: number | undefined
    startX: number
    startW: number
    latest: number
    moved: boolean
  } | null>(null)
  const rafRef = useRef(0)
  const latestPropsRef = useRef({ value, min, max, edge, onResize, step, shiftStep })
  latestPropsRef.current = { value, min, max, edge, onResize, step, shiftStep }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || (e.pointerId ?? null) !== (drag.pointerId ?? null)) return
      if (e.clientX !== drag.startX) drag.moved = true
      const cur = latestPropsRef.current
      const dir = cur.edge === 'right' ? 1 : -1
      drag.latest = drag.startW + (e.clientX - drag.startX) * dir
      if (typeof requestAnimationFrame !== 'function') {
        if (drag.moved) cur.onResize(drag.latest, { persist: false })
        return
      }
      if (rafRef.current) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        if (!dragRef.current || !dragRef.current.moved) return
        latestPropsRef.current.onResize(dragRef.current.latest, { persist: false })
      })
    }

    const finish = (e: PointerEvent, useClientX: boolean) => {
      const drag = dragRef.current
      if (!drag || (e.pointerId ?? null) !== (drag.pointerId ?? null)) return
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      const cur = latestPropsRef.current
      const didMove = drag.moved || (useClientX && e.clientX !== drag.startX)
      const dir = cur.edge === 'right' ? 1 : -1
      const finalWidth = useClientX ? drag.startW + (e.clientX - drag.startX) * dir : drag.latest
      dragRef.current = null
      document.body.style.userSelect = ''
      setDragging(false)
      if (didMove) cur.onResize(finalWidth, { persist: true })
    }

    const onUp = (e: PointerEvent) => finish(e, true)
    const onCancel = (e: PointerEvent) => finish(e, false)

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      if (dragRef.current) {
        dragRef.current = null
        document.body.style.userSelect = ''
      }
    }
  }, [])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startW: value,
      latest: value,
      moved: false,
    }
    document.body.style.userSelect = 'none'
    setDragging(true)
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Fall back to window listeners when pointer capture is unavailable.
    }
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = keyStepTarget(e.key, e.shiftKey, value, min, max, edge, step, shiftStep)
    if (next === null) return
    e.preventDefault()
    onResize(next, { persist: true })
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      title={title}
      data-testid={dataTestId}
      data-resize-handle={dataResizeHandle}
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cx(
        'group absolute top-2 bottom-2 z-20 hidden w-3 touch-none cursor-col-resize items-center justify-center rounded-full lg:flex',
        edge === 'right' ? '-right-1.5' : '-left-1.5',
        'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'h-10 w-1 rounded-full transition-[opacity,background-color]',
          dragging
            ? 'bg-accent opacity-100'
            : 'bg-line-strong opacity-45 group-hover:bg-accent group-hover:opacity-100 group-focus-visible:bg-accent group-focus-visible:opacity-100',
        )}
      />
    </div>
  )
}
