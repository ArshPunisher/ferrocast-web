import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { X } from '@phosphor-icons/react'
import { IconButton, cx } from '@ferrocast/ui'

export interface StageDrawerProps {
  id: string
  open: boolean
  onClose: () => void
  side: 'left' | 'right'
  title: string
  returnFocusRef?: RefObject<HTMLElement | null> | undefined
  children: ReactNode
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function isHiddenByStyle(el: HTMLElement, root: HTMLElement): boolean {
  if (typeof getComputedStyle !== 'function') return false
  let cur: HTMLElement | null = el
  while (cur) {
    const cs = getComputedStyle(cur)
    if (cs.display === 'none' || cs.visibility === 'hidden') return true
    if (cur === root) break
    cur = cur.parentElement
  }
  return false
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter((el) => {
    if (el.tabIndex < 0) return false
    if (el.closest('[inert], [hidden], [aria-hidden="true"]')) return false
    const closedDetails = el.closest('details:not([open])')
    if (closedDetails && el.closest('summary')?.parentElement !== closedDetails) return false
    if (isHiddenByStyle(el, root)) return false
    return true
  })
}

function isInExternalOverlay(node: EventTarget | null, panel: HTMLElement): boolean {
  return (
    node instanceof HTMLElement &&
    !panel.contains(node) &&
    node.closest('[role="dialog"], [role="menu"], [data-popover-surface]') !== null
  )
}

/**
 * A plain tooltip (an (i) bubble) that focus has already left. It lingers ~120 ms after blur, and
 * Escape pressed in that window must still close the drawer instead of being swallowed by it.
 * A tooltip stays "nested" only while its own anchor button holds focus.
 */
function isStaleTooltip(el: Element): boolean {
  if (el.getAttribute('role') !== 'tooltip' || !el.id) return false
  const active = document.activeElement
  return !(active instanceof HTMLElement && active.getAttribute('aria-describedby') === el.id)
}

/**
 * Compact-viewport (< 1024 px) drawer for the dock and inspector.
 * Uses solid token surfaces (no backdrop-filter), traps Tab focus, and closes on Escape.
 */
export function StageDrawer({
  id,
  open,
  onClose,
  side,
  title,
  returnFocusRef,
  children,
}: StageDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const explicitReturn = returnFocusRef?.current ?? null

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const openPanel = panelRef.current
    const activeEl = document.activeElement
    const alreadyFocusedInside =
      openPanel !== null &&
      activeEl instanceof HTMLElement &&
      activeEl !== openPanel &&
      openPanel.contains(activeEl)
    if (!openPanel || (!alreadyFocusedInside && !isInExternalOverlay(activeEl, openPanel))) {
      const initialTarget = closeRef.current ?? openPanel
      initialTarget?.focus({ preventScroll: true })
    }

    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const panel = panelRef.current
      if (!panel) return
      const openNested = [
        ...document.body.querySelectorAll('[role="dialog"], [role="menu"], [data-popover-surface]'),
      ].some((el) => el !== panel && !isStaleTooltip(el))
      if (openNested) return
      e.preventDefault()
      e.stopPropagation()
      onCloseRef.current()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const active = document.activeElement
      if (isInExternalOverlay(active, panel)) return
      const items = getFocusable(panel)
      if (items.length === 0) {
        e.preventDefault()
        panel.focus({ preventScroll: true })
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      if (!panel.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus({ preventScroll: true })
        return
      }
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus({ preventScroll: true })
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus({ preventScroll: true })
      }
    }

    const onFocusIn = (e: FocusEvent) => {
      const panel = panelRef.current
      if (!panel) return
      const target = e.target
      if (!(target instanceof Node) || panel.contains(target)) return
      if (isInExternalOverlay(target, panel)) return
      const items = getFocusable(panel)
      ;(items[0] ?? panel).focus({ preventScroll: true })
    }

    document.addEventListener('keydown', onEscape)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('focusin', onFocusIn)

    return () => {
      document.removeEventListener('keydown', onEscape)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('focusin', onFocusIn)
      document.body.style.overflow = prevOverflow
      const restore = explicitReturn ?? prevFocus
      if (restore && restore.isConnected) {
        restore.focus({ preventScroll: true })
      }
    }
  }, [open, returnFocusRef])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className={cx('fixed inset-0 z-50 flex', side === 'right' ? 'justify-end' : 'justify-start')}
      data-stage-drawer-backdrop={side}
    >
      <div aria-hidden="true" onClick={() => onClose()} className="fixed inset-0 bg-bg/85" />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx(
          'relative z-10 flex h-full w-[min(21rem,calc(100vw-0.75rem))] max-w-full flex-col border-line-strong bg-surface-1 shadow-pop focus:outline-none',
          side === 'left' ? 'border-r' : 'border-l',
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
          <h2 className="truncate font-display text-[16px] font-extrabold text-text">{title}</h2>
          <IconButton
            ref={closeRef}
            size="sm"
            variant="ghost"
            label={`Close ${title.toLowerCase()}`}
            onClick={() => onClose()}
          >
            <X size={16} weight="bold" />
          </IconButton>
        </div>
        <div className="fc-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3.5">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
