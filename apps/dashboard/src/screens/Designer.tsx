// The designer. An alert design opens in the one alert editor (owner's layout, 6 Dec): events on the
// left, the classic editor centre (big preview, bar, timeline, motion pickers) and a tabbed
// inspector on the right. Theme, scene and widget designs open their own editors.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowsClockwise,
  CaretLeft,
  Check,
  Code,
  Copy,
  Image as ImageIcon,
  PencilSimple,
  Play,
  Plus,
  Shuffle,
  SpeakerHigh,
  Sparkle,
  TextAa,
  Trash,
  ArrowCounterClockwise,
  WarningCircle,
} from '@phosphor-icons/react'
import {
  EVENT_KEYS,
  EVENT_LABEL,
  EVENT_SAMPLE,
  PLATFORM_LABEL,
  baseLook,
  designSample,
  errorSentence,
  hasAmount,
  isDesignChanged,
  looksFor,
  newAlertDesign,
  omitDefaultTextBox,
  pickLook,
  previewAlert,
  stripBrand,
  stripDefaultTextBox,
  validateDesign,
  type AlertDesign,
  type AlertLook,
  type AlertRule,
  type Condition,
  type Design,
  type DesignVariation,
  type Variation,
  type EventKey,
  type GraphicId,
  type Media,
  type Platform,
  type ThemeDesign,
  withSuggestedSounds,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  IconButton,
  PlatformMark,
  Input,
  ResizeHandle,
  Select,
  Skeleton,
  Switch,
  cx,
  toast,
  useResizableWidthPair,
  useToastAvoid,
} from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import {
  DesignStage,
  type Scene,
  type StageHandle,
  type StageTick,
} from '../components/design/DesignStage'
import { readBackdropColour, saveBackdropColour } from '../lib/backdrop-colour'
import { Timeline } from '../components/design/Timeline'
import { EventList } from '../components/design/EventList'
import { useEventSwitches, type EventSwitchesHandle } from '../components/design/event-switches'
import { ruleTargets, switchState } from '../lib/event-switch'
import { customRules, standardRuleFor } from '../lib/custom-rules'
import { CustomCodeSection } from '../components/design/CustomCodeSection'
import { ruleToDesign } from '../lib/rule-design'
import { reorderLooks, reorderLooksAt } from '../lib/look-weight'
import {
  characterDesign,
  defaultLookFor,
  defaultSource,
  lookForCharacter,
  sameLook,
} from '../lib/alert-defaults'
import { newLookId } from '../lib/ids'
import { AlertsEditor } from './AlertsEditor'
import {
  readPreviewMode,
  readPreviewScene,
  savePreviewMode,
  savePreviewScene,
  type PreviewMode,
} from '../lib/preview-prefs'
import { PreviewBar } from '../components/design/PreviewBar'
import { MotionPicks } from '../components/design/MotionPicks'
import { usePreviewSound } from '../lib/preview-sound'
import {
  DeleteRuleDialog,
  NewRuleDialog,
  RenameRuleDialog,
} from '../components/design/CustomRuleDialogs'
import { mergePlatformLooks, platformLookCount } from '../lib/platform-looks'
import { migrateRuleChance } from '../lib/rule-chance'
import {
  connectedAlertPlatforms,
  defaultLookCondition,
  defaultLookPlatform,
  resolvePlatformRule,
  type AlertPlatform,
} from '../components/alerts/platform-events'
import { ChangeDesignDialog, AlertDesignCard } from '../components/design/ChangeDesignDialog'
import { rememberPrevAlert } from '../lib/store-undo'
import { useLive } from '../lib/store'
import { MotionSection, type MotionStage } from '../components/design/motion'
import {
  CssSection,
  LookSection,
  PlaysWhen,
  SoundSection,
  StyleSection,
  TextSection,
  WhenSection,
  conditionText,
  lookTitles,
  nextVariationNumber,
  type SectionProps,
  type SetLook,
} from '../components/design/inspector'
import { BrandChip } from '../components/design/brand-chip'
import { StaleNotice } from '../components/design/StaleNotice'
import { SceneDesigner, WidgetDesigner } from '../components/design/LayoutDesigners'
import { useHistory, useUndoKeys, type History } from '../lib/history'
import { sameJson } from '../lib/json-equal'
import { useAction, useClient, useMediaQuery, useResource, type Resource } from '../lib/hooks'
import { go, href, leaveTo } from '../lib/router'
import { galleryTab } from '../components/design/gallery'
import { useLeaveGuard } from '../lib/unsaved'
import { useWidePage } from '../lib/wide'
import { navWidth } from '../components/alerts/DockHandle'
import {
  EVENT_SOURCES,
  FILTERS,
  FILTER_LABEL,
  alertCount,
  eventsFor,
  isFilter,
  onlyOn,
  priorityFor,
  type PlatformFilter as PlatformChoice,
} from '../lib/event-platforms'
import { previewMediaUrl } from '../lib/media-url'
import { unlockAudio, unlockImpactAudio } from '@ferrocast/overlays'

/** The buttons on the preview sit on a picture that can be any colour: a solid dark pill with
 *  white text and a pale edge (about 18:1), the same in every theme. */
const STAGE_PILL = {
  backgroundColor: '#0b0f14',
  color: '#ffffff',
  borderColor: 'rgb(255 255 255 / 0.35)',
} as const

type StreamPlatform = 'twitch' | 'youtube' | 'kick'

function conditionPlatforms(c: Condition | null): StreamPlatform[] {
  if (!c) return []
  switch (c.type) {
    case 'platform_is':
      return c.platform === 'twitch' || c.platform === 'youtube' || c.platform === 'kick'
        ? [c.platform]
        : []
    case 'all':
    case 'any':
      return c.of.flatMap(conditionPlatforms)
    default:
      return []
  }
}

function conditionAmounts(c: Condition | null, allowFraction: boolean): number[] {
  if (!c) return []
  switch (c.type) {
    case 'amount_at_least':
      return [c.value, Math.ceil(c.value), Math.ceil(c.value) + 1]
    case 'amount_below': {
      const out = [
        Math.max(1, Math.floor(c.value) - 1),
        Math.max(1, Math.floor(c.value / 2)),
        c.value,
        Math.ceil(c.value) + 1,
      ]
      if (allowFraction && c.value > 0 && c.value <= 1) {
        out.unshift(Number((c.value / 2).toFixed(2)))
      }
      return out
    }
    case 'months_at_least':
      return [c.months]
    case 'all':
    case 'any':
      return c.of.flatMap((x) => conditionAmounts(x, allowFraction))
    default:
      return []
  }
}

function displayLookName(d: Design, key: EventKey, variation: DesignVariation): string {
  const vs = looksFor(d, key)
  const idx = vs.findIndex((v) => v.id === variation.id)
  return idx >= 0 ? (lookTitles(vs)[idx] ?? variation.name) : variation.name
}

/**
 * Picks `{ platform, amount }` within the `/api/v1/test` contract so the engine selects
 * `openVariation` when possible, and reports which variation will actually play on stream.
 */
function planStreamTest(
  targetDesign: Design,
  ev: EventKey,
  openVariation: DesignVariation | undefined,
  opts: {
    sendFrom: PlatformChoice
    connected: readonly string[]
    uiAmount: number | null
  },
): {
  platform?: StreamPlatform
  amount?: number
  matched: boolean
  playsName: string | null
  byChance?: boolean
  amountError?: string
} {
  const allowFraction = ev === 'tip' || ev === 'superchat'
  const normalizeAmt = (a: number): number | undefined => {
    if (!Number.isFinite(a) || a <= 0 || a > 1_000_000_000) return undefined
    const v = allowFraction ? a : Math.round(a)
    if (v <= 0) return undefined
    if (ev === 'resub' && v < 2) return undefined
    return v
  }
  let normalizedUiAmount: number | undefined
  if (hasAmount(ev) && opts.uiAmount !== null) {
    if (!Number.isFinite(opts.uiAmount) || opts.uiAmount <= 0) {
      return {
        matched: false,
        playsName: null,
        amountError: 'Enter an amount above 0.',
      }
    }
    if (opts.uiAmount > 1_000_000_000) {
      return {
        matched: false,
        playsName: null,
        amountError: 'Enter 1,000,000,000 or less.',
      }
    }
    normalizedUiAmount = normalizeAmt(opts.uiAmount)
    if (normalizedUiAmount === undefined) {
      return {
        matched: false,
        playsName: null,
        amountError: ev === 'resub' ? 'Enter 2 or more.' : 'Enter a whole number, 1 or more.',
      }
    }
  }
  const s = EVENT_SAMPLE[ev]
  const chosen = onlyOn(openVariation?.condition ?? null)
  const targets = ruleTargets(ev)
  const live = targets.find(
    (t) =>
      (opts.sendFrom === 'all' || t.platform === opts.sendFrom) &&
      opts.connected.includes(t.platform),
  )?.platform
  const defaultFrom: StreamPlatform | undefined =
    chosen === 'twitch' || chosen === 'youtube' || chosen === 'kick'
      ? chosen
      : live && live !== 'tips'
        ? (live as StreamPlatform)
        : s.platform

  const platforms: (StreamPlatform | undefined)[] = []
  const pushPlat = (p: StreamPlatform | undefined) => {
    if (!platforms.includes(p)) platforms.push(p)
  }
  if (chosen === 'twitch' || chosen === 'youtube' || chosen === 'kick') {
    pushPlat(chosen)
  } else if (opts.sendFrom !== 'all' && opts.sendFrom !== 'tips') {
    pushPlat(defaultFrom)
  } else {
    pushPlat(defaultFrom)
    for (const p of conditionPlatforms(openVariation?.condition ?? null)) {
      if (opts.connected.includes(p) && targets.some((t) => t.platform === p)) pushPlat(p)
    }
    for (const t of targets) {
      if (t.platform !== 'tips' && opts.connected.includes(t.platform)) {
        pushPlat(t.platform as StreamPlatform)
      }
    }
  }

  const amounts: (number | undefined)[] = []
  const pushAmt = (a: number | undefined) => {
    if (!amounts.includes(a)) amounts.push(a)
  }

  if (ev === 'follow' || ev === 'redeem') {
    pushAmt(undefined)
  } else if (ev === 'sub') {
    pushAmt(s.months ?? 1)
  } else if (normalizedUiAmount !== undefined) {
    // Preserve an explicitly entered Test amount instead of silently replacing it.
    pushAmt(normalizedUiAmount)
  } else {
    pushAmt(undefined)
    for (const raw of conditionAmounts(openVariation?.condition ?? null, allowFraction)) {
      const n = normalizeAmt(raw)
      if (n !== undefined) pushAmt(n)
    }
    for (const v of looksFor(targetDesign, ev)) {
      if (v.id === openVariation?.id) continue
      for (const raw of conditionAmounts(v.condition, allowFraction)) {
        const n = normalizeAmt(raw)
        if (n !== undefined) pushAmt(n)
      }
    }
  }

  if (openVariation) {
    for (const plat of platforms) {
      for (const amt of amounts) {
        const sampleAmt = amt ?? (s.months !== undefined ? s.months : null)
        const e = designSample(ev, {
          ...(plat ? { platform: plat } : {}),
          ...(sampleAmt !== null ? { amount: sampleAmt } : {}),
        })
        if (!e) continue
        const picked = pickLook(targetDesign, e, () => 0)
        if (picked?.variation.id === openVariation.id) {
          return {
            ...(plat ? { platform: plat } : {}),
            ...(amt !== undefined ? { amount: amt } : {}),
            matched: true,
            playsName: displayLookName(targetDesign, picked.key, picked.variation),
          }
        }
      }
    }
  }

  const fallbackAmt =
    normalizedUiAmount !== undefined
      ? normalizedUiAmount
      : s.months !== undefined
        ? s.months
        : undefined
  const fallbackEvent = designSample(ev, {
    ...(defaultFrom ? { platform: defaultFrom } : {}),
    ...(fallbackAmt !== undefined ? { amount: fallbackAmt } : {}),
  })
  const actual = fallbackEvent ? pickLook(targetDesign, fallbackEvent, () => 0) : null
  const alt = fallbackEvent ? pickLook(targetDesign, fallbackEvent, () => 0.999999) : null
  const byChance = Boolean(actual && alt && actual.variation.id !== alt.variation.id)
  return {
    ...(defaultFrom ? { platform: defaultFrom } : {}),
    ...(fallbackAmt !== undefined ? { amount: fallbackAmt } : {}),
    matched: !openVariation,
    playsName: actual ? displayLookName(targetDesign, actual.key, actual.variation) : null,
    ...(byChance ? { byChance: true } : {}),
  }
}

export function Designer({ id }: { id: string }) {
  const client = useClient()
  const res = useResource((c) => c.design(id), [id])
  // Bumped by Reload so the editor starts again from the latest copy (a plain save keeps it).
  const [epoch, setEpoch] = useState(0)
  const reloadLatest = async () => {
    res.set(await client.design(id))
    setEpoch((n) => n + 1)
  }
  if (res.error) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="aspect-video w-full" />
      </div>
    )
  const d = res.data
  const key = `${d.id}:${epoch}`
  const common = { onSaved: (x: Design) => res.set(x), onReload: reloadLatest }
  // An alert design opens in the one alert editor (events, stage, inspector), as the Alerts page.
  if (d.kind === 'alert') return <AlertsEditor key={key} designId={d.id} initialDesign={d} />
  if (d.kind === 'widget') return <WidgetDesigner key={key} design={d} {...common} />
  return <SceneDesigner key={key} design={d} {...common} />
}

/** Advances revision fields after a save without discarding edits made while saving. */
export function applySavedDraft<T extends Design>(
  h: History<T>,
  currentDraft: T,
  saved: Design,
  sent: Design,
): void {
  if (saved.kind !== sent.kind) return
  if (sameJson(currentDraft, sent)) {
    h.reset(saved as T)
    return
  }
  h.rebase(
    (v) =>
      ({
        ...v,
        created_at: saved.created_at,
        updated_at: saved.updated_at,
        origin: saved.origin,
        schema: saved.schema,
        pro: saved.pro,
      }) as T,
  )
}

/** Saving: your own design is updated; a built-in becomes your own copy (without the mark). */
export function useDesignSave(
  design: Design,
  onSaved: (d: Design, sent: Design) => void,
  onReload: () => Promise<unknown>,
  /** Alerts page: a built-in's copy becomes the design that plays, and the page stays. */
  adopt?: (copy: Design) => Promise<void>,
) {
  const client = useClient()
  const { run, busy } = useAction()
  // Another screen saved this design first: the draft stays and the notice offers Reload.
  const [stale, setStale] = useState(false)
  const latestRef = useRef({ id: design.id, updated_at: design.updated_at })
  latestRef.current = { id: design.id, updated_at: design.updated_at }
  const genRef = useRef(0)
  const prevIdRef = useRef(design.id)
  if (prevIdRef.current !== design.id) {
    prevIdRef.current = design.id
    genRef.current += 1
  }
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  useEffect(() => {
    setStale(false)
  }, [design.id, design.updated_at])
  const save = async (
    draft: Design,
    /** Apply: make the copy live first, and open it after (the editor is replaced when it opens). */
    opts: { holdAdopt?: boolean } = {},
  ): Promise<Design | undefined> => {
    // A built-in's copy drops the Ferrocast mark layers before it's checked and saved;
    // default text_width / text_lines are omitted on save to match engine serialization.
    const candidate = stripDefaultTextBox(
      design.built_in ? { ...stripBrand(draft), built_in: false, branded: false } : draft,
    )
    const problem = validateDesign(candidate)
    if (problem) {
      toast({ tone: 'error', message: 'This design can’t be saved yet.', hint: problem })
      return undefined
    }
    const startedId = design.id
    const startedGen = genRef.current
    const isCurrent = () =>
      mountedRef.current && genRef.current === startedGen && latestRef.current.id === startedId
    if (design.built_in) {
      const mine = await run(
        'save',
        () =>
          client.createDesign({
            ...candidate,
            origin: { type: 'duplicate', from: design.name, source: design.id },
          }),
        {
          once: true,
          success: (d) =>
            isCurrent() ? `Saved as ${d.name}, your own copy without Ferrocast branding.` : null,
        },
      )
      if (!isCurrent()) return undefined
      // The draft is saved as the copy: leave without asking to save it again.
      if (mine && !opts.holdAdopt) {
        if (adopt) await adopt(mine)
        else leaveTo(href({ name: 'designer', id: mine.id }))
      }
      return mine
    }
    let changed = false
    const saved = await run(
      'save',
      async () => {
        try {
          // The copy this editor loaded: a design changed since is refused, nothing written.
          return await client.saveDesign(candidate, design.updated_at)
        } catch (e) {
          if (!isDesignChanged(e)) throw e
          changed = true
          return undefined
        }
      },
      { once: true, success: (d) => (d && isCurrent() ? 'Design saved.' : null) },
    )
    if (!isCurrent()) return undefined
    if (changed) setStale(true)
    if (saved) {
      setStale(false)
      onSaved(saved, draft)
    }
    return saved
  }
  const notice: ReactNode = stale ? <StaleNotice onReload={onReload} /> : null
  return { save, busy, notice }
}

/** The Alerts page: the design that plays the alerts, with each event's on/off switch. */
export interface AlertsMode {
  /** The event to open on (a link to one rule's page). */
  event?: EventKey | undefined
  /** The design that plays the alerts now (null: none picked yet). */
  liveId: string | null
  /** A copy of a built-in was made: open it here (it is not made live; Apply does that). */
  adopt: (copy: Design) => Promise<void>
  /** Makes a saved design the one the alerts use. Throws when it could not be done. */
  apply: (design: Design) => Promise<void>
  /** Change design dialog: makes a picked alert design live and loads it into the editor. */
  switchDesign?: ((design: AlertDesign) => Promise<void>) | undefined
  /** Every alert rule (their old Chance values are moved onto the design's looks on opening). */
  rules: AlertRule[]
  /** A custom rule is open: the editor edits its looks, and Save writes the rule. */
  rule?: { rule: AlertRule; platforms: AlertPlatform[] } | undefined
  /** The page keeps its own copy of the rules: told when they change here. */
  onRules: (rules: AlertRule[]) => void
  /** The open rule was saved: the page's copy of the rule and of what the editor shows. */
  onRuleSaved: (rule: AlertRule, design: AlertDesign) => void
  /** Built-in alert designs from the engine/cloud catalogue, used for Reset and character presets. */
  builtinAlerts?: readonly AlertDesign[] | undefined
  /** Error while loading or retrying the built-in alert catalogue. */
  builtinsError?: unknown
  /** Busy state while loading or retrying the built-in alert catalogue. */
  builtinsLoading?: boolean
  /** Retry loading built-in alert presets without discarding the open draft. */
  onRetryBuiltins?: () => void
  /** Media, for converting the rule's looks. */
  media?: readonly Media[] | undefined
  /** Shared media resource owned by the parent page to avoid duplicate requests. */
  mediaRes?: Resource<Media[]> | undefined
  mediaLoading?: boolean | undefined
  mediaError?: unknown
  onRetryMedia?: (() => void) | undefined
  /** Shared alert-rules switch controller owned by the parent page. */
  switches?: EventSwitchesHandle | undefined
  platform?: PlatformChoice | undefined
  onPlatform?: ((f: PlatformChoice) => void) | undefined
  /** True when the account has no saved overlay with an alerts widget yet. */
  noAlertOverlay?: boolean | undefined
}

const NEW_RULE = '__new_rule'
const PENDING_ALERT_DESIGN = newAlertDesign('') as AlertDesign

export function AlertDesigner({
  design,
  designLoading = false,
  designError = null,
  onRetryDesign,
  revisionEpoch = 0,
  onSaved,
  onReload,
  alerts,
}: {
  design: AlertDesign | null
  designLoading?: boolean | undefined
  designError?: unknown
  onRetryDesign?: (() => void) | undefined
  revisionEpoch?: number | undefined
  onSaved: (d: Design) => void
  onReload: () => Promise<unknown>
  alerts: AlertsMode
}) {
  const client = useClient()
  const [fetchedBuiltins, setFetchedBuiltins] = useState<AlertDesign[]>([])
  const [fetchedError, setFetchedError] = useState<unknown>(null)
  const [fetchedLoading, setFetchedLoading] = useState(false)
  const [catalogueNonce, setCatalogueNonce] = useState(0)
  useEffect(() => {
    if (alerts.builtinAlerts !== undefined || alerts.onRetryBuiltins) return
    let alive = true
    if (typeof client?.designs !== 'function') return
    setFetchedLoading(true)
    setFetchedError(null)
    void client
      .designs('alert')
      .then((list) => {
        if (!alive) return
        setFetchedBuiltins(
          Array.isArray(list)
            ? list.filter((d): d is AlertDesign => d.kind === 'alert' && d.built_in)
            : [],
        )
        setFetchedError(null)
      })
      .catch((err: unknown) => {
        if (alive) setFetchedError(err ?? new Error('Failed to load alert presets'))
      })
      .finally(() => {
        if (alive) setFetchedLoading(false)
      })
    return () => {
      alive = false
    }
  }, [alerts.builtinAlerts, alerts.onRetryBuiltins, catalogueNonce, client])
  const builtinAlerts = useMemo(
    () => alerts.builtinAlerts ?? fetchedBuiltins,
    [alerts.builtinAlerts, fetchedBuiltins],
  )
  const builtinsError = alerts.onRetryBuiltins ? alerts.builtinsError : fetchedError
  const builtinsLoading = alerts.onRetryBuiltins ? Boolean(alerts.builtinsLoading) : fetchedLoading
  const retryBuiltins = alerts.onRetryBuiltins ?? (() => setCatalogueNonce((n) => n + 1))
  // The editor uses the whole window, not the page's usual 1400px column.
  useWidePage()
  const { run, busy } = useAction()
  const rulesSource = alerts.switches?.rules ?? alerts.rules
  const resetKey = design ? `${design.id}:${revisionEpoch}` : 'pending'
  // Chance used to sit on a rule's looks: the design's looks take it over when the page opens,
  // as an edit to save (so it is plain that something moved; it is the page's starting point, so
  // Undo does not go back past it: Discard does).
  const opened = useMemo(
    () =>
      design ? migrateRuleChance(design, rulesSource) : { design: PENDING_ALERT_DESIGN, moved: 0 },
    // Only re-migrate when the loaded design ID or explicit reload epoch changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [design?.id, revisionEpoch],
  )
  // The notice is for the edit the page made on opening: it goes once that is saved or discarded
  // (not on every later edit of the same page).
  const [movedState, setMovedState] = useState<{ key: string; count: number }>({
    key: resetKey,
    count: opened.moved,
  })
  if (movedState.key !== resetKey) {
    setMovedState({ key: resetKey, count: opened.moved })
  }
  const movedCount = movedState.count
  const h = useHistory<AlertDesign>(opened.design, resetKey)
  useUndoKeys(h, design !== null)
  const draft = h.value
  const draftRef = useRef(draft)
  draftRef.current = draft
  // Which platform's alerts the event list shows (kept for next time). A link that names an event
  // the kept platform has none of (#/alerts/follow under YouTube) shows it under All platforms
  // instead, and without a link the first event of that platform opens.
  const [ownPlatform, setOwnPlatform] = useState<PlatformChoice>(() => {
    let kept: PlatformChoice = 'all'
    try {
      const v = localStorage.getItem('fc.designer.platform')
      if (isFilter(v)) kept = v
    } catch {
      // ignore
    }
    return alerts.event && !eventsFor(kept).includes(alerts.event) ? 'all' : kept
  })
  const platform = alerts.platform ?? ownPlatform
  const [ev, setEv] = useState<EventKey>(alerts.event ?? eventsFor(platform)[0] ?? 'follow')
  const [vi, setVi] = useState(0)
  const [switchEpoch, setSwitchEpoch] = useState(0)
  const adoptingIdRef = useRef<string | null>(null)
  const [prevResetKey, setPrevResetKey] = useState(resetKey)
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey)
    if (adoptingIdRef.current && adoptingIdRef.current === design?.id) {
      adoptingIdRef.current = null
    } else {
      adoptingIdRef.current = null
      setVi(0)
    }
  }
  const designIdentityRef = useRef(design?.id ?? null)
  designIdentityRef.current = design?.id ?? null
  const designGenRef = useRef(0)
  const prevGenResetKeyRef = useRef(resetKey)
  if (prevGenResetKeyRef.current !== resetKey) {
    prevGenResetKeyRef.current = resetKey
    designGenRef.current += 1
  }
  const [uploadCount, setUploadCount] = useState(0)
  const onUploadBusyChange = useCallback(
    (isBusy: boolean) => setUploadCount((c) => Math.max(0, c + (isBusy ? 1 : -1))),
    [],
  )
  const uploadBusy = uploadCount > 0
  const setPlatform = (f: PlatformChoice) => {
    if (alerts.onPlatform) {
      alerts.onPlatform(f)
    } else {
      setOwnPlatform(f)
      try {
        localStorage.setItem('fc.designer.platform', f)
      } catch {
        // ignore
      }
    }
    const shown = eventsFor(f)
    if (!rm && shown.length > 0 && !shown.includes(ev)) {
      setEv(shown[0]!)
      setVi(0)
    }
  }
  const [amount, setAmount] = useState<number | null>(null)
  const [longName, setLongName] = useState(false)
  const [scene, setSceneState] = useState<Scene>(readPreviewScene)
  const setScene = (v: Scene) => {
    setSceneState(v)
    savePreviewScene(v)
  }
  const [mode, setModeState] = useState<PreviewMode>(readPreviewMode)
  const setMode = (m: PreviewMode) => {
    setModeState(m)
    savePreviewMode(m)
  }
  // Choosing Play once plays the alert, once the stage has taken the new mode (calling play in
  // the click would run against the old, held stage and be cut short by the mode change).
  const lastMode = useRef(mode)
  const [colour, setColourState] = useState(() => readBackdropColour('#ffffff'))
  const setColour = (hex: string) => {
    setColourState(hex)
    saveBackdropColour(hex)
  }
  // A screenshot of the streamer's own scene to preview over (an object URL, never uploaded).
  const [shot, setShot] = useState<string | null>(null)
  const [shotName, setShotName] = useState<string | null>(null)
  const updateShot = (url: string | null) => {
    setShot(url)
    if (!url) setShotName(null)
  }
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot)), [shot])
  // On unless the streamer muted it last time (shared with the classic editor).
  const [sound, setSound] = usePreviewSound()
  // How the preview is framed: Zoomed (default), Fit, or Real size (the 1080p scene as the stream draws it).
  const [framing, setFramingState] = useState<'zoom' | 'fit' | 'scene'>(() => {
    try {
      // Default: zoomed, the alert box about 55% of the stage. Real size is the stream's own scale.
      const v = localStorage.getItem('fc.previewFraming')
      return v === 'fit' || v === 'scene' ? v : 'zoom'
    } catch {
      return 'zoom'
    }
  })
  const setFraming = (f: 'zoom' | 'fit' | 'scene') => {
    setFramingState(f)
    try {
      localStorage.setItem('fc.previewFraming', f)
    } catch {
      // ignore
    }
  }
  const [tick, setTick] = useState<StageTick | null>(null)
  const ownMedia = useResource((c) => c.media(), [], {
    enabled: !alerts.mediaRes && alerts.media === undefined,
  })
  const mediaRes = alerts.mediaRes ?? ownMedia
  const mediaList = useMemo(
    () => [...(mediaRes.data ?? alerts.media ?? [])],
    [mediaRes.data, alerts.media],
  )
  const stage = useRef<StageHandle>(null)
  useEffect(() => {
    if (lastMode.current === mode) return
    lastMode.current = mode
    if (mode === 'once') stage.current?.play()
  }, [mode])
  const ownSwitches = useEventSwitches(platform, !alerts.switches, alerts.onRules)
  const switches = alerts.switches ?? ownSwitches
  const rm = alerts.rule ?? null
  const adoptSavedCopy = async (copy: Design) => {
    adoptingIdRef.current = copy.id
    await alerts.adopt(copy)
  }
  const {
    save: saveDesign,
    busy: designSaving,
    notice,
  } = useDesignSave(
    design ?? PENDING_ALERT_DESIGN,
    (d, sent) => {
      onSaved(d)
      applySavedDraft(h, draftRef.current, d, sent)
    },
    onReload,
    adoptSavedCopy,
  )
  const dirty = design !== null && !sameJson(draft, design)
  useEffect(() => {
    if (!dirty) setMovedState((s) => (s.count === 0 ? s : { ...s, count: 0 }))
  }, [dirty])
  // Custom code written and not saved yet (by rule and look): it lives here so that another tab
  // or event does not throw it away, and leaving the page asks first.
  const [codeDrafts, setCodeDrafts] = useState<ReadonlyMap<string, Variation>>(new Map())
  useEffect(() => {
    setCodeDrafts(new Map())
  }, [resetKey])
  const setCodeDraft = (key: string, v: Variation | null) =>
    setCodeDrafts((prev) => {
      if (!v && !prev.has(key)) return prev
      const next = new Map(prev)
      if (v) next.set(key, v)
      else next.delete(key)
      return next
    })
  const leaving = useLeaveGuard(dirty || codeDrafts.size > 0)
  // A custom rule is saved through the rules API (its looks are the rule's variations).
  const saveRule = async (d: AlertDesign): Promise<Design | undefined> => {
    if (!rm) return undefined
    const saved = await switches.saveCustomLooks(rm.rule.id, d, ev)
    if (!saved) return undefined
    // The editor's own media list: a picture uploaded here is not in the page's older one.
    const shown = ruleToDesign(saved, ev, mediaList)
    alerts.onRuleSaved(saved, shown)
    applySavedDraft(h, draftRef.current, shown, d)
    return shown
  }
  const save = rm ? saveRule : saveDesign
  const saving = rm ? (switches.busyAction === 'save' ? 'save' : null) : designSaving
  // The newest copy of the open rule (renamed or re-scoped from another tab or device).
  const liveRule = rm ? (switches.rules.find((r) => r.id === rm.rule.id) ?? rm.rule) : null
  // A custom rule: the platforms it plays for (none listed on it = every one its kind has).
  const listening: AlertPlatform[] = rm
    ? liveRule!.platforms.length > 0
      ? rm.platforms.filter((p) => liveRule!.platforms.includes(p))
      : rm.platforms
    : []
  const [newRule, setNewRule] = useState<number | null>(null)
  const busy_custom = switches.busyAction?.startsWith('custom:')
    ? switches.busyAction.slice(7)
    : null
  const [renaming, setRenaming] = useState<AlertRule | null>(null)
  const [deleting, setDeleting] = useState<AlertRule | null>(null)
  // The Alerts page only: per-event switches (the alert rules), what is connected, the queue.
  const liveConnectors = useLive((s) => s.connectors)
  const queue = useLive((s) => s.queue)
  const setQueue = useLive((s) => s.setQueue)
  const tips = useResource((c) => c.tips().catch(() => null), [])
  const status = useResource(
    (c) => (liveConnectors ? Promise.resolve(null) : c.status().catch(() => null)),
    [liveConnectors === null],
  )
  const connected = connectedAlertPlatforms(
    liveConnectors ?? status.data?.connectors ?? null,
    tips.data,
  )

  const variations = useMemo(() => looksFor(draft, ev), [draft, ev])
  const index = Math.min(vi, Math.max(0, variations.length - 1))
  const variation = variations[index]
  const look = useMemo(() => variation?.look ?? baseLook(), [variation])
  const lastGraphicByLook = useRef(new Map<string, GraphicId>())
  const lookGraphicKey = `${design?.id ?? ''}:${ev}:${variation?.id ?? index}`
  if (look.media.kind === 'graphic' && look.media.graphic) {
    lastGraphicByLook.current.set(lookGraphicKey, look.media.graphic)
  }
  const sourceGraphic =
    !design || rm
      ? null
      : (defaultSource(design, look, builtinAlerts)?.content.events[ev]?.variations[0]?.look.media
          .graphic ?? null)
  const lastGraphic = lastGraphicByLook.current.get(lookGraphicKey) ?? sourceGraphic
  // Preview as: the platforms this event comes from (a custom rule: the ones it can play for).
  const sourcePlatforms: AlertPlatform[] = rm
    ? rm.platforms
    : [...new Set(ruleTargets(ev).map((t) => t.platform))]
  const listPlatform: AlertPlatform | null =
    platform === 'twitch' || platform === 'youtube' || platform === 'kick' || platform === 'tips'
      ? platform
      : null
  const asPlatform: AlertPlatform | undefined =
    listPlatform && sourcePlatforms.includes(listPlatform) ? listPlatform : undefined
  // Looks an older editor saved per platform would be picked by the platform: leave them as before.
  const olderLooks = !rm && platformLookCount(draft) > 0
  const alert = useMemo(
    () =>
      previewAlert(draft, ev, {
        amount,
        longName,
        variationId: variation?.id ?? null,
        id: `designer-${ev}`,
        ...(asPlatform && !olderLooks ? { platform: asPlatform } : {}),
      }),
    [draft, ev, amount, longName, variation?.id, asPlatform, olderLooks],
  )
  const sampleFrom: Platform | null =
    designSample(ev, asPlatform ? { platform: asPlatform } : {})?.platform ?? null
  const asOff =
    sampleFrom && sourcePlatforms.length > 1
      ? rm
        ? !listening.includes(sampleFrom as AlertPlatform)
        : switches.loaded &&
          (sampleFrom === 'twitch' ||
            sampleFrom === 'youtube' ||
            sampleFrom === 'kick' ||
            sampleFrom === 'tips') &&
          switchState(switches.rules, ev, sampleFrom).state === 'off'
      : false
  // Through the client: the engine's own url needs the session (1.0.0 showed the event art
  // instead of an uploaded picture because the request was refused).
  const mediaUrl = (mid: string) => previewMediaUrl(client, mediaRes.data, mid)

  /** Edits the variation on screen (for an event without its own look yet, it gets one). */
  const editVariations = (
    fn: (vs: DesignVariation[]) => DesignVariation[],
    opts?: { merge?: boolean },
  ) =>
    h.set((d) => {
      const own =
        d.content.events[ev]?.variations ??
        structuredClone(looksFor(d, ev)).map((v, i) => ({ ...v, id: `${ev}-${i}` }))
      return {
        ...d,
        content: { ...d.content, events: { ...d.content.events, [ev]: { variations: fn(own) } } },
      }
    }, opts)
  const setLook: SetLook = (patch, opts) =>
    editVariations(
      (vs) =>
        vs.map((v, i) =>
          i === index ? { ...v, look: omitDefaultTextBox({ ...v.look, ...patch }) } : v,
        ),
      opts,
    )
  const addVariation = () => {
    editVariations((vs) => {
      const base = vs[0] ?? {
        id: `${ev}-0`,
        name: 'Default',
        condition: null,
        priority: 0,
        look: baseLook(),
      }
      // Under a platform in the list, a new look is for that platform (it plays there, and the
      // others keep the look they had); otherwise it plays when its own condition matches.
      const only =
        (platform === 'twitch' || platform === 'youtube' || platform === 'kick') &&
        EVENT_SOURCES[ev].includes(platform)
          ? platform
          : null
      // A follow carries nothing to compare, so its new look is for a platform that has none yet;
      // every other event starts with a rule it can carry (a tip over 500, a sub at tier 2).
      const target =
        only ??
        (defaultLookCondition(ev) === null
          ? defaultLookPlatform(
              ev,
              vs.map((v) => onlyOn(v.condition)),
            )
          : null)
      const condition: Condition = target
        ? { type: 'platform_is', platform: target }
        : (defaultLookCondition(ev) ?? { type: 'has_message' })
      return [
        ...vs,
        {
          id: newLookId(ev),
          name: target
            ? `${FILTER_LABEL[target]} ${EVENT_LABEL[ev].toLowerCase()}`
            : `Variation ${nextVariationNumber(vs)}`,
          condition,
          priority: priorityFor(condition, vs.length * 5),
          look: structuredClone(base.look),
        },
      ]
    })
    setVi(variations.length)
  }
  // "Add look" in the list on the left: the right panel moves to the When tab, where the new look is
  // open and its first control has the keyboard, so nobody has to hunt for where its rule is set.
  const [whenAsked, setWhenAsked] = useState(0)
  const focusNewLook = useRef(false)
  const addLookFromList = () => {
    focusNewLook.current = true
    window.setTimeout(() => (focusNewLook.current = false), 2000)
    setWhenAsked((n) => n + 1)
    addVariation()
  }
  const removeVariation = (i: number) => {
    editVariations((vs) => vs.filter((_, k) => k !== i))
    setVi(0)
  }
  const onUploaded = (m: Media) => mediaRes.set((prev) => [...(prev ?? []), m])
  // Keep characterAlert stable across timeline ticks so CharacterGrid's 200ms debounce settles.
  const characterAlert = useCallback<NonNullable<SectionProps['characterAlert']>>(
    (g) => {
      const shown =
        g === look.media.graphic
          ? look
          : (lookForCharacter(g, look, ev, builtinAlerts) ?? {
              ...look,
              media: { ...look.media, kind: 'graphic', graphic: g },
            })
      return previewAlert(
        {
          ...draft,
          content: {
            ...draft.content,
            events: {
              ...draft.content.events,
              [ev]: {
                variations: variations.map((v, i) => (i === index ? { ...v, look: shown } : v)),
              },
            },
          },
        },
        ev,
        { variationId: variation?.id ?? null, id: `character-${g}` },
      )
    },
    [draft, ev, variations, index, look, variation?.id, builtinAlerts],
  )
  const props: SectionProps = {
    look,
    set: setLook,
    onSuggestSounds: () => {
      h.set((d) => withSuggestedSounds(d))
      toast({
        tone: 'ok',
        message: 'Each event has its suggested sound now.',
        hint: 'Undo puts them back. Save to keep them.',
      })
    },
    advanced: true,
    ev,
    media: mediaList,
    onUploaded,
    mediaKey: `${design?.id ?? ''}:${switchEpoch}:${ev}:${variation?.id ?? index}`,
    onUploadBusyChange,
    ruleMode: rm !== null,
    builtinsLoading,
    lastGraphic,
    // Each tile draws the alert as picking it would leave it: that character's own settings, not
    // this look's colours and size carried over. The picked one shows the look as it is now.
    characterAlert,
    // One undo step: the look takes the character's own settings (what I wrote stays). Picking the
    // character already shown does nothing (it would throw away my edits for no change).
    onCharacter: (g) => {
      if (!design || builtinsLoading || g === look.media.graphic) return
      const next = lookForCharacter(g, look, ev, builtinAlerts)
      if (!next) return setLook({ media: { ...look.media, kind: 'graphic', graphic: g } })
      const prev = defaultSource(design, look, builtinAlerts)
      const was = prev && defaultLookFor(prev, ev, look)
      const edited =
        !was || !sameLook({ ...look, title: was.title, body: was.body, tts: was.tts }, was)
      editVariations((vs) => vs.map((v, i) => (i === index ? { ...v, look: next } : v)))
      if (edited)
        toast({
          tone: 'ok',
          message: `${characterDesign(g, builtinAlerts)?.name ?? g} has its own settings, so they are loaded.`,
          hint: 'Undo puts your changes back.',
        })
    },
  }

  const sendTest = async () => {
    if (!design) return
    if (!rm && streamTestPlan?.amountError) return
    // A built-in tests as it is; your own design tests with what's on screen (saved first).
    let target: Design | undefined = design
    if (!design.built_in && dirty && !rm) {
      if (saving === 'save') return
      target = await save(draft)
    }
    if (!target) return
    const s = EVENT_SAMPLE[ev]
    if (rm) {
      // A custom rule is tested through the rule itself (it is not a design).
      const kind = rm.rule.kinds[0] ?? s.kind
      // The platform picked in the list, when the rule plays there and it is connected.
      const live =
        asPlatform && listening.includes(asPlatform) && connected.includes(asPlatform)
          ? asPlatform
          : listening.find((p) => connected.includes(p))
      await run(
        'test',
        () => client.test(kind, live && live !== 'tips' ? live : (s.platform ?? undefined)),
        {
          once: true,
          success: dirty
            ? 'Alert sent with the saved rule. Save to test your changes.'
            : 'Alert sent to stream.',
        },
      )
      void client.queue().then(setQueue, () => undefined)
      return
    }
    const plan = planStreamTest(target, ev, variation, {
      sendFrom,
      connected,
      uiAmount: amount,
    })
    if (plan.amountError) return
    const openName = chipTitles[index] ?? variation?.name ?? 'this look'
    const success =
      design.built_in && dirty
        ? !plan.matched && plan.playsName
          ? `Test alert sent with “${plan.playsName}” (the built-in look). Save your copy to test your changes.`
          : 'Test alert sent with the built-in look. Save your copy to test your changes.'
        : !plan.matched && plan.playsName
          ? `Sent to stream — ${plan.byChance ? 'may play' : 'plays'} “${plan.playsName}” instead of “${openName}”.`
          : 'Alert sent to stream.'
    await run(
      'test',
      () =>
        client.testAlert({
          kind: s.kind,
          ...(plan.platform ? { platform: plan.platform } : {}),
          design_id: target.id,
          ...(plan.amount !== undefined ? { amount: plan.amount } : {}),
        }),
      { once: true, success },
    )
    void client.queue().then(setQueue, () => undefined)
  }
  const clearQueue = () =>
    void run(
      'clear-queue',
      async () => {
        const next = await client.queueClear()
        setQueue(next)
        return next
      },
      { success: 'Alert queue cleared.' },
    )
  const waiting = queue?.waiting.length ?? 0
  // Where Send goes: the platform picked in the list.
  const sendFrom: PlatformChoice = platform
  // Test and Send to stream need a platform that can send this alert.
  const lookOnly = rm ? null : onlyOn(variations[index]?.condition ?? null)
  const canSend = rm
    ? listening.some((p) => connected.includes(p))
    : // A look for one platform is sent as that platform, so that platform has to be connected.
      (lookOnly ? (connected as readonly string[]).includes(lookOnly) : true) &&
      ruleTargets(ev).some(
        (t) => (sendFrom === 'all' || t.platform === sendFrom) && connected.includes(t.platform),
      )
  const chipTitles = lookTitles(variations)
  const streamTestPlan = useMemo(() => {
    if (!design || rm || !variation) return null
    const target = design.built_in ? design : draft
    return planStreamTest(target, ev, variation, {
      sendFrom: platform,
      connected,
      uiAmount: amount,
    })
  }, [design, rm, variation, draft, ev, platform, connected, amount])
  const streamTestMismatch =
    !rm &&
    !(design?.built_in && dirty) &&
    streamTestPlan &&
    !streamTestPlan.matched &&
    streamTestPlan.playsName &&
    variation
      ? {
          playsName: streamTestPlan.playsName,
          openName: chipTitles[index] ?? variation.name,
          byChance: Boolean(streamTestPlan.byChance),
        }
      : null
  // Apply: save what is on screen (a built-in becomes my copy first), then make it the design the
  // alerts use. A custom rule has no design to switch to: saving it is applying it.
  const apply = async () => {
    if (!design) return
    if (rm) {
      await save(draft)
      return
    }
    const startedId = designIdentityRef.current
    const startedGen = designGenRef.current
    let target: Design | undefined = design
    const copying = design.built_in
    if (dirty || copying) {
      if (saving === 'save') return
      // A built-in's copy opens after it is live: opening it replaces this editor, and the one
      // that takes over would not know an Apply is in flight (its button would be clickable).
      target = await saveDesign(draft, { holdAdopt: true })
    }
    if (!target || designGenRef.current !== startedGen || designIdentityRef.current !== startedId) {
      return
    }
    const chosen = target
    try {
      await run('apply', () => alerts.apply(chosen), {
        once: true,
        success: `${chosen.name} now plays your alerts.`,
      })
    } finally {
      // The copy exists whether or not it went live: open it, so a second Apply is not another copy.
      if (
        copying &&
        designGenRef.current === startedGen &&
        designIdentityRef.current === startedId
      ) {
        await adoptSavedCopy(chosen)
      }
    }
  }
  // The design's name (a copy can be renamed here) and what Reset puts back. Which design this is
  // is the gallery's to change, not this editor's.
  const resetSource = !design || rm ? null : defaultSource(design, look, builtinAlerts)
  const resetLook = resetSource ? defaultLookFor(resetSource, ev, look) : null
  const atDefault = !resetLook || sameLook(look, resetLook)
  // One undo step: the look on screen takes the source's settings (words included), Undo puts it back.
  const resetToDefault = () => {
    if (!resetLook || !resetSource) return
    editVariations((vs) =>
      vs.map((v, i) =>
        i === index ? { ...v, look: omitDefaultTextBox({ ...resetLook, brand: v.look.brand }) } : v,
      ),
    )
    toast({
      tone: 'ok',
      message: `Back to the settings of ${resetSource.name}.`,
      hint: 'Undo puts your changes back.',
    })
  }
  const changeDesignBtnRef = useRef<HTMLButtonElement>(null)
  const [changeDesignOpen, setChangeDesignOpen] = useState(false)
  const [themesCache, setThemesCache] = useState<ThemeDesign[]>([])
  const [switchingDesignId, setSwitchingDesignId] = useState<string | null>(null)
  const switchingRef = useRef(false)
  const [pendingSwitchDesign, setPendingSwitchDesign] = useState<AlertDesign | null>(null)
  useEffect(() => {
    if (leaving.pending !== null && pendingSwitchDesign !== null) {
      setPendingSwitchDesign(null)
    }
  }, [leaving.pending, pendingSwitchDesign])
  const isSwitchPrompt = pendingSwitchDesign !== null && leaving.pending === null
  const activeThemeLookupId =
    design && design.kind === 'alert' && !design.built_in ? design.id : null
  useEffect(() => {
    if (!activeThemeLookupId) return
    if (typeof client?.designs !== 'function') return
    let alive = true
    void client
      .designs('theme')
      .then((list) => {
        if (!alive) return
        setThemesCache(list.filter((d): d is ThemeDesign => d.kind === 'theme'))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [activeThemeLookupId, client])
  const runUseSwitch = async (
    next: AlertDesign,
    opts: { fallbackCopy?: Design | null; discard?: boolean } = {},
  ): Promise<boolean> => {
    if (switchingRef.current) return false
    switchingRef.current = true
    const startedDesignId = designIdentityRef.current
    const startedGen = designGenRef.current
    setSwitchingDesignId(next.id)
    let switched = false
    try {
      const ok = await run(
        'use',
        async () => {
          if (alerts.switchDesign) {
            await alerts.switchDesign(next)
          } else {
            await rememberPrevAlert(client, next)
            await client.useDesign(next.id)
            await alerts.adopt(next)
          }
          return next
        },
        {
          once: true,
          success: (d) =>
            `${d.name} now plays your alerts.${d.built_in ? ' It is a built-in, so it keeps the small Ferrocast mark.' : ''}`,
        },
      )
      if (ok) {
        switched = true
        setChangeDesignOpen(false)
        setPendingSwitchDesign(null)
        setVi(0)
        setSwitchEpoch((n) => n + 1)
        if (opts.discard && next.id === startedDesignId && designGenRef.current === startedGen) {
          h.reset(next)
          setCodeDrafts(new Map())
        }
      }
      return switched
    } finally {
      switchingRef.current = false
      setSwitchingDesignId(null)
      if (!switched && opts.fallbackCopy) {
        await alerts.adopt(opts.fallbackCopy)
      }
    }
  }
  const handlePickDesign = (next: AlertDesign) => {
    if (switchingRef.current || saving === 'save' || busy === 'apply' || uploadBusy) return
    if (
      leaving.ask(() => {
        void runUseSwitch(next, { discard: true })
      })
    ) {
      setPendingSwitchDesign(next)
      setChangeDesignOpen(false)
      return
    }
    void runUseSwitch(next)
  }
  const changeDesignBusy =
    saving === 'save' || busy === 'apply' || switchingDesignId !== null || uploadBusy
  const designLine =
    design && !rm ? (
      <AlertDesignCard
        design={draft}
        draftName={draft.name}
        ev={ev}
        themes={themesCache}
        mediaUrl={mediaUrl}
        triggerRef={changeDesignBtnRef}
        changeDisabled={changeDesignBusy}
        onRename={(name) => h.set((d) => ({ ...d, name }), { merge: true })}
        onOpenChangeDesign={() => {
          if (!changeDesignBusy) setChangeDesignOpen(true)
        }}
      />
    ) : null
  const eventState = switches.loaded && !rm ? switches.stateOf(ev).state : null
  const ruleLive = rm && switches.loaded ? (liveRule?.enabled ?? null) : null
  const liveHere = !rm && design !== null && alerts.liveId === design.id
  // A custom rule is live as soon as it is saved: Apply is Save there.
  const applied = design === null ? false : rm ? !dirty : liveHere && !dirty
  const applyDisabled = design === null || applied
  const catalogueNotice = builtinsError ? (
    <div
      role="alert"
      data-testid="alert-presets-retry"
      className="flex flex-wrap items-center gap-2 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-text"
    >
      <WarningCircle size={18} aria-hidden="true" className="shrink-0 text-warn" />
      <span className="min-w-0">Couldn’t load built-in alert presets.</span>
      <Button size="sm" className="ml-auto" busy={builtinsLoading} onClick={retryBuiltins}>
        Retry presets
      </Button>
    </div>
  ) : null
  const mediaNotice = alerts.mediaError ? (
    <div
      role="alert"
      data-testid="alerts-media-retry"
      className="flex flex-wrap items-center gap-2 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-text"
    >
      <WarningCircle size={18} aria-hidden="true" className="shrink-0 text-warn" />
      <span className="min-w-0">Couldn’t load your media library.</span>
      {alerts.onRetryMedia && (
        <Button
          size="sm"
          className="ml-auto"
          busy={Boolean(alerts.mediaLoading)}
          onClick={alerts.onRetryMedia}
        >
          Retry media
        </Button>
      )}
    </div>
  ) : null
  const notices = [notice, catalogueNotice, mediaNotice].filter(Boolean)
  const headerNotice =
    notices.length > 1 ? <div className="flex flex-col gap-2">{notices}</div> : (notices[0] ?? null)
  const header = (
    <AlertsHeader
      history={h}
      crumb={`${FILTER_LABEL[platform]} · ${EVENT_LABEL[ev]}`}
      rule={rm?.rule.name ?? null}
      state={rm ? (ruleLive === null ? null : ruleLive ? 'on' : 'off') : eventState}
      dirty={dirty}
      saving={saving === 'save'}
      applying={busy === 'apply'}
      live={liveHere}
      applied={applied}
      applyDisabled={applyDisabled}
      saveDisabled={design === null ? true : rm ? !dirty : !dirty && !design.built_in}
      reset={
        !rm && resetSource
          ? { sourceName: resetSource.name, atDefault, onReset: resetToDefault }
          : null
      }
      onSave={() => void save(draft)}
      onApply={() => void apply()}
      onDiscard={() => design && h.reset(design)}
      notice={headerNotice}
    />
  )
  // Narrow windows have no event list, so the switch of the event on screen
  // sits above it (the wide stage view has one beside every event).
  const wide = useMediaQuery('(min-width: 1280px)')
  const evSwitch = switches.loaded && !rm ? switches.stateOf(ev) : null
  const ruleSwitchRow =
    rm && switches.loaded && !wide ? (
      <EventSwitchRow disabled={busy_custom === rm.rule.id}>
        <Switch
          checked={switches.rules.find((r) => r.id === rm.rule.id)?.enabled ?? rm.rule.enabled}
          disabled={busy_custom === rm.rule.id}
          label={`${liveRule?.name ?? rm.rule.name} alerts`}
          onChange={(next) =>
            void switches.patchCustom(
              rm.rule.id,
              { enabled: next },
              `${liveRule?.name ?? rm.rule.name} ${next ? 'on' : 'off'}.`,
            )
          }
        />
      </EventSwitchRow>
    ) : null
  // A custom rule open: its Rename and Delete (the rules themselves, and New rule, are in the
  // Event list above).
  const ruleBar =
    switches.loaded && !wide && liveRule ? (
      <div
        role="group"
        aria-label="Custom rule"
        data-testid="custom-rule-bar"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="min-w-0 truncate text-[14.5px] font-semibold text-text-2">
          {liveRule.name}
        </span>
        <IconButton
          size="sm"
          variant="ghost"
          label={`Rename ${liveRule.name}`}
          onClick={() => setRenaming(liveRule)}
        >
          <PencilSimple size={15} />
        </IconButton>
        <IconButton
          size="sm"
          variant="danger-ghost"
          label={`Delete ${liveRule.name}`}
          onClick={() => setDeleting(liveRule)}
        >
          <Trash size={15} />
        </IconButton>
      </div>
    ) : null
  const switchRow =
    evSwitch && evSwitch.state !== 'none' && !wide ? (
      <EventSwitchRow disabled={switches.busy === ev}>
        <Switch
          checked={evSwitch.state === 'mixed' ? 'mixed' : evSwitch.state === 'on'}
          disabled={switches.busy === ev}
          label={`${EVENT_LABEL[ev]} alerts`}
          describedBy={evSwitch.hint || evSwitch.note ? 'sw-row-note' : undefined}
          onChange={(next) => switches.toggle(ev, next)}
        />
        {(evSwitch.hint || evSwitch.note) && (
          <span id="sw-row-note" className="text-[13px] text-text-3">
            {evSwitch.hint ?? evSwitch.note}
          </span>
        )}
      </EventSwitchRow>
    ) : null
  const interrupt = switches.loaded
    ? liveRule
      ? {
          state: liveRule.interrupt ? ('on' as const) : ('off' as const),
          onChange: (v: boolean) =>
            void switches.patchCustom(
              liveRule.id,
              { interrupt: v },
              `Interrupt turned ${v ? 'on' : 'off'}.`,
            ),
          busy: busy_custom === liveRule.id,
        }
      : {
          state: switches.interruptOf(ev),
          onChange: (v: boolean) => void switches.setInterrupt(ev, v),
          busy: switches.busyAction === `interrupt:${ev}`,
        }
    : undefined
  const scope =
    rm && liveRule && switches.loaded
      ? {
          shown: rm.platforms,
          on: rm.platforms.filter(
            (p) => liveRule.platforms.length === 0 || liveRule.platforms.includes(p),
          ),
          busy: busy_custom === liveRule.id,
          toggle: (p: Platform) => {
            const all = liveRule.platforms.length === 0 ? [...rm.platforms] : liveRule.platforms
            const next = all.includes(p) ? all.filter((x) => x !== p) : [...all, p]
            if (next.length === 0) return
            void switches.patchCustom(liveRule.id, {
              platforms: next.length === rm.platforms.length ? [] : next,
            })
          },
        }
      : undefined
  // Custom code: on the rule that answers this event (under a platform, that platform's rule).
  const codeTarget = rm
    ? null
    : (() => {
        const shown = ruleTargets(ev).filter((t) => platform === 'all' || t.platform === platform)
        // Under All platforms, the first platform that has a rule (Twitch may have none while Kick
        // has one); with none, the first, which says to turn the event's switch on.
        return (
          shown.find((t) => resolvePlatformRule(switches.rules, t.platform, t.spec.ruleKind)) ??
          shown[0] ??
          ruleTargets(ev)[0] ??
          null
        )
      })()
  const whenPlatform: AlertPlatform = rm
    ? (rm.platforms[0] ?? 'twitch')
    : (codeTarget?.platform ?? ruleTargets(ev)[0]?.platform ?? 'twitch')
  const codeRule =
    liveRule ??
    (codeTarget
      ? (resolvePlatformRule(switches.rules, codeTarget.platform, codeTarget.spec.ruleKind) ?? null)
      : null)
  const customCode = switches.loaded ? (
    <CustomCodeSection
      rule={codeRule}
      platform={rm ? (rm.platforms[0] ?? 'twitch') : (codeTarget?.platform ?? 'twitch')}
      busy={switches.busyAction?.startsWith('code:') ?? false}
      drafts={codeDrafts}
      onDraft={setCodeDraft}
      designCss={<CssSection {...props} />}
      onSave={(ruleId, lookId, patch) =>
        // Under "All platforms" the shared rule is what is edited; under one platform, that
        // platform gets its own copy first.
        switches.saveRuleLook(
          ruleId,
          lookId,
          patch,
          platform === 'all' ? undefined : (codeTarget ?? undefined),
        )
      }
    />
  ) : null
  const legacyLooks = olderLooks ? platformLookCount(draft) : 0
  // Custom code on a rule replaces the design on stream: say so, since the stage shows the design.
  const codeReplaces = switches.loaded && codeRule?.variations.some((x) => x.custom_enabled)
  const banners = (
    <>
      {codeReplaces && (
        <p
          role="status"
          data-testid="custom-code-replaces"
          className="m-0 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-warn"
        >
          Custom code is on for this event, so on stream it plays instead of this design. Turn it
          off in the Advanced tab to use the design.
        </p>
      )}
      {queue?.paused && (
        <p
          role="status"
          className="m-0 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-warn"
        >
          Alerts are paused. Live alerts queue until you resume them.
        </p>
      )}
      {alerts.noAlertOverlay && (
        <p
          role="status"
          data-testid="no-alert-overlay"
          className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control border border-line bg-surface-2 px-3 py-2 text-[14.5px] text-text-2"
        >
          <span className="min-w-0 flex-1">
            No overlay shows alerts yet. Add an Alerts overlay to Studio or OBS to see and hear them
            on stream.
          </span>
          <a
            href={href({ name: 'overlays' })}
            className="shrink-0 font-semibold text-accent-text underline-offset-2 hover:underline"
          >
            Open Overlays
          </a>
        </p>
      )}
      {switches.loaded && switches.rules.length === 0 && (
        <p
          role="status"
          data-testid="no-rules"
          className="m-0 flex flex-wrap items-center gap-3 rounded-control border border-line bg-surface-2 px-3 py-2 text-[14.5px] text-text-2"
        >
          <span className="min-w-0 flex-1">
            There are no alert rules, so no alert plays. Restore the starter rules here, or import
            alerts from StreamElements or Streamlabs in Settings.
          </span>
          <Button
            size="sm"
            variant="primary"
            busy={switches.busyAction === 'restore'}
            onClick={() => void switches.restoreDefaults()}
          >
            Restore default rules
          </Button>
        </p>
      )}
      {switches.restoreLeft > 0 && (
        <p
          role="status"
          className="m-0 flex flex-wrap items-center gap-3 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-warn"
        >
          {switches.restoreLeft} starter {switches.restoreLeft === 1 ? 'rule' : 'rules'}{' '}
          couldn&apos;t be restored.
          <Button
            size="sm"
            busy={switches.busyAction === 'restore'}
            onClick={() => void switches.restoreDefaults()}
          >
            Restore the rest
          </Button>
        </p>
      )}
      {switches.error != null && (
        <p
          role="alert"
          className="m-0 flex flex-wrap items-center gap-3 rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-[14.5px] font-medium text-danger"
        >
          The on and off switches could not load.
          <Button size="sm" onClick={switches.reload}>
            Try again
          </Button>
        </p>
      )}
    </>
  )
  const movedChance =
    movedCount > 0 && dirty ? (
      <p
        role="status"
        data-testid="moved-chance"
        className="m-0 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] text-text"
      >
        {movedCount === 1 ? 'A Chance value' : `${movedCount} Chance values`} from your alert rules
        moved onto the looks, where they play. Save to keep {movedCount === 1 ? 'it' : 'them'}.
      </p>
    ) : null
  const legacyNote =
    legacyLooks > 0 ? (
      <p
        role="status"
        data-testid="legacy-platform-looks"
        className="m-0 flex flex-wrap items-center gap-3 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] text-text"
      >
        <span className="min-w-0 flex-1">
          {legacyLooks} {legacyLooks === 1 ? 'look was' : 'looks were'} saved per platform by the
          older Alerts editor. They still play, and they hide changes you make in this list.
        </span>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const { design, merged } = mergePlatformLooks(draft)
            h.set(() => design)
            const stayed = platformLookCount(draft) - merged
            toast({
              tone: stayed > 0 ? 'info' : 'ok',
              message:
                stayed > 0
                  ? `Moved ${merged} into the list. ${stayed} stay where they are: those events are full (10 looks).`
                  : 'Moved into the list as looks for their platform.',
              hint: 'Undo puts them back. Save to keep them.',
            })
          }}
        >
          Move into the list
        </Button>
      </p>
    ) : null
  const notConnectedReason =
    sendFrom === 'tips'
      ? 'Tips is not set up, so Test and Send to stream are off. Your alerts for it stay and can still be edited.'
      : sendFrom === 'all'
        ? 'No platform that sends this alert is connected, so Test and Send to stream are off. Your alerts for it stay and can still be edited.'
        : `${FILTER_LABEL[sendFrom]} is not connected, so Test and Send to stream are off. Your alerts for it stay and can still be edited.`
  const amountError = !rm ? (streamTestPlan?.amountError ?? null) : null
  const testWarnings =
    amountError || (asOff && sampleFrom) || (streamTestMismatch && canSend) ? (
      <div className="mt-2 flex flex-col gap-1">
        {amountError && (
          <p
            id="test-amount-error"
            role="alert"
            className="m-0 text-[14px] font-medium text-danger"
          >
            {amountError}
          </p>
        )}
        {asOff && sampleFrom && (
          <p role="status" className="m-0 text-[14px] font-medium text-warn">
            {rm
              ? `This rule does not listen on ${PLATFORM_LABEL[sampleFrom]}, so it will not play there.`
              : `${EVENT_LABEL[ev]} is off on ${PLATFORM_LABEL[sampleFrom]}, so it will not play there.`}
          </p>
        )}
        {streamTestMismatch && canSend && (
          <p
            role="status"
            data-testid="stream-test-mismatch"
            className="m-0 text-[14px] font-medium text-text-2"
          >
            Send to stream {streamTestMismatch.byChance ? 'may' : 'will'} play &ldquo;
            {streamTestMismatch.playsName}&rdquo; instead of &ldquo;
            {streamTestMismatch.openName}&rdquo; &mdash; stream tests can only set platform and
            amount.
          </p>
        )}
      </div>
    ) : null
  // Live: the alert stays on screen and follows every edit. The badge says so, over the picture;
  // Replay plays it in again whichever mode it is in.
  const stageTools = (
    <div className="absolute top-3 right-3 flex items-center gap-1.5">
      {framing !== 'scene' && (
        <span
          data-testid="zoom-label"
          title="Magnified to edit. Real size shows it as on stream."
          style={STAGE_PILL}
          className="inline-flex h-7 items-center rounded-full border px-3 text-[13px] font-semibold"
        >
          Zoomed
        </span>
      )}
      {mode === 'live' && (
        <span
          data-testid="live-badge"
          style={STAGE_PILL}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] font-bold"
        >
          <span aria-hidden="true" className="size-2 rounded-full bg-[#2ecc71]" />
          Live preview
        </span>
      )}
      <IconButton
        size="sm"
        variant="secondary"
        style={STAGE_PILL}
        className="hover:brightness-125"
        label="Replay"
        onClick={() => stage.current?.play()}
      >
        <ArrowsClockwise size={15} />
      </IconButton>
    </div>
  )
  const previewBar = (
    <PreviewBar
      scene={scene}
      colour={colour}
      onScene={setScene}
      onColour={setColour}
      framing={framing}
      onFraming={setFraming}
      sound={sound}
      onSound={() => {
        unlockAudio()
        unlockImpactAudio()
        setSound((v) => !v)
      }}
      mode={mode}
      onMode={(m) => {
        // The click is the gesture that lets the sound play.
        unlockAudio()
        unlockImpactAudio()
        setMode(m)
      }}
      onPlay={() => {
        unlockAudio()
        unlockImpactAudio()
        stage.current?.play()
      }}
      test={{
        hasAmount: hasAmount(ev),
        amount,
        onAmount: setAmount,
        amountError,
        longName,
        onLongName: () => setLongName((v) => !v),
        waiting,
        clearingQueue: busy === 'clear-queue',
        onClearQueue: clearQueue,
        sampleCaption:
          sampleFrom && sourcePlatforms.length > 1
            ? `Simulated ${PLATFORM_LABEL[sampleFrom]} sample`
            : null,
        canSend,
        sending: busy === 'test',
        sendDisabled: !design || saving === 'save',
        onSend: () => void sendTest(),
        connectLabel: sendFrom === 'tips' ? 'Set up tips' : 'Connect to send',
        connectHref: href(
          sendFrom === 'tips' ? { name: 'tips' } : { name: 'settings', section: 'accounts' },
        ),
        notConnectedReason,
        warnings: testWarnings,
      }}
    />
  )
  /** Opens an event: in place, or its own page again when a custom rule is open. */
  const openEvent = (k: EventKey) => {
    if (rm) {
      const id = standardRuleFor(switches.rules, k)
      go(id ? { name: 'alerts', rule: id } : { name: 'alerts' })
    } else {
      setEv(k)
      setVi(0)
    }
  }
  const eventSelect = (
    <div className="flex min-w-0 flex-1 flex-wrap gap-2">
      <div className="min-w-0 flex-[1.5_1_9rem]">
        <Select
          aria-label="Show alerts for"
          value={platform}
          onChange={(e) => setPlatform(e.target.value as PlatformChoice)}
          className="h-9"
        >
          {FILTERS.map((f) => (
            <option key={f} value={f}>
              {FILTER_LABEL[f]} ({alertCount(f)})
            </option>
          ))}
        </Select>
      </div>
      <div className="min-w-0 flex-1 basis-28">
        <Select
          aria-label="Event"
          value={rm ? `custom:${rm.rule.id}` : ev}
          onChange={(e) => {
            const v = e.target.value
            if (v === NEW_RULE) setNewRule((n) => (n ?? 0) + 1)
            else if (v.startsWith('custom:'))
              go({ name: 'alerts', rule: v.slice('custom:'.length) })
            else openEvent(v as EventKey)
          }}
          className="h-9"
        >
          {(eventsFor(platform).length > 0 ? eventsFor(platform) : EVENT_KEYS).map((k) => (
            <option key={k} value={k}>
              {EVENT_LABEL[k]}
              {design && !draft.content.events[k] ? ' (uses its plainer look)' : ''}
            </option>
          ))}
          {switches.loaded && (
            <optgroup label="Custom rules">
              {customRules(switches.rules).map((r) => (
                <option key={r.id} value={`custom:${r.id}`}>
                  {r.name}
                </option>
              ))}
              <option value={NEW_RULE}>+ New rule</option>
            </optgroup>
          )}
        </Select>
      </div>
    </div>
  )
  const eventList = (
    <EventList
      design={design ? draft : null}
      designLoading={designLoading}
      event={rm ? null : ev}
      ruleEvent={rm ? ev : undefined}
      look={index}
      onEvent={openEvent}
      onLook={setVi}
      onAddLook={addLookFromList}
      onMoveLook={(from, to) => {
        const fi = variations.findIndex((x) => x.id === from)
        const ti = variations.findIndex((x) => x.id === to)
        if (fi < 0 || ti < 0) return
        // By position: the editor's own copy of the looks can carry other ids than the shown ones.
        editVariations((vs) => reorderLooksAt(vs, fi, ti))
        // The look that was selected stays selected where it landed.
        const keep = variations[index]?.id
        const at = reorderLooks(variations, from, to).findIndex((x) => x.id === keep)
        if (at >= 0) setVi(at)
      }}
      platform={platform}
      onPlatform={setPlatform}
      switches={
        switches.loaded
          ? { stateOf: switches.stateOf, toggle: switches.toggle, busy: switches.busy }
          : undefined
      }
      custom={
        switches.loaded
          ? {
              rules: customRules(switches.rules),
              selectedId: rm?.rule.id ?? null,
              onSelect: (id) => go({ name: 'alerts', rule: id }),
              onNew: () => setNewRule((n) => (n ?? 0) + 1),
              onRename: setRenaming,
              onDelete: setDeleting,
              onToggle: (r, next) =>
                void switches.patchCustom(
                  r.id,
                  { enabled: next },
                  `${r.name} ${next ? 'on' : 'off'}.`,
                ),
              busy: busy_custom,
            }
          : undefined
      }
    />
  )
  const variationTabs =
    design === null ? (
      designLoading ? (
        <span
          role="status"
          aria-label="Loading looks"
          className="inline-flex h-8 w-20 animate-pulse rounded-full bg-surface-3"
        />
      ) : null
    ) : (
      <div
        role="group"
        aria-label="Variations"
        className="fc-focus-inset flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        {variations.map((v, i) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={i === index}
            title={conditionText(v.condition)}
            onClick={() => setVi(i)}
            className={cx(
              'fc-press inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[14px] font-medium',
              i === index
                ? 'fc-picked border-transparent'
                : 'border-line text-text-2 hover:border-line-strong',
            )}
          >
            {onlyOn(v.condition) && (
              <PlatformMark platform={onlyOn(v.condition)!} size={14} className="mr-1.5" />
            )}
            {chipTitles[i] ?? v.name}
          </button>
        ))}
        {variations.length < 10 && (
          <IconButton size="sm" variant="ghost" label="Add a variation" onClick={addLookFromList}>
            <Plus size={14} />
          </IconButton>
        )}
      </div>
    )
  const preview =
    design === null ? (
      designError ? (
        <div
          data-testid="alerts-preview-error"
          className="flex h-full min-h-[160px] items-center justify-center p-2"
        >
          <LoadError error={designError} onRetry={onRetryDesign ?? (() => void onReload())} />
        </div>
      ) : (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading alert preview"
          data-testid="alerts-preview-loading"
          className="flex h-full min-h-[160px] flex-col items-center justify-center gap-3 rounded-[10px] border border-line bg-surface-2 p-6 text-center"
        >
          <Skeleton className="h-24 w-48 max-w-full rounded-[12px]" />
          <p className="m-0 text-[13.5px] font-medium text-text-2">Loading preview…</p>
        </div>
      )
    ) : (
      <DesignStage
        alert={alert}
        scene={scene}
        colour={colour}
        shot={shot}
        sound={sound}
        // A new event or look plays in; an edit to the one on screen updates it in place (Replay
        // plays it again), so a change never flashes the alert away.
        autoplay
        // Live: the alert plays in and then stays, following every edit. Play once: it plays its
        // whole run, exit included, and rests at its finished frame (`still`), so the editor is never
        // empty.
        hold={mode === 'live'}
        identity={`${design.id}:${ev}:${index}`}
        still
        handle={stage}
        onTick={setTick}
        mediaUrl={mediaUrl}
        refresh={mediaList.length}
        label={`${EVENT_LABEL[ev]} alert preview`}
        real
        framing={framing}
        fill
        className="h-full !rounded-[10px] border-0 !bg-transparent"
      >
        {stageTools}
      </DesignStage>
    )
  const timelinePlaceholder =
    design !== null ? undefined : designError ? null : (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading timeline"
        data-testid="alerts-timeline-loading"
        className="shrink-0 rounded-panel border border-line bg-surface-1 px-4 pt-2.5 pb-3"
      >
        <div className="@container">
          <div className="flex min-h-[239px] flex-col justify-between gap-3 @[520px]:min-h-[189px]">
            <Skeleton className="h-5 w-44 rounded-[6px]" />
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-full rounded-[6px]" />
              <Skeleton className="h-[22px] w-full rounded-[6px]" />
              <Skeleton className="h-[22px] w-full rounded-[6px]" />
              <Skeleton className="h-[22px] w-full rounded-[6px]" />
            </div>
            <div className="grid grid-cols-2 gap-2.5 @[520px]:grid-cols-4">
              <Skeleton className="h-10 w-full rounded-control" />
              <Skeleton className="h-10 w-full rounded-control" />
              <Skeleton className="h-10 w-full rounded-control" />
              <Skeleton className="h-10 w-full rounded-control" />
            </div>
          </div>
        </div>
      </div>
    )
  const inspectorPlaceholder =
    design !== null ? undefined : designError ? (
      <div
        role="alert"
        data-testid="alerts-inspector-error"
        className="flex flex-col gap-3 p-4 text-[14px] text-text-2"
      >
        <p className="m-0 font-medium text-danger">Couldn’t load the alert design settings.</p>
        {onRetryDesign && (
          <div>
            <Button size="sm" onClick={onRetryDesign}>
              Try again
            </Button>
          </div>
        )}
      </div>
    ) : (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading alert settings"
        data-testid="alerts-inspector-loading"
        className="flex flex-col gap-4 p-4"
      >
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-10 w-full rounded-[10px]" />
        <Skeleton className="h-24 w-full rounded-[10px]" />
        <p className="m-0 text-[13.5px] font-medium text-text-2">Loading settings…</p>
      </div>
    )

  const motionStage: MotionStage = {
    scene,
    onScene: setScene,
    framing,
    colour,
    onColour: setColour,
    onShot: updateShot,
    shotName,
    onShotName: setShotName,
    others: EVENT_KEYS.filter((k) => k !== ev && draft.content.events[k]).flatMap((k) => {
      const v = draft.content.events[k]?.variations[0]
      return v ? [{ key: k, look: v.look }] : []
    }),
    tick,
    soundUrl: (id) => mediaUrl(id),
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      {banners}
      {movedChance}
      {legacyNote}
      {ruleBar}
      {switchRow}
      {ruleSwitchRow}
      <StageView
        eventSelect={eventSelect}
        eventList={eventList}
        variationTabs={variationTabs}
        previewBar={previewBar}
        preview={preview}
        props={props}
        look={look}
        setLook={setLook}
        tick={tick}
        motion={motionStage}
        onReplay={() => stage.current?.play()}
        customCode={customCode}
        when={
          <WhenSection
            interrupt={interrupt}
            scope={scope}
            platform={whenPlatform}
            event={ev}
            variations={variations}
            selected={index}
            onSelect={setVi}
            onAdd={addVariation}
            takeFocus={() => {
              const ask = focusNewLook.current
              focusNewLook.current = false
              return ask
            }}
            onRemove={removeVariation}
            onChange={(i, v) => editVariations((vs) => vs.map((x, k) => (k === i ? v : x)))}
          />
        }
        whenAsked={whenAsked}
        playsWhen={(change) =>
          !rm && variations.length > 1 && variations[index] ? (
            <PlaysWhen
              look={variations[index]}
              event={ev}
              platform={whenPlatform}
              onChange={change}
            />
          ) : null
        }
        brand={designLine}
        timeline={timelinePlaceholder}
        inspectorPlaceholder={inspectorPlaceholder}
      />
      {
        <>
          <NewRuleDialog
            key={newRule ?? 0}
            open={newRule !== null}
            busy={switches.busyAction === 'custom:new'}
            onClose={() => setNewRule(null)}
            onCreate={(kind, name) =>
              void switches.createCustom(kind, name).then((made) => {
                if (!made) return
                setNewRule(null)
                go({ name: 'alerts', rule: made.id })
              })
            }
          />
          <RenameRuleDialog
            key={renaming?.id ?? 'none'}
            rule={renaming}
            busy={renaming !== null && busy_custom === renaming.id}
            onClose={() => setRenaming(null)}
            onRename={(r, name) =>
              void switches.patchCustom(r.id, { name }, `Renamed to ${name}.`).then((saved) => {
                if (!saved) return
                setRenaming(null)
              })
            }
          />
          <DeleteRuleDialog
            rule={deleting}
            busy={deleting !== null && busy_custom === deleting.id}
            onClose={() => setDeleting(null)}
            onDelete={(r) =>
              void switches.removeCustom(r.id).then((done) => {
                // A refused delete leaves the dialog open (the toast says why) so it can be retried.
                if (!done) return
                setDeleting(null)
                if (rm?.rule.id === r.id) leaveTo(href({ name: 'alerts' }))
              })
            }
          />
        </>
      }
      {design && !rm && (
        <ChangeDesignDialog
          open={changeDesignOpen}
          onClose={() => {
            if (switchingRef.current || switchingDesignId !== null) return
            setChangeDesignOpen(false)
          }}
          currentDesignId={design.id}
          liveId={alerts.liveId}
          ev={ev}
          mediaUrl={mediaUrl}
          busySwitchId={switchingDesignId}
          themes={themesCache}
          onThemesLoaded={setThemesCache}
          returnFocusTo={changeDesignBtnRef}
          skipReturnFocus={isSwitchPrompt}
          onUseDesign={handlePickDesign}
        />
      )}
      {(() => {
        const promptBusy = saving === 'save' || switchingDesignId !== null
        const cancelPrompt = () => {
          if (promptBusy) return
          const reopenPicker = isSwitchPrompt
          leaving.stay()
          if (reopenPicker) {
            setPendingSwitchDesign(null)
            setChangeDesignOpen(true)
          }
        }
        return (
          <Dialog
            open={leaving.promptOpen}
            onClose={cancelPrompt}
            size="sm"
            title={
              codeDrafts.size > 0
                ? 'Leave without saving your custom code?'
                : rm
                  ? 'Save your changes first?'
                  : 'Save your design first?'
            }
            description={
              codeDrafts.size > 0
                ? 'Custom code is saved with its own Save custom code button (Advanced tab). Stay to save it, or Discard to drop it.'
                : rm
                  ? 'You changed this rule. Alerts keep using the saved version until you save.'
                  : design?.built_in
                    ? 'Your changes to this built-in only stay if you save them as your own copy.'
                    : 'You changed this design. Overlays keep the saved version until you save.'
            }
            footer={
              <>
                <Button variant="ghost" disabled={promptBusy} onClick={cancelPrompt}>
                  Stay
                </Button>
                <Button
                  variant="secondary"
                  disabled={promptBusy}
                  onClick={() => {
                    if (promptBusy) return
                    if (isSwitchPrompt) {
                      setPendingSwitchDesign(null)
                      leaving.leave()
                      return
                    }
                    if (design) h.reset(design)
                    setCodeDrafts(new Map())
                    leaving.leave()
                  }}
                >
                  Discard
                </Button>
                {codeDrafts.size === 0 && (
                  <Button
                    variant="primary"
                    busy={promptBusy}
                    onClick={() => {
                      if (promptBusy) return
                      const target = isSwitchPrompt ? pendingSwitchDesign : null
                      const wasBuiltIn = Boolean(design?.built_in)
                      if (!target) {
                        void save(draft).then((d) => {
                          if (d) leaving.leave()
                        })
                        return
                      }
                      void saveDesign(draft, { holdAdopt: true }).then((d) => {
                        if (!d) return
                        if (leaving.pending !== null) {
                          setPendingSwitchDesign(null)
                          void (wasBuiltIn ? alerts.adopt(d) : Promise.resolve()).then(() =>
                            leaving.leave(),
                          )
                          return
                        }
                        leaving.stay()
                        setPendingSwitchDesign(null)
                        const switchTarget = target.id === d.id && d.kind === 'alert' ? d : target
                        void runUseSwitch(switchTarget, {
                          fallbackCopy: wasBuiltIn ? d : null,
                        })
                      })
                    }}
                  >
                    {design?.built_in
                      ? 'Save my copy'
                      : isSwitchPrompt
                        ? 'Save and switch'
                        : 'Save and leave'}
                  </Button>
                )}
              </>
            }
          />
        )
      })()}
    </div>
  )
}

export function DesignerHeader({
  design,
  name,
  onName,
  history,
  dirty,
  saving,
  onSave,
  onUse,
  using,
  onDuplicate,
  notice,
}: {
  design: Design
  name: string
  onName: (n: string) => void
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }
  dirty: boolean
  saving: boolean
  onSave: () => void
  onUse?: () => void
  using?: boolean
  onDuplicate: () => void
  /** Shown under the header (a refused save says why and offers Reload). */
  notice?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <a
            href={href({
              name: 'designs',
              tab: design.built_in ? galleryTab(design) : 'mine',
            })}
            className="fc-press inline-flex size-10 items-center justify-center rounded-control text-icon hover:bg-surface-2 hover:text-text"
            aria-label="Back to designs"
          >
            <CaretLeft size={18} />
          </a>
          {design.built_in ? (
            <h1 className="min-w-0 truncate font-display text-2xl font-extrabold tracking-tight">
              {name}
            </h1>
          ) : (
            // Reads as the page title; a pencil on hover says it can be renamed, and editing shows
            // a soft fill and an underline instead of a boxed field.
            <label className="group inline-flex min-w-0 items-center gap-1.5 rounded-control px-1.5 py-0.5 hover:bg-surface-2 focus-within:bg-surface-2 focus-within:shadow-[inset_0_-2px_0_var(--color-accent)]">
              <input
                aria-label="Design name"
                value={name}
                maxLength={60}
                size={Math.min(28, Math.max(6, name.length + 1))}
                spellCheck={false}
                onChange={(e) => onName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                className="min-w-0 bg-transparent font-display text-2xl font-bold tracking-tight text-text outline-none"
              />
              <PencilSimple
                size={16}
                aria-hidden="true"
                className="shrink-0 text-icon opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-0"
              />
            </label>
          )}
          {design.built_in ? <BrandChip label="Built-in" /> : <Badge tone="accent">Mine</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton size="sm" label="Undo" disabled={!history.canUndo} onClick={history.undo}>
            <ArrowArcLeft size={16} />
          </IconButton>
          <IconButton size="sm" label="Redo" disabled={!history.canRedo} onClick={history.redo}>
            <ArrowArcRight size={16} />
          </IconButton>
          {onUse && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Play size={14} />}
              busy={using ?? false}
              onClick={onUse}
            >
              Use
            </Button>
          )}
          {design.built_in ? (
            <Button
              size="sm"
              variant={dirty ? 'primary' : 'secondary'}
              icon={<Copy size={14} />}
              busy={saving}
              onClick={dirty ? onSave : onDuplicate}
            >
              {dirty ? 'Save my copy' : 'Duplicate & customise'}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              icon={<Check size={14} />}
              busy={saving}
              disabled={!dirty}
              onClick={onSave}
            >
              {dirty ? 'Save' : 'Saved'}
            </Button>
          )}
        </div>
      </div>
      {notice}
    </div>
  )
}

/** Full-width clickable switch row used on phones and narrow windows. */
function EventSwitchRow({ disabled, children }: { disabled?: boolean; children: ReactNode }) {
  return (
    <div
      data-testid="event-switch-row"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, label, a')) return
        e.currentTarget.querySelector<HTMLButtonElement>('[role="switch"]')?.click()
      }}
      className={cx(
        'flex min-h-11 w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line bg-surface-1 px-3 py-2 max-md:[&>div:first-child]:w-full',
        !disabled && 'cursor-pointer [&>div:first-child_label]:cursor-pointer',
      )}
    >
      {children}
    </div>
  )
}

/**
 * The Alerts page's header, in the top row like the Studio's (owner mock-up, 6 Dec): where I am
 * (platform and event, or the custom rule), whether that event is on, and the action row.
 * Reset puts the look on screen back to its default; Save keeps my copy and changes nothing that
 * plays; Apply saves, then makes this the design the alerts use; Discard drops unsaved edits.
 */
function AlertsHeader({
  history,
  crumb,
  rule,
  state,
  dirty,
  saving,
  applying,
  live,
  applied,
  applyDisabled,
  saveDisabled,
  reset,
  onSave,
  onApply,
  onDiscard,
  notice,
}: {
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }
  /** "Twitch · Follow". */
  crumb: string
  /** A custom rule is open: its name shows where the crumb would. */
  rule: string | null
  /** Whether the event is on: shown as the pill after the crumb (none: no pill). */
  state: 'on' | 'off' | 'mixed' | 'none' | null
  dirty: boolean
  saving: boolean
  applying: boolean
  /** This design is the one the alerts use. */
  live: boolean
  /** Live and nothing unsaved: Apply has nothing to do. */
  applied: boolean
  applyDisabled?: boolean | undefined
  saveDisabled: boolean
  reset?: {
    sourceName: string
    atDefault: boolean
    onReset: () => void
  } | null
  onSave: () => void
  onApply: () => void
  onDiscard: () => void
  notice?: ReactNode
}) {
  const isPhone = useMediaQuery('(max-width: 767px)')
  const pill =
    state === 'on'
      ? { text: 'On', cls: 'bg-ok-soft text-ok' }
      : state === 'off'
        ? { text: 'Off', cls: 'bg-surface-3 text-text-2' }
        : state === 'mixed'
          ? { text: 'Some on', cls: 'bg-warn-soft text-warn' }
          : null

  if (isPhone) {
    const showApply = !applied && !dirty && saveDisabled && !applyDisabled
    const metaText = rule !== null ? `${rule} · Custom rule` : crumb
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex min-h-8 items-center gap-2.5">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">Alerts</h1>
            {pill && (
              <span
                data-testid="event-state"
                className={cx(
                  'inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-bold',
                  pill.cls,
                )}
              >
                {pill.text}
              </span>
            )}
          </div>
          <p className="m-0 flex min-h-5 items-center text-[13.5px] leading-5 text-text-3">
            <span className="min-w-0 truncate">
              {live && (
                <span role="status" data-testid="live-note">
                  Live ·{' '}
                </span>
              )}
              {rule !== null ? (
                <span data-testid="custom-rule-name">{metaText}</span>
              ) : (
                <span data-testid="crumb">{metaText}</span>
              )}
            </span>
          </p>
        </div>
        <div data-testid="alerts-header-actions" className="flex h-10 items-center gap-1.5">
          <IconButton size="md" label="Undo" disabled={!history.canUndo} onClick={history.undo}>
            <ArrowArcLeft size={16} />
          </IconButton>
          <IconButton size="md" label="Redo" disabled={!history.canRedo} onClick={history.redo}>
            <ArrowArcRight size={16} />
          </IconButton>
          <Button
            size="md"
            variant="ghost"
            className="px-2.5"
            disabled={!dirty || saving || applying}
            onClick={onDiscard}
          >
            Discard
          </Button>
          {applied ? (
            <span
              role="status"
              data-testid="alerts-applied-status"
              className="ml-auto inline-flex h-10 min-w-[92px] shrink-0 items-center justify-end gap-1.5 text-[14px] font-semibold text-text-2"
            >
              <Check size={15} weight="bold" aria-hidden="true" />
              Applied
            </span>
          ) : showApply ? (
            <Button
              size="md"
              variant="primary"
              className="ml-auto min-w-[92px]"
              busy={applying}
              disabled={saving}
              onClick={onApply}
            >
              Apply
            </Button>
          ) : (
            <Button
              size="md"
              variant="primary"
              className="ml-auto min-w-[92px]"
              busy={saving}
              disabled={saveDisabled || applying}
              onClick={onSave}
            >
              Save
            </Button>
          )}
        </div>
        {notice}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Alerts</h1>
          {rule !== null ? (
            <span
              data-testid="custom-rule-name"
              className="inline-flex min-w-0 max-w-full items-center gap-2 text-[16px] font-semibold text-text-2"
            >
              <span className="min-w-0 truncate">{rule}</span>
              <Badge tone="accent">Custom rule</Badge>
            </span>
          ) : (
            <span data-testid="crumb" className="text-[16px] font-semibold text-text-2">
              {crumb}
            </span>
          )}
          {pill && (
            <span
              data-testid="event-state"
              className={cx(
                'inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-bold',
                pill.cls,
              )}
            >
              {pill.text}
            </span>
          )}
          {live && (
            <span
              role="status"
              data-testid="live-note"
              className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ok"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-ok" />
              Live: your alerts use this design
            </span>
          )}
        </div>
        <div
          data-testid="alerts-header-actions"
          className="flex flex-wrap items-center gap-1.5 sm:gap-2"
        >
          {reset && (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<ArrowCounterClockwise size={14} aria-hidden="true" />}
                disabled={reset.atDefault}
                onClick={reset.onReset}
                aria-label="Reset to default"
                aria-describedby="reset-hint"
                title={`Puts this look back as ${reset.sourceName} made it`}
                className="max-[899px]:min-h-10 max-sm:w-10 max-sm:px-0"
              >
                <span className="hidden sm:inline">Reset</span>
              </Button>
              <span id="reset-hint" className="sr-only">
                {reset.atDefault
                  ? `This look is as ${reset.sourceName} made it.`
                  : `Puts this look back as ${reset.sourceName} made it.`}
              </span>
            </>
          )}
          <IconButton size="sm" label="Undo" disabled={!history.canUndo} onClick={history.undo}>
            <ArrowArcLeft size={16} />
          </IconButton>
          <IconButton size="sm" label="Redo" disabled={!history.canRedo} onClick={history.redo}>
            <ArrowArcRight size={16} />
          </IconButton>
          <Button
            size="sm"
            variant="ghost"
            className="max-[899px]:min-h-10 max-sm:px-2"
            disabled={!dirty || saving || applying}
            onClick={onDiscard}
          >
            Discard
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="max-[899px]:min-h-10 max-sm:px-2"
            busy={saving}
            disabled={saveDisabled || applying}
            onClick={onSave}
          >
            Save
          </Button>
          <Button
            size="sm"
            variant="primary"
            className="max-[899px]:min-h-10 max-sm:px-2"
            icon={<Check size={14} />}
            busy={applying}
            disabled={(applyDisabled ?? applied) || saving}
            onClick={onApply}
          >
            {applied ? 'Applied' : 'Apply'}
          </Button>
        </div>
      </div>
      {notice}
    </div>
  )
}

export function DuplicateDialog({
  open,
  design,
  onClose,
  onDone,
}: {
  open: boolean
  design: Design
  onClose: () => void
  onDone: (d: Design) => void
}) {
  const client = useClient()
  const { run, busy } = useAction()
  const [name, setName] = useState(`${design.name} copy`.slice(0, 60))
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Duplicate & customise"
      description="Makes your own copy, fully editable, without any Ferrocast branding."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={<Copy size={15} />}
            busy={busy === 'dup'}
            onClick={() =>
              void run('dup', () => client.duplicateDesign(design.id, name.trim() || undefined), {
                success: (d) => `${d.name} added to My designs.`,
              }).then((d) => d && onDone(d))
            }
          >
            Make my copy
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1.5 text-[14.5px] font-medium text-text-2">
        Name
        <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
    </Dialog>
  )
}

// ------------------------------------------------------------------ A2: stage view

const ALERTS_LEFT_PANEL = {
  storageKey: 'fc-alerts-dock-left',
  defaultWidth: 232,
  minWidth: 200,
  maxWidth: 360,
} as const
const ALERTS_RIGHT_PANEL = {
  storageKey: 'fc-alerts-dock-right',
  defaultWidth: 440,
  minWidth: 300,
  maxWidth: 520,
  minCenterShare: 0.55,
} as const
const ALERTS_CENTRE_MIN = 380
const ALERTS_GRID_GAPS = 28
const ALERTS_PAGE_PAD = 48
const ALERTS_SHIFT_STEP = 48
const ALERTS_SYNC_EVENTS = ['fc:nav-width-change'] as const

function measureAlertsGrid(el: HTMLElement | null): { availableWidth: number; gapTotal: number } {
  if (typeof window === 'undefined') return { availableWidth: 0, gapTotal: ALERTS_GRID_GAPS }
  if (el) {
    const w = el.clientWidth > 0 ? el.clientWidth : el.getBoundingClientRect().width
    if (w > 0) {
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
      const rawGap = cs ? Number.parseFloat(cs.columnGap || cs.gap) : Number.NaN
      const gapTotal = Number.isFinite(rawGap) ? rawGap * 2 : ALERTS_GRID_GAPS
      return { availableWidth: Math.max(0, w - gapTotal), gapTotal }
    }
  }
  return {
    availableWidth: Math.max(
      0,
      window.innerWidth - navWidth() - ALERTS_PAGE_PAD - ALERTS_GRID_GAPS,
    ),
    gapTotal: ALERTS_GRID_GAPS,
  }
}

const TABS = [
  { id: 'look', label: 'Look', icon: ImageIcon },
  { id: 'text', label: 'Text', icon: TextAa },
  { id: 'motion', label: 'Motion', icon: Sparkle },
  { id: 'sound', label: 'Sound', icon: SpeakerHigh },
  { id: 'when', label: 'When', icon: Shuffle },
  { id: 'advanced', label: 'Advanced', icon: Code },
] as const
type TabId = (typeof TABS)[number]['id']

function StageView({
  eventSelect,
  eventList,
  variationTabs,
  previewBar,
  preview,
  props,
  look,
  setLook,
  tick,
  motion,
  onReplay,
  when,
  customCode,
  brand,
  playsWhen,
  whenAsked,
  timeline,
  inspectorPlaceholder,
}: {
  eventSelect: React.ReactNode
  /** Wide screens: every event with its looks, in place of the dropdown. */
  eventList: React.ReactNode
  variationTabs: React.ReactNode
  previewBar: React.ReactNode
  preview: React.ReactNode
  props: SectionProps
  look: AlertLook
  setLook: SetLook
  tick: StageTick | null
  motion: MotionStage
  onReplay: () => void
  when: React.ReactNode
  customCode: React.ReactNode
  brand: React.ReactNode
  /** When the selected look plays, in words, with a link that opens the When tab. */
  playsWhen: (change: () => void) => React.ReactNode
  /** Counts up each time something asks for the When tab (Add look in the list). */
  whenAsked: number
  /** Replaces Timeline while the active alert design is still loading or failed. */
  timeline?: React.ReactNode | undefined
  /** Replaces Inspector controls while the active alert design is still loading or failed. */
  inspectorPlaceholder?: React.ReactNode | undefined
}) {
  const [tab, setTab] = useState<TabId>('look')
  const [sheetOpen, setSheetOpen] = useState(false)
  const phone = useMediaQuery('(max-width: 899px)')
  // Three columns (events, stage, inspector) need room; narrower windows keep the event dropdown and a docked inspector.
  const threeColumns = useMediaQuery('(min-width: 1280px)')
  const grid = useRef<HTMLDivElement>(null)
  const fill = useFillHeight(grid, threeColumns)
  // The widths of the events and inspector columns: dragged, kept in this browser, leaving
  // at least 380 px for the centre preview and 55% of what the events column leaves.
  const { left: leftCol, right: rightCol } = useResizableWidthPair({
    left: ALERTS_LEFT_PANEL,
    right: ALERTS_RIGHT_PANEL,
    minCenterWidth: ALERTS_CENTRE_MIN,
    enabled: threeColumns,
    observeRef: grid,
    syncEvents: ALERTS_SYNC_EVENTS,
    shiftStep: ALERTS_SHIFT_STEP,
    getAvailableWidth: () => measureAlertsGrid(grid.current).availableWidth,
    getGapTotal: () => measureAlertsGrid(grid.current).gapTotal,
  })
  const inspectorRef = useRef<HTMLElement>(null)
  const testBarRef = useRef<HTMLDivElement>(null)
  useToastAvoid(inspectorRef, phone, [sheetOpen])
  useToastAvoid(testBarRef)
  const pick = (t: TabId) => {
    if (phone && t === tab && sheetOpen) return setSheetOpen(false)
    setTab(t)
    if (phone) setSheetOpen(true)
  }
  const asked = useRef(whenAsked)
  useEffect(() => {
    if (whenAsked === asked.current) return
    asked.current = whenAsked
    setTab('when')
    if (phone) setSheetOpen(true)
  }, [whenAsked, phone])
  const body = (
    <div className="flex flex-col gap-4 p-4">
      {props.ruleMode && (tab === 'look' || tab === 'text') && (
        <p
          data-testid="rule-design-note"
          className="rounded-control bg-surface-2 px-3 py-2 text-[14px] text-text-2"
        >
          This rule keeps its text, picture, sound and timing. Colours, font and motion come from
          your alert design.
        </p>
      )}
      {tab === 'look' ? (
        <div className="fc-look-cards">
          {playsWhen(() => pick('when'))}
          {brand}
          <LookSection {...props} />
          {!props.ruleMode && <StyleSection {...props} />}
        </div>
      ) : null}
      {tab === 'text' && <TextSection {...props} />}
      {tab === 'motion' && !props.ruleMode && <MotionSection {...props} stage={motion} />}
      {tab === 'motion' && props.ruleMode && (
        <section aria-label="Motion" className="fc-look-card">
          <h3 className="fc-look-card-title">Motion</h3>
          <p className="m-0 text-[14.5px] text-text-2">
            A custom rule&apos;s motion is the entrance, text effect and exit under the timeline.
            Particles, idle motion and recipes come from the alert design.
          </p>
        </section>
      )}
      {tab === 'sound' && <SoundSection {...props} />}
      {tab === 'when' && when}
      {tab === 'advanced' && (customCode ?? <CssSection {...props} />)}
    </div>
  )
  // A container query, not the window's: the panel can be dragged narrower than a phone's width
  // allows for, and "Advanced" is wider than one of six cells there: it goes to two rows of three.
  const tabs = (
    <div className="@container shrink-0">
      <div
        role="tablist"
        aria-label="Inspector sections"
        className="grid grid-cols-6 gap-0.5 p-1.5 @max-[340px]:grid-cols-3"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls="designer-pane"
            onClick={() => pick(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              const i = TABS.findIndex((x) => x.id === tab) + (e.key === 'ArrowRight' ? 1 : -1)
              const next = TABS[(i + TABS.length) % TABS.length]
              if (next) {
                setTab(next.id)
                document.getElementById(`tab-${next.id}`)?.focus()
              }
            }}
            className={cx(
              'flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[9px] px-0.5 text-[13px] font-semibold',
              t.id === tab
                ? 'bg-surface-3 text-text [&_svg]:text-accent-text'
                : 'text-text-3 hover:bg-surface-2 hover:text-text [&_svg]:text-icon',
            )}
          >
            <t.icon size={18} />
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
  // The centre column: the preview card (picture, its bar, the send row) and the timeline card
  // with the four motion pickers.
  const centre = (
    <>
      <section
        aria-label="Preview"
        className={cx(
          'flex min-w-0 flex-col gap-0 rounded-panel border border-line bg-surface-1 p-3',
          threeColumns ? 'flex-1' : 'shrink-0',
        )}
      >
        <div
          className={cx(
            'relative mb-3 w-full',
            threeColumns ? 'min-h-[160px] flex-1' : 'aspect-video',
          )}
        >
          {preview}
        </div>
        <div ref={testBarRef}>{previewBar}</div>
      </section>
      {timeline !== undefined ? (
        timeline
      ) : (
        <Timeline look={look} set={setLook} tick={tick} onCommit={onReplay} card>
          <MotionPicks look={look} set={setLook} />
        </Timeline>
      )}
    </>
  )
  if (threeColumns)
    return (
      <div
        ref={grid}
        data-testid="alerts-editor"
        // Down to the window's bottom edge (measured: what sits above it changes), never shorter
        // than 600 px. Until the first measure, a close guess from the usual header.
        className="grid h-[var(--fill,max(600px,calc(100dvh-100px-var(--fc-banners,0px)-var(--fc-statusbar,0px))))] min-h-0 grid-cols-[var(--col-l)_minmax(0,1fr)_var(--col-r)] gap-3.5"
        style={
          {
            '--col-l': `${leftCol.width}px`,
            '--col-r': `${rightCol.width}px`,
            ...(fill === null ? {} : { '--fill': `${fill}px` }),
          } as React.CSSProperties
        }
      >
        <aside
          aria-label="Events"
          className="relative flex min-h-0 flex-col rounded-panel border border-line bg-surface-1"
        >
          {eventList}
          <ResizeHandle
            {...leftCol.handleProps}
            label="Resize the events column"
            data-resize-handle="left"
            className="-right-[13px]"
          />
        </aside>
        <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain">
          {centre}
        </div>
        <section
          ref={inspectorRef}
          aria-label="Inspector"
          className="relative flex min-h-0 flex-col rounded-panel border border-line bg-surface-1"
        >
          <ResizeHandle
            {...rightCol.handleProps}
            label="Resize the inspector column"
            data-resize-handle="right"
            className="-left-[13px]"
          />
          {tabs}
          <div
            id="designer-pane"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line"
          >
            {inspectorPlaceholder ?? body}
          </div>
        </section>
      </div>
    )
  return (
    <div
      data-testid="alerts-editor"
      className={cx(
        'flex flex-col gap-3',
        // The bottom bar, then the Inspector sheet (its tab row, or the open sheet) sit over the
        // page: keep room for them so the whole preview bar and Send to stream can be scrolled clear.
        phone && sheetOpen
          ? 'pb-[calc(64px+62dvh+env(safe-area-inset-bottom))]'
          : 'max-[899px]:pb-[calc(64px+96px+env(safe-area-inset-bottom))]',
      )}
    >
      <div className="flex flex-wrap items-center gap-2 rounded-panel border border-line bg-surface-1 px-3 py-2.5">
        {eventSelect}
        <div className="min-w-0 flex-1 max-[899px]:order-5 max-[899px]:basis-full">
          {variationTabs}
        </div>
      </div>
      {centre}
      <section
        ref={inspectorRef}
        aria-label="Inspector"
        className={cx(
          'flex flex-col overflow-hidden border border-line-strong bg-surface-1 shadow-pop',
          'min-[900px]:min-h-[420px] min-[900px]:rounded-panel',
          'max-[899px]:fixed max-[899px]:inset-x-0 max-[899px]:bottom-[calc(64px+env(safe-area-inset-bottom))] max-[899px]:z-40 max-[899px]:rounded-t-[18px]',
          phone && sheetOpen ? 'max-[899px]:h-[62dvh]' : '',
        )}
      >
        {phone && (
          <span
            aria-hidden="true"
            className="mx-auto mt-2 block h-1 w-9 shrink-0 rounded bg-line-strong"
          />
        )}
        {!phone && tabs}
        {(!phone || sheetOpen) && (
          <div
            id="designer-pane"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line"
          >
            {inspectorPlaceholder ?? body}
          </div>
        )}
        {phone && <div className="border-t border-line">{tabs}</div>}
      </section>
    </div>
  )
}

/**
 * The height that takes an element from where it starts down to the window's bottom edge (less
 * the status bar and a page margin), never under `min`. The old fixed offset guessed what sits
 * above the editor and left an empty band under it when the guess was too big (8 Dec).
 */
export function useFillHeight(
  ref: React.RefObject<HTMLElement | null>,
  on: boolean,
  min = 600,
  bottom = 32,
): number | null {
  const [h, setH] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      const bar =
        Number.parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--fc-statusbar'),
        ) || 0
      setH(Math.max(min, Math.floor(window.innerHeight - top - bar - bottom)))
    }
    measure()
    window.addEventListener('resize', measure)
    // A banner or a wrapping header above moves the editor without a window resize.
    const ro = new ResizeObserver(measure)
    ro.observe(document.body)
    return () => {
      window.removeEventListener('resize', measure)
      ro.disconnect()
    }
  }, [ref, on, min, bottom])
  return on ? h : null
}

export function errorText(e: unknown): string {
  return errorSentence(e)
}
