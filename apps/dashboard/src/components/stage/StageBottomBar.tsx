import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { KIND_LABEL } from '@ferrocast/api'
import { useToastAvoid } from '@ferrocast/ui'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from './backdrop'
import type { ZoomMode } from './geometry'
import { BACKDROP_SWATCH_STYLE } from './StageBarMenus'
import { SINGLE_ROW_BAR_CLASS, SINGLE_ROW_MEASURE_CLASS } from './StageBarSlots'
import { SingleRowControls, type SingleRowControlsProps } from './StageBottomSingleRow'
import { StageBottomStackedRow } from './StageBottomStackedRow'
import {
  StageBarDensityContext,
  readFallbackStageBarDensity,
  useStageBarDensityControl,
  useStageBarDensityFreeze,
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
/** Safety margin (px) when comparing measured single-row width against available container width. */
const MEASURE_SAFETY_PX = 4

const FALLBACK_KEY_MAP: Readonly<Record<string, readonly string[]>> = {
  preview: ['view'],
  grid: ['view'],
  snap: ['view'],
  backdrop: ['view'],
  view: ['preview'],
  shortcuts: ['zoom-in', 'zoom-presets', 'view'],
  'broadcast-info': ['clear-queue', 'send', 'test', 'view'],
}

function hasOpenOverlay(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]') !==
      null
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
  const {
    density: parentDensity,
    setDensity: setParentDensity,
    frozen: parentFrozen,
  } = useStageBarDensityControl()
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

  const localFrozen = backdropMenuOpen || zoomMenuOpen || eventMenuOpen || viewSheetOpen
  useStageBarDensityFreeze(localFrozen)
  const isFrozen = Boolean(parentFrozen) || localFrozen
  const isFrozenRef = useRef(isFrozen)
  isFrozenRef.current = isFrozen

  const containerRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  useToastAvoid(toolbarRef, true, [density])
  const pendingFocusKeyRef = useRef<string | null>(null)
  const fullMeasureRef = useRef<HTMLDivElement>(null)
  const compactMeasureRef = useRef<HTMLDivElement>(null)
  const measuredWidthsRef = useRef<{ full: number; compact: number } | null>(null)
  const hasMeasuredRef = useRef(false)
  const pendingEvalRef = useRef(false)
  const pendingNoHysteresisRef = useRef(false)

  const backdropBtnRef = useRef<HTMLButtonElement>(null)
  const zoomBtnRef = useRef<HTMLButtonElement>(null)
  const eventBtnRef = useRef<HTMLButtonElement>(null)
  const viewSheetBtnRef = useRef<HTMLButtonElement>(null)

  const activeBackdrop = CANVAS_BACKDROPS.find((b) => b.id === backdrop) ?? CANVAS_BACKDROPS[0]!
  const fitPercent = Math.round(fitScale * 100)
  const testKindLabel = KIND_LABEL[testKind] ?? testKind
  const clearQueueText = queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'
  const clearQueueSrText = queueCount > 0 ? `Clear queue (${queueCount})` : undefined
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

      if (hasMeasuredRef.current && (isFrozenRef.current || hasOpenOverlay())) {
        if (next !== current) {
          pendingEvalRef.current = true
          if (!applyHysteresis) pendingNoHysteresisRef.current = true
        }
        return
      }

      hasMeasuredRef.current = true
      pendingEvalRef.current = false
      pendingNoHysteresisRef.current = false

      if (next !== current) {
        const barEl = toolbarRef.current
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null
        if (barEl && activeEl instanceof HTMLElement && barEl.contains(activeEl)) {
          pendingFocusKeyRef.current =
            activeEl.getAttribute('data-bar-key') ??
            activeEl.closest<HTMLElement>('[data-bar-key]')?.getAttribute('data-bar-key') ??
            null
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
      if (!cancelled) evaluateDensity(false, true)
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

  useEffect(() => {
    if (isFrozen || hasOpenOverlay()) return
    if (pendingEvalRef.current) {
      evaluateDensity(!pendingNoHysteresisRef.current, false)
    }
  }, [isFrozen, evaluateDensity])

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return
    const checkThaw = () => {
      if (!pendingEvalRef.current || isFrozenRef.current || hasOpenOverlay()) return
      evaluateDensity(!pendingNoHysteresisRef.current, false)
    }
    const mo = new MutationObserver(checkThaw)
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'role'],
    })
    return () => mo.disconnect()
  }, [evaluateDensity])

  useLayoutEffect(() => {
    setParentDensity?.(density)
  }, [density, setParentDensity])

  useLayoutEffect(() => {
    const pending = pendingFocusKeyRef.current
    pendingFocusKeyRef.current = null
    if (!pending) return
    const barEl = toolbarRef.current
    if (!barEl) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (active && active !== document.body && barEl.contains(active)) return
    const candidates = [pending, ...(FALLBACK_KEY_MAP[pending] ?? [])]
    for (const key of candidates) {
      const matched = barEl.querySelector<HTMLElement>(`[data-bar-key="${key}"]`)
      const target =
        matched && matched.tagName !== 'BUTTON'
          ? matched.querySelector<HTMLElement>('button')
          : matched
      if (target && !(target as HTMLButtonElement).disabled) {
        target.focus({ preventScroll: true })
        break
      }
    }
  }, [density])

  useEffect(() => {
    if (density === 'stacked') {
      setBackdropMenuOpen(false)
    } else {
      setViewSheetOpen(false)
    }
  }, [density])

  const openMenuWithKey = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>, menu: 'backdrop' | 'zoom' | 'event') => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const edge = e.key === 'ArrowUp' ? 'last' : 'checked'
      setBackdropMenuOpen(menu === 'backdrop')
      setZoomMenuOpen(menu === 'zoom')
      setEventMenuOpen(menu === 'event')
      if (menu === 'backdrop') setBackdropOpenFocus(edge)
      if (menu === 'zoom') setZoomOpenFocus(edge)
      if (menu === 'event') setEventOpenFocus(edge)
    },
    [],
  )

  const toggleBackdropMenu = useCallback(() => {
    setZoomMenuOpen(false)
    setEventMenuOpen(false)
    setBackdropOpenFocus('checked')
    setBackdropMenuOpen((v) => !v)
  }, [])

  const closeBackdropMenu = useCallback((restore: boolean) => {
    setBackdropMenuOpen(false)
    if (restore) backdropBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const toggleZoomMenu = useCallback(() => {
    setBackdropMenuOpen(false)
    setEventMenuOpen(false)
    setZoomOpenFocus('checked')
    setZoomMenuOpen((v) => !v)
  }, [])

  const closeZoomMenu = useCallback((restore: boolean) => {
    setZoomMenuOpen(false)
    if (restore) zoomBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const toggleEventMenu = useCallback(() => {
    setBackdropMenuOpen(false)
    setZoomMenuOpen(false)
    setEventOpenFocus('checked')
    setEventMenuOpen((v) => !v)
  }, [])

  const closeEventMenu = useCallback((restore: boolean) => {
    setEventMenuOpen(false)
    if (restore) eventBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const ownDensityContext = useMemo(() => ({ density }), [density])

  const sharedSingleRowProps: Omit<SingleRowControlsProps, 'mode' | 'measure'> = {
    preview,
    onTogglePreview,
    showGrid,
    onToggleGrid,
    snapEnabled,
    onToggleSnap,
    backdrop,
    activeBackdropLabel: activeBackdrop.label,
    onBackdropChange,
    backdropMenuOpen,
    backdropOpenFocus,
    backdropBtnRef,
    onToggleBackdropMenu: toggleBackdropMenu,
    onCloseBackdropMenu: closeBackdropMenu,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    zoom,
    zoomPercent,
    fitPercent,
    canZoomIn,
    canZoomOut,
    onZoomChange,
    onZoomStep,
    zoomMenuOpen,
    zoomOpenFocus,
    zoomBtnRef,
    onToggleZoomMenu: toggleZoomMenu,
    onCloseZoomMenu: closeZoomMenu,
    testKind,
    testKindLabel,
    onTestKindChange,
    onTestInEditor,
    eventMenuOpen,
    eventOpenFocus,
    eventBtnRef,
    onToggleEventMenu: toggleEventMenu,
    onCloseEventMenu: closeEventMenu,
    onSendToStream,
    sendingToStream,
    sendSrText,
    onClearQueue,
    clearingQueue,
    queueCount,
    clearQueueText,
    clearQueueSrText,
    openMenuWithKey,
  }

  return (
    <StageBarDensityContext.Provider value={ownDensityContext}>
      <div ref={containerRef} className="relative w-full shrink-0">
        {/* Hidden single-row measuring strips using identical components (never drift) */}
        <div
          aria-hidden="true"
          inert
          className="pointer-events-none invisible absolute top-0 left-0 h-0 w-full overflow-hidden"
        >
          <div
            ref={fullMeasureRef}
            data-measure-density="full"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            <SingleRowControls {...sharedSingleRowProps} mode="full" measure />
          </div>
          <div
            ref={compactMeasureRef}
            data-measure-density="compact"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            <SingleRowControls {...sharedSingleRowProps} mode="compact" measure />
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
            <StageBottomStackedRow
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={onUndo}
              onRedo={onRedo}
              zoom={zoom}
              zoomPercent={zoomPercent}
              fitPercent={fitPercent}
              canZoomIn={canZoomIn}
              canZoomOut={canZoomOut}
              onZoomChange={onZoomChange}
              onZoomStep={onZoomStep}
              zoomMenuOpen={zoomMenuOpen}
              zoomOpenFocus={zoomOpenFocus}
              zoomBtnRef={zoomBtnRef}
              onToggleZoomMenu={toggleZoomMenu}
              onCloseZoomMenu={closeZoomMenu}
              viewSheetOpen={viewSheetOpen}
              viewSheetBtnRef={viewSheetBtnRef}
              onOpenViewSheet={() => setViewSheetOpen(true)}
              testKind={testKind}
              testKindLabel={testKindLabel}
              onTestKindChange={onTestKindChange}
              onTestInEditor={onTestInEditor}
              eventMenuOpen={eventMenuOpen}
              eventOpenFocus={eventOpenFocus}
              eventBtnRef={eventBtnRef}
              onToggleEventMenu={toggleEventMenu}
              onCloseEventMenu={closeEventMenu}
              onSendToStream={onSendToStream}
              sendingToStream={sendingToStream}
              sendSrText={sendSrText}
              onClearQueue={onClearQueue}
              clearingQueue={clearingQueue}
              queueCount={queueCount}
              clearQueueText={clearQueueText}
              clearQueueSrText={clearQueueSrText}
              openMenuWithKey={openMenuWithKey}
            />
          ) : (
            <SingleRowControls {...sharedSingleRowProps} mode={density} measure={false} />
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
