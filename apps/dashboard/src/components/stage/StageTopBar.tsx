import { useRef, useState, type RefObject } from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  CaretLeft,
  Check,
  LinkSimple,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Play,
  SlidersHorizontal,
  Stack,
} from '@phosphor-icons/react'
import { KIND_LABEL, TESTABLE, type Overlay } from '@ferrocast/api'
import { Button, IconButton, InfoTip, PopoverSurface, Select, cx } from '@ferrocast/ui'
import { href } from '../../lib/router'
import { ObsIcon, SecretUrl } from '../obs'
import { ZOOM_PRESETS, type ZoomMode } from './geometry'

export interface StageTopBarProps {
  overlay: Overlay
  dirty: boolean
  saving: boolean
  saveError: string | null
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onDiscard: () => void
  zoom: ZoomMode
  zoomPercent: number
  canZoomIn?: boolean | undefined
  canZoomOut?: boolean | undefined
  onZoomChange: (next: ZoomMode) => void
  onZoomStep: (dir: 'in' | 'out') => void
  testKind: string
  onTestKindChange: (kind: string) => void
  onTestInEditor: (kind: string) => void
  onSendToStream: (kind: string) => void
  sendingToStream: boolean
  onClearQueue: () => void
  clearingQueue: boolean
  queueCount: number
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

const ZOOM_LABELS: Record<(typeof ZOOM_PRESETS)[number], string> = {
  fit: 'Fit',
  0.5: '50%',
  1: '100%',
  2: '200%',
}

/**
 * Top bar for the Stage overlay editor (screen S1): overlay title & size chip, compact drawer
 * triggers below 1024 px, Undo/Redo, Fit/50/100/200% zoom, Test vs Send to stream + Clear queue,
 * Save/Discard/Error/Saved status, and Stream URL / OBS / Studio actions.
 */
export function StageTopBar({
  overlay,
  dirty,
  saving,
  saveError,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  onDiscard,
  zoom,
  zoomPercent,
  canZoomIn = true,
  canZoomOut = true,
  onZoomChange,
  onZoomStep,
  testKind,
  onTestKindChange,
  onTestInEditor,
  onSendToStream,
  sendingToStream,
  onClearQueue,
  clearingQueue,
  queueCount,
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
    <header className="flex shrink-0 flex-col gap-2 rounded-panel border border-line bg-surface-1 px-3 py-2 shadow-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <a
            href={href({ name: 'overlays' })}
            className="fc-press inline-flex size-9 shrink-0 items-center justify-center rounded-control text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            aria-label="Back to overlays"
          >
            <CaretLeft size={18} />
          </a>
          <h1
            title={overlay.name}
            className="min-w-0 flex-1 truncate font-display text-[17px] font-extrabold tracking-tight text-text sm:flex-initial sm:max-w-[20rem]"
          >
            {overlay.name}
          </h1>
          <span
            data-testid="stage-size-chip"
            className="shrink-0 rounded-[6px] border border-line bg-inset px-2 py-0.5 font-mono text-[12px] font-semibold text-text-2 tabular-nums"
          >
            {overlay.width} × {overlay.height}
          </span>

          {isCompact && (
            <div className="flex items-center gap-1.5" role="group" aria-label="Editor panels">
              <Button
                ref={layersButtonRef}
                size="sm"
                variant={layersOpen ? 'primary' : 'secondary'}
                icon={<Stack size={15} />}
                aria-expanded={layersOpen}
                aria-controls="stage-layers-drawer"
                onClick={onToggleLayers}
              >
                Layers
              </Button>
              <Button
                ref={inspectorButtonRef}
                size="sm"
                variant={inspectorOpen ? 'primary' : 'secondary'}
                icon={<SlidersHorizontal size={15} />}
                aria-expanded={inspectorOpen}
                aria-controls="stage-inspector-drawer"
                onClick={onToggleInspector}
              >
                Inspector
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            ref={statusBarRef}
            data-testid="overlay-status-bar"
            className="flex min-h-8 flex-wrap items-center gap-1.5"
          >
            {saveError ? (
              <>
                <span
                  role="alert"
                  className="inline-flex min-h-8 items-center rounded-[6px] border border-danger/40 bg-danger-soft px-2 py-1 text-[12px] font-semibold text-danger"
                >
                  {saveError}
                </span>
                <Button size="sm" variant="primary" busy={saving} onClick={onSave}>
                  Retry
                </Button>
                <Button size="sm" variant="ghost" disabled={saving} onClick={onDiscard}>
                  Discard
                </Button>
              </>
            ) : dirty ? (
              <>
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex h-8 items-center rounded-[6px] border border-line bg-inset px-2 text-[12px] font-semibold text-warn"
                >
                  Unsaved
                </span>
                <Button size="sm" variant="ghost" disabled={saving} onClick={onDiscard}>
                  Discard
                </Button>
                <Button size="sm" variant="primary" busy={saving} onClick={onSave}>
                  Save
                </Button>
              </>
            ) : (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-line bg-inset px-2 text-[12px] font-semibold text-ok"
              >
                <Check size={13} weight="bold" aria-hidden="true" />
                Saved
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              ref={urlBtnRef}
              size="sm"
              variant="ghost"
              icon={<LinkSimple size={15} />}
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
                size="sm"
                variant="primary"
                icon={<ObsIcon size={14} />}
                busy={addingToObs}
                onClick={onAddToObs}
              >
                Add to OBS
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={onAddToStudio}>
                Add to Studio
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="History">
            <IconButton size="sm" label="Undo" disabled={!canUndo} onClick={onUndo}>
              <ArrowArcLeft size={16} />
            </IconButton>
            <IconButton size="sm" label="Redo" disabled={!canRedo} onClick={onRedo}>
              <ArrowArcRight size={16} />
            </IconButton>
          </div>

          <div
            role="group"
            aria-label="Zoom"
            className="flex flex-wrap items-center gap-0.5 rounded-control border border-line bg-inset p-0.5"
          >
            <IconButton
              size="sm"
              variant="ghost"
              label="Zoom out"
              title="Zoom out (Ctrl/Cmd -)"
              disabled={!canZoomOut}
              onClick={() => onZoomStep('out')}
              className="size-7"
            >
              <MagnifyingGlassMinus size={15} />
            </IconButton>
            {ZOOM_PRESETS.map((preset) => {
              const active = zoom === preset
              const label = ZOOM_LABELS[preset]
              return (
                <button
                  key={String(preset)}
                  type="button"
                  aria-pressed={active}
                  title={preset === 'fit' ? 'Fit to space (Ctrl/Cmd 0)' : `Zoom to ${label}`}
                  onClick={() => onZoomChange(preset)}
                  className={cx(
                    'min-h-7 rounded-[6px] px-2 text-[12px] font-semibold transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    active
                      ? 'bg-pick text-on-pick'
                      : 'text-text-2 hover:bg-surface-2 hover:text-text',
                  )}
                >
                  {label}
                </button>
              )
            })}
            <IconButton
              size="sm"
              variant="ghost"
              label="Zoom in"
              title="Zoom in (Ctrl/Cmd +)"
              disabled={!canZoomIn}
              onClick={() => onZoomStep('in')}
              className="size-7"
            >
              <MagnifyingGlassPlus size={15} />
            </IconButton>
            <span
              data-testid="stage-zoom-percent"
              className="px-1.5 font-mono text-[12px] font-semibold text-text-2 tabular-nums"
            >
              {zoomPercent}%
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Alert preview and stream actions"
          className="flex flex-wrap items-center gap-1.5"
        >
          <div className="w-[8.75rem] max-w-full shrink-0">
            <Select
              aria-label="Test alert kind"
              value={testKind}
              onChange={(e) => onTestKindChange(e.target.value)}
              className="h-8 py-1 pl-2.5 text-[12px]"
            >
              {TESTABLE.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k] ?? k}
                </option>
              ))}
            </Select>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Play size={14} weight="fill" />}
            onClick={() => onTestInEditor(testKind)}
          >
            Test
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<Broadcast size={14} />}
            busy={sendingToStream}
            onClick={() => onSendToStream(testKind)}
          >
            Send to stream
          </Button>
          <Button size="sm" variant="ghost" busy={clearingQueue} onClick={onClearQueue}>
            {queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'}
          </Button>
          <InfoTip label="About editor vs live broadcast">
            Test previews an alert only inside this editor canvas. Send to stream pushes a real test
            alert through the stream queue to connected overlays.
          </InfoTip>
        </div>
      </div>
    </header>
  )
}
