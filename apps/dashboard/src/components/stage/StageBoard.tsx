import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  Eye,
  EyeSlash,
  GridFour,
  Keyboard,
  Magnet,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Play,
  Plus,
} from '@phosphor-icons/react'
import {
  KIND_LABEL,
  TESTABLE,
  type Media,
  type OverlayState,
  type RenderedAlert,
  type Widget,
} from '@ferrocast/api'
import { Button, IconButton, InfoTip, Select, cx } from '@ferrocast/ui'
import { Canvas, type Layout } from '../layout/LayoutEditor'
import {
  CANVAS_BACKDROPS,
  readStoredBackdrop,
  writeStoredBackdrop,
  type CanvasBackdropId,
} from './backdrop'
import { ZOOM_PRESETS, resolveCanvasMetrics, type ZoomMode } from './geometry'

const ZOOM_LABELS: Record<(typeof ZOOM_PRESETS)[number], string> = {
  fit: 'Fit',
  0.5: '50%',
  1: '100%',
  2: '200%',
}

const neutralToggleClass = (active: boolean) =>
  cx(
    'fc-press inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-[6px] border px-2 text-[12px] font-semibold whitespace-nowrap select-none transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
    active
      ? 'border-text-3 bg-surface-3 text-text'
      : 'border-transparent bg-transparent text-text-2 hover:bg-surface-2 hover:text-text',
  )

const zoomPresetClass = (active: boolean) =>
  cx(
    'fc-press inline-flex h-7 shrink-0 items-center justify-center rounded-[6px] border px-1.5 text-[12px] font-semibold whitespace-nowrap select-none transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
    active
      ? 'border-transparent bg-pick text-on-pick'
      : 'border-transparent bg-transparent text-text-2 hover:bg-surface-2 hover:text-text',
  )

export interface StageBoardProps {
  layout: Layout
  selected: string | null
  onSelect: (id: string | null) => void
  onUpdate: (w: Widget, opts?: { merge?: boolean }) => void
  onEmptyAdd: () => void
  readOnly?: boolean | undefined
  brandLocked?: boolean | undefined
  preview: boolean
  onTogglePreview: () => void
  showGrid: boolean
  onToggleGrid: () => void
  snapEnabled: boolean
  onToggleSnap: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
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
  onFitScaleChange: (fitScale: number) => void
  state: OverlayState
  testAlert?: { key: number; alert: RenderedAlert } | null | undefined
  /** The media library, so pictures and videos in the live view load their own files. */
  media?: Media[] | null | undefined
  canvasRef?: RefObject<HTMLDivElement | null> | undefined
  className?: string | undefined
}

const JSDOM_FALLBACK_BOARD = { width: 720, height: 420 }

/**
 * Center Stage workspace board: auto-fits canvas between dock and card, applies manual zoom
 * with centered scrollbars, renders edge/center snap guides, and houses the bottom toolbar
 * (Preview/Grid/Snap, Undo/Redo, Zoom, and Test alert actions).
 */
export function StageBoard({
  layout,
  selected,
  onSelect,
  onUpdate,
  onEmptyAdd,
  readOnly = false,
  brandLocked = false,
  preview,
  onTogglePreview,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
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
  onFitScaleChange,
  state,
  testAlert,
  media,
  canvasRef,
  className,
}: StageBoardProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [backdrop, setBackdrop] = useState<CanvasBackdropId>(() => readStoredBackdrop())
  const [boardSize, setBoardSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  })

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const sync = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      setBoardSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h },
      )
    }
    sync()
    if (typeof ResizeObserver !== 'function') return
    let raf = 0
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        sync()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        sync()
      })
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const effectiveAvail =
    boardSize.width > 0 && boardSize.height > 0 ? boardSize : JSDOM_FALLBACK_BOARD

  const metrics = resolveCanvasMetrics(
    effectiveAvail.width,
    effectiveAvail.height,
    layout.width,
    layout.height,
    zoom,
    16,
  )

  useEffect(() => {
    onFitScaleChange(metrics.fitScale)
  }, [metrics.fitScale, onFitScaleChange])

  const isEmpty = layout.widgets.length === 0

  return (
    <section
      aria-label="Stage canvas board"
      className={cx(
        'fc-stage-board relative flex min-h-[260px] min-w-0 flex-1 flex-col overflow-hidden rounded-panel border border-line bg-bg lg:min-h-0',
        className,
      )}
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={viewportRef}
          data-stage-viewport
          className="fc-scroll relative flex min-h-0 flex-1 overflow-auto p-3 sm:p-4"
          style={{
            backgroundImage: 'radial-gradient(var(--fc-line-strong) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          <div className={cx('relative m-auto shrink-0', zoom === 'fit' && 'fc-stage-fit-wrap')}>
            <Canvas
              layout={layout}
              selected={selected}
              onSelect={onSelect}
              onChange={onUpdate}
              preview={preview}
              state={state}
              readOnly={readOnly}
              brandLocked={brandLocked}
              canvasRef={canvasRef}
              explicitSize={{
                width: metrics.displayWidth,
                height: metrics.displayHeight,
                scale: metrics.scale,
              }}
              fitResponsive={zoom === 'fit'}
              snapEnabled={snapEnabled}
              snapMode="guides"
              nudgeMode="pixel"
              showGrid={showGrid}
              backdrop={backdrop}
              showDimensionBadge
              testAlert={testAlert}
              media={media}
            />
          </div>
        </div>

        {isEmpty && (
          <div className="pointer-events-none absolute inset-0 flex justify-center overflow-y-auto p-4">
            <div
              role="region"
              aria-label="Empty overlay"
              className="pointer-events-auto my-auto flex max-w-xs flex-col items-center gap-3 rounded-panel border border-line-strong bg-surface-1 p-5 text-center shadow-2"
            >
              <h2 className="font-display text-[17px] font-extrabold text-text">No layers yet</h2>
              <p className="text-[13px] leading-relaxed text-text-2">
                Start with alerts, chat, or graphics to compose this overlay.
              </p>
              <Button
                size="sm"
                variant="primary"
                icon={<Plus size={15} weight="bold" />}
                onClick={onEmptyAdd}
              >
                Add your first layer
              </Button>
            </div>
          </div>
        )}
      </div>

      <div
        data-testid="stage-bottom-bar"
        className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-line bg-surface-1 px-2.5 py-1.5"
      >
        <div className="-mx-0.5 -my-1 flex max-w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto px-0.5 py-1 [scrollbar-width:none]">
          <div
            role="group"
            aria-label="Canvas options"
            className="flex shrink-0 items-center gap-1"
          >
            <button
              type="button"
              aria-pressed={preview}
              onClick={onTogglePreview}
              className={neutralToggleClass(preview)}
            >
              {preview ? <Eye size={14} /> : <EyeSlash size={14} />}
              {preview ? 'Preview on' : 'Preview off'}
            </button>
            <button
              type="button"
              aria-pressed={showGrid}
              onClick={onToggleGrid}
              className={neutralToggleClass(showGrid)}
            >
              <GridFour size={14} />
              Grid
            </button>
            <button
              type="button"
              aria-pressed={snapEnabled}
              onClick={onToggleSnap}
              className={neutralToggleClass(snapEnabled)}
            >
              <Magnet size={14} />
              Snap
            </button>
            <div className="w-[7.25rem] max-w-full shrink-0">
              <Select
                aria-label="Canvas backdrop"
                value={backdrop}
                onChange={(e) => {
                  const next = e.target.value as CanvasBackdropId
                  setBackdrop(next)
                  writeStoredBackdrop(next)
                }}
                className="h-7! rounded-[6px]! py-0 pr-7! pl-2! text-[12px]!"
              >
                {CANVAS_BACKDROPS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div
            role="group"
            aria-label="History"
            className="flex shrink-0 items-center gap-0.5 border-l border-line pl-1.5"
          >
            <IconButton
              size="xs"
              variant="ghost"
              label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              disabled={!canUndo}
              onClick={onUndo}
              className="size-7"
            >
              <ArrowArcLeft size={14} />
            </IconButton>
            <IconButton
              size="xs"
              variant="ghost"
              label="Redo"
              title="Redo (Ctrl/Cmd+Shift+Z)"
              disabled={!canRedo}
              onClick={onRedo}
              className="size-7"
            >
              <ArrowArcRight size={14} />
            </IconButton>
          </div>

          <div
            role="group"
            aria-label="Zoom"
            className="flex shrink-0 items-center gap-0.5 border-l border-line pl-1.5"
          >
            <IconButton
              size="xs"
              variant="ghost"
              label="Zoom out"
              title="Zoom out (Ctrl/Cmd -)"
              disabled={!canZoomOut}
              onClick={() => onZoomStep('out')}
              className="size-7"
            >
              <MagnifyingGlassMinus size={14} />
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
                  className={zoomPresetClass(active)}
                >
                  {label}
                </button>
              )
            })}
            <IconButton
              size="xs"
              variant="ghost"
              label="Zoom in"
              title="Zoom in (Ctrl/Cmd +)"
              disabled={!canZoomIn}
              onClick={() => onZoomStep('in')}
              className="size-7"
            >
              <MagnifyingGlassPlus size={14} />
            </IconButton>
            <span
              data-testid="stage-zoom-percent"
              className="min-w-[2.9rem] text-right font-mono text-[12px] font-semibold text-text-2 tabular-nums"
            >
              {zoomPercent}%
            </span>
          </div>
          <InfoTip
            label="Stage keyboard shortcuts"
            icon={<Keyboard size={16} weight="bold" aria-hidden />}
            above
          >
            Drag layers to align with canvas and neighbour guides. Arrow keys nudge 1 px, Shift +
            Arrow nudges 10 px, Alt + Arrow resizes, Delete removes, and Ctrl/Cmd + +, -, or 0
            zooms.
          </InfoTip>
        </div>

        <div
          role="group"
          aria-label="Alert preview and stream actions"
          className="-mx-0.5 -my-1 flex max-w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto px-0.5 py-1 [scrollbar-width:none] [&_button]:shrink-0"
        >
          <div className="w-[8rem] max-w-full shrink-0">
            <Select
              aria-label="Test alert kind"
              value={testKind}
              onChange={(e) => onTestKindChange(e.target.value)}
              className="h-7! rounded-[6px]! py-0 pr-7! pl-2! text-[12px]!"
            >
              {TESTABLE.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k] ?? k}
                </option>
              ))}
            </Select>
          </div>
          <Button
            size="xs"
            variant="outline"
            icon={<Play size={12} weight="fill" />}
            onClick={() => onTestInEditor(testKind)}
          >
            Test
          </Button>
          <Button
            size="xs"
            variant="outline"
            icon={<Broadcast size={13} />}
            busy={sendingToStream}
            onClick={() => onSendToStream(testKind)}
          >
            Send to stream
          </Button>
          <Button size="xs" variant="ghost" busy={clearingQueue} onClick={onClearQueue}>
            {queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'}
          </Button>
          <InfoTip label="About editor vs live broadcast" above>
            Test previews an alert only inside this editor canvas. Send to stream pushes a real test
            alert through the stream queue to connected overlays.
          </InfoTip>
        </div>
      </div>
    </section>
  )
}
