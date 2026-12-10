import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Code, Palette, SlidersHorizontal } from '@phosphor-icons/react'
import type {
  Goal,
  Media,
  OverlayState,
  Theme,
  Widget,
  WidgetCustom,
  WidgetDesign,
} from '@ferrocast/api'
import { isBrandLayer, widgetCustomVars } from '@ferrocast/api'
import {
  WIDGET_THEME_STYLE_OPTIONS,
  isMainSceneStyledKind,
  sceneWidgetThemeStyleId,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs/widget-themes'
import {
  Field,
  ResizeHandle,
  Select,
  computeAvailableMaxWidth,
  cx,
  useResizableWidth,
} from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { LayerInspector, type Layout } from '../layout/LayoutEditor'
import { BoundedNumberInput } from '../layout/widget-settings'
import { MIN_LAYER_HEIGHT, MIN_LAYER_WIDTH } from './geometry'
import { WidgetCodePanel } from './WidgetCodePanel'

type InspectorTab = 'layout' | 'style' | 'code'

export const INSPECTOR_WIDTH_MIN = 280
export const INSPECTOR_WIDTH_MAX = 560
export const INSPECTOR_CANVAS_MIN = 360
export const INSPECTOR_WIDTH_STORAGE_KEY = 'ferrocast.stage.inspectorWidth'
const INSPECTOR_SYNC_EVENTS = ['fc:nav-width-change'] as const

/** Computes effective desktop inspector max width preserving a 360 px canvas minimum. */
export function computeInspectorMaxWidth(workspaceWidth: number, leftPanelWidth: number): number {
  return computeAvailableMaxWidth(
    workspaceWidth,
    INSPECTOR_WIDTH_MIN,
    INSPECTOR_WIDTH_MAX,
    INSPECTOR_CANVAS_MIN,
    leftPanelWidth,
  )
}

function readWorkspaceMetrics(asideEl: HTMLElement | null): {
  workspaceWidth: number
  leftPanelWidth: number
} {
  if (typeof window === 'undefined') {
    return { workspaceWidth: 0, leftPanelWidth: 0 }
  }
  const row = asideEl?.parentElement ?? null
  if (row) {
    const rowW = row.clientWidth > 0 ? row.clientWidth : row.getBoundingClientRect().width
    if (rowW > 0) {
      const dock = row.querySelector<HTMLElement>(':scope > aside[aria-label="Layers dock"]')
      const dockW = dock ? dock.getBoundingClientRect().width || dock.offsetWidth : 0
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(row) : null
      const rawGap = cs ? parseFloat(cs.columnGap || cs.gap) : NaN
      const gapTotal = dock ? (Number.isFinite(rawGap) ? rawGap * 2 : 24) : 0
      return { workspaceWidth: rowW, leftPanelWidth: dockW + gapTotal }
    }
  }
  const vw = window.innerWidth
  if (!(vw > 0) || vw < 1024) return { workspaceWidth: 0, leftPanelWidth: 0 }
  const navCss = document.documentElement.style.getPropertyValue('--fc-nav-w').trim()
  const hasSidebar = Boolean(document.querySelector('aside[aria-label="Sidebar"]') || navCss)
  const sidebarW = hasSidebar ? (navCss === '60px' ? 60 : 240) : 0
  const mainPad = hasSidebar ? 28 : 0
  const dockW = vw >= 1280 ? 256 : 240
  return {
    workspaceWidth: Math.max(0, vw - sidebarW - mainPad),
    leftPanelWidth: dockW + 24,
  }
}

function defaultInspectorWidth(): number {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 1280px)').matches
  ) {
    return 320
  }
  return 288
}

export interface StageInspectorProps {
  layout: Layout
  sel: Widget | null
  state: OverlayState
  themes: Theme[]
  goals: Goal[]
  media: Media[]
  readOnly?: boolean | undefined
  brandLocked?: boolean | undefined
  onGoalCreated: (g: Goal) => void
  /** A file uploaded from the settings joins the library the live view reads. */
  onUploaded?: ((m: Media) => void) | undefined
  onUpdate: (w: Widget, opts?: { merge?: boolean }) => void
  onDuplicate: (w: Widget) => void
  onRemove: (id: string) => void
  onApplyWidgetThemeStyle?: ((optionId: WidgetThemeStyleOption['id'] | '') => void) | undefined
  onApplyStyleToAll?: ((source: Widget) => void) | undefined
  onPreviewMotion?: ((id: string) => void) | undefined
  saving?: boolean | undefined
  testVarsByWidgetId?: Record<string, Record<string, string>> | undefined
  onChangeWidgetTestVars?:
    ((widgetId: string, next: Record<string, string> | null) => void) | undefined
  inDrawer?: boolean | undefined
  className?: string | undefined
}

/**
 * Right Stage inspector card reusing LayerInspector (LayerSettings + WidgetSettings),
 * adding Layout | Style | Code tabs and commit-on-blur/Enter coordinate fields.
 */
export function StageInspector({
  layout,
  sel,
  state,
  themes,
  goals,
  media,
  readOnly = false,
  brandLocked = false,
  onGoalCreated,
  onUploaded,
  onUpdate,
  onDuplicate,
  onRemove,
  onApplyWidgetThemeStyle,
  onApplyStyleToAll,
  onPreviewMotion,
  saving = false,
  testVarsByWidgetId,
  onChangeWidgetTestVars,
  inDrawer = false,
  className,
}: StageInspectorProps) {
  const baseId = useId()
  const client = useLive((s) => s.conn?.client ?? null)
  const isRemote = useLive((s) => s.remote !== null)
  const [activeTab, setActiveTab] = useState<InspectorTab>('layout')
  const [userThemes, setUserThemes] = useState<WidgetDesign[]>([])
  const asideRef = useRef<HTMLElement | null>(null)
  const rowRef = useRef<HTMLElement | null>(null)
  const attachAsideRef = useCallback((el: HTMLElement | null) => {
    asideRef.current = el
    rowRef.current = el?.parentElement ?? null
  }, [])
  const getMaxWidth = useCallback(() => {
    const { workspaceWidth, leftPanelWidth } = readWorkspaceMetrics(asideRef.current)
    return computeInspectorMaxWidth(workspaceWidth, leftPanelWidth)
  }, [])
  const resize = useResizableWidth({
    storageKey: INSPECTOR_WIDTH_STORAGE_KEY,
    defaultWidth: defaultInspectorWidth,
    minWidth: INSPECTOR_WIDTH_MIN,
    maxWidth: INSPECTOR_WIDTH_MAX,
    edge: 'left',
    getMaxWidth,
    enabled: !inDrawer,
    observeRef: rowRef,
    syncEvents: INSPECTOR_SYNC_EVENTS,
  })
  const layoutTabRef = useRef<HTMLButtonElement>(null)
  const styleTabRef = useRef<HTMLButtonElement>(null)
  const codeTabRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setUserThemes([])
    if (typeof client?.designs !== 'function') return
    let active = true
    void client
      .designs('widget')
      .then((list) => {
        if (!active) return
        const fetched = list.filter((d): d is WidgetDesign => d.kind === 'widget' && !d.built_in)
        setUserThemes((prev) => {
          const fetchedIds = new Set(fetched.map((d) => d.id))
          const pendingSaved = prev.filter((d) => !fetchedIds.has(d.id))
          return [...pendingSaved, ...fetched]
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [client])

  const lockedBrandOrReadOnly = !!sel && (readOnly || (isBrandLayer(sel) && brandLocked))
  const unseen = sel?.kind === 'layer' && sel.config.type === 'sound'
  const isStyleable = !!sel && isMainSceneStyledKind(sel.kind)
  // Primary alerts widgets handle sound/TTS and per-alert custom HTML/CSS via Alerts Editor;
  // keeping Code off alerts widgets ensures alert playback can never be bypassed.
  const canCode = !!sel && sel.kind !== 'alerts' && !(isBrandLayer(sel) && brandLocked)
  const availableTabs: InspectorTab[] = !sel
    ? []
    : isStyleable && canCode
      ? ['layout', 'style', 'code']
      : isStyleable
        ? ['layout', 'style']
        : canCode
          ? ['layout', 'code']
          : ['layout']
  const effectiveTab: InspectorTab | undefined =
    availableTabs.length > 1
      ? availableTabs.includes(activeTab)
        ? activeTab
        : 'layout'
      : undefined
  const hasStyleableWidgets = layout.widgets.some((w) => isMainSceneStyledKind(w.kind))
  const hasUnlockedStyleableWidgets = layout.widgets.some(
    (w) => isMainSceneStyledKind(w.kind) && !w.locked,
  )
  const sceneThemeStyleId = sceneWidgetThemeStyleId(layout.widgets)
  const layoutTabId = `${baseId}-tab-layout`
  const styleTabId = `${baseId}-tab-style`
  const codeTabId = `${baseId}-tab-code`
  const tabPanelId = `${baseId}-tabpanel`

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, current: InspectorTab) => {
    if (
      availableTabs.length < 2 ||
      (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End')
    ) {
      return
    }
    e.preventDefault()
    const i = availableTabs.indexOf(current)
    const next: InspectorTab =
      e.key === 'Home'
        ? availableTabs[0]!
        : e.key === 'End'
          ? availableTabs[availableTabs.length - 1]!
          : e.key === 'ArrowRight'
            ? availableTabs[(i + 1) % availableTabs.length]!
            : availableTabs[(i - 1 + availableTabs.length) % availableTabs.length]!
    setActiveTab(next)
    const nextRef = next === 'layout' ? layoutTabRef : next === 'style' ? styleTabRef : codeTabRef
    nextRef.current?.focus()
  }

  const tabsMeta = (
    [
      ['layout', 'Layout', SlidersHorizontal, layoutTabId, layoutTabRef],
      ['style', 'Style', Palette, styleTabId, styleTabRef],
      ['code', 'Code', Code, codeTabId, codeTabRef],
    ] as const
  ).filter(([k]) => availableTabs.includes(k))

  const tabsBar =
    availableTabs.length > 1 ? (
      <div
        role="tablist"
        aria-label="Widget settings"
        className={cx(
          'grid gap-1 rounded-[10px] border border-line bg-inset p-1',
          tabsMeta.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {tabsMeta.map(([tabKey, label, Icon, id, ref]) => {
          const selected = effectiveTab === tabKey
          return (
            <button
              key={tabKey}
              ref={ref}
              id={id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={tabPanelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tabKey)}
              onKeyDown={(e) => handleTabKeyDown(e, tabKey)}
              className={cx(
                'fc-press inline-flex min-w-0 items-center justify-center gap-1 rounded-[7px] border px-1.5 text-[12.5px] font-semibold transition-colors',
                'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                inDrawer ? 'min-h-[42px]' : 'h-9',
                selected
                  ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text shadow-1'
                  : 'border-transparent text-text-2 hover:bg-surface-2 hover:text-text',
              )}
            >
              <Icon size={14} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          )
        })}
      </div>
    ) : null

  const liveCodeVars = useMemo(
    () => (sel ? widgetCustomVars(sel, { state, preview: true }) : {}),
    [sel, state],
  )

  const codePanelNode =
    sel && effectiveTab === 'code' ? (
      <WidgetCodePanel
        key={sel.id}
        widget={sel}
        readOnly={readOnly || !!sel.locked}
        isRemote={isRemote}
        saving={saving}
        compact={inDrawer}
        liveVars={liveCodeVars}
        testVars={testVarsByWidgetId?.[sel.id] ?? null}
        onChangeCustom={(nextCustom: WidgetCustom | undefined, opts?: { merge?: boolean }) => {
          if (readOnly || isRemote || sel.locked) return
          const nextConfig = { ...sel.config } as typeof sel.config
          if (nextCustom === undefined) delete (nextConfig as { custom?: unknown }).custom
          else (nextConfig as { custom?: WidgetCustom }).custom = nextCustom
          onUpdate({ ...sel, config: nextConfig } as Widget, opts)
        }}
        onChangeTestVars={(next) => onChangeWidgetTestVars?.(sel.id, next)}
      />
    ) : null

  const positionSection =
    sel &&
    !lockedBrandOrReadOnly &&
    !unseen &&
    effectiveTab !== 'style' &&
    effectiveTab !== 'code' ? (
      <div className="border-t border-line pt-3">
        <div className="mb-2 text-[12px] font-semibold text-text-2">Position & size</div>
        <div key={sel.id} className="grid grid-cols-2 gap-2">
          {(
            [
              ['x', 'X', 0, Math.max(0, layout.width - sel.w)],
              ['y', 'Y', 0, Math.max(0, layout.height - sel.h)],
              ['w', 'W', MIN_LAYER_WIDTH, layout.width],
              ['h', 'H', MIN_LAYER_HEIGHT, layout.height],
            ] as const
          ).map(([axis, label, min, max]) => {
            const inputId = `${baseId}-${axis}`
            return (
              <div key={axis} className="flex flex-col gap-1">
                <label htmlFor={inputId} className="text-[12px] font-medium text-text-2">
                  {label}
                </label>
                <BoundedNumberInput
                  id={inputId}
                  min={min}
                  max={max}
                  value={sel[axis]}
                  disabled={!!sel.locked}
                  commitOnChange={false}
                  onCommit={(next) => {
                    if (sel.locked) return
                    onUpdate({ ...sel, [axis]: next } as Widget, { merge: true })
                  }}
                  className={cx(
                    'px-2 font-mono text-[13px] tabular-nums',
                    inDrawer ? 'min-h-10' : 'h-8',
                  )}
                />
              </div>
            )
          })}
        </div>
      </div>
    ) : null

  const content = sel ? (
    <div className="flex flex-col gap-4">
      <LayerInspector
        sel={sel}
        layout={layout}
        readOnly={readOnly}
        brandLocked={brandLocked}
        state={state}
        themes={themes}
        goals={goals}
        media={media}
        onGoalCreated={onGoalCreated}
        onUploaded={onUploaded}
        onUpdate={onUpdate}
        onDuplicate={onDuplicate}
        onRemove={onRemove}
        iconClassName="text-text"
        hidePosition
        hideWidgetHeader
        inspectorTab={effectiveTab}
        renderTabs={tabsBar}
        renderCode={codePanelNode}
        tabPanelId={tabPanelId}
        activeTabId={
          effectiveTab === 'style' ? styleTabId : effectiveTab === 'code' ? codeTabId : layoutTabId
        }
        compact={inDrawer}
        userThemes={userThemes}
        onApplyToAll={onApplyStyleToAll ? () => onApplyStyleToAll(sel) : undefined}
        onThemeSaved={(d) =>
          setUserThemes((prev) => [d, ...prev.filter((item) => item.id !== d.id)])
        }
        onPreviewMotion={onPreviewMotion}
        renderBottom={positionSection}
      />
    </div>
  ) : (
    <div className="flex flex-col gap-3 py-2">
      <div className="flex items-center gap-2 text-text">
        <SlidersHorizontal size={17} aria-hidden="true" />
        <h2 className="font-display text-[15px] font-extrabold">Inspector</h2>
      </div>
      <p className="text-[13px] leading-relaxed text-text-2">
        Select a layer on the canvas or in Layers to edit its position and settings.
      </p>
      <div className="rounded-control border border-line bg-inset px-3 py-2 text-[12px] text-text-2 tabular-nums">
        Canvas: {layout.width} × {layout.height} · {layout.widgets.length}{' '}
        {layout.widgets.length === 1 ? 'layer' : 'layers'}
      </div>
      {hasStyleableWidgets && onApplyWidgetThemeStyle && (
        <Field
          label="Scene widget theme"
          hint="Applies Clean glass, Solid minimal, or Bold streamer across main widgets."
        >
          {(p) => (
            <Select
              {...p}
              value={sceneThemeStyleId}
              disabled={readOnly || !hasUnlockedStyleableWidgets}
              onChange={(e) => {
                const next = e.target.value
                if (next === 'mixed') return
                onApplyWidgetThemeStyle(next as WidgetThemeStyleOption['id'] | '')
              }}
            >
              {sceneThemeStyleId === 'mixed' && (
                <option value="mixed" disabled>
                  Mixed
                </option>
              )}
              <option value="">Default</option>
              {WIDGET_THEME_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
    </div>
  )

  if (inDrawer) {
    return (
      <aside aria-label="Inspector" className={cx('flex flex-col gap-4', className)}>
        {content}
      </aside>
    )
  }

  return (
    <aside
      ref={attachAsideRef}
      aria-label="Inspector"
      style={{ width: `${resize.width}px`, maxWidth: `${resize.maxWidth}px` }}
      className={cx(
        'fc-scroll fc-scroll-stable relative flex min-h-0 shrink-0 flex-col overflow-y-auto rounded-panel border border-line bg-surface-1 p-3.5 shadow-1',
        className,
      )}
    >
      <div className="sticky top-1/2 z-20 -mx-3.5 h-0 shrink-0 self-stretch">
        <ResizeHandle
          {...resize.handleProps}
          label="Resize inspector"
          className="fc-inspector-resize sm:flex"
        />
      </div>
      {content}
    </aside>
  )
}
