import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowsClockwise,
  HandCoins,
  Monitor,
  PaperPlaneTilt,
  Play,
  Plus,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
} from '@phosphor-icons/react'
import {
  ApiError,
  MAX_VARIATIONS,
  suggestedSound,
  baseLook,
  defaultRules,
  hasAmount,
  isDesignChanged,
  newAlertDesign,
  previewAlert,
  renderAlert,
  requiredDesignSchema,
  ruleBuiltinSound,
  validateCustomVariation,
  validateDesign,
  type AlertDesign,
  type AlertLook,
  type AlertRule,
  type Design,
  type DesignVariation,
  type EventKey,
  type Media,
  type RenderedAlert,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ICON_PATHS,
  ICON_VIEWBOX,
  IconButton,
  InfoTip,
  Input,
  Skeleton,
  Switch,
  cx,
  toast,
} from '@ferrocast/ui'
import { builtinSoundUrl, unlockAudio, unlockImpactAudio } from '@ferrocast/overlays'
import { LoadError } from '../components/Panel'
import { AlertStage } from '../components/AlertStage'
import { DesignStage, type Scene, type StageHandle } from '../components/design/DesignStage'
import {
  EVENT_ICON,
  LookSection,
  SoundSection,
  TextSection,
  type SectionProps,
  type SetLook,
} from '../components/design/inspector'
import { WhenBuilder } from '../components/alerts/WhenBuilder'
import {
  ALERT_PLATFORM_LABEL,
  PLATFORM_EVENTS,
  YOUTUBE_SUBSCRIBER_INFO,
  applyDragOrderPriorities,
  alertPlatformEntries,
  defaultClauseForEvent,
  enginePlatformRule,
  eventRuleWriteMode,
  looksForPlatformEvent,
  newRuleName,
  readSavedPlatform,
  resolvePlatformRule,
  rulesAfterClone,
  sampleForPlatformEvent,
  savePlatform,
  serializeClauses,
  splitNote,
  syncRuleVariations,
  validatePlatformVariations,
  variationFromDesignLook,
  withPlatformEventVariations,
  type AlertPlatform,
  type PlatformEventSpec,
} from '../components/alerts/platform-events'
import { useAction, useClient, useResource } from '../lib/hooks'
import { previewMediaUrl } from '../lib/media-url'
import { href } from '../lib/router'
import { usePreviewSound } from '../lib/preview-sound'
import { useLive } from '../lib/store'
import { useLeaveGuard } from '../lib/unsaved'

type RightTab = 'look' | 'message' | 'sound' | 'when'

const RIGHT_TABS: readonly { id: RightTab; label: string }[] = [
  { id: 'look', label: 'Look' },
  { id: 'message', label: 'Message' },
  { id: 'sound', label: 'Sound' },
  { id: 'when', label: 'When' },
]

/**
 * Arrow keys, Home and End move between the tabs of a tab list (and select them): only the
 * selected tab is in the Tab order, and anything else inside the list (an (i) button) is untouched.
 */
function moveBetweenTabs(e: KeyboardEvent<HTMLElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.findIndex((t) => t === e.target || t.contains(e.target as Node))
  if (at < 0) return
  e.preventDefault()
  const to =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? tabs.length - 1
        : (at + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  tabs[to]?.focus()
  tabs[to]?.click()
}

function slotKey(platform: AlertPlatform, key: EventKey): string {
  return `${platform}:${key}`
}

function PlatformIcon({ platform, size = 16 }: { platform: AlertPlatform; size?: number }) {
  if (platform === 'tips') {
    return <HandCoins size={size} aria-hidden="true" className="shrink-0" />
  }
  const path = ICON_PATHS[platform]
  return (
    <svg
      width={size}
      height={size}
      viewBox={ICON_VIEWBOX}
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={path} />
    </svg>
  )
}

/** `localStorage`, or nothing where the browser blocks it. */
function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function defaultSpecForPlatform(platform: AlertPlatform): PlatformEventSpec {
  return PLATFORM_EVENTS[platform][0]!
}

/**
 * AlertsStage (S4): unified per-platform alerts and look/message/sound/when stage.
 * Replaces the split Alerts rules vs Alert Designer entry while keeping `#/alerts/:rule`
 * and `#/designer/:id` reachable until part 9.
 */
export function AlertsStage() {
  const client = useClient()
  const resyncs = useLive((s) => s.resyncs)
  const liveConnectors = useLive((s) => s.connectors)
  const queue = useLive((s) => s.queue)
  const setQueue = useLive((s) => s.setQueue)

  const [designSyncRev, setDesignSyncRev] = useState(0)
  const rulesRes = useResource((c) => c.alertRules(), [resyncs])
  const designsRes = useResource((c) => c.designs('alert'), [designSyncRev])
  const activeRes = useResource((c) => c.activeAlertDesign(), [designSyncRev])
  const mediaRes = useResource((c) => c.media(), [resyncs])
  const tipsRes = useResource((c) => c.tips(), [resyncs])
  const statusRes = useResource(
    (c) => (liveConnectors ? Promise.resolve(null) : c.status().catch(() => null)),
    [resyncs, liveConnectors === null],
  )

  const connectors = liveConnectors ?? statusRes.data?.connectors ?? null
  const tips = tipsRes.data ?? null

  // Connected platforms, and any other that has rules saved for it (marked Not connected, still editable).
  const rules = useMemo(() => rulesRes.data ?? [], [rulesRes.data])
  const platformEntries = useMemo(
    () => alertPlatformEntries(connectors, tips, rules),
    [connectors, tips, rules],
  )
  const platforms = useMemo(() => platformEntries.map((e) => e.platform), [platformEntries])

  const [selectedPlatform, setSelectedPlatform] = useState<AlertPlatform>(
    () => readSavedPlatform(safeStorage()) ?? 'twitch',
  )
  const activePlatform: AlertPlatform = useMemo(
    () => (platforms.includes(selectedPlatform) ? selectedPlatform : (platforms[0] ?? 'twitch')),
    [platforms, selectedPlatform],
  )
  const activeConnected =
    platformEntries.find((e) => e.platform === activePlatform)?.connected ?? false

  const [selectedEventKey, setSelectedEventKey] = useState<EventKey>('follow')
  const activeSpec: PlatformEventSpec = useMemo(() => {
    const specs = PLATFORM_EVENTS[activePlatform]
    return specs.find((s) => s.key === selectedEventKey) ?? defaultSpecForPlatform(activePlatform)
  }, [activePlatform, selectedEventKey])

  const [rightTab, setRightTab] = useState<RightTab>('look')
  const [scene, setScene] = useState<Scene>('game')
  const [previewSound, setPreviewSound] = usePreviewSound()
  const [customReplay, setCustomReplay] = useState(0)
  const [testAmount, setTestAmount] = useState<number | null>(null)
  const [selectedVarId, setSelectedVarId] = useState<string>('')
  const [previewNote, setPreviewNote] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [restoreLeft, setRestoreLeft] = useState(0)

  // Dirty edits keyed by `platform:eventKey` so switching events never silently drops work.
  const [dirtySlots, setDirtySlots] = useState<
    Record<
      string,
      {
        platform: AlertPlatform
        spec: PlatformEventSpec
        variations: DesignVariation[]
        /** Which edit this is: Save clears only the slots still at the revision it wrote. */
        rev: number
      }
    >
  >({})
  const editRev = useRef(0)
  const idSeq = useRef(0)
  // A design made by a Save whose switch to it failed: the retry updates it, never makes a second.
  const madeDesignId = useRef<string | null>(null)
  // That design's `updated_at` as this screen last saw it, so the retry is checked like any save.
  const madeDesignRev = useRef<number | null>(null)
  // Another screen changed the design first: the edits stay, and Reload fetches the latest.
  const [designStale, setDesignStale] = useState(false)
  // Revisions already saved to server rules so a failed Design retry doesn't double-write rules.
  const syncedRuleRevs = useRef(new Map<string, number>())
  // The edit each slot had when part of a Save took effect (a rule written, or the design saved)
  // but the Save did not finish: Discard keeps these, because they are already live.
  const keptEntries = useRef(
    new Map<
      string,
      {
        platform: AlertPlatform
        spec: PlatformEventSpec
        variations: DesignVariation[]
        rev: number
      }
    >(),
  )
  const ruleQueueRef = useRef<Promise<void>>(Promise.resolve())

  const nextUniqueId = useCallback((prefix: string, takenIds: readonly string[]) => {
    const taken = new Set(takenIds)
    let id = `${prefix}-${Date.now().toString(36)}-${++idSeq.current}`
    while (taken.has(id)) {
      id = `${prefix}-${Date.now().toString(36)}-${++idSeq.current}`
    }
    return id
  }, [])

  const serializeRuleWork = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const runTask = ruleQueueRef.current.then(fn, fn)
    ruleQueueRef.current = runTask.then(
      () => undefined,
      () => undefined,
    )
    return runTask
  }, [])

  const stageRef = useRef<StageHandle | null>(null)
  const { busy, run } = useAction()
  const rightTabPanelId = useId()
  const notConnectedId = useId()
  const platformPanelId = useId()
  const platformTabId = (p: string) => `${platformPanelId}-tab-${p}`

  const alertDesigns = useMemo(
    () => (designsRes.data ?? []).filter((d): d is AlertDesign => d.kind === 'alert'),
    [designsRes.data],
  )
  const activeDesignId = activeRes.data?.design_id ?? null
  const savedActiveDesign = useMemo(
    () => (activeDesignId ? (alertDesigns.find((d) => d.id === activeDesignId) ?? null) : null),
    [alertDesigns, activeDesignId],
  )
  const templateDesign = useMemo(
    () => savedActiveDesign ?? (newAlertDesign('Stream alerts') as AlertDesign),
    [savedActiveDesign],
  )

  const mediaList: Media[] = useMemo(() => mediaRes.data ?? [], [mediaRes.data])
  const mediaUrl = useCallback(
    (id: string) => previewMediaUrl(client, mediaList, id),
    [client, mediaList],
  )

  // Keep selected event aligned when changing platforms.
  useEffect(() => {
    const specs = PLATFORM_EVENTS[activePlatform]
    if (!specs.some((s) => s.key === selectedEventKey)) {
      setSelectedEventKey(specs[0]!.key)
      setSelectedVarId('')
      setTestAmount(null)
    }
  }, [activePlatform, selectedEventKey])

  const activeSlot = slotKey(activePlatform, activeSpec.key)
  const activeRule = useMemo(
    () => resolvePlatformRule(rules, activePlatform, activeSpec.ruleKind),
    [rules, activePlatform, activeSpec.ruleKind],
  )

  const currentVariations = useMemo(() => {
    const dirtyEntry = dirtySlots[activeSlot]
    if (dirtyEntry) return dirtyEntry.variations
    return looksForPlatformEvent(
      templateDesign,
      activePlatform,
      activeSpec.key,
      activeRule,
      baseLook(),
      mediaList,
    )
  }, [
    dirtySlots,
    activeSlot,
    templateDesign,
    activePlatform,
    activeSpec.key,
    activeRule,
    mediaList,
  ])

  const selectedVariation = useMemo(
    () => currentVariations.find((v) => v.id === selectedVarId) ?? currentVariations[0] ?? null,
    [currentVariations, selectedVarId],
  )

  const dirty = Object.keys(dirtySlots).length > 0
  const leaving = useLeaveGuard(dirty)

  const prevResyncs = useRef(resyncs)
  const missedResyncRef = useRef(false)
  const resyncSnap = useRef({
    dirty,
    designStale,
    busy,
    savedActiveDesign,
    activeDesignId,
  })
  resyncSnap.current = { dirty, designStale, busy, savedActiveDesign, activeDesignId }
  useEffect(() => {
    if (resyncs === prevResyncs.current) return
    prevResyncs.current = resyncs
    const snap = resyncSnap.current
    if (!snap.dirty && !snap.designStale && !madeDesignId.current && snap.busy !== 'save') {
      missedResyncRef.current = false
      setDesignSyncRev((n) => n + 1)
      return
    }
    // Keep the loaded design revision intact while dirty/stale so live resyncs never silently
    // advance updated_at underneath unsaved edits and defeat the server's 409 check.
    missedResyncRef.current = true
    let alive = true
    void Promise.all([client.designs('alert'), client.activeAlertDesign()])
      .then(([designs, active]) => {
        if (!alive) return
        const cur = resyncSnap.current
        const made = madeDesignId.current
        if (made) {
          const found = designs.find((d) => d.id === made)
          if (!found || found.updated_at !== madeDesignRev.current || active.design_id === made) {
            setDesignStale(true)
          }
          return
        }
        if (cur.savedActiveDesign && !cur.savedActiveDesign.built_in) {
          const found = designs.find((d) => d.id === cur.savedActiveDesign!.id)
          if (
            !found ||
            found.updated_at !== cur.savedActiveDesign.updated_at ||
            active.design_id !== cur.activeDesignId
          ) {
            setDesignStale(true)
          }
        } else if (active.design_id !== cur.activeDesignId) {
          setDesignStale(true)
        }
      })
      .catch(() => {
        // Ignore transient background check failures; Save still enforces server precondition.
      })
    return () => {
      alive = false
    }
  }, [resyncs, client])

  const hasResubOverride =
    (activePlatform === 'twitch' || activePlatform === 'kick') &&
    activeSpec.key === 'sub' &&
    Boolean(savedActiveDesign?.content.platform_events?.[activePlatform]?.resub) &&
    !dirtySlots[activeSlot]

  // What this Save will split: a shared rule gets a copy for this platform (clone-on-write), said
  // before it happens, not discovered after.
  const splitNotes = useMemo(() => {
    const out: { line: string; detail: string }[] = []
    for (const entry of Object.values(dirtySlots)) {
      const rule = resolvePlatformRule(rules, entry.platform, entry.spec.ruleKind)
      const note = rule ? splitNote(rule, entry.platform, entry.spec) : null
      if (note) out.push(note)
    }
    return out
  }, [dirtySlots, rules])
  const splitSummary =
    splitNotes.length === 0
      ? null
      : splitNotes.length === 1
        ? splitNotes[0]!
        : {
            line: `${splitNotes.length} events get their own copy of a shared rule`,
            detail: splitNotes.map((n) => n.detail).join(' '),
          }

  const validationProblem = useMemo(() => {
    const entries = Object.values(dirtySlots)
    if (entries.length === 0) return null
    let candidateDesign: AlertDesign = savedActiveDesign ?? templateDesign
    for (const entry of entries) {
      const existingRule = resolvePlatformRule(rules, entry.platform, entry.spec.ruleKind)
      const starter =
        existingRule ??
        defaultRules().find((d) => d.kinds.includes(entry.spec.ruleKind)) ??
        defaultRules()[0]!
      const candidateRule: AlertRule = {
        ...starter,
        variations: syncRuleVariations(starter, entry.variations),
      }
      const err = validatePlatformVariations(entry.variations, candidateRule)
      if (err) return err
      candidateDesign = withPlatformEventVariations(
        candidateDesign,
        entry.platform,
        entry.spec.key,
        entry.variations,
        requiredDesignSchema,
        existingRule,
      )
    }
    if (!savedActiveDesign || savedActiveDesign.built_in) {
      candidateDesign = {
        ...candidateDesign,
        id: 'candidate-preview',
        name: savedActiveDesign?.built_in ? `${savedActiveDesign.name} (Custom)` : 'Stream alerts',
        built_in: false,
        branded: false,
      }
    }
    return validateDesign(candidateDesign)
  }, [dirtySlots, savedActiveDesign, templateDesign, rules])

  // Build an isolated working design holding all dirty slot overrides for accurate live preview.
  const previewDesign = useMemo(() => {
    let working: AlertDesign = templateDesign
    for (const entry of Object.values(dirtySlots)) {
      working = withPlatformEventVariations(
        working,
        entry.platform,
        entry.spec.key,
        entry.variations,
        requiredDesignSchema,
        resolvePlatformRule(rules, entry.platform, entry.spec.ruleKind),
      )
    }
    if (!dirtySlots[activeSlot]) {
      working = withPlatformEventVariations(
        working,
        activePlatform,
        activeSpec.key,
        currentVariations,
        requiredDesignSchema,
        activeRule,
      )
    }
    return working
  }, [
    templateDesign,
    dirtySlots,
    activeSlot,
    activePlatform,
    activeSpec.key,
    currentVariations,
    rules,
    activeRule,
  ])

  const selectedRuleVariation = useMemo(
    () =>
      selectedVariation
        ? (activeRule?.variations.find((v) => v.id === selectedVariation.id) ?? null)
        : null,
    [activeRule, selectedVariation],
  )

  const customPreviewError = useMemo(() => {
    if (!selectedRuleVariation?.custom_enabled || !selectedVariation) return null
    return validateCustomVariation(
      variationFromDesignLook(selectedVariation, selectedRuleVariation),
    )
  }, [selectedRuleVariation, selectedVariation])

  const previewRendered = useMemo<RenderedAlert | null>(() => {
    if (!selectedVariation) return null
    if (selectedRuleVariation?.custom_enabled && activeRule) {
      if (customPreviewError) return null
      const sampleEv = sampleForPlatformEvent(activePlatform, activeSpec.key, testAmount)
      if (!sampleEv) return null
      const syncedVar = variationFromDesignLook(selectedVariation, selectedRuleVariation)
      const rendered = renderAlert(`preview-${activeSpec.key}`, activeRule, syncedVar, sampleEv)
      const resolvePreviewAsset = (id: string | null) => {
        const b = ruleBuiltinSound(id)
        if (b) return builtinSoundUrl(b)
        return id ? mediaUrl(id) : null
      }
      return {
        ...rendered,
        sound: resolvePreviewAsset(rendered.sound),
        image: resolvePreviewAsset(rendered.image),
      }
    }
    return previewAlert(previewDesign, activeSpec.key, {
      amount: testAmount,
      variationId: selectedVariation.id,
      platform: activePlatform === 'tips' ? 'tips' : activePlatform,
    })
  }, [
    selectedVariation,
    selectedRuleVariation,
    activeRule,
    customPreviewError,
    activePlatform,
    activeSpec.key,
    testAmount,
    mediaUrl,
    previewDesign,
  ])

  const updateCurrentVariations = useCallback(
    (updater: (prev: DesignVariation[]) => DesignVariation[]) => {
      setSaveError(null)
      setDirtySlots((prev) => {
        const baseVars =
          prev[activeSlot]?.variations ??
          looksForPlatformEvent(
            templateDesign,
            activePlatform,
            activeSpec.key,
            activeRule,
            baseLook(),
            mediaList,
          )
        const nextVars = updater(structuredClone(baseVars))
        return {
          ...prev,
          [activeSlot]: {
            platform: activePlatform,
            spec: activeSpec,
            variations: nextVars,
            rev: ++editRev.current,
          },
        }
      })
    },
    [activeSlot, templateDesign, activePlatform, activeSpec, activeRule, mediaList],
  )

  const setSelectedLook: SetLook = useCallback(
    (patch) => {
      if (!selectedVariation) return
      const targetId = selectedVariation.id
      updateCurrentVariations((vars) =>
        vars.map((v) => (v.id === targetId ? { ...v, look: { ...v.look, ...patch } } : v)),
      )
    },
    [selectedVariation, updateCurrentVariations],
  )

  const addVariationLook = useCallback(() => {
    if (currentVariations.length >= MAX_VARIATIONS) return
    const defaultLook =
      currentVariations.find((v) => v.condition === null)?.look ??
      currentVariations[0]?.look ??
      baseLook()
    const newId = nextUniqueId(
      `${activePlatform}-${activeSpec.key}`,
      currentVariations.map((v) => v.id),
    )
    const clause = defaultClauseForEvent(activeSpec.key, activePlatform)
    const fresh: DesignVariation = {
      id: newId,
      name: `Special look ${currentVariations.filter((v) => v.condition !== null).length + 1}`,
      condition: serializeClauses([clause]),
      priority: 10,
      look: structuredClone(defaultLook),
    }
    updateCurrentVariations((vars) => {
      const conds = vars.filter((v) => v.condition !== null)
      const defaults = vars.filter((v) => v.condition === null)
      return applyDragOrderPriorities([...conds, fresh, ...defaults])
    })
    setSelectedVarId(newId)
  }, [currentVariations, activePlatform, activeSpec, nextUniqueId, updateCurrentVariations])

  const deleteVariationLook = useCallback(
    (id: string) => {
      const idx = currentVariations.findIndex((v) => v.id === id)
      const remaining = currentVariations.filter((v) => v.id !== id)
      const fallback =
        remaining[Math.min(Math.max(0, idx), Math.max(0, remaining.length - 1))]?.id ?? ''
      updateCurrentVariations((vars) => {
        const filtered = vars.filter((v) => v.id !== id)
        return applyDragOrderPriorities(filtered)
      })
      setSelectedVarId(fallback)
    },
    [currentVariations, updateCurrentVariations],
  )

  /**
   * Writes `patch` to the rule that answers `spec` on `platform` without touching another
   * platform or another kind of event the same rule answers: the engine splits the one cell off
   * (clone-on-write) and keeps the rest working. Returns the rules as they are after.
   */
  const writeEventRule = async (
    current: AlertRule[],
    rule: AlertRule,
    platform: AlertPlatform,
    spec: PlatformEventSpec,
    patch: Partial<AlertRule>,
  ): Promise<AlertRule[]> => {
    if (eventRuleWriteMode(rule, platform, spec.ruleKind) === 'in_place') {
      const saved = await client.saveAlertRule({ ...rule, ...patch })
      return current.map((x) => (x.id === saved.id ? saved : x))
    }
    const res = await client.cloneRulePlatform(rule.id, {
      platform,
      rule: {
        ...structuredClone(rule),
        ...patch,
        id: `${rule.id}_${platform}`,
        name: newRuleName(spec, platform),
        kinds: [spec.ruleKind],
        platforms: [platform],
      },
    })
    return rulesAfterClone(current, res)
  }

  const toggleEvent = async (spec: PlatformEventSpec, nextEnabled: boolean) => {
    const actionKey = `toggle:${activePlatform}:${spec.key}`
    await run(
      actionKey,
      async () =>
        serializeRuleWork(async () => {
          // The newest list or nothing: writing a whole rule from an older copy would overwrite
          // another session's change to it (interrupt, for one).
          const current = await client.alertRules()
          const rule = resolvePlatformRule(current, activePlatform, spec.ruleKind)
          if (!rule) {
            const starter =
              defaultRules().find((d) => d.kinds.includes(spec.ruleKind)) ?? defaultRules()[0]!
            const created = await client.createAlertRule({
              ...structuredClone(starter),
              id: nextUniqueId(
                `${starter.id}_${activePlatform}`,
                current.map((r) => r.id),
              ),
              name: newRuleName(spec, activePlatform),
              platforms: [activePlatform],
              enabled: nextEnabled,
            })
            rulesRes.set((prev) => [...(prev ?? []), created])
            return
          }

          let next = current
          try {
            next = await writeEventRule(current, rule, activePlatform, spec, {
              enabled: nextEnabled,
            })
            // Off means nothing fires: another enabled rule further down the list that also answers
            // this event here would still raise it, so it is turned off for this platform too. Each
            // turn-off leaves one rule fewer that answers, so this ends; the bound only guards it.
            for (let guard = 0; !nextEnabled && guard < current.length + 4; guard += 1) {
              const still = enginePlatformRule(next, activePlatform, spec.ruleKind)
              if (!still) break
              next = await writeEventRule(next, still, activePlatform, spec, { enabled: false })
            }
          } catch (e) {
            // Some writes may have gone through: show what the engine has now, and keep the error.
            const settled = await client.alertRules().catch(() => null)
            rulesRes.set(settled ?? next)
            throw e
          }
          rulesRes.set(next)
        }),
      {
        once: true,
        success: `${ALERT_PLATFORM_LABEL[activePlatform]} ${spec.label} alerts turned ${nextEnabled ? 'on' : 'off'}.`,
      },
    )
  }

  const restoreDefaults = () => {
    void run(
      'restore',
      () =>
        // One rule write at a time, and from the newest list: a switch or another screen may have
        // changed the rules since this screen read them.
        serializeRuleWork(async () => {
          const current = await client.alertRules()
          const have = new Set(current.map((r) => r.id))
          const todo = defaultRules().filter((r) => !have.has(r.id))
          const results = await Promise.allSettled(todo.map((r) => client.createAlertRule(r)))
          const created = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
          rulesRes.set([...current, ...created])
          const failed = results.length - created.length
          setRestoreLeft(failed)
          const firstFailure = results.find((r) => r.status === 'rejected')
          if (failed > 0 && firstFailure?.status === 'rejected') throw firstFailure.reason
        }),
      { success: 'Starter alert rules restored.' },
    )
  }

  const handleSave = async (): Promise<boolean> => {
    if (!dirty || validationProblem || busy === 'save') return false
    setSaveError(null)
    // What is being saved: edits made while it saves are not in it, so they stay unsaved.
    const saving = dirtySlots
    const result = await run(
      'save',
      async () =>
        serializeRuleWork(async () => {
          // The newest list or nothing (see toggleEvent): a failed refresh stops the Save.
          const current = await client.alertRules()
          // A design this Save already created (the switch to it failed): keep building on its
          // latest copy, so what another screen changed in it since is not written over.
          const madeNow = madeDesignId.current
            ? alertDesigns.find((d) => d.id === madeDesignId.current)
            : undefined
          // A built-in or missing design has no revision for the engine to check, so the notice is
          // the only guard: Saving now would make a copy and switch to it, replacing the design
          // another screen made active.
          if (designStale && !madeNow && (!savedActiveDesign || savedActiveDesign.built_in)) {
            throw new Error(
              'Not saved: the alert design was changed in another screen. Reload, then press Save again.',
            )
          }
          let nextDesign: AlertDesign = madeNow ?? savedActiveDesign ?? templateDesign
          for (const entry of Object.values(saving)) {
            const existingRule = resolvePlatformRule(current, entry.platform, entry.spec.ruleKind)
            const starter =
              existingRule ??
              defaultRules().find((d) => d.kinds.includes(entry.spec.ruleKind)) ??
              defaultRules()[0]!
            const candidateRule: AlertRule = {
              ...starter,
              variations: syncRuleVariations(starter, entry.variations),
            }
            const ruleProblem = validatePlatformVariations(entry.variations, candidateRule)
            if (ruleProblem) throw new Error(ruleProblem)

            nextDesign = withPlatformEventVariations(
              nextDesign,
              entry.platform,
              entry.spec.key,
              entry.variations,
              requiredDesignSchema,
              existingRule,
            )
          }
          if (!madeNow && (!savedActiveDesign || savedActiveDesign.built_in)) {
            nextDesign = {
              ...nextDesign,
              id: nextUniqueId(
                'alerts',
                alertDesigns.map((d) => d.id),
              ),
              name: savedActiveDesign?.built_in
                ? `${savedActiveDesign.name} (Custom)`
                : 'Stream alerts',
              built_in: false,
              branded: false,
              origin: savedActiveDesign?.built_in
                ? { type: 'duplicate', from: savedActiveDesign.name }
                : { type: 'scratch', from: null },
            }
          }
          const designProblem = validateDesign(nextDesign)
          if (designProblem) throw new Error(designProblem)

          const syncRules = async () => {
            let latestRules = [...current]
            let ruleFailure: unknown = null
            try {
              for (const [slot, entry] of Object.entries(saving)) {
                if (syncedRuleRevs.current.get(slot) === entry.rev) continue
                const rule = resolvePlatformRule(latestRules, entry.platform, entry.spec.ruleKind)
                if (!rule) {
                  const starter =
                    defaultRules().find((d) => d.kinds.includes(entry.spec.ruleKind)) ??
                    defaultRules()[0]!
                  const created = await client.createAlertRule({
                    ...structuredClone(starter),
                    id: nextUniqueId(
                      `${starter.id}_${entry.platform}`,
                      latestRules.map((r) => r.id),
                    ),
                    name: newRuleName(entry.spec, entry.platform),
                    platforms: [entry.platform],
                    variations: syncRuleVariations(starter, entry.variations),
                  })
                  latestRules = [...latestRules, created]
                } else {
                  latestRules = await writeEventRule(
                    latestRules,
                    rule,
                    entry.platform,
                    entry.spec,
                    {
                      variations: syncRuleVariations(rule, entry.variations),
                    },
                  )
                }
                syncedRuleRevs.current.set(slot, entry.rev)
                keptEntries.current.set(slot, entry)
              }
            } catch (e) {
              ruleFailure = e
            }
            const settled = ruleFailure ? await client.alertRules().catch(() => null) : null
            rulesRes.set(settled ?? latestRules)
            if (ruleFailure) throw ruleFailure
          }

          let savedDesign: Design
          if (!savedActiveDesign || savedActiveDesign.built_in) {
            const made = madeDesignId.current
            if (made) {
              // Retry after useDesign failed: save the created design atomically BEFORE mutating rules.
              try {
                try {
                  savedDesign = await client.saveDesign(
                    { ...nextDesign, id: made },
                    madeDesignRev.current,
                  )
                } catch (e) {
                  if (e instanceof ApiError && e.status === 404) {
                    madeDesignId.current = null
                    madeDesignRev.current = null
                  }
                  throw e
                }
              } catch (e) {
                if (isDesignChanged(e)) setDesignStale(true)
                throw e
              }
              madeDesignRev.current = savedDesign.updated_at
              designsRes.set((prev) => (prev ?? []).map((d) => (d.id === made ? savedDesign : d)))
              setDesignStale(false)
              await syncRules()
            } else {
              // First save with no active user design: write rules, then create & switch.
              await syncRules()
              try {
                savedDesign = await client.createDesign(nextDesign)
                madeDesignId.current = savedDesign.id
                madeDesignRev.current = savedDesign.updated_at
                designsRes.set((prev) => [...(prev ?? []), savedDesign])
              } catch (e) {
                if (isDesignChanged(e)) setDesignStale(true)
                throw e
              }
            }
            try {
              await client.useDesign(savedDesign.id)
            } catch (e) {
              if (isDesignChanged(e)) setDesignStale(true)
              throw e
            }
            madeDesignId.current = null
            madeDesignRev.current = null
            activeRes.set({ design_id: savedDesign.id })
          } else {
            // Updating an existing user design: save the design atomically BEFORE mutating any
            // alert rule so a stale 409 writes nothing to rules or designs.
            try {
              savedDesign = await client.saveDesign(nextDesign, savedActiveDesign.updated_at)
            } catch (e) {
              if (isDesignChanged(e)) setDesignStale(true)
              throw e
            }
            designsRes.set((prev) =>
              (prev ?? []).map((d) => (d.id === savedDesign.id ? savedDesign : d)),
            )
            setDesignStale(false)
            // The design now holds these edits: if the rule writes fail, Discard keeps them.
            for (const [slot, entry] of Object.entries(saving)) keptEntries.current.set(slot, entry)
            await syncRules()
          }

          // The Save finished: nothing of it is half-done any more.
          for (const slot of Object.keys(saving)) keptEntries.current.delete(slot)
          setDirtySlots((now) => {
            const next: typeof now = {}
            for (const [key, e] of Object.entries(now)) {
              if (saving[key]?.rev !== e.rev) {
                next[key] = e
              } else {
                syncedRuleRevs.current.delete(key)
              }
            }
            return next
          })
          return true
        }),
      {
        once: true,
        success: 'Alerts saved for this platform.',
      },
    )
    return result === true
  }

  // The latest designs from the engine. The edits stay: Save applies them on top.
  const reloadDesigns = () =>
    void run(
      'reload-designs',
      async () => {
        const [designs, active] = await Promise.all([
          client.designs('alert'),
          client.activeAlertDesign(),
        ])
        missedResyncRef.current = false
        designsRes.set(designs)
        activeRes.set(active)
        const made = madeDesignId.current
        if (made) {
          const found = designs.find((d) => d.id === made)
          const activeFound = active.design_id
            ? designs.find((d) => d.id === active.design_id)
            : null
          if (!found || active.design_id === made || (activeFound && !activeFound.built_in)) {
            madeDesignId.current = null
            madeDesignRev.current = null
          } else {
            madeDesignRev.current = found.updated_at
          }
        }
        setDesignStale(false)
      },
      { once: true },
    )

  /** Drops the draft. False when part of a Save is already live: that draft stays, so Save can finish it. */
  const handleDiscard = (): boolean => {
    if (busy === 'save') return false
    // A Save that wrote some alert rules (or the design) and then failed: those changes are
    // live, and Discard cannot undo them. They stay as unsaved edits, as they were written (not as
    // edited again meanwhile), so Save can finish the job, and the creator is told, instead of the
    // draft vanishing while the rules changed.
    const written = [...keptEntries.current.entries()]
    if (written.length > 0) {
      const kept = Object.fromEntries(written)
      for (const slot of [...syncedRuleRevs.current.keys()]) {
        if (!(slot in kept)) syncedRuleRevs.current.delete(slot)
      }
      // The marker of a slot stays what its rule really holds: a kept edit that is newer than
      // that (its rule write failed) is written by the next Save, not skipped as done.
      setDirtySlots(kept)
      setSaveError(
        `${written.length === 1 ? 'One change' : `${written.length} changes`} already took effect in your alert rules, so Discard kept ${written.length === 1 ? 'it' : 'them'}. Press Save to finish updating the design.`,
      )
      setSelectedVarId('')
      return false
    }
    madeDesignId.current = null
    madeDesignRev.current = null
    setDesignStale(false)
    syncedRuleRevs.current.clear()
    keptEntries.current.clear()
    setDirtySlots({})
    setSaveError(null)
    setSelectedVarId('')
    if (missedResyncRef.current) {
      missedResyncRef.current = false
      setDesignSyncRev((n) => n + 1)
    }
    return true
  }

  const handleTestInEditor = () => {
    unlockAudio()
    unlockImpactAudio()
    if (previewRendered?.custom) setCustomReplay((n) => n + 1)
    else stageRef.current?.play()
    setPreviewNote(
      `Previewed ${ALERT_PLATFORM_LABEL[activePlatform]} ${activeSpec.label} in the editor only.`,
    )
  }

  const handleSendToStream = () => {
    void run(
      'send-stream',
      async () => {
        const res = await client.testAlert({
          kind: activeSpec.ruleKind,
          ...(activePlatform === 'tips' ? {} : { platform: activePlatform }),
          ...(savedActiveDesign ? { design_id: savedActiveDesign.id } : {}),
          ...(testAmount &&
          (hasAmount(activeSpec.key) || activeSpec.key === 'sub' || activeSpec.key === 'member')
            ? { amount: testAmount }
            : activeSpec.key === 'sub'
              ? { amount: 1 }
              : {}),
        })
        const nextQueue = await client.queue().catch(() => null)
        if (nextQueue) setQueue(nextQueue)
        return res
      },
      {
        success: dirty
          ? 'Sent to stream using your saved alert settings. Save edits to stream your draft.'
          : 'Alert sent to stream.',
      },
    )
  }

  const handleClearQueue = () => {
    void run(
      'clear-queue',
      async () => {
        const next = await client.queueClear()
        setQueue(next)
        return next
      },
      {
        success: 'Alert queue cleared.',
      },
    )
  }

  const loadErr = rulesRes.error ?? designsRes.error ?? activeRes.error
  if (loadErr) {
    return (
      <div data-testid="alerts-stage" className="flex flex-col gap-4">
        <LoadError
          error={loadErr}
          onRetry={() => {
            rulesRes.reload()
            designsRes.reload()
            activeRes.reload()
          }}
        />
      </div>
    )
  }

  const loading =
    (rulesRes.loading && !rulesRes.data) ||
    (designsRes.loading && !designsRes.data) ||
    (activeRes.loading && !activeRes.data) ||
    (!connectors && statusRes.loading)

  if (loading) {
    return (
      <div
        data-testid="alerts-stage-loading"
        aria-busy="true"
        className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_360px]"
      >
        <Skeleton className="h-96 rounded-panel" />
        <Skeleton className="h-[460px] rounded-panel" />
        <Skeleton className="h-[460px] rounded-panel" />
      </div>
    )
  }

  const restoreNotice =
    restoreLeft > 0 ? (
      <p className="flex flex-wrap items-center gap-3 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] font-medium text-warn">
        {restoreLeft} starter {restoreLeft === 1 ? 'rule' : 'rules'} could not be restored.
        <Button size="sm" busy={busy === 'restore'} onClick={restoreDefaults}>
          Restore the rest
        </Button>
      </p>
    ) : null

  if (rules.length === 0) {
    return (
      <div data-testid="alerts-stage" className="flex flex-col gap-4">
        <EmptyState
          title="No alert rules"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" busy={busy === 'restore'} onClick={restoreDefaults}>
                Restore default rules
              </Button>
              <a
                href={href({ name: 'alerts', rule: 'legacy' })}
                className="fc-press inline-flex h-9 items-center rounded-control border border-line-strong bg-surface-2 px-4 text-[14px] font-semibold text-text"
              >
                Open classic editor
              </a>
            </div>
          }
        >
          Restore starter rules here, or open the classic editor.
        </EmptyState>
      </div>
    )
  }

  if (platforms.length === 0) {
    // A failed Tips load is not "Tips isn't set up": say so and let it be asked again.
    if (tipsRes.error) {
      return (
        <div data-testid="alerts-stage" className="flex flex-col gap-4">
          {restoreNotice}
          <LoadError error={tipsRes.error} onRetry={tipsRes.reload} />
        </div>
      )
    }
    return (
      <div data-testid="alerts-stage" className="flex flex-col gap-4">
        {restoreNotice}
        <EmptyState
          title="No alert platforms connected"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={href({ name: 'settings', section: 'accounts' })}
                className="fc-press inline-flex h-9 items-center rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink"
              >
                Connect a platform
              </a>
              <a
                href={href({ name: 'tips' })}
                className="fc-press inline-flex h-9 items-center rounded-control border border-line-strong bg-surface-2 px-4 text-[14px] font-semibold text-text"
              >
                Set up tips
              </a>
            </div>
          }
        >
          Connect Twitch, YouTube or Kick, or set up your Tip page to configure platform alerts.
        </EmptyState>
      </div>
    )
  }

  const look: AlertLook = selectedVariation?.look ?? baseLook()
  const sectionProps: SectionProps = {
    look,
    set: setSelectedLook,
    advanced: true,
    ev: activeSpec.key,
    media: mediaList,
    onUploaded: (m) => mediaRes.set((prev) => [...(prev ?? []), m]),
    onSuggestSounds: () => {
      // Same rule as the Designer: an own sound file stays (it is not touched, and not reported as
      // changed); the other looks get the sound suggested for them (big amounts get the big one).
      const changed = currentVariations.filter((v) => !v.look.sound.ref).length
      if (changed === 0) {
        toast({ tone: 'ok', message: 'Your own sound files stay, so nothing changed.' })
        return
      }
      updateCurrentVariations((vars) =>
        vars.map((v) => {
          if (v.look.sound.ref) return v
          return {
            ...v,
            look: {
              ...v.look,
              sound: { ...v.look.sound, builtin: suggestedSound(activeSpec.key, v) },
            },
          }
        }),
      )
      toast({ tone: 'ok', message: `Applied suggested sound for ${activeSpec.label}.` })
    },
  }

  const waitingCount = queue?.waiting.length ?? 0

  return (
    <div data-testid="alerts-stage" className="flex min-w-0 flex-col gap-4 max-lg:pb-24">
      {/* Top workspace bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface-1 px-4 py-3 shadow-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="font-display text-[20px] font-extrabold tracking-tight text-text">
            Alerts
          </h1>
          <span className="text-[13px] font-medium text-text-3">
            {ALERT_PLATFORM_LABEL[activePlatform]} / {activeSpec.label}
          </span>
          {activeRule && (
            <Badge tone={activeRule.enabled ? 'ok' : 'neutral'}>
              {activeRule.enabled ? 'On' : 'Off'}
            </Badge>
          )}
          {dirty && <Badge tone="warn">Unsaved changes</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={href({ name: 'alerts', rule: 'legacy' })}
            className="inline-flex h-8 items-center rounded-control border border-line px-2.5 text-[13px] font-medium text-text-2 hover:border-line-strong hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none max-lg:h-10"
          >
            Classic editor
          </a>
          {/* The save bar: in the header on a wide screen, pinned above the bottom bar on a phone so
              Save never scrolls away. */}
          <div
            data-testid="alerts-save-bar"
            className="flex flex-wrap items-center gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[var(--fc-bottomnav,0px)] max-lg:z-20 max-lg:justify-end max-lg:border-t max-lg:border-line max-lg:bg-bg max-lg:px-3 max-lg:py-2"
          >
            {splitSummary && (
              <p
                data-testid="alerts-split-note"
                className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-text-2 max-lg:basis-full"
              >
                <span>{splitSummary.line}</span>
                <InfoTip label="Why this rule is copied">{splitSummary.detail}</InfoTip>
              </p>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="max-lg:h-11 max-lg:min-w-24"
              disabled={!dirty || busy === 'save'}
              onClick={() => void handleDiscard()}
            >
              Discard
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="max-lg:h-11 max-lg:min-w-24"
              disabled={!dirty || !!validationProblem}
              busy={busy === 'save'}
              onClick={() => void handleSave()}
            >
              Save
            </Button>
          </div>
        </div>
      </header>

      {queue?.paused && (
        <p
          role="status"
          className="rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] font-medium text-warn"
        >
          Alerts are paused. Live alerts queue until you resume them.
        </p>
      )}

      {restoreNotice}

      {tipsRes.error != null && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger"
        >
          Tips could not load, so it is not listed.
          <Button size="sm" onClick={tipsRes.reload}>
            Try again
          </Button>
        </p>
      )}

      {designStale && (
        <div
          role="alert"
          data-testid="design-stale"
          className="flex flex-wrap items-center gap-2 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] font-medium text-text"
        >
          <span className="min-w-0">Not saved: changed in another screen.</span>
          <InfoTip label="About this message">
            This design was saved somewhere else after you opened it. Saving now would undo that
            change,{' '}
            {Object.entries(dirtySlots).some(
              ([slot, entry]) => syncedRuleRevs.current.get(slot) === entry.rev,
            )
              ? 'so this attempt wrote nothing (changes from an earlier Save stay in your alert rules).'
              : 'so nothing was saved.'}{' '}
            Your edits stay here. Reload to get the latest, then press Save again.
          </InfoTip>
          <Button
            size="sm"
            className="ml-auto"
            busy={busy === 'reload-designs'}
            onClick={reloadDesigns}
          >
            Reload
          </Button>
        </div>
      )}

      {(saveError || validationProblem) && (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger"
        >
          {saveError ?? validationProblem}
        </p>
      )}

      {hasResubOverride && (
        <p
          role="status"
          data-testid="alerts-resub-note"
          className="rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[13px] font-medium text-text"
        >
          Your active design has a separate Resub look for 2+ months. Saving Sub &amp; Resub applies
          this look to both new subs and resubs.
        </p>
      )}

      {/* Three-column S4 workspace: Rail | Centre stage | Right card */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)_368px]">
        {/* Left rail: Connected platforms + Events */}
        <aside
          aria-label="Platforms and alert events"
          className="flex min-w-0 flex-col gap-3 rounded-panel border border-line bg-surface-1 p-3 shadow-1"
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold tracking-wide text-text-3 uppercase">
                Platforms
              </span>
              {platforms.includes('youtube') && (
                <InfoTip label="Why YouTube has no new-subscriber alert">
                  {YOUTUBE_SUBSCRIBER_INFO}
                </InfoTip>
              )}
            </div>
            <div
              role="tablist"
              aria-label="Alert platforms"
              onKeyDown={moveBetweenTabs}
              className="flex flex-wrap gap-1.5"
            >
              {platforms.map((p) => {
                const isSelected = p === activePlatform
                return (
                  <button
                    key={p}
                    type="button"
                    id={platformTabId(p)}
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={platformPanelId}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => {
                      setSelectedPlatform(p)
                      savePlatform(safeStorage(), p)
                      setSelectedVarId('')
                    }}
                    className={cx(
                      'fc-press inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      isSelected
                        ? 'fc-picked border-transparent text-text'
                        : 'border-line bg-surface-2 text-text-2 hover:border-line-strong hover:text-text',
                    )}
                  >
                    <PlatformIcon platform={p} size={15} />
                    <span>{ALERT_PLATFORM_LABEL[p]}</span>
                    {platformEntries.find((e) => e.platform === p)?.connected === false && (
                      <span className="rounded-full px-1.5 text-[12px] font-medium opacity-80 ring-1 ring-current/30">
                        {p === 'tips' ? 'Not set up' : 'Not connected'}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div
            id={platformPanelId}
            role="tabpanel"
            aria-labelledby={platformTabId(activePlatform)}
            className="flex flex-col gap-1.5 border-t border-line pt-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold tracking-wide text-text-3 uppercase">
                {ALERT_PLATFORM_LABEL[activePlatform]} events
              </span>
              {activePlatform === 'youtube' && (
                <span className="text-[12px] text-text-3">No new-subscriber event</span>
              )}
            </div>
            <ul
              aria-label={`${ALERT_PLATFORM_LABEL[activePlatform]} events`}
              className="flex flex-col gap-1"
            >
              {PLATFORM_EVENTS[activePlatform].map((spec) => {
                const evSelected = spec.key === activeSpec.key
                const evRule = resolvePlatformRule(rules, activePlatform, spec.ruleKind)
                // No rule for this event means no alert: it shows Off, and turning it on makes the rule.
                const evEnabled = evRule?.enabled ?? false
                const evSlot = slotKey(activePlatform, spec.key)
                const evLooks =
                  dirtySlots[evSlot]?.variations ??
                  looksForPlatformEvent(
                    templateDesign,
                    activePlatform,
                    spec.key,
                    evRule,
                    baseLook(),
                    mediaList,
                  )
                const Glyph = EVENT_ICON[spec.key]
                return (
                  <li
                    key={spec.key}
                    data-event-row={spec.key}
                    className={cx(
                      'flex min-w-0 items-center gap-2 rounded-[10px] border px-2 py-1.5 transition-colors max-lg:min-h-11',
                      evSelected
                        ? 'border-accent-line bg-accent-soft'
                        : 'border-transparent hover:border-line hover:bg-surface-2',
                      !evEnabled && 'opacity-65',
                    )}
                  >
                    <button
                      type="button"
                      aria-current={evSelected ? 'true' : undefined}
                      onClick={() => {
                        setSelectedEventKey(spec.key)
                        setSelectedVarId('')
                        setTestAmount(null)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-[8px] text-left text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                    >
                      <Glyph size={16} aria-hidden="true" className="shrink-0 text-text" />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-text">
                        {spec.label}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-text-3 tabular-nums">
                        {evLooks.length} {evLooks.length === 1 ? 'look' : 'looks'}
                      </span>
                    </button>
                    <Switch
                      hideLabel
                      checked={evEnabled}
                      disabled={busy === 'save' || busy === `toggle:${activePlatform}:${spec.key}`}
                      label={`${ALERT_PLATFORM_LABEL[activePlatform]} ${spec.label} alerts`}
                      onChange={(next) => void toggleEvent(spec, next)}
                    />
                  </li>
                )
              })}
            </ul>
          </div>
        </aside>

        {/* Centre stage: live editor preview + look switcher + Test vs Send to stream */}
        <section
          aria-label="Alert preview and actions"
          className="flex min-w-0 flex-col gap-3 rounded-panel border border-line bg-surface-1 p-3 shadow-1 sm:p-4"
        >
          <div className="min-w-0 @container">
            <div className="flex w-full flex-col gap-2 @[580px]:relative @[580px]:block">
              {/* Above the preview when narrow (e.g. 375 px) so buttons never block the canvas. */}
              <div className="flex flex-wrap items-center justify-between gap-2 @[580px]:pointer-events-none @[580px]:absolute @[580px]:inset-x-2.5 @[580px]:top-2.5 @[580px]:z-10">
                <div className="pointer-events-auto flex gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Monitor size={14} />}
                    onClick={() =>
                      setScene((s) => (s === 'game' ? 'light' : s === 'light' ? 'checker' : 'game'))
                    }
                    aria-label={`Backdrop: ${scene}. Change backdrop`}
                  >
                    {scene === 'game' ? 'Game' : scene === 'light' ? 'Bright' : 'Clear'}
                  </Button>
                </div>
                <div className="pointer-events-auto flex gap-1">
                  <IconButton
                    size="sm"
                    variant="secondary"
                    label={previewSound ? 'Mute preview' : 'Play preview sound'}
                    aria-pressed={previewSound}
                    className="relative after:absolute after:-inset-1 after:content-[''] max-lg:size-10"
                    onClick={() => {
                      unlockAudio()
                      unlockImpactAudio()
                      setPreviewSound((v) => !v)
                    }}
                  >
                    {previewSound ? <SpeakerHigh size={15} /> : <SpeakerSlash size={15} />}
                  </IconButton>
                  <IconButton
                    size="sm"
                    variant="secondary"
                    label="Replay"
                    className="relative after:absolute after:-inset-1 after:content-[''] max-lg:size-10"
                    onClick={() => {
                      if (previewRendered?.custom) setCustomReplay((n) => n + 1)
                      else stageRef.current?.play()
                    }}
                  >
                    <ArrowsClockwise size={15} />
                  </IconButton>
                </div>
              </div>

              {selectedRuleVariation?.custom_enabled ? (
                <AlertStage
                  alert={previewRendered}
                  theme="molten"
                  controls={false}
                  sound={previewSound}
                  replay={customReplay}
                  label={`${ALERT_PLATFORM_LABEL[activePlatform]} ${activeSpec.label} custom HTML preview`}
                  {...(customPreviewError
                    ? {
                        emptyMessage: `Preview paused: ${customPreviewError.replace(/^Variation '[^']*': /, '')}`,
                      }
                    : {})}
                />
              ) : (
                <DesignStage
                  alert={previewRendered}
                  scene={scene}
                  sound={previewSound}
                  autoplay
                  handle={stageRef}
                  mediaUrl={mediaUrl}
                  refresh={mediaList.length}
                  label={`${ALERT_PLATFORM_LABEL[activePlatform]} ${activeSpec.label} preview`}
                />
              )}
            </div>
          </div>

          {selectedRuleVariation?.custom_enabled && (
            <p
              data-testid="alerts-custom-html-note"
              className="rounded-control border border-accent-line bg-accent-soft px-3 py-2 text-[13px] font-medium text-text"
            >
              This look uses custom HTML/CSS and renders its own code instead of your alert design.{' '}
              <a
                href={href({ name: 'alerts', rule: activeRule?.id ?? 'legacy' })}
                className="font-semibold underline underline-offset-2"
              >
                Edit HTML in classic editor
              </a>
              .
            </p>
          )}

          {/* Look switcher strip */}
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Looks for this event"
              className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            >
              {currentVariations.map((v) => {
                const isSelected = selectedVariation?.id === v.id
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedVarId(v.id)}
                    className={cx(
                      'fc-press inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      isSelected
                        ? 'fc-picked border-transparent text-text'
                        : 'border-line bg-surface-2 text-text-2 hover:border-line-strong hover:text-text',
                    )}
                  >
                    <span className="truncate">{v.name || 'Default'}</span>
                  </button>
                )
              })}
            </div>
            {currentVariations.length < MAX_VARIATIONS && (
              <Button
                size="sm"
                variant="outline"
                icon={<Plus size={14} />}
                onClick={addVariationLook}
              >
                + Look
              </Button>
            )}
          </div>

          {/* Test vs Send to stream + Clear queue bar */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {(hasAmount(activeSpec.key) ||
                activeSpec.key === 'sub' ||
                activeSpec.key === 'member') && (
                <label className="flex items-center gap-1.5 text-[13px] font-medium text-text-2">
                  <span>
                    {activeSpec.key === 'sub' || activeSpec.key === 'member' ? 'Months' : 'Amount'}
                  </span>
                  <div className="w-24">
                    <Input
                      aria-label={
                        activeSpec.key === 'sub' || activeSpec.key === 'member'
                          ? 'Test months'
                          : 'Test amount'
                      }
                      type="number"
                      min={1}
                      max={
                        activeSpec.key === 'sub' || activeSpec.key === 'member' ? 1200 : undefined
                      }
                      step={1}
                      value={testAmount ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value ? Math.max(1, Number(e.target.value)) : null
                        setTestAmount(
                          raw && (activeSpec.key === 'sub' || activeSpec.key === 'member')
                            ? Math.min(raw, 1200)
                            : raw,
                        )
                      }}
                    />
                  </div>
                </label>
              )}
              <Button
                size="sm"
                variant="secondary"
                icon={<Play size={14} weight="fill" />}
                disabled={!activeConnected}
                aria-describedby={activeConnected ? undefined : notConnectedId}
                onClick={handleTestInEditor}
              >
                Test
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                icon={<PaperPlaneTilt size={14} weight="fill" />}
                busy={busy === 'send-stream'}
                disabled={!activeConnected}
                aria-describedby={activeConnected ? undefined : notConnectedId}
                onClick={handleSendToStream}
              >
                Send to stream
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<Trash size={14} />}
                busy={busy === 'clear-queue'}
                onClick={handleClearQueue}
              >
                {waitingCount > 0 ? `Clear queue (${waitingCount})` : 'Clear queue'}
              </Button>
            </div>
          </div>

          {!activeConnected && (
            <p
              id={notConnectedId}
              data-testid="alerts-not-connected"
              className="text-[13px] font-medium text-text-2"
            >
              {activePlatform === 'tips'
                ? 'Tips is not set up, so Test and Send to stream are off.'
                : `${ALERT_PLATFORM_LABEL[activePlatform]} is not connected, so Test and Send to stream are off.`}{' '}
              <a
                href={href(
                  activePlatform === 'tips'
                    ? { name: 'tips' }
                    : { name: 'settings', section: 'accounts' },
                )}
                className="font-semibold text-text underline underline-offset-2"
              >
                {activePlatform === 'tips' ? 'Set up tips' : 'Connect it'}
              </a>
              . Your rules for it stay and can still be edited.
            </p>
          )}

          <p className="sr-only" aria-live="polite">
            {previewNote}
          </p>
        </section>

        {/* Right card: Look / Message / Sound / When */}
        <section
          aria-label="Alert look editor"
          className="flex min-w-0 flex-col rounded-panel border border-line bg-surface-1 shadow-1 lg:col-span-2 xl:col-span-1"
        >
          <div
            role="tablist"
            aria-label="Edit sections"
            onKeyDown={moveBetweenTabs}
            className="grid grid-cols-4 border-b border-line p-1"
          >
            {RIGHT_TABS.map((t) => {
              const selected = rightTab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  aria-controls={rightTabPanelId}
                  onClick={() => setRightTab(t.id)}
                  className={cx(
                    'fc-press h-9 rounded-[8px] px-2 text-[13px] font-semibold transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    selected ? 'bg-surface-2 text-text shadow-1' : 'text-text-2 hover:text-text',
                  )}
                >
                  {t.label}
                </button>
              )
            })}
          </div>

          <div
            id={rightTabPanelId}
            role="tabpanel"
            aria-label={RIGHT_TABS.find((t) => t.id === rightTab)?.label}
            className="min-w-0 p-4"
          >
            {rightTab === 'look' && <LookSection {...sectionProps} />}
            {rightTab === 'message' && <TextSection {...sectionProps} />}
            {rightTab === 'sound' && <SoundSection {...sectionProps} />}
            {rightTab === 'when' && selectedVariation && (
              <WhenBuilder
                variations={currentVariations}
                selectedId={selectedVariation.id}
                eventKey={activeSpec.key}
                platform={activePlatform}
                onSelect={setSelectedVarId}
                onAddLook={addVariationLook}
                onDelete={deleteVariationLook}
                onUpdate={(updatedVar) =>
                  updateCurrentVariations((vars) =>
                    applyDragOrderPriorities(
                      vars.map((v) => (v.id === updatedVar.id ? updatedVar : v)),
                    ),
                  )
                }
                onReorder={(nextOrdered) => updateCurrentVariations(() => nextOrdered)}
              />
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={leaving.pending !== null}
        onClose={leaving.stay}
        size="sm"
        title="Save your alert changes?"
        description="You have unsaved platform alert changes. Leaving now will discard them."
        footer={
          <>
            <Button variant="ghost" onClick={leaving.stay}>
              Stay
            </Button>
            <Button
              variant="secondary"
              disabled={busy === 'save'}
              onClick={() => {
                if (handleDiscard()) leaving.leave()
                else leaving.stay()
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              disabled={!!validationProblem}
              busy={busy === 'save'}
              onClick={() => void handleSave().then((ok) => ok && leaving.leave())}
            >
              Save and leave
            </Button>
          </>
        }
      />
    </div>
  )
}
