import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import {
  ArrowArcLeft,
  CaretLeft,
  Check,
  DotsThree,
  Keyboard as KeyboardIcon,
  LinkSimple,
  SlidersHorizontal,
  Stack,
} from '@phosphor-icons/react'
import type { Overlay } from '@ferrocast/api'
import { Button, Dialog, Kbd, PopoverSurface, cx, findFocusableElements } from '@ferrocast/ui'
import { href } from '../../lib/router'
import { ObsIcon, SecretUrl } from '../obs'
import { useStageBarDensity } from './stage-density'
import { focusInitialMenuItem, handleMenuListKeyDown } from './stage-menu'

export interface StageTopBarProps {
  overlay: Overlay
  dirty: boolean
  saving: boolean
  saveError: string | null
  onSave: () => void
  onDiscard: () => void
  usesObs: boolean
  addingToObs: boolean
  onAddToObs: () => void
  onAddToStudio: () => void
  isCompact: boolean
  layersOpen: boolean
  inspectorOpen: boolean
  onToggleLayers: () => void
  onToggleInspector: () => void
  layersButtonRef?: RefObject<HTMLButtonElement | null> | undefined
  inspectorButtonRef?: RefObject<HTMLButtonElement | null> | undefined
  statusBarRef?: RefObject<HTMLDivElement | null> | undefined
}

function readIsMobile(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.matchMedia === 'function') {
    return !window.matchMedia('(min-width: 640px)').matches
  }
  return window.innerWidth > 0 && window.innerWidth < 640
}

const STAGE_SHORTCUTS = [
  ['Nudge layer 1 px', 'Arrows'],
  ['Nudge layer 10 px', 'Shift + Arrows'],
  ['Resize layer', 'Alt + Arrows'],
  ['Remove layer', 'Delete'],
  ['Zoom in / out / Fit', 'Ctrl/Cmd + +, -, 0'],
  ['Undo / Redo', 'Ctrl/Cmd + Z / Shift+Z'],
] as const

/**
 * Slim top bar for the Stage overlay editor (screen S1):
 * - Desktop / tablet (>= 640 px): back navigation, overlay title & size chip, compact drawer
 *   triggers below 1024 px, inline Saved/Unsaved/Retry status, Stream URL popover, and the single
 *   primary Add to OBS / Studio CTA.
 * - Mobile (< 640 px): visual-order DOM rows with back, truncating title, single-slot Saved or
 *   amber-dot Save button (leaving >= 45 px for title), overflow menu (Stream URL, Shortcuts & help,
 *   Discard, canvas size), compact primary CTA, and a full-width 44 px Layers | Inspector switcher.
 */
export function StageTopBar({
  overlay,
  dirty,
  saving,
  saveError,
  onSave,
  onDiscard,
  usesObs,
  addingToObs,
  onAddToObs,
  onAddToStudio,
  isCompact,
  layersOpen,
  inspectorOpen,
  onToggleLayers,
  onToggleInspector,
  layersButtonRef,
  inspectorButtonRef,
  statusBarRef,
}: StageTopBarProps) {
  const density = useStageBarDensity()
  const isStacked = density === 'stacked'
  const [isMobile, setIsMobile] = useState(readIsMobile)
  const showMoreMenu = isMobile || isStacked
  const [urlOpen, setUrlOpen] = useState(false)
  const [urlAnchor, setUrlAnchor] = useState<'button' | 'more'>('button')
  const [moreOpen, setMoreOpen] = useState(false)
  const [moreOpenFocus, setMoreOpenFocus] = useState<'first' | 'last'>('first')
  const [helpOpen, setHelpOpen] = useState(false)

  const urlBtnRef = useRef<HTMLButtonElement>(null)
  const urlDialogRef = useRef<HTMLElement>(null)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const sync = () => {
      setIsMobile(readIsMobile())
    }
    sync()
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 640px)') : null
    mq?.addEventListener('change', sync)
    window.addEventListener('resize', sync)
    return () => {
      mq?.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])

  useEffect(() => {
    if (!showMoreMenu) setMoreOpen(false)
    if (!isStacked) setHelpOpen(false)
  }, [showMoreMenu, isStacked])

  const closeMoreMenu = (restoreFocus: boolean) => {
    setMoreOpen(false)
    if (restoreFocus) moreBtnRef.current?.focus({ preventScroll: true })
  }

  const handleMoreTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    setUrlOpen(false)
    setMoreOpenFocus(e.key === 'ArrowUp' ? 'last' : 'first')
    setMoreOpen(true)
  }

  const handleUrlDialogKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    const items = findFocusableElements(urlDialogRef.current)
    if (items.length === 0) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || !urlDialogRef.current?.contains(active))) {
      e.preventDefault()
      last?.focus({ preventScroll: true })
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first?.focus({ preventScroll: true })
    }
  }

  const titleAndBack = (
    <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-initial sm:gap-2">
      <a
        href={href({ name: 'overlays' })}
        className="fc-press inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:size-7 sm:rounded-[6px]"
        aria-label="Back to overlays"
      >
        <CaretLeft size={16} />
      </a>
      <h1
        title={overlay.name}
        className="min-w-0 flex-1 truncate font-display text-[14px] font-bold tracking-tight text-text sm:max-w-[20rem] sm:flex-initial sm:text-[15px]"
      >
        {overlay.name}
      </h1>
      {!isMobile && (
        <span
          data-testid="stage-size-chip"
          className="hidden shrink-0 rounded-[6px] border border-line bg-inset px-2 py-0.5 font-mono text-[11.5px] font-semibold text-text-2 tabular-nums sm:inline-flex"
        >
          {overlay.width} × {overlay.height}
        </span>
      )}
    </div>
  )

  const panelSwitchGroup = isCompact ? (
    <div
      role="group"
      aria-label="Editor panels"
      className={cx(
        'grid w-full grid-cols-2 rounded-control border border-line-strong bg-surface-2 p-0.5',
        !isMobile &&
          'sm:flex sm:w-auto sm:items-center sm:gap-1 sm:border-0 sm:bg-transparent sm:p-0',
      )}
    >
      <button
        ref={layersButtonRef}
        type="button"
        aria-expanded={layersOpen}
        aria-controls="stage-layers-drawer"
        onClick={onToggleLayers}
        className={cx(
          'fc-press relative inline-flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:h-7 sm:min-h-0 sm:rounded-[6px] sm:border',
          layersOpen
            ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)] sm:border-line-strong sm:bg-surface-3 sm:shadow-none'
            : 'text-text-2 hover:bg-surface-3 hover:text-text sm:border-line-strong sm:bg-surface-1 sm:hover:bg-surface-2',
        )}
      >
        <Stack
          size={15}
          aria-hidden="true"
          className={cx('shrink-0', layersOpen ? 'text-accent-text sm:text-icon' : 'text-icon')}
        />
        <span>Layers</span>
      </button>
      <button
        ref={inspectorButtonRef}
        type="button"
        aria-expanded={inspectorOpen}
        aria-controls="stage-inspector-drawer"
        onClick={onToggleInspector}
        className={cx(
          'fc-press relative inline-flex h-11 min-h-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:h-7 sm:min-h-0 sm:rounded-[6px] sm:border',
          inspectorOpen
            ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)] sm:border-line-strong sm:bg-surface-3 sm:shadow-none'
            : 'text-text-2 hover:bg-surface-3 hover:text-text sm:border-line-strong sm:bg-surface-1 sm:hover:bg-surface-2',
        )}
      >
        <SlidersHorizontal
          size={15}
          aria-hidden="true"
          className={cx('shrink-0', inspectorOpen ? 'text-accent-text sm:text-icon' : 'text-icon')}
        />
        <span>Inspector</span>
      </button>
    </div>
  ) : null

  const statusBlock = (
    <div
      ref={statusBarRef}
      data-testid="overlay-status-bar"
      className={cx(
        'flex min-h-7 shrink-0 items-center gap-1 sm:ml-auto sm:gap-1.5',
        saveError ? 'w-full flex-wrap sm:w-auto' : 'flex-nowrap',
      )}
    >
      {saveError ? (
        <>
          <span
            role="alert"
            title={saveError}
            className="inline-flex min-h-7 max-w-full items-center rounded-[6px] border border-danger/40 bg-danger-soft px-2 py-1 text-[12px] leading-snug font-semibold break-words text-danger sm:max-w-[26rem]"
          >
            {saveError}
          </span>
          <Button
            size="xs"
            variant="outline"
            busy={saving}
            onClick={onSave}
            className="max-sm:h-10 max-sm:min-h-[40px] max-sm:rounded-[8px]! max-sm:px-3"
          >
            Retry
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={saving}
            onClick={onDiscard}
            className="max-sm:h-10 max-sm:min-h-[40px] max-sm:rounded-[8px]! max-sm:px-3"
          >
            Discard
          </Button>
        </>
      ) : dirty ? (
        isMobile ? (
          <>
            <span role="status" aria-live="polite" className="sr-only">
              Unsaved
            </span>
            <Button
              size="xs"
              variant="outline"
              busy={saving}
              onClick={onSave}
              icon={
                <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-warn" />
              }
              className="h-10! min-h-[40px] rounded-[8px]! border-warn/45! bg-warn-soft/50! px-2! text-[12px]! text-text! hover:bg-warn-soft!"
            >
              Save
            </Button>
          </>
        ) : (
          <>
            <span
              role="status"
              aria-live="polite"
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-transparent bg-warn-soft px-2 text-[12px] font-semibold text-warn"
            >
              <span>Unsaved</span>
            </span>
            <Button size="xs" variant="ghost" disabled={saving} onClick={onDiscard}>
              Discard
            </Button>
            <Button size="xs" variant="outline" busy={saving} onClick={onSave}>
              Save
            </Button>
          </>
        )
      ) : (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-transparent px-1 text-[12px] font-semibold text-ok sm:gap-1 sm:bg-ok-soft sm:px-2"
        >
          <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-ok sm:hidden" />
          <Check size={12} weight="bold" aria-hidden="true" className="hidden sm:inline-flex" />
          <span>Saved</span>
        </span>
      )}
    </div>
  )

  const rightActions = (
    <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
      {showMoreMenu && (
        <>
          <button
            ref={moreBtnRef}
            type="button"
            aria-label="More scene actions"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => {
              setUrlOpen(false)
              setMoreOpenFocus('first')
              setMoreOpen((v) => !v)
            }}
            onKeyDown={handleMoreTriggerKeyDown}
            className="fc-press inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:size-7 sm:rounded-[6px]"
          >
            <DotsThree size={20} weight="bold" aria-hidden="true" />
          </button>

          <PopoverSurface
            open={moreOpen}
            onClose={(reason) => closeMoreMenu(reason === 'escape' || reason === 'tab')}
            anchorRef={moreBtnRef}
            surfaceRef={moreMenuRef}
            placement="bottom"
            align="end"
            gap={6}
            edgePadding={8}
            closeOnTab
            focusOnOpen="surface"
            tabIndex={-1}
            onFocus={(e) => {
              if (e.target === moreMenuRef.current) {
                focusInitialMenuItem(moreMenuRef.current, moreOpenFocus)
              }
            }}
            role="menu"
            aria-label="Scene overflow menu"
            onKeyDown={(e) => handleMenuListKeyDown(e, moreMenuRef.current)}
            className="min-w-[12rem] rounded-[10px] border border-line-strong bg-surface-1 p-1.5 shadow-pop focus:outline-none"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false)
                setUrlAnchor('more')
                setUrlOpen(true)
              }}
              className="flex min-h-[40px] w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[13px] font-medium text-text hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
            >
              <LinkSimple size={15} className="shrink-0 text-icon" aria-hidden="true" />
              <span>Stream URL</span>
            </button>
            {isStacked && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  moreBtnRef.current?.focus({ preventScroll: true })
                  setHelpOpen(true)
                }}
                className="flex min-h-[40px] w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[13px] font-medium text-text hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
              >
                <KeyboardIcon size={15} className="shrink-0 text-icon" aria-hidden="true" />
                <span>Shortcuts &amp; help</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={(!dirty && !saveError) || saving}
              onClick={() => {
                closeMoreMenu(true)
                onDiscard()
              }}
              className="flex min-h-[40px] w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[13px] font-medium text-text hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ArrowArcLeft size={15} className="shrink-0 text-icon" aria-hidden="true" />
              <span>Discard</span>
            </button>
            <div role="separator" className="my-1 h-px bg-line" />
            <div
              role="none"
              className="flex items-center justify-between gap-3 px-2.5 pt-1 pb-0.5 text-[12px] text-text-3"
            >
              <span>Canvas</span>
              <span className="font-mono text-[11.5px] font-semibold text-text tabular-nums">
                {overlay.width} × {overlay.height}
              </span>
            </div>
          </PopoverSurface>
        </>
      )}

      {!showMoreMenu && (
        <Button
          ref={urlBtnRef}
          size="xs"
          variant="ghost"
          icon={<LinkSimple size={14} />}
          aria-expanded={urlOpen && urlAnchor === 'button'}
          aria-haspopup="dialog"
          onClick={() => {
            setMoreOpen(false)
            setUrlAnchor('button')
            setUrlOpen((v) => !v)
          }}
        >
          Stream URL
        </Button>
      )}

      <PopoverSurface
        open={urlOpen}
        onClose={(reason) => {
          setUrlOpen(false)
          if (reason === 'escape') {
            const target = urlAnchor === 'more' ? moreBtnRef.current : urlBtnRef.current
            target?.focus({ preventScroll: true })
          }
        }}
        anchorRef={urlAnchor === 'more' ? moreBtnRef : urlBtnRef}
        surfaceRef={urlDialogRef}
        placement="bottom"
        align="end"
        gap={6}
        edgePadding={8}
        focusOnOpen="first"
        role="dialog"
        aria-label="Stream browser source URL"
        onKeyDown={handleUrlDialogKeyDown}
        className="w-[min(24rem,calc(100vw-1rem))] rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
      >
        <div className="flex flex-col gap-2">
          <p className="text-[12px] font-semibold text-text">Overlay browser source URL</p>
          <SecretUrl url={overlay.url} />
        </div>
      </PopoverSurface>

      {usesObs ? (
        <Button
          size="xs"
          variant="primary"
          icon={<ObsIcon size={13} />}
          busy={addingToObs}
          onClick={onAddToObs}
          className="max-sm:h-10 max-sm:min-h-[40px] max-sm:rounded-[8px]! max-sm:px-2.5 max-sm:text-[12.5px]"
        >
          Add to OBS
        </Button>
      ) : (
        <Button
          size="xs"
          variant="primary"
          onClick={onAddToStudio}
          className="max-sm:h-10 max-sm:min-h-[40px] max-sm:rounded-[8px]! max-sm:px-2.5 max-sm:text-[12.5px]"
        >
          Add to Studio
        </Button>
      )}
    </div>
  )

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1.5 rounded-panel border border-line bg-surface-1 px-2 py-1.5 shadow-1 sm:gap-x-3 sm:px-3">
        {isMobile ? (
          <>
            <div className="flex w-full min-w-0 items-center gap-1">
              {titleAndBack}
              {!saveError && statusBlock}
              {rightActions}
            </div>
            {saveError && statusBlock}
            {panelSwitchGroup}
          </>
        ) : (
          <>
            {titleAndBack}
            {panelSwitchGroup}
            {statusBlock}
            {rightActions}
          </>
        )}
      </header>

      <Dialog
        open={helpOpen}
        onClose={() => {
          setHelpOpen(false)
          requestAnimationFrame(() => moreBtnRef.current?.focus({ preventScroll: true }))
        }}
        title="Shortcuts & help"
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <section aria-label="Stage keyboard shortcuts" className="flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold text-text">Stage keyboard shortcuts</h3>
            <p className="text-[12.5px] leading-relaxed text-text-2">
              Drag layers to align with canvas and neighbour guides.
            </p>
            <ul className="flex flex-col divide-y divide-line rounded-control border border-line bg-surface-2">
              {STAGE_SHORTCUTS.map(([action, shortcut]) => (
                <li
                  key={action}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]"
                >
                  <span className="text-text-2">{action}</span>
                  <Kbd>{shortcut}</Kbd>
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-label="Alert testing"
            className="rounded-control border border-line bg-inset px-3 py-2.5"
          >
            <h3 className="text-[13px] font-semibold text-text">Editor preview vs live stream</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">
              Test previews an alert only inside this editor canvas. Send pushes a real test alert
              through the stream queue to connected overlays.
            </p>
          </section>
        </div>
      </Dialog>
    </>
  )
}
