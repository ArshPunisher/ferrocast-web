import { useRef, useState, type RefObject } from 'react'
import { CaretLeft, Check, LinkSimple, SlidersHorizontal, Stack } from '@phosphor-icons/react'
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
 * Slim single-row top bar for the Stage overlay editor (screen S1): back navigation,
 * overlay title & size chip, compact drawer triggers below 1024 px, inline Saved/Unsaved/Retry
 * status, Stream URL popover, and the single primary Add to OBS / Studio CTA.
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
  const urlBtnRef = useRef<HTMLButtonElement>(null)

  return (
    <header className="flex shrink-0 flex-col items-stretch gap-x-3 gap-y-1.5 rounded-panel border border-line bg-surface-1 px-2.5 py-1.5 shadow-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-3">
      <div className="flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1">
        <a
          href={href({ name: 'overlays' })}
          className="fc-press inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          aria-label="Back to overlays"
        >
          <CaretLeft size={16} />
        </a>
        <h1
          title={overlay.name}
          className="min-w-0 max-w-[12rem] truncate font-display text-[15px] font-bold tracking-tight text-text sm:flex-initial sm:max-w-[20rem]"
        >
          {overlay.name}
        </h1>
        <span
          data-testid="stage-size-chip"
          className="shrink-0 rounded-[6px] border border-line bg-inset px-2 py-0.5 font-mono text-[11.5px] font-semibold text-text-2 tabular-nums"
        >
          {overlay.width} × {overlay.height}
        </span>

        {isCompact && (
          <div className="flex items-center gap-1" role="group" aria-label="Editor panels">
            <Button
              ref={layersButtonRef}
              size="xs"
              variant="outline"
              icon={<Stack size={14} />}
              aria-expanded={layersOpen}
              aria-controls="stage-layers-drawer"
              onClick={onToggleLayers}
              className={cx(layersOpen && 'bg-surface-3 border-line-strong text-text')}
            >
              Layers
            </Button>
            <Button
              ref={inspectorButtonRef}
              size="xs"
              variant="outline"
              icon={<SlidersHorizontal size={14} />}
              aria-expanded={inspectorOpen}
              aria-controls="stage-inspector-drawer"
              onClick={onToggleInspector}
              className={cx(inspectorOpen && 'bg-surface-3 border-line-strong text-text')}
            >
              Inspector
            </Button>
          </div>
        )}
      </div>

      <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
        <div
          ref={statusBarRef}
          data-testid="overlay-status-bar"
          className={cx(
            'flex min-h-7 flex-wrap items-center gap-1.5',
            !saveError && 'sm:flex-nowrap',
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
              <Button size="xs" variant="outline" busy={saving} onClick={onSave}>
                Retry
              </Button>
              <Button size="xs" variant="ghost" disabled={saving} onClick={onDiscard}>
                Discard
              </Button>
            </>
          ) : dirty ? (
            <>
              <span
                role="status"
                aria-live="polite"
                className="inline-flex h-7 items-center rounded-[6px] border border-transparent bg-warn-soft px-2 text-[12px] font-semibold text-warn"
              >
                Unsaved
              </span>
              <Button size="xs" variant="ghost" disabled={saving} onClick={onDiscard}>
                Discard
              </Button>
              <Button size="xs" variant="outline" busy={saving} onClick={onSave}>
                Save
              </Button>
            </>
          ) : (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-transparent bg-ok-soft px-2 text-[12px] font-semibold text-ok"
            >
              <Check size={12} weight="bold" aria-hidden="true" />
              Saved
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            ref={urlBtnRef}
            size="xs"
            variant="ghost"
            icon={<LinkSimple size={14} />}
            aria-expanded={urlOpen}
            aria-haspopup="dialog"
            onClick={() => setUrlOpen((v) => !v)}
          >
            Stream URL
          </Button>
          <PopoverSurface
            open={urlOpen}
            onClose={() => setUrlOpen(false)}
            anchorRef={urlBtnRef}
            placement="bottom"
            align="end"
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
            >
              Add to OBS
            </Button>
          ) : (
            <Button size="xs" variant="primary" onClick={onAddToStudio}>
              Add to Studio
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}
