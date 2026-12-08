import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  CaretDown,
  Eye,
  EyeSlash,
  GridFour,
  Keyboard,
  Magnet,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  XCircle,
} from '@phosphor-icons/react'
import { KIND_LABEL } from '@ferrocast/api'
import { Button, IconButton, InfoTip, buttonStyle, cx } from '@ferrocast/ui'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from './backdrop'
import type { ZoomMode } from './geometry'
import {
  ActionTooltip,
  BACKDROP_SWATCH_STYLE,
  StageBackdropMenu,
  StageEventMenu,
  StageZoomMenu,
} from './StageBarMenus'
import {
  STAGE_VIEW_TOGGLE_BASE,
  StageBarDensityContext,
  readFallbackStageBarDensity,
  useStageBarDensityControl,
  type StageBarDensity,
} from './stage-density'
import { StageViewSheet } from './StageViewSheet'

export {
  StageBarDensityContext,
  StageBarDensityProvider,
  useStageBarDensity,
  type StageBarDensity,
} from './stage-density'

/** Width margin (px) required when upgrading to a richer density to prevent boundary flicker. */
const DENSITY_HYSTERESIS_PX = 8
/** Small subpixel/zoom rounding buffer when checking if a measured single-row density fits. */
const MEASURE_SAFETY_PX = 2

const SINGLE_ROW_BAR_CLASS =
  'flex h-12 min-h-[48px] shrink-0 flex-nowrap items-center justify-between gap-1 rounded-panel border border-line bg-surface-1 px-2 py-0 shadow-1'
const SINGLE_ROW_MEASURE_CLASS =
  'inline-flex h-12 min-h-[48px] w-max shrink-0 flex-nowrap items-center gap-1 rounded-panel border border-line bg-surface-1 px-2 py-0'

const segToggleClass = (active: boolean, isFull: boolean) =>
  cx(
    STAGE_VIEW_TOGGLE_BASE,
    isFull ? 'gap-1 px-1.5' : 'px-2',
    active
      ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]'
      : 'bg-transparent text-text-2 hover:bg-surface-3 hover:text-text',
  )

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
 * Self-measuring Option A toolbar below the Stage workspace:
 * - `'full'`: single 48 px row with full labels across VIEW | ZOOM | ALERTS.
 * - `'compact'`: single 48 px row with icon-only Preview/Grid/Snap, swatch-only backdrop, and 'Send'.
 * - `'stacked'`: two-row phone/narrow layout with >= 40 px tap targets and View bottom sheet.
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
  const { density: parentDensity, setDensity: setParentDensity } = useStageBarDensityControl()
  const [density, setDensity] = useState<StageBarDensity>(() => parentDensity)
  const densityRef = useRef(density)
  densityRef.current = density

  const [backdropMenuOpen, setBackdropMenuOpen] = useState(false)
  const [backdropOpenFocus, setBackdropOpenFocus] = useState<'checked' | 'last'>('checked')
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const [zoomOpenFocus, setZoomOpenFocus] = useState<'checked' | 'last'>('checked')
  const [eventMenuOpen, setEventMenuOpen] = useState(false)
  const [eventOpenFocus, setEventOpenFocus] = useState<'checked' | 'last'>('checked')
  const [viewSheetOpen, setViewSheetOpen] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const pendingFocusActionRef = useRef<string | null>(null)
  const fullMeasureRef = useRef<HTMLDivElement>(null)
  const compactMeasureRef = useRef<HTMLDivElement>(null)
  const measuredWidthsRef = useRef<{ full: number; compact: number } | null>(null)
  const hasMeasuredRef = useRef(false)

  const backdropBtnRef = useRef<HTMLButtonElement>(null)
  const zoomBtnRef = useRef<HTMLButtonElement>(null)
  const eventBtnRef = useRef<HTMLButtonElement>(null)
  const viewSheetBtnRef = useRef<HTMLButtonElement>(null)

  const activeBackdrop = CANVAS_BACKDROPS.find((b) => b.id === backdrop) ?? CANVAS_BACKDROPS[0]!
  const fitPercent = Math.round(fitScale * 100)
  const testKindLabel = KIND_LABEL[testKind] ?? testKind
  const clearQueueLabel = queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'
  const sendSrText =
    queueCount > 0
      ? `Send alert to stream overlays (${queueCount} queued)`
      : 'Send alert to stream overlays'

  const measureContentWidths = useCallback(() => {
    const fullEl = fullMeasureRef.current
    const compactEl = compactMeasureRef.current
    if (!fullEl || !compactEl) return null
    const fullW = fullEl.getBoundingClientRect().width
    const compactW = compactEl.getBoundingClientRect().width
    if (!(fullW > 0) || !(compactW > 0)) return null
    const widths = {
      full: Math.ceil(fullW) + MEASURE_SAFETY_PX,
      compact: Math.ceil(compactW) + MEASURE_SAFETY_PX,
    }
    measuredWidthsRef.current = widths
    return widths
  }, [])

  const evaluateDensity = useCallback(
    (applyHysteresis: boolean, forceRemeasure: boolean) => {
      const container = containerRef.current
      if (!container) return
      const rawW = container.getBoundingClientRect().width
      if (!(rawW > 0)) return
      const availableW = Math.floor(rawW)

      const widths =
        forceRemeasure || !measuredWidthsRef.current
          ? measureContentWidths()
          : measuredWidthsRef.current
      if (!widths) return

      const current = densityRef.current
      const useHysteresis = applyHysteresis && hasMeasuredRef.current
      hasMeasuredRef.current = true

      const fullThreshold =
        useHysteresis && current !== 'full' ? widths.full + DENSITY_HYSTERESIS_PX : widths.full
      const compactThreshold =
        useHysteresis && current === 'stacked'
          ? widths.compact + DENSITY_HYSTERESIS_PX
          : widths.compact

      let next: StageBarDensity
      if (availableW >= fullThreshold) {
        next = 'full'
      } else if (availableW >= compactThreshold) {
        next = 'compact'
      } else {
        next = 'stacked'
      }

      if (next !== current) {
        const barEl = toolbarRef.current
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null
        if (barEl && activeEl instanceof HTMLElement && barEl.contains(activeEl)) {
          pendingFocusActionRef.current = activeEl.getAttribute('data-bar-action')
        }
        densityRef.current = next
        setDensity(next)
      }
    },
    [measureContentWidths],
  )

  useLayoutEffect(() => {
    const container = containerRef.current
    const rawW = container?.getBoundingClientRect().width ?? 0
    const widths = measureContentWidths()
    if (rawW > 0 && widths) {
      evaluateDensity(true, false)
    } else if (!hasMeasuredRef.current) {
      const fallback = readFallbackStageBarDensity()
      if (fallback !== densityRef.current) {
        densityRef.current = fallback
        setDensity(fallback)
      }
    }
  }, [
    activeBackdrop.label,
    zoomPercent,
    testKindLabel,
    queueCount,
    sendingToStream,
    evaluateDensity,
    measureContentWidths,
  ])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let raf = 0
    let cancelled = false
    let lastW = Math.floor(container.getBoundingClientRect().width)

    const scheduleResize = () => {
      if (raf) return
      const run = () => {
        raf = 0
        if (cancelled) return
        const nextW = Math.floor(container.getBoundingClientRect().width)
        if (!(nextW > 0)) return
        if (nextW === lastW && measuredWidthsRef.current) return
        lastW = nextW
        evaluateDensity(true, false)
      }
      if (typeof requestAnimationFrame === 'function') {
        raf = requestAnimationFrame(run)
      } else {
        run()
      }
    }

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(scheduleResize)
      ro.observe(container)
    }

    const onFontUpdate = () => {
      if (!cancelled) evaluateDensity(true, true)
    }
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (fonts) {
      void fonts.ready.then(onFontUpdate)
      fonts.addEventListener?.('loadingdone', onFontUpdate)
    }

    return () => {
      cancelled = true
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      ro?.disconnect()
      fonts?.removeEventListener?.('loadingdone', onFontUpdate)
    }
  }, [evaluateDensity])

  useLayoutEffect(() => {
    setParentDensity?.(density)
  }, [density, setParentDensity])

  useLayoutEffect(() => {
    const pending = pendingFocusActionRef.current
    pendingFocusActionRef.current = null
    if (!pending) return
    const barEl = toolbarRef.current
    if (!barEl) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (active && active !== document.body && barEl.contains(active)) return
    const target =
      barEl.querySelector<HTMLElement>(`[data-bar-action="${pending}"]`) ??
      (pending === 'preview' || pending === 'grid' || pending === 'snap' || pending === 'backdrop'
        ? viewSheetBtnRef.current
        : null)
    target?.focus({ preventScroll: true })
  }, [density])

  useEffect(() => {
    if (density === 'stacked') {
      setBackdropMenuOpen(false)
    } else {
      setViewSheetOpen(false)
    }
  }, [density])

  const openMenuWithKey = (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    menu: 'backdrop' | 'zoom' | 'event',
  ) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const edge = e.key === 'ArrowUp' ? 'last' : 'checked'
    setBackdropMenuOpen(menu === 'backdrop')
    setZoomMenuOpen(menu === 'zoom')
    setEventMenuOpen(menu === 'event')
    if (menu === 'backdrop') setBackdropOpenFocus(edge)
    if (menu === 'zoom') setZoomOpenFocus(edge)
    if (menu === 'event') setEventOpenFocus(edge)
  }

  const closeZoomMenu = (restore: boolean) => {
    setZoomMenuOpen(false)
    if (restore) zoomBtnRef.current?.focus({ preventScroll: true })
  }

  const closeEventMenu = (restore: boolean) => {
    setEventMenuOpen(false)
    if (restore) eventBtnRef.current?.focus({ preventScroll: true })
  }

  const sendBtnClass = (mode: StageBarDensity) =>
    buttonStyle({
      variant: 'outline',
      size: 'xs',
      busy: sendingToStream,
      className:
        mode === 'stacked'
          ? 'h-[42px]! min-h-[40px] shrink-0 rounded-[8px]! bg-surface-2! px-2! text-[12.5px]! font-medium! hover:bg-surface-3!'
          : cx(
              'h-8! min-h-0 shrink-0 rounded-[8px]! bg-surface-2! text-[12.5px]! font-medium! hover:bg-surface-3!',
              mode === 'full' ? 'px-1.5!' : 'px-2!',
            ),
    })

  const renderSingleRowItems = (mode: 'full' | 'compact', isMeasure: boolean) => {
    const isFull = mode === 'full'
    const PreviewIcon = preview ? (
      <Eye size={14} aria-hidden="true" className="text-accent-text" />
    ) : (
      <EyeSlash size={14} aria-hidden="true" />
    )
    const GridIcon = (
      <GridFour
        size={14}
        aria-hidden="true"
        className={showGrid ? 'text-accent-text' : undefined}
      />
    )
    const SnapIcon = (
      <Magnet
        size={14}
        aria-hidden="true"
        className={snapEnabled ? 'text-accent-text' : undefined}
      />
    )
    const BackdropSwatch = (
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border border-line-strong"
        style={BACKDROP_SWATCH_STYLE[backdrop]}
      />
    )
    const backdropBtnClass = cx(
      'fc-press inline-flex shrink-0 items-center justify-center rounded-[8px] border border-line-strong bg-surface-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
      isFull ? 'h-8 w-auto gap-1 px-1.5' : 'size-8 px-0',
    )
    const eventBtnClass = cx(
      'fc-press relative inline-flex h-[30px] shrink-0 items-center justify-between gap-1 rounded-l-[7px] text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
      isFull ? 'px-1.5' : 'px-2',
    )

    return (
      <>
        {/* Left: VIEW */}
        <div
          role={isMeasure ? undefined : 'group'}
          aria-label={isMeasure ? undefined : 'Canvas options'}
          className="flex shrink-0 items-center gap-1"
        >
          <div className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2">
            {isMeasure ? (
              <>
                <span className={cx(segToggleClass(preview, isFull), 'rounded-l-[7px]')}>
                  {PreviewIcon}
                  {isFull && <span>Preview</span>}
                </span>
                <span className={cx(segToggleClass(showGrid, isFull), 'border-l border-line')}>
                  {GridIcon}
                  {isFull && <span>Grid</span>}
                </span>
                <span
                  className={cx(
                    segToggleClass(snapEnabled, isFull),
                    'rounded-r-[7px] border-l border-line',
                  )}
                >
                  {SnapIcon}
                  {isFull && <span>Snap</span>}
                </span>
              </>
            ) : (
              <>
                <ActionTooltip text="Preview" compactOnly>
                  {(tipProps) => (
                    <button
                      type="button"
                      data-bar-action="preview"
                      aria-pressed={preview}
                      aria-label="Preview"
                      onClick={onTogglePreview}
                      {...tipProps}
                      className={cx(segToggleClass(preview, isFull), 'rounded-l-[7px]')}
                    >
                      {PreviewIcon}
                      {isFull && <span>Preview</span>}
                    </button>
                  )}
                </ActionTooltip>
                <ActionTooltip text="Grid" compactOnly>
                  {(tipProps) => (
                    <button
                      type="button"
                      data-bar-action="grid"
                      aria-pressed={showGrid}
                      aria-label="Grid"
                      onClick={onToggleGrid}
                      {...tipProps}
                      className={cx(segToggleClass(showGrid, isFull), 'border-l border-line')}
                    >
                      {GridIcon}
                      {isFull && <span>Grid</span>}
                    </button>
                  )}
                </ActionTooltip>
                <ActionTooltip text="Snap" compactOnly>
                  {(tipProps) => (
                    <button
                      type="button"
                      data-bar-action="snap"
                      aria-pressed={snapEnabled}
                      aria-label="Snap"
                      onClick={onToggleSnap}
                      {...tipProps}
                      className={cx(
                        segToggleClass(snapEnabled, isFull),
                        'rounded-r-[7px] border-l border-line',
                      )}
                    >
                      {SnapIcon}
                      {isFull && <span>Snap</span>}
                    </button>
                  )}
                </ActionTooltip>
              </>
            )}
          </div>

          {isMeasure ? (
            <span className={backdropBtnClass}>
              {BackdropSwatch}
              {isFull && (
                <>
                  <span>{activeBackdrop.label}</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </>
              )}
            </span>
          ) : (
            <>
              <ActionTooltip text={`Backdrop: ${activeBackdrop.label}`} compactOnly>
                {(tipProps) => (
                  <button
                    ref={backdropBtnRef}
                    type="button"
                    data-bar-action="backdrop"
                    aria-haspopup="menu"
                    aria-expanded={backdropMenuOpen}
                    aria-label={`Backdrop: ${activeBackdrop.label}`}
                    onClick={() => {
                      setZoomMenuOpen(false)
                      setEventMenuOpen(false)
                      setBackdropOpenFocus('checked')
                      setBackdropMenuOpen((v) => !v)
                    }}
                    onKeyDown={(e) => openMenuWithKey(e, 'backdrop')}
                    {...tipProps}
                    className={backdropBtnClass}
                  >
                    {BackdropSwatch}
                    {isFull && (
                      <>
                        <span>{activeBackdrop.label}</span>
                        <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                      </>
                    )}
                  </button>
                )}
              </ActionTooltip>

              <StageBackdropMenu
                open={backdropMenuOpen}
                onClose={(restore) => {
                  setBackdropMenuOpen(false)
                  if (restore) backdropBtnRef.current?.focus({ preventScroll: true })
                }}
                anchorRef={backdropBtnRef}
                openFocus={backdropOpenFocus}
                backdrop={backdrop}
                onBackdropChange={onBackdropChange}
              />
            </>
          )}
        </div>

        <div aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />

        {/* Center: ZOOM + History + Shortcuts */}
        <div
          role={isMeasure ? undefined : 'group'}
          aria-label={isMeasure ? undefined : 'History and zoom controls'}
          className="flex min-w-0 shrink-0 items-center gap-1"
        >
          <div className="flex shrink-0 items-center gap-0.5">
            {isMeasure ? (
              <>
                <span className="inline-flex size-7 shrink-0 items-center justify-center">
                  <ArrowArcLeft size={15} aria-hidden="true" />
                </span>
                <span className="inline-flex size-7 shrink-0 items-center justify-center">
                  <ArrowArcRight size={15} aria-hidden="true" />
                </span>
              </>
            ) : (
              <>
                <IconButton
                  size="sm"
                  variant="ghost"
                  data-bar-action="undo"
                  label="Undo"
                  title="Undo (Ctrl/Cmd+Z)"
                  disabled={!canUndo}
                  onClick={onUndo}
                  className="size-7 min-h-0 min-w-0 border-0 bg-transparent text-icon"
                >
                  <ArrowArcLeft size={15} />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  data-bar-action="redo"
                  label="Redo"
                  title="Redo (Ctrl/Cmd+Shift+Z)"
                  disabled={!canRedo}
                  onClick={onRedo}
                  className="size-7 min-h-0 min-w-0 border-0 bg-transparent text-icon"
                >
                  <ArrowArcRight size={15} />
                </IconButton>
              </>
            )}
          </div>

          <div aria-hidden="true" className="h-[18px] w-px shrink-0 bg-line" />

          <div
            role={isMeasure ? undefined : 'group'}
            aria-label={isMeasure ? undefined : 'Zoom'}
            className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2"
          >
            {isMeasure ? (
              <>
                <span className="inline-flex h-[30px] w-6 items-center justify-center rounded-l-[7px]">
                  <Minus size={13} weight="bold" aria-hidden="true" />
                </span>
                <span className="inline-flex h-[30px] min-w-[46px] items-center justify-center gap-0.5 border-x border-line px-1 font-mono text-[13px] font-medium tabular-nums">
                  <span>{zoomPercent}%</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </span>
                <span className="inline-flex h-[30px] w-6 items-center justify-center rounded-r-[7px]">
                  <Plus size={13} weight="bold" aria-hidden="true" />
                </span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-bar-action="zoom-out"
                  aria-label="Zoom out"
                  title="Zoom out (Ctrl/Cmd -)"
                  disabled={!canZoomOut}
                  onClick={() => onZoomStep('out')}
                  className="fc-press relative inline-flex h-[30px] w-6 items-center justify-center rounded-l-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus size={13} weight="bold" aria-hidden="true" />
                </button>
                <button
                  ref={zoomBtnRef}
                  type="button"
                  data-bar-action="zoom-presets"
                  aria-haspopup="menu"
                  aria-expanded={zoomMenuOpen}
                  aria-label={`Zoom presets, ${zoomPercent}%`}
                  onClick={() => {
                    setBackdropMenuOpen(false)
                    setEventMenuOpen(false)
                    setZoomOpenFocus('checked')
                    setZoomMenuOpen((v) => !v)
                  }}
                  onKeyDown={(e) => openMenuWithKey(e, 'zoom')}
                  className="fc-press relative inline-flex h-[30px] min-w-[46px] items-center justify-center gap-0.5 border-x border-line px-1 font-mono text-[13px] font-medium text-text tabular-nums transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <span data-testid="stage-zoom-percent">{zoomPercent}%</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </button>
                <button
                  type="button"
                  data-bar-action="zoom-in"
                  aria-label="Zoom in"
                  title="Zoom in (Ctrl/Cmd +)"
                  disabled={!canZoomIn}
                  onClick={() => onZoomStep('in')}
                  className="fc-press relative inline-flex h-[30px] w-6 items-center justify-center rounded-r-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={13} weight="bold" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {!isMeasure && (
            <StageZoomMenu
              open={zoomMenuOpen}
              onClose={closeZoomMenu}
              anchorRef={zoomBtnRef}
              openFocus={zoomOpenFocus}
              zoom={zoom}
              fitPercent={fitPercent}
              onZoomChange={onZoomChange}
            />
          )}

          {isMeasure ? (
            <span className="inline-grid size-6 shrink-0 place-items-center">
              <Keyboard size={16} weight="bold" aria-hidden="true" />
            </span>
          ) : (
            <InfoTip
              label="Stage keyboard shortcuts"
              icon={<Keyboard size={16} weight="bold" aria-hidden />}
              above
            >
              Drag layers to align with canvas and neighbour guides. Arrow keys nudge 1 px, Shift +
              Arrow nudges 10 px, Alt + Arrow resizes, Delete removes, and Ctrl/Cmd + +, -, or 0
              zooms.
            </InfoTip>
          )}
        </div>

        <div aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />

        {/* Right: ALERTS */}
        <div
          role={isMeasure ? undefined : 'group'}
          aria-label={isMeasure ? undefined : 'Alert preview and stream actions'}
          className="flex w-auto shrink-0 items-center gap-1"
        >
          <div className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2">
            {isMeasure ? (
              <>
                <span className={eventBtnClass}>
                  <span>{testKindLabel}</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </span>
                <span className="inline-flex h-[30px] shrink-0 items-center justify-center gap-1 rounded-r-[7px] border-l border-line px-2 text-[12.5px] font-medium whitespace-nowrap">
                  <Play size={11} weight="fill" aria-hidden="true" />
                  <span>Test</span>
                </span>
              </>
            ) : (
              <>
                <button
                  ref={eventBtnRef}
                  type="button"
                  data-bar-action="event-select"
                  aria-haspopup="menu"
                  aria-expanded={eventMenuOpen}
                  aria-label={`Select alert event, ${testKindLabel}`}
                  onClick={() => {
                    setBackdropMenuOpen(false)
                    setZoomMenuOpen(false)
                    setEventOpenFocus('checked')
                    setEventMenuOpen((v) => !v)
                  }}
                  onKeyDown={(e) => openMenuWithKey(e, 'event')}
                  className={eventBtnClass}
                >
                  <span>{testKindLabel}</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </button>
                <button
                  type="button"
                  data-bar-action="test"
                  onClick={() => onTestInEditor(testKind)}
                  className="fc-press relative inline-flex h-[30px] shrink-0 items-center justify-center gap-1 rounded-r-[7px] border-l border-line px-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <Play size={11} weight="fill" aria-hidden="true" />
                  <span>Test</span>
                </button>
              </>
            )}
          </div>

          {!isMeasure && (
            <StageEventMenu
              open={eventMenuOpen}
              onClose={closeEventMenu}
              anchorRef={eventBtnRef}
              openFocus={eventOpenFocus}
              testKind={testKind}
              onTestKindChange={onTestKindChange}
            />
          )}

          {isMeasure ? (
            <span className={sendBtnClass(mode)}>
              {sendingToStream ? (
                <span className="fc-busy" aria-hidden="true" />
              ) : (
                <Broadcast size={14} aria-hidden="true" />
              )}
              <span>{isFull ? 'Send to stream' : 'Send'}</span>
              {queueCount > 0 && (
                <span className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums">
                  {queueCount}
                </span>
              )}
            </span>
          ) : (
            <ActionTooltip
              text={queueCount > 0 ? `Send to stream (${queueCount})` : 'Send to stream'}
              srText={sendSrText}
              compactOnly
            >
              {(tipProps) => (
                <Button
                  size="xs"
                  variant="outline"
                  data-bar-action="send"
                  icon={<Broadcast size={14} />}
                  busy={sendingToStream}
                  onClick={() => onSendToStream(testKind)}
                  {...tipProps}
                  className={sendBtnClass(mode)}
                >
                  <span>{isFull ? 'Send to stream' : 'Send'}</span>
                  {queueCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums"
                    >
                      {queueCount}
                    </span>
                  )}
                </Button>
              )}
            </ActionTooltip>
          )}

          {isMeasure ? (
            <span className="inline-flex size-7 shrink-0 items-center justify-center">
              {clearingQueue ? (
                <span className="fc-busy" aria-hidden="true" />
              ) : (
                <XCircle size={17} aria-hidden="true" />
              )}
            </span>
          ) : (
            <ActionTooltip text={clearQueueLabel} srText={clearQueueLabel} align="end">
              {(tipProps) => (
                <IconButton
                  size="sm"
                  variant="ghost"
                  data-bar-action="clear-queue"
                  label="Clear queue"
                  title={undefined}
                  disabled={clearingQueue}
                  onClick={onClearQueue}
                  {...tipProps}
                  className="size-7 min-h-0 min-w-0 border-0 bg-transparent text-icon"
                >
                  {clearingQueue ? (
                    <span className="fc-busy" aria-hidden="true" />
                  ) : (
                    <XCircle size={17} aria-hidden="true" />
                  )}
                </IconButton>
              )}
            </ActionTooltip>
          )}

          {isMeasure ? (
            <span className="inline-grid size-6 shrink-0 place-items-center" />
          ) : (
            <InfoTip label="About editor vs live broadcast" above>
              Test previews an alert only inside this editor canvas. Send to stream pushes a real
              test alert through the stream queue to connected overlays.
            </InfoTip>
          )}
        </div>
      </>
    )
  }

  return (
    <StageBarDensityContext.Provider value={{ density }}>
      <div ref={containerRef} className="relative w-full shrink-0">
        {/* Hidden single-row measuring strips (re-measured only on font/label changes) */}
        <div
          aria-hidden="true"
          className="pointer-events-none invisible absolute top-0 left-0 h-0 w-full overflow-hidden"
        >
          <div
            ref={fullMeasureRef}
            data-measure-density="full"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            {renderSingleRowItems('full', true)}
          </div>
          <div
            ref={compactMeasureRef}
            data-measure-density="compact"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            {renderSingleRowItems('compact', true)}
          </div>
        </div>

        <div
          ref={toolbarRef}
          data-testid="stage-bottom-bar"
          data-density={density}
          role="toolbar"
          aria-label="Scene editor controls"
          className={
            density === 'stacked'
              ? 'flex shrink-0 flex-col gap-2 rounded-panel border border-line bg-surface-1 px-1.5 py-1.5 shadow-1'
              : SINGLE_ROW_BAR_CLASS
          }
        >
          {density === 'stacked' ? (
            <>
              {/* Row 1: Undo/Redo + Zoom + View bottom sheet trigger */}
              <div className="flex w-full min-w-0 items-center justify-between gap-1">
                <div
                  role="group"
                  aria-label="History and zoom controls"
                  className="flex min-w-0 shrink-0 items-center gap-1"
                >
                  <div className="flex shrink-0 items-center gap-0.5">
                    <IconButton
                      size="sm"
                      variant="ghost"
                      data-bar-action="undo"
                      label="Undo"
                      title="Undo (Ctrl/Cmd+Z)"
                      disabled={!canUndo}
                      onClick={onUndo}
                      className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
                    >
                      <ArrowArcLeft size={15} />
                    </IconButton>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      data-bar-action="redo"
                      label="Redo"
                      title="Redo (Ctrl/Cmd+Shift+Z)"
                      disabled={!canRedo}
                      onClick={onRedo}
                      className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
                    >
                      <ArrowArcRight size={15} />
                    </IconButton>
                  </div>

                  <div
                    role="group"
                    aria-label="Zoom"
                    className="inline-flex h-[42px] shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2"
                  >
                    <button
                      type="button"
                      data-bar-action="zoom-out"
                      aria-label="Zoom out"
                      title="Zoom out (Ctrl/Cmd -)"
                      disabled={!canZoomOut}
                      onClick={() => onZoomStep('out')}
                      className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-l-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus size={13} weight="bold" aria-hidden="true" />
                    </button>
                    <button
                      ref={zoomBtnRef}
                      type="button"
                      data-bar-action="zoom-presets"
                      aria-haspopup="menu"
                      aria-expanded={zoomMenuOpen}
                      aria-label={`Zoom presets, ${zoomPercent}%`}
                      onClick={() => {
                        setBackdropMenuOpen(false)
                        setEventMenuOpen(false)
                        setZoomOpenFocus('checked')
                        setZoomMenuOpen((v) => !v)
                      }}
                      onKeyDown={(e) => openMenuWithKey(e, 'zoom')}
                      className="fc-press relative inline-flex h-10 min-w-[44px] items-center justify-center gap-0.5 border-x border-line px-1 font-mono text-[12.5px] font-medium text-text tabular-nums transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                    >
                      <span data-testid="stage-zoom-percent">{zoomPercent}%</span>
                    </button>
                    <button
                      type="button"
                      data-bar-action="zoom-in"
                      aria-label="Zoom in"
                      title="Zoom in (Ctrl/Cmd +)"
                      disabled={!canZoomIn}
                      onClick={() => onZoomStep('in')}
                      className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-r-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus size={13} weight="bold" aria-hidden="true" />
                    </button>
                  </div>

                  <StageZoomMenu
                    open={zoomMenuOpen}
                    onClose={closeZoomMenu}
                    anchorRef={zoomBtnRef}
                    openFocus={zoomOpenFocus}
                    zoom={zoom}
                    fitPercent={fitPercent}
                    onZoomChange={onZoomChange}
                  />
                </div>

                <button
                  ref={viewSheetBtnRef}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={viewSheetOpen}
                  title="View options"
                  onClick={() => setViewSheetOpen(true)}
                  className={cx(
                    'fc-press ml-auto inline-flex h-[42px] min-h-[40px] shrink-0 items-center gap-1 rounded-[8px] border px-2 text-[12.5px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    viewSheetOpen
                      ? 'border-accent-line bg-accent-soft text-text'
                      : 'border-line-strong bg-surface-2 text-text hover:bg-surface-3',
                  )}
                >
                  <SlidersHorizontal
                    size={14}
                    aria-hidden="true"
                    className={viewSheetOpen ? 'text-accent-text' : 'text-icon'}
                  />
                  <span>View</span>
                </button>
              </div>

              {/* Row 2: Alert event + Test + Send + Clear queue */}
              <div
                role="group"
                aria-label="Alert preview and stream actions"
                className="flex w-full min-w-0 items-center gap-1"
              >
                <div className="inline-flex h-[42px] min-w-0 flex-1 items-center rounded-[8px] border border-line-strong bg-surface-2">
                  <button
                    ref={eventBtnRef}
                    type="button"
                    data-bar-action="event-select"
                    aria-haspopup="menu"
                    aria-expanded={eventMenuOpen}
                    aria-label={`Select alert event, ${testKindLabel}`}
                    onClick={() => {
                      setBackdropMenuOpen(false)
                      setZoomMenuOpen(false)
                      setEventOpenFocus('checked')
                      setEventMenuOpen((v) => !v)
                    }}
                    onKeyDown={(e) => openMenuWithKey(e, 'event')}
                    className="fc-press relative inline-flex h-10 min-w-0 flex-1 items-center justify-between gap-1 rounded-l-[7px] px-2 text-[12.5px] font-medium text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                  >
                    <span className="truncate">{testKindLabel}</span>
                    <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                  </button>
                  <button
                    type="button"
                    data-bar-action="test"
                    onClick={() => onTestInEditor(testKind)}
                    className="fc-press relative inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-r-[7px] border-l border-line px-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                  >
                    <Play size={11} weight="fill" aria-hidden="true" />
                    <span>Test</span>
                  </button>
                </div>

                <StageEventMenu
                  open={eventMenuOpen}
                  onClose={closeEventMenu}
                  anchorRef={eventBtnRef}
                  openFocus={eventOpenFocus}
                  testKind={testKind}
                  onTestKindChange={onTestKindChange}
                />

                <ActionTooltip
                  text={queueCount > 0 ? `Send to stream (${queueCount})` : 'Send to stream'}
                  srText={sendSrText}
                  compactOnly
                >
                  {(tipProps) => (
                    <Button
                      size="xs"
                      variant="outline"
                      data-bar-action="send"
                      icon={<Broadcast size={14} />}
                      busy={sendingToStream}
                      onClick={() => onSendToStream(testKind)}
                      {...tipProps}
                      className={sendBtnClass('stacked')}
                    >
                      <span>Send</span>
                      {queueCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums"
                        >
                          {queueCount}
                        </span>
                      )}
                    </Button>
                  )}
                </ActionTooltip>

                <ActionTooltip text={clearQueueLabel} srText={clearQueueLabel} align="end">
                  {(tipProps) => (
                    <IconButton
                      size="sm"
                      variant="ghost"
                      data-bar-action="clear-queue"
                      label="Clear queue"
                      title={undefined}
                      disabled={clearingQueue}
                      onClick={onClearQueue}
                      {...tipProps}
                      className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
                    >
                      {clearingQueue ? (
                        <span className="fc-busy" aria-hidden="true" />
                      ) : (
                        <XCircle size={17} aria-hidden="true" />
                      )}
                    </IconButton>
                  )}
                </ActionTooltip>
              </div>
            </>
          ) : (
            renderSingleRowItems(density, false)
          )}
        </div>

        <StageViewSheet
          open={viewSheetOpen}
          onClose={() => setViewSheetOpen(false)}
          openerRef={viewSheetBtnRef}
          preview={preview}
          onTogglePreview={onTogglePreview}
          showGrid={showGrid}
          onToggleGrid={onToggleGrid}
          snapEnabled={snapEnabled}
          onToggleSnap={onToggleSnap}
          backdrop={backdrop}
          onBackdropChange={onBackdropChange}
          swatchStyle={BACKDROP_SWATCH_STYLE}
        />
      </div>
    </StageBarDensityContext.Provider>
  )
}
