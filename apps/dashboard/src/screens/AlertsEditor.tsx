// The Alerts page: ONE alert editor. It opens the design that plays your alerts in the same
// editor as Designs > Open (events on the left with their on/off switches, the stage in the
// middle, the inspector on the right), plus what the page always had: Test, Send to stream and
// Clear queue. `#/alerts/<rule>` opens it on that rule's event.

import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_ALERT_ID } from '@ferrocast/designs/constants'
import {
  ApiError,
  type AlertDesign,
  type AlertRule,
  type Design,
  type EventKey,
  type Media,
} from '@ferrocast/api'
import { Skeleton } from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { useClient, useResource, type Resource } from '../lib/hooks'
import { eventForRule, ruleTargets } from '../lib/event-switch'
import { eventsFor, isFilter, type PlatformFilter as PlatformChoice } from '../lib/event-platforms'
import { useEventSwitches, type EventSwitchesHandle } from '../components/design/event-switches'
import { href, leaveTo } from '../lib/router'
import { isStandardRule } from '../lib/custom-rules'
import { rememberPrevAlert } from '../lib/store-undo'
import { ruleToDesign } from '../lib/rule-design'
import { AlertDesigner } from './Designer'

function readPlatformFilter(): PlatformChoice {
  try {
    const v = localStorage.getItem('fc.designer.platform')
    if (isFilter(v)) return v
  } catch {
    // ignore
  }
  return 'all'
}

export function AlertsEditor({
  ruleId,
  designId,
  initialDesign,
}: {
  ruleId?: string | undefined
  /** Edit this design (Designs > Open) instead of the one that plays the alerts. */
  designId?: string | undefined
  /** Design already fetched by Designer so opening an alert design avoids a duplicate request. */
  initialDesign?: Design | undefined
}) {
  const client = useClient()
  const [platform, setPlatformState] = useState<PlatformChoice>(readPlatformFilter)
  const [platformTouched, setPlatformTouched] = useState(false)
  const [prevRuleId, setPrevRuleId] = useState(ruleId)
  const ruleChanged = prevRuleId !== ruleId
  if (ruleChanged) {
    setPrevRuleId(ruleId)
    if (platformTouched) setPlatformTouched(false)
  }
  const touchedPlatform = ruleChanged ? false : platformTouched
  const switches = useEventSwitches(platform, true)
  const setPlatform = (f: PlatformChoice) => {
    setPlatformTouched(true)
    setPlatformState(f)
    try {
      localStorage.setItem('fc.designer.platform', f)
    } catch {
      // ignore
    }
  }
  const active = useResource((c) => c.activeAlertDesign(), [])
  // A copy made here (Save on a built-in) or switched via Change design is tracked without fighting route changes.
  const [openState, setOpenState] = useState<{
    forDesignId: string | undefined
    id: string
  } | null>(null)
  const openId = openState && openState.forDesignId === designId ? openState.id : null
  const setOpenId = (nextId: string) => setOpenState({ forDesignId: designId, id: nextId })
  // Explicit designId starts loading immediately instead of waiting on activeAlertDesign().
  const asked =
    openId ?? designId ?? (active.data ? (active.data.design_id ?? DEFAULT_ALERT_ID) : null)
  // A built-in alert design the catalogue no longer has (the generic ones were removed on 6 Dec)
  // plays as the default everywhere else, so it opens as the default here: an old link or a saved
  // choice an older engine did not map is not an error.
  const [gone, setGone] = useState<string | null>(null)
  const id = asked !== null && asked === gone ? DEFAULT_ALERT_ID : asked
  const res = useResource((c) => (id ? c.design(id) : Promise.resolve(null)), [id], {
    enabled: id !== null,
    initialData: initialDesign ?? null,
  })
  const removed =
    res.error instanceof ApiError &&
    res.error.status === 404 &&
    id !== null &&
    id !== DEFAULT_ALERT_ID &&
    id.startsWith('builtin.')
  useEffect(() => {
    if (removed && id) setGone(id)
  }, [removed, id])
  const media = useResource((c) => c.media(), [])
  const overlays = useResource(
    (c) => (typeof c.overlays === 'function' ? c.overlays() : Promise.resolve(null)),
    [],
  )
  const noAlertOverlay =
    overlays.data !== null && !overlays.data.some((o) => o.widgets.some((w) => w.kind === 'alerts'))
  const alertDesigns = useResource(
    (c) => (typeof c.designs === 'function' ? c.designs('alert') : Promise.resolve([] as Design[])),
    [],
  )
  const [builtinsSettled, setBuiltinsSettled] = useState(
    () => alertDesigns.data !== null || !alertDesigns.loading || Boolean(alertDesigns.error),
  )
  if (
    !builtinsSettled &&
    (alertDesigns.data !== null || !alertDesigns.loading || alertDesigns.error != null)
  ) {
    setBuiltinsSettled(true)
  }
  const builtinAlerts = useMemo(
    () =>
      alertDesigns.data === null
        ? undefined
        : alertDesigns.data.filter((x): x is AlertDesign => x.kind === 'alert' && x.built_in),
    [alertDesigns.data],
  )
  // Bumped by Reload so the editor starts again from the latest copy (a plain save keeps it).
  const [epoch, setEpoch] = useState(0)
  const rule = ruleId ? switches.rules.find((r) => r.id === ruleId) : undefined
  const event = useMemo(
    () => (rule ? (eventForRule(rule) ?? undefined) : undefined),
    // Only the rule's identity matters: its kind and platforms do not move the open event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rule?.id],
  )
  if (switches.loaded && !touchedPlatform && event && !eventsFor(platform).includes(event)) {
    setPlatformState('all')
  }
  // A custom rule (any rule that is not one of the events' own) opens in the same editor.
  const custom = rule && !isStandardRule(rule) ? rule : undefined
  const retryAll = () => {
    active.reload()
    res.reload()
    switches.reload()
    media.reload()
    alertDesigns.reload()
  }

  // Opening a specific design from Designs > Open waits until that design and presets settle so
  // missing custom design IDs surface a page-level error and Reset/character controls start complete.
  const loadingShell = (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="aspect-video w-full" />
    </div>
  )
  if (designId) {
    const err =
      (active.data === null ? active.error : null) ??
      (!switches.loaded ? switches.error : null) ??
      (removed ? null : res.error) ??
      media.error
    if (err) return <LoadError error={err} onRetry={retryAll} />
    if (
      active.data === null ||
      !switches.loaded ||
      !res.data ||
      media.data === null ||
      !builtinsSettled
    )
      return loadingShell
    if (res.data.kind !== 'alert')
      return <LoadError error={new Error('This is not an alert design.')} onRetry={res.reload} />
  } else {
    if (!switches.loaded && switches.error)
      return <LoadError error={switches.error} onRetry={retryAll} />
    if (!switches.loaded) return loadingShell
  }

  const reloadLatest = async () => {
    alertDesigns.reload()
    if (id) res.set(await client.design(id))
    setEpoch((n) => n + 1)
  }
  // A built-in's copy is opened here; it plays your alerts only once Apply says so.
  const adopt = async (copy: Design) => {
    setOpenId(copy.id)
    res.set(copy)
    // Opened from Designs (a design in the address): the address follows to the copy.
    // Past the unsaved-changes guard: the draft was just saved as this copy.
    if (designId) leaveTo(href({ name: 'designer', id: copy.id }))
  }
  // Apply: this saved design becomes the one the alerts use (undoable from Designs).
  const apply = async (design: Design) => {
    await rememberPrevAlert(client, design)
    await client.useDesign(design.id)
    active.set({ design_id: design.id })
  }
  // Change design dialog: make the picked design live and load it into this editor.
  const switchDesign = async (next: AlertDesign) => {
    await rememberPrevAlert(client, next)
    await client.useDesign(next.id)
    active.set({ design_id: next.id })
    setOpenId(next.id)
    res.set((prev) =>
      prev && prev.id === next.id && prev.updated_at > next.updated_at ? prev : next,
    )
    if (designId) leaveTo(href({ name: 'designer', id: next.id }))
  }
  const common = {
    onRules: () => undefined,
    rules: switches.rules,
    switches,
    platform,
    onPlatform: setPlatform,
    media: media.data ?? undefined,
    mediaRes: media,
    mediaLoading: media.loading,
    mediaError: media.error,
    onRetryMedia: media.reload,
  }
  if (custom)
    return (
      <CustomRuleEditor
        key={custom.id}
        rule={custom}
        media={media.data}
        mediaLoading={media.loading}
        mediaError={media.error}
        onRetryMedia={media.reload}
        mediaRes={media}
        builtinAlerts={builtinAlerts}
        builtinsError={alertDesigns.error}
        builtinsLoading={alertDesigns.loading}
        onRetryBuiltins={alertDesigns.reload}
        switches={switches}
        platform={platform}
        onPlatform={setPlatform}
        noAlertOverlay={noAlertOverlay}
      />
    )
  const rawDesign = res.data
  const alertDesign = rawDesign?.kind === 'alert' ? rawDesign : null
  const wrongKindError =
    rawDesign && rawDesign.kind !== 'alert' ? new Error('This is not an alert design.') : null
  const designError = active.error ?? (removed ? null : res.error) ?? wrongKindError ?? null
  const designLoading = alertDesign === null && !designError
  const onRetryDesign = () => {
    if (wrongKindError) res.reload()
    else {
      active.reload()
      res.reload()
    }
  }
  return (
    <AlertDesigner
      // Remount when navigating to another rule URL, not when the design finishes loading.
      key={event ?? 'all'}
      design={alertDesign}
      designLoading={designLoading}
      designError={designError}
      onRetryDesign={onRetryDesign}
      revisionEpoch={epoch}
      onSaved={(x) => res.set(x)}
      onReload={reloadLatest}
      alerts={{
        ...common,
        event,
        liveId: active.data?.design_id ?? null,
        adopt,
        apply,
        switchDesign,
        builtinAlerts,
        builtinsError: alertDesigns.error,
        builtinsLoading: alertDesigns.loading,
        onRetryBuiltins: alertDesigns.reload,
        noAlertOverlay,
        onRuleSaved: () => undefined,
      }}
    />
  )
}

/**
 * A custom rule in the editor: its looks are the rule's variations, shown as a small design of
 * one event (built once when the rule opens) and written back to the rule on Save.
 */
function CustomRuleEditor({
  rule,
  media,
  mediaLoading,
  mediaError,
  onRetryMedia,
  mediaRes,
  builtinAlerts,
  builtinsError,
  builtinsLoading,
  onRetryBuiltins,
  switches,
  platform,
  onPlatform,
  noAlertOverlay,
}: {
  rule: AlertRule
  media: Media[] | null
  mediaLoading: boolean
  mediaError: unknown
  onRetryMedia: () => void
  mediaRes: Resource<Media[]>
  builtinAlerts: readonly AlertDesign[] | undefined
  builtinsError: unknown
  builtinsLoading: boolean
  onRetryBuiltins: () => void
  switches: EventSwitchesHandle
  platform: PlatformChoice
  onPlatform: (f: PlatformChoice) => void
  noAlertOverlay: boolean
}) {
  const event: EventKey = eventForRule(rule) ?? 'follow'
  const [shown, setShown] = useState<AlertDesign | null>(() =>
    media !== null ? ruleToDesign(rule, event, media) : null,
  )
  useEffect(() => {
    if (shown === null && media !== null) {
      setShown(ruleToDesign(rule, event, media))
    }
  }, [shown, rule, event, media])
  const platforms = useMemo(() => [...new Set(ruleTargets(event).map((t) => t.platform))], [event])
  return (
    <AlertDesigner
      design={shown}
      designLoading={shown === null && mediaLoading && !mediaError}
      designError={shown === null ? mediaError : null}
      onRetryDesign={onRetryMedia}
      onSaved={() => undefined}
      onReload={async () => undefined}
      alerts={{
        event,
        liveId: null,
        adopt: async () => undefined,
        apply: async () => undefined,
        rules: switches.rules,
        switches,
        platform,
        onPlatform,
        builtinAlerts,
        builtinsError,
        builtinsLoading,
        onRetryBuiltins,
        rule: { rule, platforms },
        onRules: () => undefined,
        onRuleSaved: (_saved, next) => setShown(next),
        media: media ?? undefined,
        mediaRes,
        mediaLoading,
        // Avoid duplicating the retry banner in the header while designError already shows it inline.
        mediaError: shown !== null ? mediaError : null,
        onRetryMedia,
        noAlertOverlay,
      }}
    />
  )
}
