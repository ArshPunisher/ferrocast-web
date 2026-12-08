import { useId } from 'react'
import { SlidersHorizontal } from '@phosphor-icons/react'
import type { Goal, Media, OverlayState, Theme, Widget } from '@ferrocast/api'
import { isBrandLayer } from '@ferrocast/api'
import {
  WIDGET_THEME_STYLE_OPTIONS,
  isMainSceneStyledKind,
  sceneWidgetThemeStyleId,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs'
import { Field, Select, cx } from '@ferrocast/ui'
import { LayerInspector, type Layout } from '../layout/LayoutEditor'
import { BoundedNumberInput } from '../layout/widget-settings'
import { MIN_LAYER_HEIGHT, MIN_LAYER_WIDTH } from './geometry'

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
  inDrawer?: boolean | undefined
  className?: string | undefined
}

/**
 * Right Stage inspector card reusing LayerInspector (LayerSettings + WidgetSettings)
 * and offering precise commit-on-blur/Enter coordinate fields for the active layer.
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
  inDrawer = false,
  className,
}: StageInspectorProps) {
  const baseId = useId()
  const lockedBrandOrReadOnly = !!sel && (readOnly || (isBrandLayer(sel) && brandLocked))
  const unseen = sel?.kind === 'layer' && sel.config.type === 'sound'
  const hasStyleableWidgets = layout.widgets.some((w) => isMainSceneStyledKind(w.kind))
  const hasUnlockedStyleableWidgets = layout.widgets.some(
    (w) => isMainSceneStyledKind(w.kind) && !w.locked,
  )
  const sceneThemeStyleId = sceneWidgetThemeStyleId(layout.widgets)

  return (
    <aside
      aria-label="Inspector"
      className={cx(
        inDrawer
          ? 'flex flex-col gap-4'
          : 'fc-scroll fc-scroll-stable flex min-h-0 w-72 shrink-0 flex-col gap-4 overflow-y-auto rounded-panel border border-line bg-surface-1 p-3.5 shadow-1 xl:w-80',
        className,
      )}
    >
      {sel ? (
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
          />
          {!lockedBrandOrReadOnly && !unseen && (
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
                          onUpdate({ ...sel, [axis]: next }, { merge: true })
                        }}
                        className="h-8 px-2 font-mono text-[13px] tabular-nums"
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )}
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
      )}
    </aside>
  )
}
