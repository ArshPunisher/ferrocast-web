import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Palette, SlidersHorizontal } from '@phosphor-icons/react'
import type { Goal, Media, OverlayState, Theme, Widget, WidgetDesign } from '@ferrocast/api'
import { isBrandLayer } from '@ferrocast/api'
import {
  WIDGET_THEME_STYLE_OPTIONS,
  isMainSceneStyledKind,
  sceneWidgetThemeStyleId,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs'
import { Field, Select, cx } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { LayerInspector, type Layout } from '../layout/LayoutEditor'
import { BoundedNumberInput } from '../layout/widget-settings'
import { MIN_LAYER_HEIGHT, MIN_LAYER_WIDTH } from './geometry'

type InspectorTab = 'layout' | 'style'

export const INSPECTOR_WIDTH_MIN = 280
export const INSPECTOR_WIDTH_MAX = 560
export const INSPECTOR_WIDTH_STORAGE_KEY = 'ferrocast.stage.inspectorWidth'

function clampInspectorWidth(w: number): number {
  return Math.round(Math.min(INSPECTOR_WIDTH_MAX, Math.max(INSPECTOR_WIDTH_MIN, w)))
}

function readStoredInspectorWidth(): number {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage?.getItem(INSPECTOR_WIDTH_STORAGE_KEY)
      if (raw !== null) {
        const n = Number(raw)
        if (Number.isFinite(n)) return clampInspectorWidth(n)
      }
    } catch {
      // Ignore storage access errors in private/restricted contexts.
    }
    if (typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1280px)').matches) {
      return 320
    }
  }
  return 288
}

function writeStoredInspectorWidth(width: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage?.setItem(INSPECTOR_WIDTH_STORAGE_KEY, String(clampInspectorWidth(width)))
  } catch {
    // Ignore storage quota or sandbox errors.
  }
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
  inDrawer?: boolean | undefined
  className?: string | undefined
}

/**
 * Right Stage inspector card reusing LayerInspector (LayerSettings + WidgetSettings),
 * adding Layout | Style tabs on styleable widgets and commit-on-blur/Enter coordinate fields.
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
  inDrawer = false,
  className,
}: StageInspectorProps) {
  const baseId = useId()
  const client = useLive((s) => s.conn?.client ?? null)
  const [activeTab, setActiveTab] = useState<InspectorTab>('layout')
  const [userThemes, setUserThemes] = useState<WidgetDesign[]>([])
  const [panelWidth, setPanelWidth] = useState<number>(() => readStoredInspectorWidth())
  const panelWidthRef = useRef(panelWidth)
  panelWidthRef.current = panelWidth
  const dragResizeRef = useRef<{ pointerId: number; startX: number; startW: number } | null>(null)
  const layoutTabRef = useRef<HTMLButtonElement>(null)
  const styleTabRef = useRef<HTMLButtonElement>(null)

  const setAndPersistWidth = (next: number) => {
    const clamped = clampInspectorWidth(next)
    setPanelWidth(clamped)
    writeStoredInspectorWidth(clamped)
  }

  useEffect(() => {
    if (inDrawer) return
    const onMove = (e: PointerEvent) => {
      const drag = dragResizeRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      const next = clampInspectorWidth(drag.startW + (drag.startX - e.clientX))
      setPanelWidth(next)
      writeStoredInspectorWidth(next)
    }
    const onUp = (e: PointerEvent) => {
      const drag = dragResizeRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      dragResizeRef.current = null
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.style.userSelect = ''
    }
  }, [inDrawer])

  const onResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (inDrawer || e.button !== 0) return
    e.preventDefault()
    dragResizeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startW: panelWidthRef.current,
    }
    document.body.style.userSelect = 'none'
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Fall back to window pointer listeners when capture is unavailable.
    }
  }

  const onResizeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 16
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setAndPersistWidth(panelWidthRef.current + step)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      setAndPersistWidth(panelWidthRef.current - step)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setAndPersistWidth(INSPECTOR_WIDTH_MIN)
    } else if (e.key === 'End') {
      e.preventDefault()
      setAndPersistWidth(INSPECTOR_WIDTH_MAX)
    }
  }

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
  const effectiveTab: InspectorTab | undefined = isStyleable ? activeTab : undefined
  const hasStyleableWidgets = layout.widgets.some((w) => isMainSceneStyledKind(w.kind))
  const hasUnlockedStyleableWidgets = layout.widgets.some(
    (w) => isMainSceneStyledKind(w.kind) && !w.locked,
  )
  const sceneThemeStyleId = sceneWidgetThemeStyleId(layout.widgets)
  const layoutTabId = `${baseId}-tab-layout`
  const styleTabId = `${baseId}-tab-style`
  const tabPanelId = `${baseId}-tabpanel`

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, current: InspectorTab) => {
    if (
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight' &&
      e.key !== 'Home' &&
      e.key !== 'End'
    ) {
      return
    }
    e.preventDefault()
    const next: InspectorTab =
      e.key === 'Home'
        ? 'layout'
        : e.key === 'End'
          ? 'style'
          : current === 'layout'
            ? 'style'
            : 'layout'
    setActiveTab(next)
    ;(next === 'layout' ? layoutTabRef : styleTabRef).current?.focus()
  }

  const tabsBar = isStyleable ? (
    <div
      role="tablist"
      aria-label="Widget settings"
      className="grid grid-cols-2 gap-1 rounded-[10px] border border-line bg-inset p-1"
    >
      {(
        [
          ['layout', 'Layout', SlidersHorizontal, layoutTabId, layoutTabRef],
          ['style', 'Style', Palette, styleTabId, styleTabRef],
        ] as const
      ).map(([tabKey, label, Icon, id, ref]) => {
        const selected = activeTab === tabKey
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
              'fc-press inline-flex items-center justify-center gap-1.5 rounded-[7px] border px-2 text-[13px] font-semibold transition-colors',
              'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
              inDrawer ? 'min-h-[42px]' : 'h-9',
              selected
                ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text shadow-1'
                : 'border-transparent text-text-2 hover:bg-surface-2 hover:text-text',
            )}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  ) : null

  const positionSection =
    sel && !lockedBrandOrReadOnly && !unseen && effectiveTab !== 'style' ? (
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
        tabPanelId={tabPanelId}
        activeTabId={activeTab === 'layout' ? layoutTabId : styleTabId}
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
      aria-label="Inspector"
      style={{ width: `${panelWidth}px` }}
      className={cx(
        'relative flex min-h-0 shrink-0 flex-col rounded-panel border border-line bg-surface-1 shadow-1',
        className,
      )}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inspector"
        aria-valuemin={INSPECTOR_WIDTH_MIN}
        aria-valuemax={INSPECTOR_WIDTH_MAX}
        aria-valuenow={panelWidth}
        tabIndex={0}
        onPointerDown={onResizePointerDown}
        onKeyDown={onResizeKeyDown}
        className={cx(
          'group absolute -left-1.5 top-2 bottom-2 z-20 hidden w-3 touch-none cursor-col-resize items-center justify-center rounded-full sm:flex',
          'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
        )}
      >
        <span
          aria-hidden="true"
          className="h-10 w-1 rounded-full bg-line-strong opacity-45 transition-opacity group-hover:bg-accent group-hover:opacity-100 group-focus-visible:bg-accent group-focus-visible:opacity-100"
        />
      </div>
      <div className="fc-scroll fc-scroll-stable flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
        {content}
      </div>
    </aside>
  )
}
