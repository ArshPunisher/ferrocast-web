import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  KIND_LABEL,
  anySample,
  defaultRules,
  isBrandLayer,
  renderAlert,
  selectAlert,
  type AlertRule,
  type Design,
  type Goal,
  type Media,
  type Overlay,
  type OverlayState,
  type RenderedAlert,
  type Theme,
  type Widget,
} from '@ferrocast/api'
import {
  WIDGET_THEME_STYLE_OPTIONS,
  applyWidgetStyleToAll,
  applyWidgetThemeStyleOption,
  isMainSceneStyledKind,
  sceneWidgetThemeStyleId,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs/widget-themes'
import { toast } from '@ferrocast/ui'
import { useAction, useClient } from '../../lib/hooks'
import { hasOpenDialog, isEditableElement, isTextEditingElement } from '../../lib/keys'
import { useLive } from '../../lib/store'
import { layerName, type Layout } from '../layout/LayoutEditor'
import { clampWidget } from '../layout/widget-settings'
import type { AddPanelTheme } from './AddPanel'
import { StageBoard, StageBottomBar } from './StageBoard'
import { StageBarDensityProvider } from './stage-density'
import { StageDock } from './StageDock'
import { StageDrawer } from './StageDrawer'
import { StageInspector } from './StageInspector'
import { StageTopBar } from './StageTopBar'
import { readStoredBackdrop, writeStoredBackdrop, type CanvasBackdropId } from './backdrop'
import { canStepZoom, parseZoomShortcut, stepZoom, type ZoomMode } from './geometry'

export interface StageEditorProps {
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
  onWidgets: (widgets: Widget[], opts?: { merge?: boolean }) => void
  brandLocked: boolean
  state: OverlayState
  themes: Theme[]
  goals: Goal[]
  /** The library; `null` while it is still loading (the live view then waits for it). */
  media: Media[] | null | undefined
  onUploaded?: ((m: Media) => void) | undefined
  onGoalCreated: (g: Goal) => void
  usesObs: boolean
  addingToObs: boolean
  onAddToObs: () => void
  onAddToStudio: () => void
  readOnly?: boolean | undefined
  statusBarRef?: RefObject<HTMLDivElement | null> | undefined
  design?: Design | null | undefined
}

function readCompactViewport(): boolean {
  if (typeof window === 'undefined') return false
  const mq =
    typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 1023px)') : null
  if (mq?.matches) return true
  return window.innerWidth > 0 && window.innerWidth < 1024
}

function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState(readCompactViewport)

  useEffect(() => {
    const update = () => setCompact(readCompactViewport())
    update()
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 1023px)') : null
    mq?.addEventListener('change', update)
    window.addEventListener('resize', update)
    return () => {
      mq?.removeEventListener('change', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return compact
}

/**
 * Full Stage overlay editor shell (Screen S1): top bar, left dock (or drawer < 1024 px),
 * auto-fitting canvas board with zoom/snap/nudge, and right inspector (or drawer < 1024 px).
 */
const TEST_ALERT_GAP_MS = 250
const TEST_ALERT_EXIT_BUFFER_MS = 150

/**
 * Playback time (hold + exit) for one alert in `AlertsWidget`, excluding trailing buffer
 * and inter-alert queue gap.
 */
function testAlertPlayDurationMs(a: RenderedAlert): number {
  const durationMs = Number.isFinite(a.duration_ms)
    ? Math.min(Math.max(a.duration_ms, 1000), 60_000)
    : 7000
  if (a.design) {
    const rawOut = a.design.look?.anim?.out_ms
    const outMs =
      typeof rawOut === 'number' && Number.isFinite(rawOut)
        ? Math.max(220, Math.min(3000, rawOut))
        : 500
    return durationMs + outMs
  }
  return durationMs + (a.anim ? 0 : 300)
}

/** Widget theme style every new scene starts in (owner decision, 9 Dec). */
const NEW_SCENE_STYLE_ID = 'builtin.clean-glass'

export function StageEditor({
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
  onWidgets,
  brandLocked,
  state,
  themes,
  goals,
  media,
  onUploaded,
  onGoalCreated,
  usesObs,
  addingToObs,
  onAddToObs,
  onAddToStudio,
  readOnly = false,
  statusBarRef,
  design,
}: StageEditorProps) {
  const client = useClient()
  const { run, busy } = useAction()
  const queue = useLive((s) => s.queue)
  const queueCount = (queue?.waiting.length ?? 0) + (queue?.playing ? 1 : 0)

  const [selected, setSelected] = useState<string | null>(null)
  const [zoom, setZoom] = useState<ZoomMode>('fit')
  const [fitScale, setFitScale] = useState(0.5)
  const fitScaleRef = useRef(fitScale)
  fitScaleRef.current = fitScale

  const mediaList = media ?? []
  const [preview, setPreview] = useState(true)
  const [testVarsByWidgetId, setTestVarsByWidgetId] = useState<
    Record<string, Record<string, string>>
  >({})
  const [showGrid, setShowGrid] = useState(true)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [backdrop, setBackdrop] = useState<CanvasBackdropId>(() => readStoredBackdrop())

  const [testKind, setTestKind] = useState<string>('follow')
  const [testAlert, setTestAlert] = useState<{ key: number; alert: RenderedAlert } | null>(null)
  const testSeq = useRef(0)
  const [motionPreview, setMotionPreview] = useState<{ id: string; seq: number } | null>(null)
  const motionSeq = useRef(0)
  const testAlertTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const testAlertPlayEndAt = useRef(0)
  const clearTestAlertTimer = useCallback((resetEndAt = true) => {
    if (testAlertTimer.current) {
      clearTimeout(testAlertTimer.current)
      testAlertTimer.current = null
    }
    if (resetEndAt) testAlertPlayEndAt.current = 0
  }, [])
  useEffect(() => () => clearTestAlertTimer(true), [clearTestAlertTimer])
  const [alertRules, setAlertRules] = useState<AlertRule[]>(() => defaultRules())

  const [announcement, setAnnouncement] = useState<{ seq: number; text: string } | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  const isCompact = useIsCompactViewport()
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false)
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false)

  const layersBtnRef = useRef<HTMLButtonElement>(null)
  const inspectorBtnRef = useRef<HTMLButtonElement>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isCompact) {
      setLeftDrawerOpen(false)
      setRightDrawerOpen(false)
      setAddOpen(false)
    }
  }, [isCompact])

  useEffect(() => {
    if (selected && !overlay.widgets.some((w) => w.id === selected)) {
      setSelected(null)
    }
  }, [selected, overlay.widgets])

  useEffect(() => {
    let active = true
    void (client.alertRules?.().catch(() => null) ?? Promise.resolve(null)).then((rules) => {
      if (active && Array.isArray(rules) && rules.length > 0) {
        setAlertRules(rules)
      }
    })
    return () => {
      active = false
    }
  }, [client])

  const layout: Layout = useMemo(
    () => ({
      name: overlay.name,
      width: overlay.width,
      height: overlay.height,
      widgets: overlay.widgets,
      ...(overlay.design !== undefined ? { design: overlay.design } : {}),
    }),
    [overlay.name, overlay.width, overlay.height, overlay.widgets, overlay.design],
  )

  const sel = useMemo(
    () => overlay.widgets.find((w) => w.id === selected) ?? null,
    [overlay.widgets, selected],
  )

  const onWidgetsRef = useRef(onWidgets)
  onWidgetsRef.current = onWidgets

  const overlayWidgetsRef = useRef(overlay.widgets)
  overlayWidgetsRef.current = overlay.widgets

  const layoutBoundsRef = useRef({ width: overlay.width, height: overlay.height })
  layoutBoundsRef.current = { width: overlay.width, height: overlay.height }

  const goalsRef = useRef(goals)
  goalsRef.current = goals

  const [designCatalog, setDesignCatalog] = useState<Design[]>([])

  useEffect(() => {
    let active = true
    if (typeof client?.designs !== 'function') return
    void client
      .designs()
      .then((list) => {
        if (active && Array.isArray(list)) setDesignCatalog(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [client])

  const activeTheme: AddPanelTheme | undefined = useMemo(() => {
    if (design) return design
    const designId = overlay.design?.id
    if (designId) {
      const matchedDesign =
        designCatalog.find((d) => d.id === designId) ??
        WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === designId) ??
        themes.find((t) => t.id === designId)
      if (matchedDesign) return matchedDesign
    }
    const styleId = sceneWidgetThemeStyleId(overlay.widgets)
    if (styleId && styleId !== 'mixed') {
      const styleOption =
        designCatalog.find((d) => d.id === styleId) ??
        WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === styleId)
      if (styleOption) return styleOption
    }
    // A scene with no styleable widgets yet (empty board, alerts only) has no style to follow:
    // every new scene starts in Clean glass, like the sample Main scene and the Everything starter.
    if (!overlay.widgets.some((w) => isMainSceneStyledKind(w.kind))) {
      const cleanGlass = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === NEW_SCENE_STYLE_ID)
      if (cleanGlass) return cleanGlass
    }
    const widgetTheme = overlay.widgets.find(
      (w): w is Exclude<Widget, { kind: 'layer' }> =>
        w.kind !== 'layer' && 'theme' in w.config && typeof w.config.theme === 'string',
    )?.config.theme
    const targetId = designId ?? widgetTheme
    return themes.find((t) => t.id === targetId) ?? themes[0]
  }, [design, designCatalog, overlay.design?.id, overlay.widgets, themes])

  const updateWidget = useCallback((w: Widget, opts?: { merge?: boolean }) => {
    const clamped = clampWidget(w, layoutBoundsRef.current)
    onWidgetsRef.current(
      overlayWidgetsRef.current.map((x) => (x.id === w.id ? clamped : x)),
      opts,
    )
  }, [])

  // Id of a layer just added from the Add panel; once it is on the canvas it takes keyboard focus.
  const focusAfterInsertRef = useRef<string | null>(null)

  const insertWidget = useCallback(
    (w: Widget, opts: { bottom?: boolean; focus?: boolean } = {}) => {
      const current = overlayWidgetsRef.current
      if (current.length >= 40) {
        toast({
          tone: 'warn',
          message: 'A layout can hold up to 40 layers.',
          hint: 'Remove one first.',
        })
        return
      }
      if (
        typeof document !== 'undefined' &&
        isEditableElement(document.activeElement) &&
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur()
      }
      const defaultGoalId = goalsRef.current[0]?.id
      const resolved =
        w.kind === 'goal' && !w.config.goal_id && defaultGoalId
          ? ({ ...w, config: { ...w.config, goal_id: defaultGoalId } } as Widget)
          : w
      const clamped = clampWidget(resolved, layoutBoundsRef.current)
      const insertAtBottom =
        opts.bottom ?? (clamped.kind === 'layer' && clamped.config.type === 'fx')
      onWidgetsRef.current(insertAtBottom ? [clamped, ...current] : [...current, clamped])
      setSelected(clamped.id)
      if (opts.focus) focusAfterInsertRef.current = clamped.id
    },
    [],
  )

  useEffect(() => {
    const id = focusAfterInsertRef.current
    if (!id || !overlay.widgets.some((w) => w.id === id)) return
    focusAfterInsertRef.current = null
    // After the Add panel and any drawer have closed and given focus back, the new layer takes it.
    const timer = window.setTimeout(() => {
      const el = canvasRef.current?.querySelector<HTMLElement>(
        `[data-widget-id="${CSS.escape(id)}"]`,
      )
      el?.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [overlay.widgets])

  // Escape drops the selection (like clicking empty canvas), unless it belongs to a field or dialog.
  const hasSelectionRef = useRef(false)
  hasSelectionRef.current = selected !== null
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (!hasSelectionRef.current || hasOpenDialog()) return
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (isEditableElement(e.target) || isEditableElement(active)) return
      setSelected(null)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [])

  const removeWidget = useCallback((id: string) => {
    const current = overlayWidgetsRef.current
    const target = current.find((x) => x.id === id)
    const activeDialog =
      typeof document !== 'undefined'
        ? document.activeElement?.closest<HTMLElement>('[role="dialog"]')
        : null
    onWidgetsRef.current(current.filter((x) => x.id !== id))
    setSelected(null)
    setAnnouncement((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      text: target
        ? `Removed ${layerName(target)}. Press Cmd or Ctrl + Z to undo.`
        : 'Removed layer.',
    }))
    if (activeDialog) {
      const closeBtn = activeDialog.querySelector<HTMLElement>('button[aria-label^="Close "]')
      ;(closeBtn ?? activeDialog).focus({ preventScroll: true })
    } else {
      canvasRef.current?.focus({ preventScroll: true })
    }
  }, [])

  // Keyboard zoom shortcuts (Ctrl/Cmd + +/-/0)
  useEffect(() => {
    const onZoomKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const action = parseZoomShortcut(e)
      if (!action) return
      const target = e.target
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (isEditableElement(target) || isEditableElement(active)) return
      e.preventDefault()
      setZoom((prev) => (action === 'fit' ? 'fit' : stepZoom(prev, action, fitScaleRef.current)))
    }
    window.addEventListener('keydown', onZoomKeyDown)
    return () => window.removeEventListener('keydown', onZoomKeyDown)
  }, [])

  // Delete / Backspace shortcut to remove selected unlocked layer
  const deleteActionRef = useRef({ sel, brandLocked, removeWidget })
  deleteActionRef.current = { sel, brandLocked, removeWidget }

  useEffect(() => {
    if (readOnly) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (hasOpenDialog()) return
      const target = e.target
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (isEditableElement(target) || isEditableElement(active)) {
        if (
          e.key === 'Backspace' &&
          !isTextEditingElement(target) &&
          !isTextEditingElement(active)
        ) {
          e.preventDefault()
        }
        return
      }
      e.preventDefault()
      const { sel: current, brandLocked: lockedBrand, removeWidget: del } = deleteActionRef.current
      if (!current) return
      if (current.locked) {
        toast({ tone: 'warn', message: 'Unlock this layer to remove it.' })
        return
      }
      if (lockedBrand && isBrandLayer(current)) {
        toast({ tone: 'warn', message: 'Built-in designs keep this Ferrocast mark.' })
        return
      }
      del(current.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readOnly])

  const handleTestInEditor = (kind: string) => {
    const sample = anySample(kind)
    if (!sample) {
      toast({
        tone: 'error',
        message: `No sample alert available for ${KIND_LABEL[kind] ?? kind}.`,
      })
      return
    }
    const matched = selectAlert(alertRules, sample) ?? selectAlert(defaultRules(), sample)
    if (!matched) {
      toast({ tone: 'info', message: 'No matching alert rule found for this event.' })
      return
    }
    testSeq.current += 1
    const seqNum = testSeq.current
    const rendered = renderAlert(
      `editor-preview-${seqNum}`,
      matched.rule,
      matched.variation,
      sample,
    )
    const now = Date.now()
    const playMs = testAlertPlayDurationMs(rendered)
    const playEndAt =
      preview && testAlertPlayEndAt.current > now
        ? testAlertPlayEndAt.current + TEST_ALERT_GAP_MS + playMs
        : now + playMs
    testAlertPlayEndAt.current = playEndAt
    if (!preview) setPreview(true)
    setTestAlert({ key: seqNum, alert: rendered })
    clearTestAlertTimer(false)
    testAlertTimer.current = setTimeout(
      () => {
        testAlertTimer.current = null
        if (testSeq.current === seqNum) {
          testAlertPlayEndAt.current = 0
          setTestAlert(null)
        }
      },
      playEndAt + TEST_ALERT_EXIT_BUFFER_MS - now,
    )
    const hasVisibleAlertsWidget = overlay.widgets.some((w) => w.kind === 'alerts' && !w.hidden)
    if (!hasVisibleAlertsWidget) {
      toast({
        tone: 'info',
        message: 'In-editor preview triggered. Add a visible Alerts layer to see it on canvas.',
      })
    }
  }

  const handleSendToStream = (kind: string) => {
    void run('send-to-stream', () => client.test(kind), {
      success: `Test ${(KIND_LABEL[kind] ?? kind).toLowerCase()} sent to stream overlays.`,
    })
  }

  const handleClearQueue = () => {
    void run(
      'clear-queue',
      async () => {
        const q = await client.queueClear()
        useLive.getState().setQueue(q)
        return q
      },
      { success: 'Waiting alerts cleared.' },
    )
  }

  const handleEmptyAdd = () => {
    if (isCompact) {
      setRightDrawerOpen(false)
      setLeftDrawerOpen(true)
    }
    setAddOpen(true)
  }

  const zoomPercent = Math.round((zoom === 'fit' ? fitScale : zoom) * 100)

  const dockNode = (inDrawer: boolean) => (
    <StageDock
      layout={layout}
      theme={activeTheme}
      goals={goals}
      media={mediaList}
      onUploaded={onUploaded}
      selected={selected}
      onSelect={(id) => {
        setSelected(id)
        if (inDrawer) setLeftDrawerOpen(false)
      }}
      onWidgets={(ws) => onWidgets(ws)}
      onInsertWidget={(w, opts) => {
        insertWidget(w, { ...opts, focus: true })
        if (inDrawer) setLeftDrawerOpen(false)
      }}
      readOnly={readOnly}
      brandLocked={brandLocked}
      addOpen={addOpen}
      onAddOpenChange={setAddOpen}
      addButtonRef={addButtonRef}
      inDrawer={inDrawer}
    />
  )

  const inspectorNode = (inDrawer: boolean) => (
    <StageInspector
      layout={layout}
      sel={sel}
      state={state}
      themes={themes}
      goals={goals}
      media={mediaList}
      readOnly={readOnly}
      brandLocked={brandLocked}
      onGoalCreated={onGoalCreated}
      onUploaded={onUploaded}
      onUpdate={updateWidget}
      onDuplicate={(w) => insertWidget(w)}
      onRemove={removeWidget}
      onApplyWidgetThemeStyle={(optionId: WidgetThemeStyleOption['id'] | '') => {
        if (readOnly) return
        onWidgetsRef.current(
          overlayWidgetsRef.current.map((w) =>
            w.locked ? w : applyWidgetThemeStyleOption(w, optionId),
          ),
        )
      }}
      onApplyStyleToAll={(source) => {
        if (readOnly) return
        onWidgetsRef.current(applyWidgetStyleToAll(overlayWidgetsRef.current, source))
      }}
      onPreviewMotion={(id) => {
        setPreview(true)
        motionSeq.current += 1
        setMotionPreview({ id, seq: motionSeq.current })
      }}
      saving={saving}
      testVarsByWidgetId={testVarsByWidgetId}
      onChangeWidgetTestVars={(widgetId, next) =>
        setTestVarsByWidgetId((prev) => {
          if (!next) {
            if (!(widgetId in prev)) return prev
            const copy = { ...prev }
            delete copy[widgetId]
            return copy
          }
          return { ...prev, [widgetId]: next }
        })
      }
      inDrawer={inDrawer}
    />
  )

  const togglePreview = () => {
    if (preview) {
      clearTestAlertTimer()
      setTestAlert(null)
      setMotionPreview(null)
    }
    setPreview((p) => !p)
  }

  return (
    <StageBarDensityProvider>
      <div className="fc-overlay-workspace flex min-h-[calc(100dvh-var(--fc-top,56px)-var(--fc-banners,0px)-96px)] flex-col gap-2.5 lg:min-h-0">
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement ? <span key={announcement.seq}>{announcement.text}</span> : null}
        </div>

        <StageTopBar
          overlay={overlay}
          dirty={dirty}
          saving={saving}
          saveError={saveError}
          onSave={onSave}
          onDiscard={onDiscard}
          usesObs={usesObs}
          addingToObs={addingToObs}
          onAddToObs={onAddToObs}
          onAddToStudio={onAddToStudio}
          isCompact={isCompact}
          layersOpen={leftDrawerOpen}
          inspectorOpen={rightDrawerOpen}
          onToggleLayers={() => {
            setRightDrawerOpen(false)
            setLeftDrawerOpen((v) => {
              if (v) setAddOpen(false)
              return !v
            })
          }}
          onToggleInspector={() => {
            setLeftDrawerOpen(false)
            setAddOpen(false)
            setRightDrawerOpen((v) => !v)
          }}
          layersButtonRef={layersBtnRef}
          inspectorButtonRef={inspectorBtnRef}
          statusBarRef={statusBarRef}
        />

        {brandLocked && (
          <p
            className="shrink-0 text-[12px] text-text-2 lg:truncate"
            title="Built-in design: keeps a small Ferrocast mark. Duplicate the design in Designs for an unbranded copy."
          >
            Built-in design: keeps a small Ferrocast mark. Duplicate in Designs for an unbranded
            copy.
          </p>
        )}

        <div className="flex min-h-0 flex-1 items-stretch gap-3">
          {!isCompact && dockNode(false)}

          <StageBoard
            layout={layout}
            selected={selected}
            onSelect={setSelected}
            onUpdate={updateWidget}
            onEmptyAdd={handleEmptyAdd}
            readOnly={readOnly}
            brandLocked={brandLocked}
            preview={preview}
            showGrid={showGrid}
            snapEnabled={snapEnabled}
            zoom={zoom}
            backdrop={backdrop}
            onFitScaleChange={setFitScale}
            state={state}
            testAlert={testAlert}
            motionPreview={motionPreview}
            widgetTestVars={testVarsByWidgetId}
            media={media}
            canvasRef={canvasRef}
          />

          {!isCompact && inspectorNode(false)}
        </div>

        <StageBottomBar
          preview={preview}
          onTogglePreview={togglePreview}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((g) => !g)}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          backdrop={backdrop}
          onBackdropChange={(next) => {
            setBackdrop(next)
            writeStoredBackdrop(next)
          }}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          zoom={zoom}
          zoomPercent={zoomPercent}
          fitScale={fitScale}
          canZoomIn={canStepZoom(zoom, 'in', fitScale)}
          canZoomOut={canStepZoom(zoom, 'out', fitScale)}
          onZoomChange={setZoom}
          onZoomStep={(dir) => setZoom((prev) => stepZoom(prev, dir, fitScale))}
          testKind={testKind}
          onTestKindChange={setTestKind}
          onTestInEditor={handleTestInEditor}
          onSendToStream={handleSendToStream}
          sendingToStream={busy === 'send-to-stream'}
          onClearQueue={handleClearQueue}
          clearingQueue={busy === 'clear-queue'}
          queueCount={queueCount}
        />

        {isCompact && (
          <>
            <StageDrawer
              id="stage-layers-drawer"
              open={leftDrawerOpen}
              onClose={() => {
                setLeftDrawerOpen(false)
                setAddOpen(false)
              }}
              side="left"
              title="Layers"
              returnFocusRef={layersBtnRef}
            >
              {dockNode(true)}
            </StageDrawer>

            <StageDrawer
              id="stage-inspector-drawer"
              open={rightDrawerOpen}
              onClose={() => setRightDrawerOpen(false)}
              side="right"
              title="Inspector"
              returnFocusRef={inspectorBtnRef}
            >
              {inspectorNode(true)}
            </StageDrawer>
          </>
        )}
      </div>
    </StageBarDensityProvider>
  )
}
