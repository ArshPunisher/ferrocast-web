import { useEffect, useId, useRef, type CSSProperties, type RefObject } from 'react'
import { Eye, EyeSlash, GridFour, Magnet, X } from '@phosphor-icons/react'
import { Dialog, cx, findFocusableElements } from '@ferrocast/ui'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from './backdrop'

export interface StageViewSheetProps {
  open: boolean
  onClose: () => void
  openerRef: RefObject<HTMLButtonElement | null>
  preview: boolean
  onTogglePreview: () => void
  showGrid: boolean
  onToggleGrid: () => void
  snapEnabled: boolean
  onToggleSnap: () => void
  backdrop: CanvasBackdropId
  onBackdropChange: (next: CanvasBackdropId) => void
  swatchStyle: Readonly<Record<CanvasBackdropId, CSSProperties>>
}

/**
 * Stacked-mode View bottom sheet holding Preview/Grid/Snap switches and Backdrop radio cards.
 */
export function StageViewSheet({
  open,
  onClose,
  openerRef,
  preview,
  onTogglePreview,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  backdrop,
  onBackdropChange,
  swatchStyle,
}: StageViewSheetProps) {
  const sheetPanelRef = useRef<HTMLDivElement>(null)
  const backdropRadioRefs = useRef<Array<HTMLButtonElement | null>>([])
  const backdropGroupLabelId = useId()
  const activeBackdrop = CANVAS_BACKDROPS.find((b) => b.id === backdrop) ?? CANVAS_BACKDROPS[0]!
  const wasOpenRef = useRef(false)

  useEffect(() => {
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = open
    if (!wasOpen || open) return
    const opener = openerRef.current
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (opener && opener.isConnected && (!active || active === document.body)) {
      opener.focus({ preventScroll: true })
    }
  }, [open, openerRef])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        e.stopPropagation()
        onClose()
        const opener = openerRef.current
        if (opener && opener.isConnected) {
          requestAnimationFrame(() => opener.focus({ preventScroll: true }))
        }
        return
      }
      if (e.key !== 'Tab') return
      const panel = sheetPanelRef.current
      if (!panel) return
      const items = findFocusableElements(panel).filter((el) => el.tabIndex >= 0)
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      const active = document.activeElement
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
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose, openerRef])

  const handleCloseButton = () => {
    onClose()
    const opener = openerRef.current
    if (opener && opener.isConnected) {
      requestAnimationFrame(() => opener.focus({ preventScroll: true }))
    }
  }

  return (
    <Dialog open={open} onClose={handleCloseButton} title="View" bare sheetOnMobile size="sm">
      <div
        ref={sheetPanelRef}
        className="flex max-h-full flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-[20px] border-x border-t border-line-strong bg-surface-1 px-3.5 pt-2.5 pb-[max(16px,env(safe-area-inset-bottom))]"
      >
        <div aria-hidden="true" className="mx-auto h-1 w-9 shrink-0 rounded-full bg-line-strong" />
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h2 className="font-display text-[15px] font-bold text-text">View</h2>
          <button
            type="button"
            aria-label="Close View sheet"
            onClick={handleCloseButton}
            className="fc-press inline-flex size-10 items-center justify-center rounded-[8px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 flex-col overflow-hidden rounded-[8px] border border-line bg-surface-2">
          {[
            {
              key: 'preview',
              label: 'Preview',
              checked: preview,
              onToggle: onTogglePreview,
              icon: preview ? Eye : EyeSlash,
            },
            {
              key: 'grid',
              label: 'Grid',
              checked: showGrid,
              onToggle: onToggleGrid,
              icon: GridFour,
            },
            {
              key: 'snap',
              label: 'Snap',
              checked: snapEnabled,
              onToggle: onToggleSnap,
              icon: Magnet,
            },
          ].map((item, idx) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={item.checked}
                onClick={item.onToggle}
                className={cx(
                  'flex min-h-[44px] w-full items-center justify-between gap-3 px-3 text-left text-[13px] font-medium text-text transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                  idx > 0 && 'border-t border-line',
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    size={15}
                    aria-hidden="true"
                    className={item.checked ? 'text-accent-text' : 'text-icon'}
                  />
                  <span>{item.label}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    'inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border p-0.5 transition-colors',
                    item.checked ? 'border-arc bg-arc' : 'border-line-strong bg-surface-3',
                  )}
                >
                  <span
                    className={cx(
                      'size-4 rounded-full transition-transform',
                      item.checked ? 'translate-x-4 bg-on-pick' : 'translate-x-0 bg-text-3',
                    )}
                  />
                </span>
              </button>
            )
          })}
        </div>

        <div className="shrink-0">
          <div id={backdropGroupLabelId} className="mb-1.5 text-[12px] font-semibold text-text-2">
            Backdrop
          </div>
          <div
            role="radiogroup"
            aria-labelledby={backdropGroupLabelId}
            className="grid grid-cols-2 gap-2"
          >
            {CANVAS_BACKDROPS.map((item, idx) => {
              const selected = activeBackdrop.id === item.id
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    backdropRadioRefs.current[idx] = el
                  }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onBackdropChange(item.id)}
                  onKeyDown={(e) => {
                    let nextIdx = -1
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      nextIdx = (idx + 1) % CANVAS_BACKDROPS.length
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      nextIdx = (idx - 1 + CANVAS_BACKDROPS.length) % CANVAS_BACKDROPS.length
                    } else if (e.key === 'Home') {
                      nextIdx = 0
                    } else if (e.key === 'End') {
                      nextIdx = CANVAS_BACKDROPS.length - 1
                    }
                    if (nextIdx === -1) return
                    e.preventDefault()
                    const nextItem = CANVAS_BACKDROPS[nextIdx]
                    if (!nextItem) return
                    onBackdropChange(nextItem.id)
                    backdropRadioRefs.current[nextIdx]?.focus({ preventScroll: true })
                  }}
                  className={cx(
                    'fc-press flex min-h-[44px] items-center gap-2 rounded-[8px] border px-2.5 py-2 text-left text-[13px] font-medium transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    selected
                      ? 'border-accent-line bg-accent-soft text-text'
                      : 'border-line-strong bg-surface-2 text-text hover:bg-surface-3',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-[18px] shrink-0 rounded-full border border-line-strong"
                    style={swatchStyle[item.id]}
                  />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
