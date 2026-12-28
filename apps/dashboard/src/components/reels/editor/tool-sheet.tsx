import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { ArrowsOutLineVertical, Rows, X } from '@phosphor-icons/react'
import { cx } from '@ferrocast/ui'

const SWIPE_CLOSE_PX = 70
const FLICK_VELOCITY = 0.45

export function ToolSheet({
  isPhone,
  open,
  desktopOpen = true,
  fullHeight = false,
  onToggleFullHeight,
  toolKey,
  title,
  onClose,
  children,
}: {
  isPhone: boolean
  open: boolean
  desktopOpen?: boolean
  fullHeight?: boolean
  onToggleFullHeight?: () => void
  toolKey?: string
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const panelRef = useRef<HTMLElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const rafRef = useRef(0)

  const clearDrag = useCallback(() => {
    dragCleanupRef.current?.()
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
  }, [])

  useEffect(() => clearDrag, [clearDrag])

  useEffect(() => {
    if (!isPhone && panelRef.current) {
      panelRef.current.style.transform = ''
      panelRef.current.style.transition = ''
    }
  }, [isPhone])

  useEffect(() => {
    if (open && panelRef.current) {
      panelRef.current.style.transform = ''
      panelRef.current.style.transition = ''
    }
    if (open && scrimRef.current) {
      scrimRef.current.style.opacity = ''
      scrimRef.current.style.transition = ''
    }
  }, [open])

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!isPhone || !open) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const panel = panelRef.current
    const scrim = scrimRef.current
    if (!panel || !scrim) return

    const fromHandle = Boolean((e.target as HTMLElement).closest('[data-sheet-handle]'))
    if (!fromHandle && bodyRef.current && bodyRef.current.scrollTop > 0) return

    clearDrag()
    const st = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      vy: 0,
      offset: 0,
      latestClientY: e.clientY,
      latestClientX: e.clientX,
      active: false,
      fromHandle,
    }

    const applyFrame = () => {
      rafRef.current = 0
      if (!st.active) return
      const offset = Math.max(0, st.latestClientY - st.startY - 6)
      st.offset = offset
      panel.style.transform = `translateY(${offset}px)`
      const h = panel.offsetHeight || 360
      scrim.style.opacity = String(Math.max(0, 1 - offset / h))
    }

    const springBack = () => {
      panel.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
      panel.style.transform = 'translateY(0px)'
      scrim.style.transition = 'opacity 200ms ease-out'
      scrim.style.opacity = '1'
      setTimeout(() => {
        if (panelRef.current) {
          panelRef.current.style.transition = ''
          panelRef.current.style.transform = ''
        }
        if (scrimRef.current) {
          scrimRef.current.style.transition = ''
          scrimRef.current.style.opacity = ''
        }
      }, 260)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      dragCleanupRef.current = null
    }

    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== st.pointerId) return
      const dx = m.clientX - st.startX
      const dy = m.clientY - st.startY
      if (!st.active) {
        if (!st.fromHandle && bodyRef.current && bodyRef.current.scrollTop > 0) {
          cleanup()
          return
        }
        if (dy < -6 || Math.abs(dx) > Math.abs(dy) + 6) {
          cleanup()
          return
        }
        if (dy <= 6 || dy <= Math.abs(dx)) return
        st.active = true
        panel.style.transition = 'none'
        scrim.style.transition = 'none'
      }
      if (m.cancelable) m.preventDefault()
      const now = performance.now()
      const dt = now - st.lastTime
      if (dt > 0) {
        const instVy = (m.clientY - st.lastY) / dt
        st.vy = st.vy * 0.4 + instVy * 0.6
        st.lastY = m.clientY
        st.lastTime = now
      }
      st.latestClientX = m.clientX
      st.latestClientY = m.clientY
      if (!rafRef.current) rafRef.current = requestAnimationFrame(applyFrame)
    }

    const onUp = (u: PointerEvent) => {
      if (u.pointerId !== st.pointerId) return
      cleanup()
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
        applyFrame()
      }
      if (!st.active) return
      const effectiveVy = performance.now() - st.lastTime > 100 ? 0 : st.vy
      if (st.offset > SWIPE_CLOSE_PX || effectiveVy > FLICK_VELOCITY) {
        panel.style.transform = ''
        panel.style.transition = ''
        scrim.style.opacity = ''
        scrim.style.transition = ''
        onClose()
      } else {
        springBack()
      }
    }

    const onCancel = (c: PointerEvent) => {
      if (c.pointerId !== st.pointerId) return
      cleanup()
      if (st.active) springBack()
    }

    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  return (
    <>
      {isPhone && (
        <div
          ref={scrimRef}
          className={cx('re-scrim', open && 're-scrim-open')}
          aria-hidden="true"
          onClick={onClose}
        />
      )}
      <aside
        ref={panelRef}
        aria-label={title}
        aria-hidden={(isPhone ? !open : !desktopOpen) || undefined}
        inert={isPhone ? !open : !desktopOpen}
        className={cx(
          're-side',
          !isPhone && !desktopOpen && 're-side-closed',
          isPhone && 're-sheet',
          isPhone && open && 're-sheet-open',
        )}
        data-sheet-open={isPhone ? String(open) : undefined}
        data-left-open={!isPhone ? String(desktopOpen) : undefined}
        onPointerDown={onPointerDown}
      >
        {isPhone && (
          <div data-sheet-handle="" className="re-sheet-handle">
            <span aria-hidden="true" />
          </div>
        )}
        <header className="re-side-head">
          <h2 className="re-side-title">{title}</h2>
          <div className="re-head-actions">
            {!isPhone && onToggleFullHeight && (
              <button
                type="button"
                className="re-head-btn"
                aria-pressed={fullHeight}
                aria-label={fullHeight ? 'Normal height' : 'Full height'}
                data-tip={fullHeight ? 'Normal height' : 'Full height'}
                data-full-height-toggle="left"
                onClick={onToggleFullHeight}
              >
                {fullHeight ? (
                  <Rows size={15} aria-hidden="true" />
                ) : (
                  <ArrowsOutLineVertical size={15} aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              className="re-head-btn"
              aria-label={isPhone ? 'Close panel' : 'Hide panel'}
              data-tip={isPhone ? 'Close' : 'Hide panel'}
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div ref={bodyRef} className="re-side-body">
          <div key={toolKey ?? title} className="re-panel-frame">
            {children}
          </div>
        </div>
      </aside>
    </>
  )
}
