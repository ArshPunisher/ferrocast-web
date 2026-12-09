import { useEffect, useMemo, useRef, useState } from 'react'
import { CaretLeft } from '@phosphor-icons/react'
import {
  DEFAULT_THEME,
  MAX_WIDGET_CONFIG_BYTES,
  describeError,
  utf8ByteLength,
  validateWidgetCustom,
  type Overlay,
  type OverlayState,
} from '@ferrocast/api'
import { builtin } from '@ferrocast/designs'
import { Button, Dialog, Skeleton, toast, useToastAvoid } from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { useAddToObs } from '../components/obs'
import { useUsesObs } from '../lib/picture'
import { AddToStudioDialog } from '../components/studio/desk/add-to-studio'
import { StageEditor } from '../components/stage/StageEditor'
import {
  resolvePreviewLabelMap,
  SAMPLE_TOTALS,
  sampleChat,
  sampleEvents,
} from '../components/design/previews'
import { useHistory, useUndoKeys } from '../lib/history'
import { useChannelTotals } from '../lib/channel-totals'
import { useClient, useResource } from '../lib/hooks'
import { recordUploadedMedia, refreshClientMedia } from '../lib/media-url'
import { beginLabelsLoad, beginLinksLoad, useLive } from '../lib/store'
import { href } from '../lib/router'
import { useLeaveGuard } from '../lib/unsaved'
import { useFlushPage, useWidePage } from '../lib/wide'
import {
  SAMPLE_CREDITS,
  SAMPLE_GIVEAWAY,
  SAMPLE_HIGHLIGHT,
  SAMPLE_POLL,
  giveawayCard,
} from '../components/community/preview'

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function normalizeWidget(w: Overlay['widgets'][number]): Record<string, unknown> {
  const out: Record<string, unknown> = { ...w }
  if (!out.locked) delete out.locked
  if (!out.hidden) delete out.hidden
  if (out.rotation === undefined || out.rotation === 0) delete out.rotation
  if (out.opacity === undefined || out.opacity === 1) delete out.opacity
  return out
}

function layoutDirty(draft: Overlay | null, saved: Overlay | null): boolean {
  if (!draft || !saved) return false
  return (
    draft.name !== saved.name ||
    draft.width !== saved.width ||
    draft.height !== saved.height ||
    canonicalJson(draft.widgets.map(normalizeWidget)) !==
      canonicalJson(saved.widgets.map(normalizeWidget))
  )
}

export function OverlayEditor({ id }: { id: string }) {
  useWidePage()
  useFlushPage()
  const client = useClient()
  const ov = useResource((c) => c.overlay(id), [id])
  const themes = useResource((c) => c.themes())
  const goals = useResource((c) => c.goals())
  const credits = useResource((c) => c.credits())
  const initialHighlight = useResource((c) => c.chatHighlight())
  const chat = useLive((s) => s.chat)
  const events = useLive((s) => s.events)
  const viewers = useLive((s) => s.viewers)
  const livePoll = useLive((s) => s.poll)
  const liveGiveaway = useLive((s) => s.giveaway)
  const liveHighlight = useLive((s) => s.chatHighlight)
  const { add, busy: adding, guide } = useAddToObs()
  const usesObs = useUsesObs()
  const [toStudio, setToStudio] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const savingRef = useRef(false)

  const history = useHistory<Overlay | null>(null)
  const draft = history.value
  const [savedBaseline, setSavedBaseline] = useState<Overlay | null>(null)
  const setDraft = (o: Overlay) => history.reset(o)
  useUndoKeys(history)
  const media = useResource((c) => refreshClientMedia(c))
  const designId = ov.data?.id === id ? (ov.data.design?.id ?? null) : null
  const builtinDesign = designId ? builtin(designId) : undefined
  const activeDesignRes = useResource(
    (c) =>
      designId && typeof c.design === 'function'
        ? c.design(designId).catch(() => null)
        : Promise.resolve(null),
    [designId],
    { enabled: Boolean(designId) && !builtinDesign },
  )
  const activeDesign =
    builtinDesign ??
    (designId && activeDesignRes.data?.id === designId ? activeDesignRes.data : null)
  const loadedId = useRef<string | null>(null)
  const activeIdRef = useRef(id)
  activeIdRef.current = id
  const saveGenRef = useRef(0)
  const statusBarRef = useRef<HTMLDivElement>(null)
  const prevIdRef = useRef(id)

  useEffect(() => {
    if (prevIdRef.current !== id) {
      prevIdRef.current = id
      saveGenRef.current += 1
      savingRef.current = false
      setSaving(false)
      setSaveError(null)
    }
  }, [id])

  useEffect(() => {
    setSaveError(null)
    if (!ov.data || ov.data.id !== id) {
      loadedId.current = null
      history.reset(null)
      setSavedBaseline(null)
      setToStudio(false)
      return
    }
    if (loadedId.current === id) return
    loadedId.current = id
    history.reset(ov.data)
    setSavedBaseline(ov.data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ov.data])

  const currentDraft = draft && draft.id === id && ov.data?.id === id ? draft : null
  const dirty = layoutDirty(currentDraft, savedBaseline ?? ov.data)
  const leaving = useLeaveGuard(dirty)

  useToastAvoid(statusBarRef, dirty, [currentDraft?.id])

  // Labels depend only on label widgets' source/template, not on where widgets sit, so dragging
  // doesn't rebuild the preview state.
  const labelKey = JSON.stringify(
    (draft?.widgets ?? []).flatMap((w) =>
      w.kind === 'label' ? [[w.id, w.config.source, w.config.template]] : [],
    ),
  )
  const hasTrain = (draft?.widgets ?? []).some(
    (w) => w.kind === 'label' && w.config.source === 'hype_train',
  )
  // Real numbers for a counter on the canvas (only asked for while the overlay has one).
  const hasCounter = (draft?.widgets ?? []).some((w) => w.kind === 'counter')
  const channelTotals = useChannelTotals(20_000, hasCounter).data?.totals
  // Nothing live yet (a fresh install): the Stage shows sample chat and events, like the cards do.
  const fillerChat = useMemo(() => sampleChat(), [])
  const fillerEvents = useMemo(() => sampleEvents(), [])
  const recentChat = useMemo(() => (chat.length ? chat.slice(-30) : fillerChat), [chat, fillerChat])
  const recentEvents = useMemo(
    () => (events.length ? events.slice(-25) : fillerEvents),
    [events, fillerEvents],
  )
  const effectiveLabels = useLive((s) => s.labels)
  const effectiveLinks = useLive((s) => s.links)
  useEffect(() => {
    let active = true
    const lkGen = beginLinksLoad()
    const lbGen = beginLabelsLoad()
    void Promise.all([
      client.links?.().catch(() => null) ?? Promise.resolve(null),
      client.labels?.().catch(() => null) ?? Promise.resolve(null),
    ]).then(([lk, lb]) => {
      if (!active) return
      if (lk) useLive.getState().setLinks(lk.resolved, lkGen)
      if (lb) useLive.getState().setLabels(lb, lbGen)
    })
    return () => {
      active = false
    }
  }, [client])

  const resolvedCredits =
    credits.data &&
    (credits.data.followers.length > 0 ||
      credits.data.subs.length > 0 ||
      credits.data.gifters.length > 0 ||
      credits.data.tippers.length > 0 ||
      credits.data.raiders.length > 0 ||
      credits.data.mods.length > 0)
      ? credits.data
      : SAMPLE_CREDITS
  const resolvedHighlight =
    (liveHighlight !== undefined ? liveHighlight : initialHighlight.data) ?? SAMPLE_HIGHLIGHT

  const state: OverlayState = useMemo(() => {
    const labelWidgets = (JSON.parse(labelKey) as [string, string, string][]).map(
      ([widgetId, source, template]) =>
        ({
          id: widgetId,
          kind: 'label',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          config: { source, template },
        }) as Overlay['widgets'][number],
    )
    return {
      goals: goals.data ?? [],
      labels: resolvePreviewLabelMap(labelWidgets, effectiveLabels),
      ...(hasTrain
        ? {
            label_trains: Object.fromEntries(
              (JSON.parse(labelKey) as [string, string, string][])
                .filter(([, source]) => source === 'hype_train')
                .map(([widgetId]) => [
                  widgetId,
                  {
                    active: true,
                    level: 2,
                    events: 8,
                    contributors: 5,
                    latest_actor: 'NeelaMoth',
                    remaining_ms: 105_000,
                    ends_at: Date.now() + 105_000,
                    warmup_count: 8,
                    threshold: 3,
                  },
                ]),
            ),
          }
        : {}),
      viewers,
      events: recentEvents,
      chat: recentChat,
      poll: livePoll ?? SAMPLE_POLL,
      giveaway: liveGiveaway ? giveawayCard(liveGiveaway) : SAMPLE_GIVEAWAY,
      credits: resolvedCredits,
      chat_highlight: resolvedHighlight,
      links: effectiveLinks,
      channel_totals: channelTotals ?? null,
      sample_totals: SAMPLE_TOTALS,
    }
  }, [
    goals.data,
    labelKey,
    hasTrain,
    viewers,
    recentChat,
    recentEvents,
    livePoll,
    liveGiveaway,
    resolvedCredits,
    resolvedHighlight,
    effectiveLabels,
    effectiveLinks,
    channelTotals,
  ])

  if (ov.error && !ov.loading)
    return (
      <div className="flex flex-col gap-3">
        <a
          href={href({ name: 'overlays' })}
          className="fc-press inline-flex items-center gap-1.5 self-start rounded-control px-2 py-1.5 text-[14px] font-semibold text-text-2 hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
        >
          <CaretLeft size={16} aria-hidden />
          Back to overlays
        </a>
        <LoadError error={ov.error} onRetry={ov.reload} />
      </div>
    )
  if (!draft || draft.id !== id || ov.data?.id !== id) {
    return (
      <div role="status" aria-label="Loading overlay editor" className="flex flex-col gap-3">
        <Skeleton className="h-12 w-full rounded-panel" />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]">
          <Skeleton className="hidden h-[28rem] rounded-panel lg:block" />
          <Skeleton className="aspect-video w-full rounded-panel lg:h-[28rem] lg:aspect-auto" />
          <Skeleton className="hidden h-[28rem] rounded-panel lg:block" />
        </div>
      </div>
    )
  }

  const brandLocked = draft.design?.branded === true

  const saveNow = async () => {
    if (savingRef.current) return undefined
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    const gen = saveGenRef.current
    const sent = draft
    const payload: Overlay = {
      ...(ov.data ?? sent),
      name: sent.name,
      width: sent.width,
      height: sent.height,
      widgets: sent.widgets,
    }
    for (const w of payload.widgets) {
      const cfg = w.config as { custom?: unknown }
      if (utf8ByteLength(JSON.stringify(w.config ?? {})) > MAX_WIDGET_CONFIG_BYTES) {
        const msg = `${w.kind} '${w.id}': widget settings must be under 64 KB.`
        setSaveError(msg)
        toast({ tone: 'error', message: msg })
        if (saveGenRef.current === gen) {
          savingRef.current = false
          setSaving(false)
        }
        return undefined
      }
      if (cfg && 'custom' in cfg && cfg.custom !== undefined && cfg.custom !== null) {
        const err = validateWidgetCustom(w.kind, cfg.custom)
        if (err) {
          setSaveError(err)
          toast({ tone: 'error', message: err })
          if (saveGenRef.current === gen) {
            savingRef.current = false
            setSaving(false)
          }
          return undefined
        }
      }
    }
    try {
      const o = await client.saveOverlay(payload)
      if (
        saveGenRef.current !== gen ||
        activeIdRef.current !== sent.id ||
        loadedId.current !== sent.id
      ) {
        return undefined
      }
      ov.set(o)
      setSavedBaseline(sent)
      toast({ tone: 'ok', message: 'Overlay saved. Your stream updates by itself.' })
      return o
    } catch (err: unknown) {
      if (
        saveGenRef.current !== gen ||
        activeIdRef.current !== sent.id ||
        loadedId.current !== sent.id
      ) {
        return undefined
      }
      const d = describeError(err)
      setSaveError(d.message)
      toast({ tone: 'error', message: d.message, hint: d.hint })
      return undefined
    } finally {
      if (saveGenRef.current === gen) {
        savingRef.current = false
        setSaving(false)
      }
    }
  }

  const save = () => {
    void saveNow()
  }

  const discardChanges = () => {
    if (savingRef.current || !ov.data) return
    saveGenRef.current += 1
    setSaveError(null)
    setSavedBaseline(ov.data)
    setDraft(ov.data)
  }

  const studioOverlay: Overlay = ov.data
    ? {
        ...ov.data,
        name: draft.name,
        width: draft.width,
        height: draft.height,
        widgets: draft.widgets,
      }
    : draft

  return (
    <div className="flex min-h-0 flex-col">
      <StageEditor
        key={draft.id}
        overlay={draft}
        dirty={dirty}
        saving={saving}
        saveError={saveError}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={history.undo}
        onRedo={history.redo}
        onSave={save}
        onDiscard={discardChanges}
        onWidgets={(widgets, opts) => {
          // A late answer (an upload) from a layout that is no longer open must not edit this one.
          const originId = draft.id
          setSaveError(null)
          history.set((d) => (d && d.id === originId ? { ...d, widgets } : d), opts)
        }}
        brandLocked={brandLocked}
        state={state}
        themes={themes.data ?? [{ id: DEFAULT_THEME, name: 'Molten', description: '', pro: false }]}
        goals={goals.data ?? []}
        media={media.data}
        onGoalCreated={(g) => goals.set((prev) => [...(prev ?? []), g])}
        onUploaded={(m) => {
          recordUploadedMedia(client, m)
          media.set((prev) => [...(prev ?? []), m])
        }}
        usesObs={usesObs}
        addingToObs={adding === draft.id}
        onAddToObs={() => void add(draft)}
        onAddToStudio={() => setToStudio(true)}
        statusBarRef={statusBarRef}
        design={activeDesign}
      />
      {guide}
      <AddToStudioDialog
        overlay={toStudio ? studioOverlay : null}
        onClose={() => setToStudio(false)}
      />
      <Dialog
        open={leaving.pending !== null}
        onClose={leaving.stay}
        size="sm"
        title="Save your layout first?"
        description="You moved or changed widgets in this overlay. Your stream keeps the old layout until you save."
        footer={
          <>
            <Button variant="ghost" onClick={leaving.stay}>
              Stay
            </Button>
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => {
                discardChanges()
                leaving.leave()
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              busy={saving}
              onClick={() => void saveNow().then((o) => o && leaving.leave())}
            >
              Save and leave
            </Button>
          </>
        }
      />
    </div>
  )
}
