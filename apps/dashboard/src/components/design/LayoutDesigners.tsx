// Designers for theme, scene and widget designs. A theme's scenes are edited with the same
// layout editor as overlays (layers, align, snapping, undo); a widget design is a style.

import { memo, useRef, useState } from 'react'
import {
  DEFAULT_THEME,
  SCENE_LABEL,
  type Design,
  type Media,
  type Scene,
  type ThemeDesign,
  type SceneDesign,
  type WidgetDesign,
  type WidgetStyle,
} from '@ferrocast/api'
import { Button, Dialog, Field, Select, Switch, cx } from '@ferrocast/ui'
import { LayoutEditor } from '../layout/LayoutEditor'
import { useHistory, useUndoKeys } from '../../lib/history'
import { sameJson } from '../../lib/json-equal'
import { useClient, useResource } from '../../lib/hooks'
import { recordUploadedMedia, refreshClientMedia } from '../../lib/media-url'
import { go } from '../../lib/router'
import { useLeaveGuard } from '../../lib/unsaved'
import {
  DesignerHeader,
  DuplicateDialog,
  applySavedDraft,
  useDesignSave,
} from '../../screens/Designer'
import { ColorField, Range } from './inspector'
import { UseDialog } from './dialogs'
import { ScenePreview, useSampleState, WidgetPreview } from './previews'

function LeaveDialog({
  open,
  builtIn,
  saving,
  onStay,
  onDiscard,
  onSave,
}: {
  open: boolean
  builtIn: boolean
  saving: boolean
  onStay: () => void
  onDiscard: () => void
  onSave: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onStay}
      size="sm"
      title="Save your design first?"
      description={
        builtIn
          ? 'Your changes to this built-in only stay if you save them as your own copy.'
          : 'You changed this design. Save it to keep the changes.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onStay}>
            Stay
          </Button>
          <Button variant="secondary" onClick={onDiscard}>
            Discard
          </Button>
          <Button variant="primary" busy={saving} onClick={onSave}>
            {builtIn ? 'Save my copy' : 'Save and leave'}
          </Button>
        </>
      }
    />
  )
}

/** A scene in the theme editor's rail: its picture and name. Only redraws when that scene changes. */
const SceneTab = memo(function SceneTab({
  scene,
  design,
  selected,
  onSelect,
}: {
  scene: Scene
  design: ThemeDesign
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className="fc-press flex w-[132px] shrink-0 flex-col gap-1.5 text-left xl:w-full"
    >
      <span
        aria-hidden="true"
        className={cx(
          'block overflow-hidden rounded-[10px] border-2',
          selected ? 'border-accent-text' : 'border-transparent hover:border-line-strong',
        )}
      >
        <ScenePreview
          design={{ ...design, content: { ...design.content, scenes: [scene] } }}
          sceneKey={scene.key}
        />
      </span>
      <span
        className={cx(
          'truncate text-[14.5px] font-semibold',
          selected ? 'text-accent-text' : 'text-text-2',
        )}
        title={scene.name || SCENE_LABEL[scene.key] || scene.key}
      >
        {scene.name || SCENE_LABEL[scene.key] || scene.key}
      </span>
    </button>
  )
})

export function SceneDesigner({
  design,
  onSaved,
  onReload,
}: {
  design: ThemeDesign | SceneDesign
  onSaved: (d: Design) => void
  onReload: () => Promise<unknown>
}) {
  const client = useClient()
  const h = useHistory<ThemeDesign | SceneDesign>(design)
  useUndoKeys(h)
  const draft = h.value
  const draftRef = useRef(draft)
  draftRef.current = draft
  const scenes: Scene[] = draft.kind === 'theme' ? draft.content.scenes : [draft.content]
  const [key, setKey] = useState(scenes[0]?.key ?? 'in_game')
  const scene = scenes.find((s) => s.key === key) ?? scenes[0]
  const themes = useResource((c) => c.themes())
  const goals = useResource((c) => c.goals())
  const media = useResource((c) => refreshClientMedia(c))
  const alerts = useResource((c) => c.designs('alert'))
  const state = useSampleState(scene?.layers ?? [])
  const [preview, setPreview] = useState(true)
  const [using, setUsing] = useState(false)
  const [askDuplicate, setAskDuplicate] = useState(false)
  const { save, busy, notice } = useDesignSave(
    design,
    (d, sent) => {
      onSaved(d)
      applySavedDraft(h, draftRef.current, d, sent)
    },
    onReload,
  )
  const dirty = !sameJson(draft, design)
  const leaving = useLeaveGuard(dirty)
  if (!scene) return null
  const sceneKey = scene.key
  const updateSceneLayers = (
    fn: (layers: Scene['layers']) => Scene['layers'],
    opts?: { merge?: boolean },
  ) =>
    h.set((d) => {
      if (d.kind === 'theme') {
        let changed = false
        const scenes = d.content.scenes.map((s) => {
          if (s.key !== sceneKey) return s
          const layers = fn(s.layers)
          if (layers === s.layers) return s
          changed = true
          return { ...s, layers }
        })
        return changed ? { ...d, content: { ...d.content, scenes } } : d
      }
      const layers = fn(d.content.layers)
      return layers === d.content.layers
        ? d
        : ({ ...d, content: { ...d.content, layers } } as SceneDesign)
    }, opts)
  return (
    <div className="flex flex-col gap-4">
      <DesignerHeader
        design={design}
        name={draft.name}
        onName={(name) => h.set((d) => ({ ...d, name }))}
        history={h}
        dirty={dirty}
        saving={busy === 'save'}
        onSave={() => void save(draft)}
        onUse={() => setUsing(true)}
        onDuplicate={() => setAskDuplicate(true)}
        notice={notice}
      />
      {design.built_in && (
        <p className="rounded-control bg-surface-2 px-3 py-2 text-[14.5px] font-medium text-text-2">
          Built-in: edits stay a draft until you save your own copy, which drops the Ferrocast mark.
        </p>
      )}
      <LayoutEditor
        key={sceneKey}
        layout={{
          name: scene.name,
          width: scene.width,
          height: scene.height,
          widgets: scene.layers,
        }}
        onWidgets={(layers, opts) => updateSceneLayers(() => layers, opts)}
        onUpdateWidgets={updateSceneLayers}
        brandLocked={design.built_in}
        state={state}
        themes={themes.data ?? [{ id: DEFAULT_THEME, name: 'Molten', description: '', pro: false }]}
        goals={goals.data ?? []}
        onGoalCreated={(g) => goals.set((p) => [...(p ?? []), g])}
        preview={preview}
        onPreview={setPreview}
        media={media.data}
        onUploaded={(m: Media) => {
          recordUploadedMedia(client, m)
          media.set((p) => [...(p ?? []), m])
        }}
        rail={
          draft.kind === 'theme' ? (
            <div
              role="tablist"
              aria-label="Scenes"
              aria-orientation="vertical"
              className="fc-focus-inset -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] xl:mx-0 xl:flex-col xl:overflow-visible xl:px-0"
            >
              {scenes.map((s) => (
                <SceneTab
                  key={s.key}
                  scene={s}
                  design={draft}
                  selected={s.key === key}
                  onSelect={() => setKey(s.key)}
                />
              ))}
            </div>
          ) : undefined
        }
        extra={
          draft.kind === 'theme' && !design.built_in ? (
            <Field label="Alert style for this theme">
              {(p) => (
                <Select
                  {...p}
                  value={draft.content.alert_design ?? ''}
                  onChange={(e) =>
                    h.set((d) =>
                      d.kind === 'theme'
                        ? { ...d, content: { ...d.content, alert_design: e.target.value || null } }
                        : d,
                    )
                  }
                >
                  <option value="">None</option>
                  {(alerts.data ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : undefined
        }
      />
      {using && <UseDialog design={draft} onClose={() => setUsing(false)} />}
      <DuplicateDialog
        open={askDuplicate}
        design={design}
        onClose={() => setAskDuplicate(false)}
        onDone={(d) => (setAskDuplicate(false), go({ name: 'designer', id: d.id }))}
      />
      <LeaveDialog
        open={leaving.pending !== null}
        builtIn={design.built_in}
        saving={busy === 'save'}
        onStay={leaving.stay}
        onDiscard={() => (h.reset(design), leaving.leave())}
        onSave={() => void save(draft).then((d) => d && leaving.leave())}
      />
    </div>
  )
}

const VARIANTS: Record<string, { value: string; label: string }[]> = {
  goal: [
    { value: 'bar', label: 'Slim bar' },
    { value: 'segments', label: 'Segments' },
  ],
  label: [
    { value: 'tag', label: 'Tag' },
    { value: 'ticker', label: 'Slanted ticker' },
  ],
  events: [{ value: 'cards', label: 'Cards' }],
  chat: [
    { value: 'plates', label: 'Plates' },
    { value: 'lines', label: 'Lines' },
  ],
}

export function WidgetDesigner({
  design,
  onSaved,
  onReload,
}: {
  design: WidgetDesign
  onSaved: (d: Design) => void
  onReload: () => Promise<unknown>
}) {
  const h = useHistory<WidgetDesign>(design)
  useUndoKeys(h)
  const draft = h.value
  const draftRef = useRef(draft)
  draftRef.current = draft
  const style = draft.content.style
  const set = (p: Partial<WidgetStyle>, merge = false) =>
    h.set((d) => ({ ...d, content: { ...d.content, style: { ...d.content.style, ...p } } }), {
      merge,
    })
  const [using, setUsing] = useState(false)
  const [askDuplicate, setAskDuplicate] = useState(false)
  const { save, busy, notice } = useDesignSave(
    design,
    (d, sent) => {
      onSaved(d)
      applySavedDraft(h, draftRef.current, d, sent)
    },
    onReload,
  )
  const dirty = !sameJson(draft, design)
  const leaving = useLeaveGuard(dirty)
  const variants = VARIANTS[draft.content.widget] ?? []
  return (
    <div className="flex flex-col gap-4">
      <DesignerHeader
        design={design}
        name={draft.name}
        onName={(name) => h.set((d) => ({ ...d, name }))}
        history={h}
        dirty={dirty}
        saving={busy === 'save'}
        onSave={() => void save(draft)}
        onUse={() => setUsing(true)}
        onDuplicate={() => setAskDuplicate(true)}
        notice={notice}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <WidgetPreview
          design={draft}
          className="relative aspect-video w-full overflow-hidden rounded-panel border border-line"
        />
        <section
          aria-label="Style"
          className="flex flex-col gap-4 rounded-panel border border-line bg-surface-1 p-4"
        >
          {variants.length > 0 && (
            <Field label="Look">
              {(p) => (
                <Select
                  {...p}
                  value={style.variant ?? variants[0]?.value ?? ''}
                  onChange={(e) => set({ variant: e.target.value })}
                >
                  {variants.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <ColorField
              label="Text"
              value={style.text ?? '#eef0f4'}
              onChange={(v) => set({ text: v }, true)}
            />
            <ColorField
              label="Accent"
              value={style.accent ?? '#ffa424'}
              onChange={(v) => set({ accent: v }, true)}
            />
            <ColorField
              label="Background"
              value={style.background ?? '#101216'}
              onChange={(v) => set({ background: v }, true)}
            />
            {draft.content.widget === 'goal' && (
              <ColorField
                label="Track"
                value={style.track ?? '#16191e'}
                onChange={(v) => set({ track: v }, true)}
              />
            )}
          </div>
          <Field label="Font">
            {(p) => (
              <Select
                {...p}
                value={style.font ?? 'Bricolage Grotesque'}
                onChange={(e) => set({ font: e.target.value })}
              >
                {['Bricolage Grotesque', 'Hanken Grotesk', 'JetBrains Mono'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            )}
          </Field>
          <Range
            label="Corner radius"
            value={style.radius ?? 12}
            min={0}
            max={32}
            unit="px"
            onChange={(v, m) => set({ radius: v }, m)}
          />
          <Switch
            checked={style.uppercase ?? false}
            onChange={(uppercase) => set({ uppercase })}
            label="All caps"
          />
          {design.built_in && (
            <p className="text-[13.5px] text-text-3">
              Built-in: it keeps a small Ferrocast mark on stream. Save your own copy to drop it.
            </p>
          )}
        </section>
      </div>
      {using && <UseDialog design={draft} onClose={() => setUsing(false)} />}
      <DuplicateDialog
        open={askDuplicate}
        design={design}
        onClose={() => setAskDuplicate(false)}
        onDone={(d) => (setAskDuplicate(false), go({ name: 'designer', id: d.id }))}
      />
      <LeaveDialog
        open={leaving.pending !== null}
        builtIn={design.built_in}
        saving={busy === 'save'}
        onStay={leaving.stay}
        onDiscard={() => (h.reset(design), leaving.leave())}
        onSave={() => void save(draft).then((d) => d && leaving.leave())}
      />
    </div>
  )
}
