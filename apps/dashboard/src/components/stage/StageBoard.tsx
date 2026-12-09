import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { Media, OverlayState, RenderedAlert, Widget } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { Canvas, type Layout } from '../layout/LayoutEditor'
import { readStoredBackdrop, type CanvasBackdropId } from './backdrop'
import { resolveCanvasMetrics, type ZoomMode } from './geometry'

export { StageBottomBar, type StageBottomBarProps } from './StageBottomBar'

export interface StageBoardProps {
  layout: Layout
  selected: string | null
  onSelect: (id: string | null) => void
  onUpdate: (w: Widget, opts?: { merge?: boolean }) => void
  onEmptyAdd: () => void
  readOnly?: boolean | undefined
  brandLocked?: boolean | undefined
  preview: boolean
  showGrid: boolean
  snapEnabled: boolean
  zoom: ZoomMode
  backdrop?: CanvasBackdropId | undefined
  onFitScaleChange: (fitScale: number) => void
  state: OverlayState
  testAlert?: { key: number; alert: RenderedAlert } | null | undefined
  motionPreview?: { id: string; seq: number } | null | undefined
  widgetTestVars?: Record<string, Record<string, string>> | undefined
  /** The media library, so pictures and videos in the live view load their own files. */
  media?: Media[] | null | undefined
  canvasRef?: RefObject<HTMLDivElement | null> | undefined
  className?: string | undefined
}

const JSDOM_FALLBACK_BOARD = { width: 720, height: 420 }

/**
 * Center Stage workspace board: auto-fits canvas between dock and card, applies manual zoom
 * with centered scrollbars, and renders edge/center snap guides.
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
  showGrid,
  snapEnabled,
  zoom,
  backdrop: backdropProp,
  onFitScaleChange,
  state,
  testAlert,
  motionPreview,
  widgetTestVars,
  media,
  canvasRef,
  className,
}: StageBoardProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [uncontrolledBackdrop] = useState<CanvasBackdropId>(() => readStoredBackdrop())
  const backdrop = backdropProp ?? uncontrolledBackdrop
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
              motionPreview={motionPreview}
              widgetTestVars={widgetTestVars}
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
    </section>
  )
}
