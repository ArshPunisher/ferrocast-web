import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import {
  ArrowArcLeft,
  CaretLeft,
  Check,
  DotsThree,
  LinkSimple,
  SlidersHorizontal,
  Stack,
} from '@phosphor-icons/react'
import type { Overlay } from '@ferrocast/api'
import { Button, PopoverSurface, cx } from '@ferrocast/ui'
import { href } from '../../lib/router'
import { ObsIcon, SecretUrl } from '../obs'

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

/**
 * Slim top bar for the Stage overlay editor (screen S1):
 * - Desktop / tablet (>= 640 px): back navigation, overlay title & size chip, compact drawer
 *   triggers below 1024 px, inline Saved/Unsaved/Retry status, Stream URL popover, and the single
 *   primary Add to OBS / Studio CTA.
 * - Mobile (< 640 px): compact two-row header with back, truncating title, status dot + text,
 *   overflow menu (Stream URL, Discard, canvas size), compact Add to OBS, and a full-width
 *   44 px segmented Layers | Inspector row.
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
  const [urlOpen, setUrlOpen] = useState(false)
  const [urlAnchor, setUrlAnchor] = useState<'button' | 'more'>('button')
  const [moreOpen, setMoreOpen] = useState(false)
  const urlBtnRef = useRef<HTMLButtonElement>(null)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(min-width: 640px)')
    const onChange = () => {
      if (mq.matches) setMoreOpen(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const closeMoreMenu = (restoreFocus: boolean) => {
    setMoreOpen(false)
    if (restoreFocus) moreBtnRef.current?.focus({ preventScroll: true })
  }

  const handleMoreMenuKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const items = Array.from(
      moreMenuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    )
    if (items.length === 0) return
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      items[(idx + 1) % items.length]?.focus({ preventScroll: true })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      items[(idx - 1 + items.length) % items.length]?.focus({ preventScroll: true })
    } else if (e.key === 'Home') {
      e.preventDefault()
      items[0]?.focus({ preventScroll: true })
    } else if (e.key === 'End') {
      e.preventDefault()
      items[items.length - 1]?.focus({ preventScroll: true })
    }
  }

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1.5 rounded-panel border border-line bg-surface-1 px-2 py-1.5 shadow-1 sm:gap-x-3 sm:px-3">
      <div className="order-1 flex min-w-0 flex-1 items-center gap-1 sm:flex-initial sm:gap-2">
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
        <span
          data-testid="stage-size-chip"
          className="hidden shrink-0 rounded-[6px] border border-line bg-inset px-2 py-0.5 font-mono text-[11.5px] font-semibold text-text-2 tabular-nums sm:inline-flex"
        >
          {overlay.width} × {overlay.height}
        </span>
      </div>

      {isCompact && (
        <div
          role="group"
          aria-label="Editor panels"
          className="order-4 grid w-full basis-full grid-cols-2 rounded-control border border-line-strong bg-surface-2 p-0.5 sm:order-2 sm:flex sm:w-auto sm:basis-auto sm:items-center sm:gap-1 sm:border-0 sm:bg-transparent sm:p-0"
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
              className={cx(
                'shrink-0',
                inspectorOpen ? 'text-accent-text sm:text-icon' : 'text-icon',
              )}
            />
            <span>Inspector</span>
          </button>
        </div>
      )}

      <div
        ref={statusBarRef}
        data-testid="overlay-status-bar"
        className={cx(
          'flex min-h-7 shrink-0 items-center gap-1 sm:order-3 sm:ml-auto sm:gap-1.5',
          saveError
            ? 'order-3 w-full basis-full flex-wrap sm:w-auto sm:basis-auto'
            : 'order-2 flex-nowrap',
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
          <>
            <span
              role="status"
              aria-live="polite"
              className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-transparent px-1 text-[12px] font-semibold text-warn sm:bg-warn-soft sm:px-2"
            >
              <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-warn sm:hidden" />
              <span>Unsaved</span>
            </span>
            <span className="hidden sm:inline-flex">
              <Button size="xs" variant="ghost" disabled={saving} onClick={onDiscard}>
                Discard
              </Button>
            </span>
            <Button
              size="xs"
              variant="outline"
              busy={saving}
              onClick={onSave}
              className="max-sm:h-10 max-sm:min-h-[40px] max-sm:rounded-[8px]! max-sm:px-2 max-sm:text-[12px]"
            >
              Save
            </Button>
          </>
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

      <div className="order-2 flex shrink-0 items-center gap-1 sm:order-4 sm:gap-1.5">
        <button
          ref={moreBtnRef}
          type="button"
          aria-label="More scene actions"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => {
            setUrlOpen(false)
            setMoreOpen((v) => !v)
          }}
          className="fc-press inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:hidden"
        >
          <DotsThree size={20} weight="bold" aria-hidden="true" />
        </button>

        <PopoverSurface
          open={moreOpen}
          onClose={(reason) =>
            closeMoreMenu(reason === 'escape' || reason === 'tab')
          }
          anchorRef={moreBtnRef}
          surfaceRef={moreMenuRef}
          placement="bottom"
          align="end"
          gap={6}
          edgePadding={8}
          closeOnTab
          focusOnOpen="first"
          role="menu"
          aria-label="Scene overflow menu"
          onKeyDown={handleMoreMenuKeyDown}
          className="min-w-[11.5rem] rounded-[10px] border border-line-strong bg-surface-1 p-1.5 shadow-pop"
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
          <div className="mt-1 flex items-center justify-between gap-3 border-t border-line px-2.5 pt-2 pb-1 text-[12px] text-text-3">
            <span>Canvas</span>
            <span className="font-mono text-[11.5px] font-semibold text-text tabular-nums">
              {overlay.width} × {overlay.height}
            </span>
          </div>
        </PopoverSurface>

        <span className="hidden sm:inline-flex">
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
        </span>

        <PopoverSurface
          open={urlOpen}
          onClose={(reason) => {
            setUrlOpen(false)
            if (reason === 'escape' || reason === 'tab') {
              const target = urlAnchor === 'more' ? moreBtnRef.current : urlBtnRef.current
              target?.focus({ preventScroll: true })
            }
          }}
          anchorRef={urlAnchor === 'more' ? moreBtnRef : urlBtnRef}
          placement="bottom"
          align="end"
          gap={6}
          edgePadding={8}
          focusOnOpen="first"
          role="dialog"
          aria-label="Stream browser source URL"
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
    </header>
  )
}
