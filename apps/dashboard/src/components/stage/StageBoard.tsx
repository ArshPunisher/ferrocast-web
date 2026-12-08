import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  CaretDown,
  Check,
  Eye,
  EyeSlash,
  GridFour,
  Keyboard,
  Magnet,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  X,
  XCircle,
} from '@phosphor-icons/react'
import {
  KIND_LABEL,
  TESTABLE,
  type Media,
  type OverlayState,
  type RenderedAlert,
  type Widget,
} from '@ferrocast/api'
import {
  Button,
  Dialog,
  IconButton,
  InfoTip,
  PopoverSurface,
  cx,
  findFocusableElements,
  type PopoverAlign,
} from '@ferrocast/ui'
import { Canvas, type Layout } from '../layout/LayoutEditor'
import {
  CANVAS_BACKDROPS,
  readStoredBackdrop,
  type CanvasBackdropId,
} from './backdrop'
import { ZOOM_PRESETS, resolveCanvasMetrics, type ZoomMode } from './geometry'

const ZOOM_LABELS: Record<(typeof ZOOM_PRESETS)[number], string> = {
  fit: 'Fit',
  0.5: '50%',
  1: '100%',
  2: '200%',
}

const BACKDROP_SWATCH_STYLE: Readonly<Record<CanvasBackdropId, CSSProperties>> = {
  mixed: {
    backgroundImage: 'linear-gradient(155deg, #2b3c5e 0%, #7d6272 52%, #172033 100%)',
  },
  bright: {
    backgroundImage: 'linear-gradient(155deg, #f8fbff 0%, #d4e6f7 55%, #8ba8c8 100%)',
  },
  dark: {
    backgroundImage: 'linear-gradient(155deg, #0b1222 0%, #192b4d 55%, #050811 100%)',
  },
  checker: {
    backgroundImage:
      'repeating-conic-gradient(var(--fc-surface-3) 0% 25%, var(--fc-surface-2) 0% 50%)',
    backgroundSize: '8px 8px',
  },
}

const segToggleClass = (active: boolean) =>
  cx(
    'fc-press relative inline-flex h-[30px] shrink-0 items-center justify-center gap-1.5 px-2 text-[12.5px] font-medium whitespace-nowrap select-none transition-colors focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none xl:px-2.5 xl:text-[13px]',
    active
      ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]'
      : 'bg-transparent text-text-2 hover:bg-surface-3 hover:text-text',
  )

interface StagePopoverMenuProps {
  open: boolean
  onClose: (restoreFocus: boolean) => void
  anchorRef: RefObject<HTMLElement | null>
  label: string
  align?: PopoverAlign
  className?: string
  children: ReactNode
}

function StagePopoverMenu({
  open,
  onClose,
  anchorRef,
  label,
  align = 'start',
  className,
  children,
}: StagePopoverMenuProps) {
  const menuRef = useRef<HTMLElement>(null)

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ??
        [],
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
    <PopoverSurface
      open={open}
      onClose={(reason) => onClose(reason === 'escape' || reason === 'tab')}
      anchorRef={anchorRef}
      surfaceRef={menuRef}
      placement="top"
      align={align}
      gap={8}
      edgePadding={8}
      closeOnTab
      focusOnOpen="first"
      role="menu"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cx(
        'min-w-[10.25rem] rounded-[10px] border border-line-strong bg-surface-1 p-1.5 shadow-pop',
        className,
      )}
    >
      <div className="flex flex-col gap-0.5">{children}</div>
    </PopoverSurface>
  )
}

function ActionTooltip({
  text,
  align = 'center',
  children,
}: {
  text: string
  align?: PopoverAlign
  children: ReactNode
}) {
  const wrapRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex shrink-0"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false)
      }}
      onFocus={(e) => {
        const target = e.target
        if (target instanceof HTMLElement) {
          try {
            if (target.matches(':focus-visible')) setOpen(true)
          } catch {
            setOpen(true)
          }
        }
      }}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(false)}
    >
      {children}
      <PopoverSurface
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={wrapRef}
        placement="top"
        align={align}
        gap={8}
        edgePadding={8}
        closeOnScroll={false}
        role="tooltip"
        className="pointer-events-none z-[1000] rounded-[8px] border border-line-strong bg-surface-2 px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-text shadow-pop"
      >
        {text}
      </PopoverSurface>
    </span>
  )
}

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

export interface StageBottomBarProps {
  preview: boolean
  onTogglePreview: () => void
  showGrid: boolean
  onToggleGrid: () => void
  snapEnabled: boolean
  onToggleSnap: () => void
  backdrop: CanvasBackdropId
  onBackdropChange: (next: CanvasBackdropId) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  zoom: ZoomMode
  zoomPercent: number
  fitScale: number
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
}

/**
 * Full-width Option A toolbar below the Stage workspace:
 * - Desktop (>= 1024 px): one 48 px row with VIEW | ZOOM | ALERTS separated by 1 px dividers.
 * - Tablet (640-1023 px): wraps cleanly into view+zoom / alerts.
 * - Mobile (< 640 px): two 42 px rows (undo/redo, zoom, View sheet trigger; split event|Test,
 *   Send, clear queue) with >= 40 px tap targets and unclipped focus rings.
 */
export function StageBottomBar({
  preview,
  onTogglePreview,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  backdrop,
  onBackdropChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  zoomPercent,
  fitScale,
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
}: StageBottomBarProps) {
  const [backdropMenuOpen, setBackdropMenuOpen] = useState(false)
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const [eventMenuOpen, setEventMenuOpen] = useState(false)
  const [viewSheetOpen, setViewSheetOpen] = useState(false)

  const backdropBtnRef = useRef<HTMLButtonElement>(null)
  const zoomBtnRef = useRef<HTMLButtonElement>(null)
  const eventBtnRef = useRef<HTMLButtonElement>(null)
  const viewSheetBtnRef = useRef<HTMLButtonElement>(null)
  const sheetPanelRef = useRef<HTMLDivElement>(null)
  const backdropRadioRefs = useRef<Array<HTMLButtonElement | null>>([])
  const backdropGroupLabelId = useId()

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(min-width: 640px)')
    const sync = () => {
      if (mq.matches) setViewSheetOpen(false)
    }
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const closeViewSheet = useCallback(() => {
    setViewSheetOpen(false)
    const opener = viewSheetBtnRef.current
    if (opener && opener.isConnected) {
      requestAnimationFrame(() => opener.focus({ preventScroll: true }))
    }
  }, [])

  useEffect(() => {
    if (!viewSheetOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        e.stopPropagation()
        closeViewSheet()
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
  }, [viewSheetOpen, closeViewSheet])

  const activeBackdrop = CANVAS_BACKDROPS.find((b) => b.id === backdrop) ?? CANVAS_BACKDROPS[0]!
  const fitPercent = Math.round(fitScale * 100)

  return (
    <>
      <div
        data-testid="stage-bottom-bar"
        role="toolbar"
        aria-label="Scene editor controls"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-panel border border-line bg-surface-1 px-2 py-2 shadow-1 sm:px-3 sm:py-2 lg:h-12 lg:min-h-[48px] lg:flex-nowrap lg:gap-1.5 lg:px-2.5 lg:py-0 xl:gap-2.5 xl:px-3"
      >
        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:flex-wrap sm:justify-start lg:contents">
          {/* Left: VIEW */}
          <div
            role="group"
            aria-label="Canvas options"
            className="hidden shrink-0 items-center gap-1.5 sm:flex xl:gap-2"
          >
            <div className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2">
              <button
                type="button"
                aria-pressed={preview}
                aria-label={preview ? 'Preview on' : 'Preview off'}
                onClick={onTogglePreview}
                className={cx(segToggleClass(preview), 'rounded-l-[7px]')}
              >
                {preview ? (
                  <Eye size={14} aria-hidden="true" className="text-accent-text" />
                ) : (
                  <EyeSlash size={14} aria-hidden="true" />
                )}
                <span>Preview</span>
              </button>
              <button
                type="button"
                aria-pressed={showGrid}
                onClick={onToggleGrid}
                className={cx(segToggleClass(showGrid), 'border-l border-line')}
              >
                <GridFour
                  size={14}
                  aria-hidden="true"
                  className={showGrid ? 'text-accent-text' : undefined}
                />
                <span>Grid</span>
              </button>
              <button
                type="button"
                aria-pressed={snapEnabled}
                onClick={onToggleSnap}
                className={cx(segToggleClass(snapEnabled), 'rounded-r-[7px] border-l border-line')}
              >
                <Magnet
                  size={14}
                  aria-hidden="true"
                  className={snapEnabled ? 'text-accent-text' : undefined}
                />
                <span>Snap</span>
              </button>
            </div>

            <button
              ref={backdropBtnRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={backdropMenuOpen}
              aria-label={`Canvas backdrop, ${activeBackdrop.label}`}
              onClick={() => {
                setZoomMenuOpen(false)
                setEventMenuOpen(false)
                setBackdropMenuOpen((v) => !v)
              }}
              className="fc-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-line-strong bg-surface-2 px-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none xl:gap-2 xl:px-2.5 xl:text-[13px]"
            >
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full border border-line-strong"
                style={BACKDROP_SWATCH_STYLE[backdrop]}
              />
              <span>{activeBackdrop.label}</span>
              <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
            </button>

            <StagePopoverMenu
              open={backdropMenuOpen}
              onClose={(restore) => {
                setBackdropMenuOpen(false)
                if (restore) backdropBtnRef.current?.focus({ preventScroll: true })
              }}
              anchorRef={backdropBtnRef}
              label="Canvas backdrop"
            >
              {CANVAS_BACKDROPS.map((item) => {
                const selected = backdrop === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      onBackdropChange(item.id)
                      setBackdropMenuOpen(false)
                      backdropBtnRef.current?.focus({ preventScroll: true })
                    }}
                    className={cx(
                      'flex min-h-8 w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                      selected
                        ? 'bg-accent-soft text-text'
                        : 'text-text hover:bg-surface-3',
                    )}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-4 shrink-0 rounded-full border border-line-strong"
                        style={BACKDROP_SWATCH_STYLE[item.id]}
                      />
                      <span>{item.label}</span>
                    </span>
                    <Check
                      size={14}
                      weight="bold"
                      aria-hidden="true"
                      className={selected ? 'text-accent-text' : 'invisible'}
                    />
                  </button>
                )
              })}
            </StagePopoverMenu>
          </div>

          <div aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line sm:block" />

          {/* Center: ZOOM + History */}
          <div
            role="group"
            aria-label="History and zoom controls"
            className="flex min-w-0 shrink-0 items-center gap-1.5 lg:gap-1 xl:gap-1.5"
          >
            <div className="flex shrink-0 items-center gap-0.5">
              <IconButton
                size="sm"
                variant="ghost"
                label="Undo"
                title="Undo (Ctrl/Cmd+Z)"
                disabled={!canUndo}
                onClick={onUndo}
                className="max-sm:size-[42px] max-sm:min-h-[40px] max-sm:min-w-[40px] max-sm:border max-sm:border-line-strong max-sm:bg-surface-2 max-sm:text-text sm:size-7 lg:size-7 xl:size-8"
              >
                <ArrowArcLeft size={15} />
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                label="Redo"
                title="Redo (Ctrl/Cmd+Shift+Z)"
                disabled={!canRedo}
                onClick={onRedo}
                className="max-sm:size-[42px] max-sm:min-h-[40px] max-sm:min-w-[40px] max-sm:border max-sm:border-line-strong max-sm:bg-surface-2 max-sm:text-text sm:size-7 lg:size-7 xl:size-8"
              >
                <ArrowArcRight size={15} />
              </IconButton>
            </div>

            <div aria-hidden="true" className="mx-0.5 hidden h-[18px] w-px shrink-0 bg-line sm:block" />

            <div
              role="group"
              aria-label="Zoom"
              className="inline-flex h-[42px] shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2 sm:h-8"
            >
              <button
                type="button"
                aria-label="Zoom out"
                title="Zoom out (Ctrl/Cmd -)"
                disabled={!canZoomOut}
                onClick={() => onZoomStep('out')}
                className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-l-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 sm:h-[30px] sm:w-6 xl:w-7"
              >
                <Minus size={13} weight="bold" aria-hidden="true" />
              </button>
              <button
                ref={zoomBtnRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={zoomMenuOpen}
                aria-label="Zoom presets"
                onClick={() => {
                  setBackdropMenuOpen(false)
                  setEventMenuOpen(false)
                  setZoomMenuOpen((v) => !v)
                }}
                className="fc-press relative inline-flex h-10 min-w-[48px] items-center justify-center gap-1 border-x border-line px-1.5 font-mono text-[13px] font-medium text-text tabular-nums transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:h-[30px] sm:min-w-[50px] xl:min-w-[60px]"
              >
                <span data-testid="stage-zoom-percent">{zoomPercent}%</span>
                <CaretDown
                  size={12}
                  aria-hidden="true"
                  className="hidden shrink-0 text-text-3 sm:inline-flex"
                />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                title="Zoom in (Ctrl/Cmd +)"
                disabled={!canZoomIn}
                onClick={() => onZoomStep('in')}
                className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-r-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 sm:h-[30px] sm:w-6 xl:w-7"
              >
                <Plus size={13} weight="bold" aria-hidden="true" />
              </button>
            </div>

            <StagePopoverMenu
              open={zoomMenuOpen}
              onClose={(restore) => {
                setZoomMenuOpen(false)
                if (restore) zoomBtnRef.current?.focus({ preventScroll: true })
              }}
              anchorRef={zoomBtnRef}
              label="Zoom presets"
              align="center"
              className="min-w-[8.5rem]"
            >
              {ZOOM_PRESETS.map((preset) => {
                const active = zoom === preset
                return (
                  <button
                    key={String(preset)}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onZoomChange(preset)
                      setZoomMenuOpen(false)
                      zoomBtnRef.current?.focus({ preventScroll: true })
                    }}
                    className={cx(
                      'flex min-h-8 w-full items-center justify-between gap-3 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                      active ? 'bg-accent-soft text-text' : 'text-text hover:bg-surface-3',
                    )}
                  >
                    <span>{ZOOM_LABELS[preset]}</span>
                    {preset === 'fit' ? (
                      <span className="font-mono text-[12px] text-text-3 tabular-nums">
                        {fitPercent}%
                      </span>
                    ) : (
                      <Check
                        size={14}
                        weight="bold"
                        aria-hidden="true"
                        className={active ? 'text-accent-text' : 'invisible'}
                      />
                    )}
                  </button>
                )
              })}
            </StagePopoverMenu>

            <span className="hidden shrink-0 sm:inline-flex">
              <InfoTip
                label="Stage keyboard shortcuts"
                icon={<Keyboard size={16} weight="bold" aria-hidden />}
                above
              >
                Drag layers to align with canvas and neighbour guides. Arrow keys nudge 1 px, Shift
                + Arrow nudges 10 px, Alt + Arrow resizes, Delete removes, and Ctrl/Cmd + +, -, or 0
                zooms.
              </InfoTip>
            </span>
          </div>

          <button
            ref={viewSheetBtnRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={viewSheetOpen}
            title="View options"
            onClick={() => setViewSheetOpen(true)}
            className={cx(
              'fc-press ml-auto inline-flex h-[42px] min-h-[40px] shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:hidden',
              viewSheetOpen
                ? 'border-accent-line bg-accent-soft text-text'
                : 'border-line-strong bg-surface-2 text-text hover:bg-surface-3',
            )}
          >
            <SlidersHorizontal
              size={15}
              aria-hidden="true"
              className={viewSheetOpen ? 'text-accent-text' : 'text-icon'}
            />
            <span>View</span>
          </button>
        </div>

        <div aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line lg:block" />

        {/* Right: ALERTS */}
        <div
          role="group"
          aria-label="Alert preview and stream actions"
          className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto sm:shrink-0"
        >
          <div className="inline-flex h-[42px] min-w-0 flex-1 items-center rounded-[8px] border border-line-strong bg-surface-2 sm:h-8 sm:flex-initial">
            <button
              ref={eventBtnRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={eventMenuOpen}
              aria-label="Select alert event"
              onClick={() => {
                setBackdropMenuOpen(false)
                setZoomMenuOpen(false)
                setEventMenuOpen((v) => !v)
              }}
              className="fc-press relative inline-flex h-10 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-l-[7px] px-2.5 text-[13px] font-medium text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:h-[30px] sm:min-w-[74px] sm:flex-initial lg:max-w-[96px] xl:max-w-[140px]"
            >
              <span className="truncate">{KIND_LABEL[testKind] ?? testKind}</span>
              <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
            </button>
            <button
              type="button"
              onClick={() => onTestInEditor(testKind)}
              className="fc-press relative inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-r-[7px] border-l border-line px-3 text-[13px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none sm:h-[30px] sm:px-2.5"
            >
              <Play size={11} weight="fill" aria-hidden="true" />
              <span>Test</span>
            </button>
          </div>

          <StagePopoverMenu
            open={eventMenuOpen}
            onClose={(restore) => {
              setEventMenuOpen(false)
              if (restore) eventBtnRef.current?.focus({ preventScroll: true })
            }}
            anchorRef={eventBtnRef}
            label="Alert event types"
          >
            {TESTABLE.map((k) => {
              const selected = testKind === k
              return (
                <button
                  key={k}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onTestKindChange(k)
                    setEventMenuOpen(false)
                    eventBtnRef.current?.focus({ preventScroll: true })
                  }}
                  className={cx(
                    'flex min-h-8 w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                    selected ? 'bg-accent-soft text-text' : 'text-text hover:bg-surface-3',
                  )}
                >
                  <span>{KIND_LABEL[k] ?? k}</span>
                  <Check
                    size={14}
                    weight="bold"
                    aria-hidden="true"
                    className={selected ? 'text-accent-text' : 'invisible'}
                  />
                </button>
              )
            })}
          </StagePopoverMenu>

          <Button
            size="xs"
            variant="outline"
            aria-label="Send to stream"
            icon={<Broadcast size={14} />}
            busy={sendingToStream}
            onClick={() => onSendToStream(testKind)}
            className="h-[42px]! min-h-[40px] shrink-0 rounded-[8px]! bg-surface-2! px-3! text-[13px]! font-medium! hover:bg-surface-3! sm:h-8! sm:min-h-0 sm:px-2! xl:px-2.5!"
          >
            <span className="hidden sm:inline">Send to stream</span>
            <span className="sm:hidden">Send</span>
            {queueCount > 0 && (
              <span
                aria-hidden="true"
                className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums"
              >
                {queueCount}
              </span>
            )}
          </Button>

          <ActionTooltip
            text={queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'}
            align="end"
          >
            <IconButton
              size="sm"
              variant="ghost"
              label="Clear queue"
              title={queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'}
              disabled={clearingQueue}
              onClick={onClearQueue}
              className="max-sm:size-[42px] max-sm:min-h-[40px] max-sm:min-w-[40px] max-sm:border max-sm:border-line-strong max-sm:bg-surface-2 max-sm:text-text sm:size-7 lg:size-7 xl:size-8"
            >
              {clearingQueue ? (
                <span className="fc-busy" aria-hidden="true" />
              ) : (
                <XCircle size={17} aria-hidden="true" />
              )}
            </IconButton>
          </ActionTooltip>

          <span className="hidden shrink-0 sm:inline-flex">
            <InfoTip label="About editor vs live broadcast" above>
              Test previews an alert only inside this editor canvas. Send to stream pushes a real
              test alert through the stream queue to connected overlays.
            </InfoTip>
          </span>
        </div>
      </div>

      {/* Mobile View Bottom Sheet */}
      <Dialog open={viewSheetOpen} onClose={closeViewSheet} title="View" bare sheetOnMobile size="sm">
        <div
          ref={sheetPanelRef}
          className="flex flex-col gap-3 rounded-t-[20px] border-x border-t border-line-strong bg-surface-1 px-3.5 pt-2.5 pb-[max(16px,env(safe-area-inset-bottom))]"
        >
          <div aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-line-strong" />
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-text">View</h2>
            <button
              type="button"
              aria-label="Close View sheet"
              onClick={closeViewSheet}
              className="fc-press inline-flex size-10 items-center justify-center rounded-[8px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col overflow-hidden rounded-[8px] border border-line bg-surface-2">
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
                      item.checked
                        ? 'border-arc bg-arc'
                        : 'border-line-strong bg-surface-3',
                    )}
                  >
                    <span
                      className={cx(
                        'size-4 rounded-full transition-transform',
                        item.checked
                          ? 'translate-x-4 bg-on-pick'
                          : 'translate-x-0 bg-text-3',
                      )}
                    />
                  </span>
                </button>
              )
            })}
          </div>

          <div>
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
                      style={BACKDROP_SWATCH_STYLE[item.id]}
                    />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </Dialog>
    </>
  )
}
