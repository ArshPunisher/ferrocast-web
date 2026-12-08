// The Alerts page: ONE alert editor. It opens the design that plays your alerts in the same
// editor as Designs > Open (events on the left with their on/off switches, the stage in the
// middle, the inspector on the right), plus what the page always had: Test, Send to stream and
// Clear queue. `#/alerts/<rule>` opens it on that rule's event.

import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_ALERT_ID } from '@ferrocast/designs'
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
import { useClient, useResource } from '../lib/hooks'
import { eventForRule, ruleTargets } from '../lib/event-switch'
import { href, leaveTo } from '../lib/router'
import { isStandardRule } from '../lib/custom-rules'
import { rememberPrevAlert } from '../lib/store-undo'
import { ruleToDesign } from '../lib/rule-design'
import { AlertDesigner } from './Designer'

export function AlertsEditor({
  ruleId,
  designId,
  initialDesign,
}: {
  ruleId?: string | undefined
  /** Edit this design (Designs > Open) instead of the one that plays the alerts. */
  designId?: string | undefined
  /** Preloaded alert design from `#/designer/:id` to avoid a duplicate fetch before mounting. */
  initialDesign?: AlertDesign | undefined
}) {
  const client = useClient()
  const active = useResource((c) => c.activeAlertDesign(), [])
  // A copy made here (Save on a built-in) is opened without being made live.
  const [openId, setOpenId] = useState<string | null>(null)
  // A built-in alert design the catalogue no longer has (the generic ones were removed on 6 Dec)
  // plays as the default everywhere else, so it opens as the default here: an old link or a saved
  // choice an older engine did not map is not an error.
  const [gone, setGone] = useState<string | null>(null)
  const [savedOverride, setSavedOverride] = useState<Design | null>(null)
  const knownId = openId ?? designId
  // On `#/alerts`, prefetch DEFAULT_ALERT_ID in parallel with activeAlertDesign so fresh installs
  // do not pay a sequential round-trip before rendering.
  const preloadDefault = useResource((c) => c.design(DEFAULT_ALERT_ID), [], {
    enabled: !initialDesign && !knownId,
  })
  const asked = knownId ?? (active.data ? (active.data.design_id ?? DEFAULT_ALERT_ID) : null)
  const id = asked !== null && asked === gone ? DEFAULT_ALERT_ID : asked
  const reuseInitial =
    initialDesign !== undefined && (id === null || id === initialDesign.id) && openId === null
  const reusePreload = !reuseInitial && !knownId && id === DEFAULT_ALERT_ID
  const fetchId = reuseInitial || reusePreload ? null : id
  const res = useResource((c) => (fetchId ? c.design(fetchId) : Promise.resolve(null)), [fetchId], {
    enabled: fetchId !== null,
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
  const rules = useResource((c) => c.alertRules(), [])
  const media = useResource((c) => c.media())
  // Bumped by Reload so the editor starts again from the latest copy (a plain save keeps it).
  const [epoch, setEpoch] = useState(0)
  const rule = ruleId ? rules.data?.find((r) => r.id === ruleId) : undefined
  const event = useMemo(
    () => (rule ? (eventForRule(rule) ?? undefined) : undefined),
    // Only the rule's identity matters: its kind and platforms do not move the open event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rule?.id],
  )
  // A custom rule (any rule that is not one of the events' own) opens in the same editor.
  const custom = rule && !isStandardRule(rule) ? rule : undefined

  const designError = reuseInitial
    ? null
    : reusePreload
      ? preloadDefault.error
      : removed
        ? null
        : res.error
  const error = active.error ?? designError ?? rules.error ?? media.error
  if (error)
    return (
      <LoadError
        error={error}
        onRetry={() => {
          active.reload()
          if (reusePreload) preloadDefault.reload()
          else res.reload()
          rules.reload()
          media.reload()
        }}
      />
    )
  const d =
    savedOverride && savedOverride.id === id
      ? savedOverride
      : reuseInitial
        ? initialDesign
        : reusePreload
          ? preloadDefault.data
          : res.data
  if (!d || active.data === null || rules.data === null || media.data === null)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="aspect-video w-full" />
      </div>
    )
  if (d.kind !== 'alert')
    return <LoadError error={new Error('This is not an alert design.')} onRetry={res.reload} />

  const reloadLatest = async () => {
    setSavedOverride(await client.design(d.id))
    setEpoch((n) => n + 1)
  }
  // A built-in's copy is opened here; it plays your alerts only once Apply says so.
  const adopt = async (copy: Design) => {
    setOpenId(copy.id)
    setSavedOverride(copy)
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
  const common = {
    onRules: (next: AlertRule[]) => rules.set(next),
    media: media.data,
  }
  if (custom)
    return (
      <CustomRuleEditor
        key={`${custom.id}:${epoch}`}
        rule={custom}
        media={media.data}
        onRules={common.onRules}
      />
    )
  return (
    <AlertDesigner
      // Another event's page opens the editor on that event.
      key={`${d.id}:${epoch}:${event ?? ''}`}
      design={d}
      onSaved={(x) => setSavedOverride(x)}
      onReload={reloadLatest}
      alerts={{
        event,
        liveId: active.data.design_id,
        adopt,
        apply,
        rules: rules.data,
        onRuleSaved: () => undefined,
        ...common,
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
  onRules,
}: {
  rule: AlertRule
  media: Media[]
  onRules: (rules: AlertRule[]) => void
}) {
  const event: EventKey = eventForRule(rule) ?? 'follow'
  const [shown, setShown] = useState<AlertDesign>(() => ruleToDesign(rule, event, media))
  const platforms = useMemo(() => [...new Set(ruleTargets(event).map((t) => t.platform))], [event])
  return (
    <AlertDesigner
      design={shown}
      onSaved={() => undefined}
      onReload={async () => undefined}
      alerts={{
        event,
        liveId: null,
        adopt: async () => undefined,
        apply: async () => undefined,
        rules: [],
        rule: { rule, platforms },
        onRules,
        onRuleSaved: (_saved, next) => setShown(next),
        media,
      }}
    />
  )
}
