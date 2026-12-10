import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cx } from '@ferrocast/ui'
import {
  clampDock,
  clampDockPair,
  dockKeyTarget,
  readDock,
  saveDock,
  type DockSpec,
} from '../../lib/dock-size'

export type DockResizeHandler = (w: number, other: number, opts?: { save?: boolean }) => void

/** A dock's width, kept in this browser, and the room it has to share with the other dock. */
export function useDockWidth(spec: DockSpec): {
  width: number
  set: DockResizeHandler
  /** The usual width (held to the room the other column leaves); the usual width is what is saved. */
  reset: (otherWidth?: number) => void
} {
  const { key, def, min, max, stageShare } = spec
  const full = useMemo<DockSpec>(
    () => (stageShare === undefined ? { key, def, min, max } : { key, def, min, max, stageShare }),
    [key, def, min, max, stageShare],
  )
  const [width, setWidth] = useState(() => readDock(spec))
  const set = useCallback<DockResizeHandler>(
    (w, other, opts) => {
      if (window.innerWidth < 1024) return
      const next = clampDock(full, w, other, window.innerWidth - navWidth())
      setWidth(next)
      if (opts?.save !== false) saveDock(full, next)
    },
    [full],
  )
  const reset = useCallback(
    (other = 0) => {
      const room = window.innerWidth < 1024 ? Infinity : window.innerWidth - navWidth()
      setWidth(clampDock(full, def, other, room))
      saveDock(full, def)
    },
    [full, def],
  )
  return { width, set, reset }
}

/** Manages both Alert docks together so viewport shrinks and sidebar toggles clamp them in one pass. */
export function useDockPair(leftSpec: DockSpec, rightSpec: DockSpec, minWindow = 1024) {
  const left = useDockWidth(leftSpec)
  const right = useDockWidth(rightSpec)
  const refs = useRef({
    leftSpec,
    rightSpec,
    lw: left.width,
    rw: right.width,
    setLeft: left.set,
    setRight: right.set,
  })
  refs.current = {
    leftSpec,
    rightSpec,
    lw: left.width,
    rw: right.width,
    setLeft: left.set,
    setRight: right.set,
  }

  // Before the first paint, so a window that cannot hold the usual width never shows it.
  useLayoutEffect(() => {
    const fit = () => {
      // Below `minWindow` the columns are not shown at all: leave them be.
      if (window.innerWidth < minWindow) return
      const { leftSpec: ls, rightSpec: rs, lw, rw, setLeft, setRight } = refs.current
      // From what the person chose (saved, or the usual width), not from what a squeeze left on
      // screen: the width comes back when the room does.
      const [nl, nr] = clampDockPair(
        ls,
        rs,
        readDock(ls),
        readDock(rs),
        window.innerWidth - navWidth(),
      )
      // A squeeze shrinks what is on screen but is not written down: the saved width is the
      // person's choice, and it comes back when there is room again.
      if (nl !== lw) setLeft(nl, nr, { save: false })
      if (nr !== rw) setRight(nr, nl, { save: false })
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('fc:nav-width-change', fit)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('fc:nav-width-change', fit)
    }
  }, [minWindow])

  return { left, right }
}

/** The sidebar's width now (measured or converted using root font size): what the editor does not get. */
export function navWidth(): number {
  const aside =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('aside[aria-label="Sidebar"]')
      : null
  if (aside) {
    const w = aside.getBoundingClientRect().width
    if (w > 0) return Math.round(w)
  }
  const cs = getComputedStyle(document.documentElement)
  const v = cs.getPropertyValue('--fc-nav-w').trim()
  if (v.endsWith('rem')) {
    const rem = parseFloat(cs.fontSize) || 16
    return parseFloat(v) * rem
  }
  if (v.endsWith('px')) return parseFloat(v)
  return 60
}

/**
 * The drag handle on a dock's inner edge: a focusable separator. Drag with the mouse or
 * touch, arrows (Shift for bigger steps), Home and End; double-click gives the default width.
 */
export function DockHandle({
  spec,
  label,
  width,
  otherWidth,
  growsRight,
  onResize,
  onReset,
  autoFit = true,
  className,
}: {
  spec: DockSpec
  label: string
  width: number
  otherWidth: number
  /** 1 for the left dock (dragging right grows it), -1 for the right dock. */
  growsRight: 1 | -1
  onResize: DockResizeHandler
  onReset: () => void
  autoFit?: boolean
  className?: string
}) {
  const drag = useRef<{ x: number; w: number; latest: number } | null>(null)
  const raf = useRef(0)
  const [active, setActive] = useState(false)
  const stateRef = useRef({ spec, width, otherWidth, growsRight, onResize })
  stateRef.current = { spec, width, otherWidth, growsRight, onResize }

  // A window that shrinks (or a sidebar that unfolds) under a wide dock pulls it in.
  useEffect(() => {
    if (!autoFit) return
    const onWin = () => {
      if (window.innerWidth < 1024) return
      const cur = stateRef.current
      const fit = clampDock(cur.spec, cur.width, cur.otherWidth, window.innerWidth - navWidth())
      if (fit !== cur.width) cur.onResize(fit, cur.otherWidth)
    }
    onWin()
    window.addEventListener('resize', onWin)
    window.addEventListener('fc:nav-width-change', onWin)
    return () => {
      window.removeEventListener('resize', onWin)
      window.removeEventListener('fc:nav-width-change', onWin)
    }
  }, [autoFit])

  useEffect(
    () => () => {
      if (raf.current) cancelAnimationFrame(raf.current)
      delete document.body.dataset.dockDrag
    },
    [],
  )

  const finishDrag = (finalWidth: number) => {
    if (raf.current) {
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
    drag.current = null
    delete document.body.dataset.dockDrag
    setActive(false)
    stateRef.current.onResize(finalWidth, stateRef.current.otherWidth, { save: true })
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={spec.min}
      aria-valuemax={spec.max}
      tabIndex={0}
      title="Drag to resize. Double-click for the usual width."
      data-dock-handle={growsRight === 1 ? 'left' : 'right'}
      onPointerDown={(e) => {
        e.preventDefault()
        drag.current = { x: e.clientX, w: width, latest: width }
        e.currentTarget.setPointerCapture?.(e.pointerId)
        document.body.dataset.dockDrag = '1'
        setActive(true)
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        drag.current.latest =
          drag.current.w + (e.clientX - drag.current.x) * stateRef.current.growsRight
        if (typeof requestAnimationFrame !== 'function') {
          stateRef.current.onResize(drag.current.latest, stateRef.current.otherWidth, {
            save: false,
          })
          return
        }
        if (raf.current) return
        raf.current = requestAnimationFrame(() => {
          raf.current = 0
          if (!drag.current) return
          stateRef.current.onResize(drag.current.latest, stateRef.current.otherWidth, {
            save: false,
          })
        })
      }}
      onPointerUp={(e) => {
        if (!drag.current) return
        const finalWidth =
          drag.current.w + (e.clientX - drag.current.x) * stateRef.current.growsRight
        finishDrag(finalWidth)
      }}
      onPointerCancel={() => {
        if (!drag.current) return
        finishDrag(drag.current.latest)
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const next = dockKeyTarget(spec, e.key, e.shiftKey, width, growsRight)
        if (next === null) return
        e.preventDefault()
        onResize(next, otherWidth, { save: true })
      }}
      className={cx(
        'group absolute inset-y-0 z-10 hidden w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none lg:flex',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          'h-full w-px bg-line transition-colors group-hover:w-0.5 group-hover:bg-accent group-focus-visible:w-0.5 group-focus-visible:bg-accent',
          active && 'w-0.5 bg-accent',
        )}
      />
    </div>
  )
}
