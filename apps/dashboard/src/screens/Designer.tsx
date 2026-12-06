// The designer: an alert design edited in one of two views over the same data. Stage (A2):
// a big live stage, a floating tabbed inspector and a timeline. Guided (A3): cards for
// Look, Text, Sound and Motion beside a sticky preview, with an Advanced switch. The view
// is remembered per person. Theme, scene and widget designs open their own editors.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowsClockwise,
  ArrowsOutSimple,
  CaretLeft,
  CaretRight,
  Check,
  Code,
  Copy,
  Image as ImageIcon,
  Monitor,
  Palette,
  PaperPlaneTilt,
  PencilSimple,
  Play,
  Plus,
  Shuffle,
  SpeakerHigh,
  SpeakerSlash,
  Sparkle,
  TextAa,
  Trash,
  CaretDown,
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
  previewAlert,
  stripBrand,
  validateDesign,
  type AlertDesign,
  type AlertLook,
  type AlertRule,
  type Condition,
  type Design,
  type DesignVariation,
  type EventKey,
  type Media,
  type Platform,
  withSuggestedSounds,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  IconButton,
  PlatformMark,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  cx,
  toast,
  useToastAvoid,
} from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import {
  DesignStage,
  type Scene,
  type StageHandle,
  type StageTick,
} from '../components/design/DesignStage'
import { BackdropColour } from '../components/design/BackdropColour'
import { readBackdropColour, saveBackdropColour } from '../lib/backdrop-colour'
import { Timeline } from '../components/design/Timeline'
import { EventList } from '../components/design/EventList'
import { useEventSwitches } from '../components/design/event-switches'
import { ruleTargets, switchState } from '../lib/event-switch'
import { customRules, standardRuleFor } from '../lib/custom-rules'
import { CustomCodeSection } from '../components/design/CustomCodeSection'
import { ruleToDesign } from '../lib/rule-design'
import { reorderLooks, reorderLooksAt } from '../lib/look-weight'
import { newLookId } from '../lib/ids'
import {
  DeleteRuleDialog,
  NewRuleDialog,
  RenameRuleDialog,
} from '../components/design/CustomRuleDialogs'
import { mergePlatformLooks, platformLookCount } from '../lib/platform-looks'
import { migrateRuleChance } from '../lib/rule-chance'
import {
  connectedAlertPlatforms,
  resolvePlatformRule,
  type AlertPlatform,
} from '../components/alerts/platform-events'
import { useLive } from '../lib/store'
import { MotionSection, type MotionStage } from '../components/design/motion'
import {
  CssSection,
  EVENT_ICON,
  LookSection,
  SoundSection,
  StyleSection,
  TextSection,
  WhenSection,
  conditionText,
  type SectionProps,
  type SetLook,
} from '../components/design/inspector'
import { BrandChip } from '../components/design/brand-chip'
import { StaleNotice } from '../components/design/StaleNotice'
import { StylePicker } from '../components/design/StylePicker'
import { SceneDesigner, WidgetDesigner } from '../components/design/LayoutDesigners'
import { useHistory, useUndoKeys, type History } from '../lib/history'
import { useAction, useClient, useMediaQuery, useResource } from '../lib/hooks'
import { go, href, leaveTo } from '../lib/router'
import { galleryTab } from '../components/design/gallery'
import { useLeaveGuard } from '../lib/unsaved'
import { useWidePage } from '../lib/wide'
import { DockHandle, useDockPair } from '../components/alerts/DockHandle'
import { LEFT_DOCK, RIGHT_DOCK } from '../lib/dock-size'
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

export type DesignerView = 'stage' | 'guided'
const SCENE_NAME: Record<Scene, string> = {
  game: 'Game',
  light: 'Bright',
  checker: 'Clear',
  colour: 'Colour',
}

/** The buttons on the preview sit on a picture that can be any colour: a solid dark pill with
 *  white text and a pale edge (about 18:1), the same in every theme. */
const STAGE_PILL = {
  backgroundColor: '#0b0f14',
  color: '#ffffff',
  borderColor: 'rgb(255 255 255 / 0.35)',
} as const

const VIEW_KEY = 'fc.designer.view'

export function readView(): DesignerView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'guided' ? 'guided' : 'stage'
  } catch {
    return 'stage'
  }
}
function saveView(v: DesignerView): void {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    /* private window: the choice lasts this visit */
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
  if (d.kind === 'alert') return <AlertDesigner key={key} design={d} {...common} />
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
  if (JSON.stringify(currentDraft) === JSON.stringify(sent)) {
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
  const save = async (draft: Design): Promise<Design | undefined> => {
    // A built-in's copy drops the Ferrocast mark layers before it's checked and saved.
    const candidate = design.built_in
      ? { ...stripBrand(draft), built_in: false, branded: false }
      : draft
    const problem = validateDesign(candidate)
    if (problem) {
      toast({ tone: 'error', message: 'This design can’t be saved yet.', hint: problem })
      return undefined
    }
    if (design.built_in) {
      const mine = await run(
        'save',
        () =>
          client.createDesign({ ...candidate, origin: { type: 'duplicate', from: design.name } }),
        {
          once: true,
          success: (d) => `Saved as ${d.name}, your own copy without Ferrocast branding.`,
        },
      )
      // The draft is saved as the copy: leave without asking to save it again.
      if (mine) {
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
          return await client.saveDesign(draft, design.updated_at)
        } catch (e) {
          if (!isDesignChanged(e)) throw e
          changed = true
          return undefined
        }
      },
      { once: true, success: (d) => (d ? 'Design saved.' : null) },
    )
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
  /** No design plays the alerts yet: the default built-in is shown; Save makes a copy and starts it. */
  noActive: boolean
  /** A copy of a built-in was made: start using it, and open it here. */
  adopt: (copy: Design) => Promise<void>
  /** Every alert rule (their old Chance values are moved onto the design's looks on opening). */
  rules: AlertRule[]
  /** A custom rule is open: the editor edits its looks, and Save writes the rule. */
  rule?: { rule: AlertRule; platforms: AlertPlatform[] } | undefined
  /** The page keeps its own copy of the rules: told when they change here. */
  onRules: (rules: AlertRule[]) => void
  /** The open rule was saved: the page's copy of the rule and of what the editor shows. */
  onRuleSaved: (rule: AlertRule, design: AlertDesign) => void
  /** Media, for converting the rule's looks. */
  media: readonly Media[]
}

export function AlertDesigner({
  design,
  onSaved,
  onReload,
  alerts,
}: {
  design: AlertDesign
  onSaved: (d: Design) => void
  onReload: () => Promise<unknown>
  alerts?: AlertsMode
}) {
  const client = useClient()
  // The editor uses the whole window, not the page's usual 1400px column.
  useWidePage()
  const { run, busy } = useAction()
  // Chance used to sit on a rule's looks: the design's looks take it over when the page opens,
  // as an edit to save (so it is plain that something moved, and Undo puts it back).
  const [opened] = useState(() => (alerts ? migrateRuleChance(design, alerts.rules) : null))
  const h = useHistory<AlertDesign>(opened?.design ?? design)
  useUndoKeys(h)
  const draft = h.value
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [ev, setEv] = useState<EventKey>(alerts?.event ?? (alerts ? 'follow' : 'tip'))
  const [vi, setVi] = useState(0)
  // Which platform's alerts the event list shows (kept for next time).
  const [platform, setPlatformState] = useState<PlatformChoice>(() => {
    try {
      const v = localStorage.getItem('fc.designer.platform')
      return isFilter(v) ? v : 'all'
    } catch {
      return 'all'
    }
  })
  // Which platform's sample the preview shows; the list's platform leads until one is picked.
  const [previewAs, setPreviewAs] = useState<AlertPlatform | null>(null)
  const setPlatform = (f: PlatformChoice) => {
    setPlatformState(f)
    setPreviewAs(null)
    try {
      localStorage.setItem('fc.designer.platform', f)
    } catch {
      // ignore
    }
    const shown = eventsFor(f)
    if (!rm && shown.length > 0 && !shown.includes(ev)) {
      setEv(shown[0]!)
      setVi(0)
    }
  }
  const [view, setView] = useState<DesignerView>(readView)
  const [amount, setAmount] = useState<number | null>(null)
  const [longName, setLongName] = useState(false)
  const [scene, setScene] = useState<Scene>('game')
  const [colour, setColourState] = useState(readBackdropColour)
  const setColour = (hex: string) => {
    setColourState(hex)
    saveBackdropColour(hex)
  }
  // A screenshot of the streamer's own scene to preview over (an object URL, never uploaded).
  const [shot, setShot] = useState<string | null>(null)
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot)), [shot])
  // On unless the streamer muted it last time (the preview used to start muted every time).
  const [sound, setSoundState] = useState(() => {
    try {
      return localStorage.getItem('fc.previewSound') !== '0'
    } catch {
      return true
    }
  })
  const setSound = (f: (v: boolean) => boolean) =>
    setSoundState((v) => {
      const next = f(v)
      try {
        localStorage.setItem('fc.previewSound', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  // How the preview is framed: the alert box large (Fit) or the whole 1080p scene (Real size).
  const [framing, setFramingState] = useState<'fit' | 'scene'>(() => {
    try {
      return localStorage.getItem('fc.previewFraming') === 'scene' ? 'scene' : 'fit'
    } catch {
      return 'fit'
    }
  })
  const setFraming = (f: 'fit' | 'scene') => {
    setFramingState(f)
    try {
      localStorage.setItem('fc.previewFraming', f)
    } catch {
      // ignore
    }
  }
  const [tick, setTick] = useState<StageTick | null>(null)
  const media = useResource((c) => c.media())
  const stage = useRef<StageHandle>(null)
  const switches = useEventSwitches(platform, alerts !== undefined, alerts?.onRules)
  const rm = alerts?.rule ?? null
  const {
    save: saveDesign,
    busy: designSaving,
    notice,
  } = useDesignSave(
    design,
    (d, sent) => {
      onSaved(d)
      applySavedDraft(h, draftRef.current, d, sent)
    },
    onReload,
    alerts?.adopt,
  )
  const dirty = JSON.stringify(draft) !== JSON.stringify(design)
  const leaving = useLeaveGuard(dirty)
  // A custom rule is saved through the rules API (its looks are the rule's variations).
  const saveRule = async (d: AlertDesign): Promise<Design | undefined> => {
    if (!rm || !alerts) return undefined
    const saved = await switches.saveCustomLooks(rm.rule.id, d, ev)
    if (!saved) return undefined
    const shown = ruleToDesign(saved, ev, alerts.media)
    alerts.onRuleSaved(saved, shown)
    applySavedDraft(h, draftRef.current, shown, d)
    return shown
  }
  const save = rm ? saveRule : saveDesign
  const saving = rm ? (switches.busyAction === 'save' ? 'save' : null) : designSaving
  // A custom rule: the platforms it plays for (none listed on it = every one its kind has).
  const listening: AlertPlatform[] = rm
    ? rm.rule.platforms.length > 0
      ? rm.platforms.filter((p) => rm.rule.platforms.includes(p))
      : rm.platforms
    : []
  const liveRule = rm ? (switches.rules.find((r) => r.id === rm.rule.id) ?? rm.rule) : null
  const [newRule, setNewRule] = useState<number | null>(null)
  const busy_custom = switches.busyAction?.startsWith('custom:')
    ? switches.busyAction.slice(7)
    : null
  const [renaming, setRenaming] = useState<AlertRule | null>(null)
  const [deleting, setDeleting] = useState<AlertRule | null>(null)
  const [askDuplicate, setAskDuplicate] = useState(false)
  // The Alerts page only: per-event switches (the alert rules), what is connected, the queue.
  const liveConnectors = useLive((s) => s.connectors)
  const queue = useLive((s) => s.queue)
  const setQueue = useLive((s) => s.setQueue)
  const tips = useResource((c) => c.tips().catch(() => null), [], { enabled: alerts !== undefined })
  const status = useResource(
    (c) => (liveConnectors ? Promise.resolve(null) : c.status().catch(() => null)),
    [liveConnectors === null],
    { enabled: alerts !== undefined },
  )
  const connected = connectedAlertPlatforms(
    liveConnectors ?? status.data?.connectors ?? null,
    tips.data,
  )

  const variations = looksFor(draft, ev)
  const ownKey = draft.content.events[ev]
    ? ev
    : (EVENT_KEYS.find((k) => draft.content.events[k]) ?? 'tip')
  const index = Math.min(vi, Math.max(0, variations.length - 1))
  const variation = variations[index]
  const look = variation?.look ?? baseLook()
  // Preview as: the platforms this event comes from (a custom rule: the ones it can play for).
  const sourcePlatforms: AlertPlatform[] = alerts
    ? rm
      ? rm.platforms
      : [...new Set(ruleTargets(ev).map((t) => t.platform))]
    : []
  const listPlatform: AlertPlatform | null =
    platform === 'twitch' || platform === 'youtube' || platform === 'kick' || platform === 'tips'
      ? platform
      : null
  const asPlatform: AlertPlatform | undefined =
    [previewAs, listPlatform].find((p): p is AlertPlatform => !!p && sourcePlatforms.includes(p)) ??
    undefined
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
  const sampleFrom: Platform | null = alerts
    ? (designSample(ev, asPlatform ? { platform: asPlatform } : {})?.platform ?? null)
    : null
  const asOff =
    alerts && sampleFrom && sourcePlatforms.length > 1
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
  const mediaUrl = (mid: string) => previewMediaUrl(client, media.data, mid)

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
      (vs) => vs.map((v, i) => (i === index ? { ...v, look: { ...v.look, ...patch } } : v)),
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
      const condition: Condition = only
        ? { type: 'platform_is', platform: only }
        : hasAmount(ev)
          ? { type: 'amount_at_least', value: 1000, currency: null }
          : { type: 'has_message' }
      return [
        ...vs,
        {
          id: newLookId(ev),
          name: only
            ? `${FILTER_LABEL[only]} ${EVENT_LABEL[ev].toLowerCase()}`
            : `Variation ${vs.length}`,
          condition,
          priority: priorityFor(condition, vs.length * 5),
          look: structuredClone(base.look),
        },
      ]
    })
    setVi(variations.length)
  }
  const removeVariation = (i: number) => {
    editVariations((vs) => vs.filter((_, k) => k !== i))
    setVi(0)
  }
  const onUploaded = (m: Media) => media.set((prev) => [...(prev ?? []), m])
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
    media: media.data ?? [],
    onUploaded,
  }
  const changeView = (v: DesignerView) => {
    setView(v)
    saveView(v)
  }

  const sendTest = async () => {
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
      // The platform picked in Preview as, when the rule plays there and it is connected.
      const live =
        previewAs && listening.includes(previewAs) && connected.includes(previewAs)
          ? previewAs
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
    // A look limited to a platform is tested as coming from it (else it would never match).
    const chosen = onlyOn(variations[index]?.condition ?? null)
    // On the Alerts page it goes out as a platform that is connected (it is not sent otherwise).
    const live = alerts
      ? ruleTargets(ev).find(
          (t) => (sendFrom === 'all' || t.platform === sendFrom) && connected.includes(t.platform),
        )?.platform
      : undefined
    const from =
      chosen === 'twitch' || chosen === 'youtube' || chosen === 'kick'
        ? chosen
        : live && live !== 'tips'
          ? live
          : (s.platform ?? undefined)
    await run(
      'test',
      () =>
        client.testAlert({
          kind: s.kind,
          ...(from ? { platform: from } : {}),
          design_id: target.id,
          // A Sub test needs a first month, or the engine's sample plays the Resub look.
          ...(amount && hasAmount(ev)
            ? { amount }
            : s.months !== undefined
              ? { amount: s.months }
              : {}),
        }),
      {
        once: true,
        success:
          design.built_in && dirty
            ? 'Test alert sent with the built-in look. Save your copy to test your changes.'
            : alerts
              ? 'Alert sent to stream.'
              : 'Test alert sent to your overlays.',
      },
    )
    if (alerts) void client.queue().then(setQueue, () => undefined)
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
  // Where Test and Send go: the platform picked in Preview as (when this event has it), else the
  // list's platform.
  const sendFrom: PlatformChoice =
    previewAs && sourcePlatforms.includes(previewAs) ? previewAs : platform
  // Test and Send to stream need a platform that can send this alert.
  const canSend =
    !alerts ||
    (rm
      ? listening.some((p) => connected.includes(p))
      : ruleTargets(ev).some(
          (t) => (sendFrom === 'all' || t.platform === sendFrom) && connected.includes(t.platform),
        ))
  const use = () =>
    void run('use', () => client.useDesign(draft.id), {
      success: `${draft.name} now plays your alerts.${design.built_in ? ' It is a built-in, so it keeps the small Ferrocast mark.' : ''}`,
    })

  const designerHeader = (
    <DesignerHeader
      design={design}
      name={draft.name}
      onName={(name) => h.set((d) => ({ ...d, name }), { merge: true })}
      history={h}
      view={view}
      onView={changeView}
      dirty={dirty}
      saving={saving === 'save'}
      onSave={() => void save(draft)}
      onUse={use}
      using={busy === 'use'}
      onDuplicate={() => setAskDuplicate(true)}
      notice={notice}
    />
  )
  // Events that alert at all (on for some platform): "Used by N events".
  const usedBy = switches.loaded
    ? EVENT_KEYS.filter((k) => switches.stateOf(k).state !== 'off').length
    : null
  const header = alerts ? (
    <AlertsHeader
      design={design}
      history={h}
      view={view}
      onView={changeView}
      dirty={dirty}
      saving={saving === 'save'}
      onSave={() => void save(draft)}
      onDiscard={() => h.reset(design)}
      onDuplicate={() => setAskDuplicate(true)}
      usedBy={rm ? null : usedBy}
      rule={rm?.rule.name ?? null}
      notice={notice}
    />
  ) : (
    designerHeader
  )
  // Narrow windows and the Guided view have no event list, so the switch of the event on screen
  // sits above it (the wide stage view has one beside every event).
  const wide = useMediaQuery('(min-width: 1280px)')
  const evSwitch = switches.loaded && !rm ? switches.stateOf(ev) : null
  const ruleSwitchRow =
    rm && switches.loaded && (view === 'guided' || !wide) ? (
      <div
        data-testid="event-switch-row"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line bg-surface-1 px-3 py-2"
      >
        <Switch
          checked={switches.rules.find((r) => r.id === rm.rule.id)?.enabled ?? rm.rule.enabled}
          disabled={busy_custom === rm.rule.id}
          label={`${rm.rule.name} alerts`}
          onChange={(next) =>
            void switches.patchCustom(
              rm.rule.id,
              { enabled: next },
              `${rm.rule.name} ${next ? 'on' : 'off'}.`,
            )
          }
        />
      </div>
    ) : null
  const ruleBar =
    alerts && switches.loaded && (view === 'guided' || !wide) ? (
      <div
        role="group"
        aria-label="Custom rules"
        data-testid="custom-rule-bar"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="text-[14px] font-semibold text-text-2">Custom</span>
        {customRules(switches.rules).map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={rm?.rule.id === r.id}
            onClick={() => go({ name: 'alerts', rule: r.id })}
            className={cx(
              'fc-press inline-flex h-9 items-center rounded-full border px-3 text-[14.5px] font-medium',
              rm?.rule.id === r.id
                ? 'fc-picked border-transparent'
                : 'border-line text-text-2 hover:border-line-strong',
              !r.enabled && 'opacity-60',
            )}
          >
            {r.name}
          </button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          icon={<Plus size={14} />}
          onClick={() => setNewRule((n) => (n ?? 0) + 1)}
        >
          New rule
        </Button>
        {liveRule && (
          <>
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
          </>
        )}
      </div>
    ) : null
  const switchRow =
    alerts && evSwitch && evSwitch.state !== 'none' && (view === 'guided' || !wide) ? (
      <div
        data-testid="event-switch-row"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border border-line bg-surface-1 px-3 py-2"
      >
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
      </div>
    ) : null
  const interrupt =
    alerts && switches.loaded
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
    : (ruleTargets(ev).find((t) => platform === 'all' || t.platform === platform) ??
      ruleTargets(ev)[0] ??
      null)
  const whenPlatform: AlertPlatform = rm
    ? (rm.platforms[0] ?? 'twitch')
    : (codeTarget?.platform ?? ruleTargets(ev)[0]?.platform ?? 'twitch')
  const customCode =
    alerts && switches.loaded ? (
      <CustomCodeSection
        rule={
          liveRule ??
          (codeTarget
            ? (resolvePlatformRule(switches.rules, codeTarget.platform, codeTarget.spec.ruleKind) ??
              null)
            : null)
        }
        platform={rm ? (rm.platforms[0] ?? 'twitch') : (codeTarget?.platform ?? 'twitch')}
        busy={switches.busyAction?.startsWith('code:') ?? false}
        onSave={switches.saveRuleLook}
      />
    ) : null
  const legacyLooks = olderLooks ? platformLookCount(draft) : 0
  const banners = alerts ? (
    <>
      {alerts.noActive && !rm && (
        <p
          role="status"
          className="m-0 rounded-control border border-line bg-surface-2 px-3 py-2 text-[14.5px] text-text-2"
        >
          No design plays your alerts yet, so your alert rules play as they are. Saving makes your
          own copy of {design.name} and starts using it.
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
  ) : null
  const movedChance =
    opened && opened.moved > 0 && dirty ? (
      <p
        role="status"
        data-testid="moved-chance"
        className="m-0 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] text-text"
      >
        {opened.moved === 1 ? 'A Chance value' : `${opened.moved} Chance values`} from your alert
        rules moved onto the looks, where they play. Save to keep{' '}
        {opened.moved === 1 ? 'it' : 'them'}.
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
            h.set((d) => mergePlatformLooks(d).design)
            toast({
              tone: 'ok',
              message: 'Moved into the list as looks for their platform.',
              hint: 'Undo puts them back. Save to keep them.',
            })
          }}
        >
          Move into the list
        </Button>
      </p>
    ) : null
  const testBar = (
    <div className="flex flex-wrap items-center gap-2">
      {alerts && sourcePlatforms.length > 1 && (
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label="Preview as" className="flex gap-1">
            {sourcePlatforms.map((p) => (
              <button
                key={p}
                type="button"
                data-platform-test={p}
                aria-label={`Preview as ${PLATFORM_LABEL[p]}`}
                aria-pressed={sampleFrom === p}
                onClick={() => setPreviewAs(p)}
                className={cx(
                  'fc-press inline-flex h-8 min-w-8 items-center justify-center rounded-control border px-1.5 max-[899px]:h-10 max-[899px]:min-w-10',
                  sampleFrom === p
                    ? 'fc-picked border-transparent'
                    : 'border-line text-text-2 hover:border-line-strong',
                )}
              >
                <PlatformMark platform={p} size={15} />
              </button>
            ))}
          </div>
          {sampleFrom && (
            <span className="text-[13px] text-text-3">
              Simulated {PLATFORM_LABEL[sampleFrom]} sample
            </span>
          )}
        </div>
      )}
      {hasAmount(ev) && (
        <label className="flex items-center gap-1.5 text-[14.5px] text-text-3">
          Amount
          <div className="w-24">
            <Input
              type="number"
              min={0}
              step={50}
              inputMode="decimal"
              value={amount ?? ''}
              placeholder="750"
              onChange={(e) =>
                setAmount(e.target.value ? Math.max(0, Number(e.target.value)) : null)
              }
              className="h-8"
              aria-label="Test amount"
            />
          </div>
        </label>
      )}
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={longName}
        onClick={() => setLongName((v) => !v)}
      >
        Long name
      </Button>
      {alerts && (
        <Button
          size="sm"
          variant="secondary"
          className="max-[899px]:min-h-10"
          icon={<Play size={14} weight="fill" />}
          disabled={!canSend}
          aria-describedby={canSend ? undefined : 'alerts-not-connected'}
          onClick={() => {
            unlockAudio()
            unlockImpactAudio()
            stage.current?.play()
          }}
        >
          Test
        </Button>
      )}
      <Button
        size="sm"
        variant="primary"
        icon={<PaperPlaneTilt size={15} />}
        busy={busy === 'test'}
        disabled={saving === 'save' || !canSend}
        aria-describedby={canSend ? undefined : 'alerts-not-connected'}
        onClick={() => void sendTest()}
        className="ml-auto max-[899px]:min-h-10"
      >
        {alerts ? 'Send to stream' : 'Send test alert'}
      </Button>
      {alerts && (
        <Button
          size="sm"
          variant="outline"
          className="max-[899px]:min-h-10"
          icon={<Trash size={14} />}
          busy={busy === 'clear-queue'}
          onClick={clearQueue}
        >
          {waiting > 0 ? `Clear queue (${waiting})` : 'Clear queue'}
        </Button>
      )}
      {asOff && sampleFrom && (
        <p role="status" className="m-0 basis-full text-[14px] font-medium text-warn">
          {rm
            ? `This rule does not listen on ${PLATFORM_LABEL[sampleFrom]}, so it will not play there.`
            : `${EVENT_LABEL[ev]} is off on ${PLATFORM_LABEL[sampleFrom]}, so it will not play there.`}
        </p>
      )}
      {alerts && !canSend && (
        <p
          id="alerts-not-connected"
          data-testid="alerts-not-connected"
          className="m-0 basis-full text-[14px] font-medium text-text-2"
        >
          {sendFrom === 'tips'
            ? 'Tips is not set up, so Test and Send to stream are off.'
            : sendFrom === 'all'
              ? 'No platform that sends this alert is connected, so Test and Send to stream are off.'
              : `${FILTER_LABEL[sendFrom]} is not connected, so Test and Send to stream are off.`}{' '}
          <a
            href={href(
              sendFrom === 'tips' ? { name: 'tips' } : { name: 'settings', section: 'accounts' },
            )}
            className="font-semibold text-text underline underline-offset-2"
          >
            {sendFrom === 'tips' ? 'Set up tips' : 'Connect it'}
          </a>
          . Your alerts for it stay and can still be edited.
        </p>
      )}
    </div>
  )
  const stageTools = (
    <>
      <div className="absolute top-2.5 left-2.5 flex gap-1">
        <Button
          size="sm"
          variant="secondary"
          style={STAGE_PILL}
          className="hover:brightness-125"
          icon={<Monitor size={14} />}
          onClick={() =>
            setScene(
              scene === 'game'
                ? 'light'
                : scene === 'light'
                  ? 'checker'
                  : scene === 'checker'
                    ? 'colour'
                    : 'game',
            )
          }
          aria-label={`Backdrop: ${SCENE_NAME[scene]}. Change backdrop`}
        >
          {SCENE_NAME[scene]}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          style={STAGE_PILL}
          className="hover:brightness-125"
          icon={<ArrowsOutSimple size={14} />}
          onClick={() => setFraming(framing === 'fit' ? 'scene' : 'fit')}
          aria-label={`Preview size: ${framing === 'fit' ? 'Fit' : 'Real size'}. Change preview size`}
        >
          {framing === 'fit' ? 'Fit' : 'Real size'}
        </Button>
      </div>
      {scene === 'colour' && !shot && (
        <BackdropColour value={colour} onChange={setColour} className="absolute top-12 left-2.5" />
      )}
      <div className="absolute top-2.5 right-2.5 flex gap-1">
        <IconButton
          size="sm"
          variant="secondary"
          style={STAGE_PILL}
          className="hover:brightness-125"
          label={sound ? 'Mute preview' : 'Play preview sound'}
          aria-pressed={sound}
          onClick={() => {
            unlockAudio()
            unlockImpactAudio()
            setSound((v) => !v)
          }}
        >
          {sound ? <SpeakerHigh size={15} /> : <SpeakerSlash size={15} />}
        </IconButton>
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
    </>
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
    <div className="flex shrink-0 gap-2">
      <div className="w-36">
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
      <div className="w-44">
        <Select
          aria-label="Event"
          value={rm ? `custom:${rm.rule.id}` : ev}
          onChange={(e) => {
            const v = e.target.value
            if (v.startsWith('custom:')) go({ name: 'alerts', rule: v.slice('custom:'.length) })
            else openEvent(v as EventKey)
          }}
          className="h-9"
        >
          {(eventsFor(platform).length > 0 ? eventsFor(platform) : EVENT_KEYS).map((k) => (
            <option key={k} value={k}>
              {EVENT_LABEL[k]}
              {draft.content.events[k] ? '' : ' (uses its plainer look)'}
            </option>
          ))}
          {alerts && switches.loaded && customRules(switches.rules).length > 0 && (
            <optgroup label="Custom rules">
              {customRules(switches.rules).map((r) => (
                <option key={r.id} value={`custom:${r.id}`}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </div>
    </div>
  )
  const eventList = (
    <EventList
      design={draft}
      event={rm ? null : ev}
      ruleEvent={rm ? ev : undefined}
      look={index}
      onEvent={openEvent}
      onLook={setVi}
      onAddLook={addVariation}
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
        alerts && switches.loaded
          ? { stateOf: switches.stateOf, toggle: switches.toggle, busy: switches.busy }
          : undefined
      }
      custom={
        alerts && switches.loaded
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
  const variationTabs = (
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
          {v.name}
        </button>
      ))}
      {variations.length < 10 && (
        <IconButton size="sm" variant="ghost" label="Add a variation" onClick={addVariation}>
          <Plus size={14} />
        </IconButton>
      )}
    </div>
  )
  const preview = (
    <DesignStage
      alert={alert}
      scene={scene}
      colour={colour}
      shot={shot}
      sound={sound}
      // A new event or look plays in; an edit to the one on screen updates it in place (Replay
      // plays it again), so a change never flashes the alert away.
      autoplay
      // The alert plays in and then stays: an editor that goes empty hides what is being made.
      hold
      identity={`${design.id}:${ev}:${index}`}
      still
      handle={stage}
      onTick={setTick}
      mediaUrl={mediaUrl}
      refresh={media.data?.length ?? 0}
      label={`${EVENT_LABEL[ev]} alert preview`}
      fill={view === 'stage'}
      real
      framing={framing}
      className={view === 'stage' ? 'h-full' : ''}
    >
      {stageTools}
    </DesignStage>
  )

  const motionStage: MotionStage = {
    play: () => stage.current?.play(),
    sound,
    onSound: () => {
      unlockAudio()
      unlockImpactAudio()
      setSound((v) => !v)
    },
    scene,
    onScene: setScene,
    colour,
    onColour: setColour,
    onShot: setShot,
    amount,
    onAmount: setAmount,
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
      {view === 'stage' ? (
        <StageView
          eventSelect={eventSelect}
          eventList={eventList}
          variationTabs={variationTabs}
          testBar={testBar}
          preview={preview}
          props={props}
          ev={ev}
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
              onRemove={removeVariation}
              onChange={(i, v) => editVariations((vs) => vs.map((x, k) => (k === i ? v : x)))}
            />
          }
          brand={design.built_in ? <BrandNote onDuplicate={() => setAskDuplicate(true)} /> : null}
        />
      ) : (
        <GuidedView
          ev={ev}
          ownKey={ownKey}
          onEv={openEvent}
          ruleOpen={rm !== null}
          draft={draft}
          testBar={testBar}
          preview={preview}
          props={props}
          variationTabs={variationTabs}
          motion={motionStage}
          onReplay={() => stage.current?.play()}
          brand={design.built_in ? <BrandNote onDuplicate={() => setAskDuplicate(true)} /> : null}
          saving={saving === 'save'}
          onSave={() => void save(draft)}
          sendButton={
            <Button
              variant="primary"
              icon={<PaperPlaneTilt size={15} />}
              busy={busy === 'test'}
              disabled={saving === 'save'}
              onClick={() => void sendTest()}
              className="flex-1"
            >
              Send test
            </Button>
          }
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
              onRemove={removeVariation}
              onChange={(i, v) => editVariations((vs) => vs.map((x, k) => (k === i ? v : x)))}
            />
          }
        />
      )}
      {alerts && (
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
      )}
      <DuplicateDialog
        open={askDuplicate}
        design={design}
        onClose={() => setAskDuplicate(false)}
        onDone={(d) => {
          setAskDuplicate(false)
          if (alerts) void alerts.adopt(d)
          else go({ name: 'designer', id: d.id })
        }}
      />
      <Dialog
        open={leaving.pending !== null}
        onClose={leaving.stay}
        size="sm"
        title={rm ? 'Save your changes first?' : 'Save your design first?'}
        description={
          rm
            ? 'You changed this rule. Alerts keep using the saved version until you save.'
            : design.built_in
              ? 'Your changes to this built-in only stay if you save them as your own copy.'
              : 'You changed this design. Overlays keep the saved version until you save.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={leaving.stay}>
              Stay
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                h.reset(design)
                leaving.leave()
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              busy={saving === 'save'}
              onClick={() => void save(draft).then((d) => d && leaving.leave())}
            >
              {design.built_in ? 'Save my copy' : 'Save and leave'}
            </Button>
          </>
        }
      />
    </div>
  )
}

function BrandNote({ onDuplicate }: { onDuplicate: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-[14px] border border-line bg-surface-2 px-3.5 py-3">
      <p className="text-[14.5px] leading-snug text-text-2">
        <b className="font-semibold text-text">Built-in design.</b> It shows a small Ferrocast mark
        on stream. Your edits stay a draft until you save your own copy.
      </p>
      <Button
        size="sm"
        variant="secondary"
        className="max-[899px]:min-h-10"
        icon={<Copy size={14} />}
        onClick={onDuplicate}
      >
        Duplicate to edit
      </Button>
    </div>
  )
}

export function DesignerHeader({
  design,
  name,
  onName,
  history,
  view,
  onView,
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
  view?: DesignerView
  onView?: (v: DesignerView) => void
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
          {view && onView && (
            <Segmented
              label="Designer view"
              size="sm"
              value={view}
              options={[
                { value: 'stage', label: 'Stage', title: 'Big stage, inspector and timeline' },
                { value: 'guided', label: 'Guided', title: 'Step by step cards' },
              ]}
              onChange={onView}
            />
          )}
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

/** The Alerts page's header: the design that plays your alerts, and how many events use it. */
function AlertsHeader({
  design,
  history,
  view,
  onView,
  dirty,
  saving,
  onSave,
  onDiscard,
  onDuplicate,
  usedBy,
  rule,
  notice,
}: {
  design: Design
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }
  view: DesignerView
  onView: (v: DesignerView) => void
  dirty: boolean
  saving: boolean
  onSave: () => void
  onDiscard: () => void
  onDuplicate: () => void
  usedBy: number | null
  /** A custom rule is open: its name shows where the design's does. */
  rule: string | null
  notice?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Alerts</h1>
          {rule !== null ? (
            <span
              data-testid="custom-rule-name"
              className="inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-control border border-line-strong bg-surface-2 px-3 text-[15px] font-semibold text-text"
            >
              <span className="min-w-0 truncate">{rule}</span>
              <Badge tone="accent">Custom rule</Badge>
            </span>
          ) : (
            <a
              href={href({ name: 'designs', tab: design.built_in ? galleryTab(design) : 'mine' })}
              aria-label={`Design: ${design.name}. Change design`}
              className="fc-press inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-control border border-line-strong bg-surface-2 px-3 text-[15px] font-semibold text-text hover:bg-surface-3"
            >
              <span className="min-w-0 truncate">{design.name}</span>
              {design.built_in ? <BrandChip label="Built-in" /> : <Badge tone="accent">Mine</Badge>}
              <CaretDown size={14} aria-hidden="true" className="shrink-0 text-icon" />
            </a>
          )}
          {usedBy !== null && (
            <span className="text-[14.5px] text-text-3" data-testid="used-by">
              Used by {usedBy} {usedBy === 1 ? 'event' : 'events'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Designer view"
            size="sm"
            value={view}
            options={[
              { value: 'stage', label: 'Stage', title: 'Big stage, inspector and timeline' },
              { value: 'guided', label: 'Guided', title: 'Step by step cards' },
            ]}
            onChange={onView}
          />
          <IconButton size="sm" label="Undo" disabled={!history.canUndo} onClick={history.undo}>
            <ArrowArcLeft size={16} />
          </IconButton>
          <IconButton size="sm" label="Redo" disabled={!history.canRedo} onClick={history.redo}>
            <ArrowArcRight size={16} />
          </IconButton>
          <Button
            size="sm"
            variant="ghost"
            className="max-[899px]:min-h-10"
            disabled={!dirty || saving}
            onClick={onDiscard}
          >
            Discard
          </Button>
          {design.built_in && !dirty ? (
            <Button
              size="sm"
              variant="secondary"
              className="max-[899px]:min-h-10"
              icon={<Copy size={14} />}
              onClick={onDuplicate}
            >
              Duplicate to edit
            </Button>
          ) : (
            <Button
              size="sm"
              variant={dirty ? 'primary' : 'secondary'}
              className="max-[899px]:min-h-10"
              icon={design.built_in ? <Copy size={14} /> : <Check size={14} />}
              busy={saving}
              disabled={!dirty}
              onClick={onSave}
            >
              {design.built_in ? 'Save my copy' : dirty ? 'Save' : 'Saved'}
            </Button>
          )}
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
  testBar,
  preview,
  props,
  ev,
  look,
  setLook,
  tick,
  motion,
  onReplay,
  when,
  customCode,
  brand,
}: {
  eventSelect: React.ReactNode
  /** Wide screens: every event with its looks, in place of the dropdown. */
  eventList: React.ReactNode
  variationTabs: React.ReactNode
  testBar: React.ReactNode
  preview: React.ReactNode
  props: SectionProps
  ev: EventKey
  look: AlertLook
  setLook: SetLook
  tick: StageTick | null
  motion: MotionStage
  onReplay: () => void
  when: React.ReactNode
  customCode: React.ReactNode
  brand: React.ReactNode
}) {
  const [tab, setTab] = useState<TabId>('look')
  const [sheetOpen, setSheetOpen] = useState(false)
  const phone = useMediaQuery('(max-width: 899px)')
  // Three columns (events, stage, inspector) need room; narrower windows keep the event dropdown and a docked inspector.
  const threeColumns = useMediaQuery('(min-width: 1280px)')
  // The widths of the events and inspector columns: dragged, kept in this browser.
  const { left: leftCol, right: rightCol } = useDockPair(LEFT_DOCK, RIGHT_DOCK, 1280)
  const inspectorRef = useRef<HTMLElement>(null)
  const testBarRef = useRef<HTMLDivElement>(null)
  useToastAvoid(inspectorRef, phone, [sheetOpen])
  useToastAvoid(testBarRef)
  const pick = (t: TabId) => {
    if (phone && t === tab && sheetOpen) return setSheetOpen(false)
    setTab(t)
    if (phone) setSheetOpen(true)
  }
  const Icon = EVENT_ICON[ev]
  const body = (
    <div className="flex flex-col gap-4 p-4">
      {tab === 'look' && brand}
      {tab === 'look' && <LookSection {...props} />}
      {tab === 'look' && <StyleSection {...props} />}
      {tab === 'text' && <TextSection {...props} />}
      {tab === 'motion' && <MotionSection {...props} stage={motion} />}
      {tab === 'sound' && <SoundSection {...props} />}
      {tab === 'when' && when}
      {tab === 'advanced' && <CssSection {...props} />}
      {tab === 'advanced' && customCode}
    </div>
  )
  const tabs = (
    <div
      role="tablist"
      aria-label="Inspector sections"
      className="flex shrink-0 flex-wrap gap-0.5 p-1.5"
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
            'flex min-h-12 flex-1 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[9px] px-2 text-[13.5px] font-semibold',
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
  )
  if (threeColumns)
    return (
      <div
        data-testid="alerts-editor"
        className="grid h-[max(600px,calc(100dvh-172px-var(--fc-banners,0px)-var(--fc-statusbar,0px)))] min-h-0 grid-cols-[var(--col-l)_minmax(0,1fr)_var(--col-r)] overflow-hidden rounded-panel border border-line bg-surface-1"
        style={
          {
            '--col-l': `${leftCol.width}px`,
            '--col-r': `${rightCol.width}px`,
          } as React.CSSProperties
        }
      >
        <div className="relative flex min-h-0 flex-col border-r border-line">
          {eventList}
          <DockHandle
            spec={LEFT_DOCK}
            label="Resize the events column"
            width={leftCol.width}
            otherWidth={rightCol.width}
            growsRight={1}
            onResize={leftCol.set}
            onReset={() => leftCol.reset(rightCol.width)}
            autoFit={false}
            className="-right-1.5"
          />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Icon size={18} className="shrink-0 text-icon" aria-hidden="true" />
            <div className="min-w-0 flex-1">{variationTabs}</div>
          </div>
          <div className="relative min-h-0 flex-1 bg-inset p-4">
            <div className="relative h-full w-full">{preview}</div>
          </div>
          <Timeline look={look} set={setLook} tick={tick} onCommit={onReplay} />
          <div ref={testBarRef} className="border-t border-line px-3 py-2.5">
            {testBar}
          </div>
        </div>
        <section
          ref={inspectorRef}
          aria-label="Inspector"
          className="relative flex min-h-0 flex-col border-l border-line bg-surface-1"
        >
          <DockHandle
            spec={RIGHT_DOCK}
            label="Resize the inspector column"
            width={rightCol.width}
            otherWidth={leftCol.width}
            growsRight={-1}
            onResize={rightCol.set}
            onReset={() => rightCol.reset(leftCol.width)}
            autoFit={false}
            className="-left-1.5"
          />
          {tabs}
          <div
            id="designer-pane"
            role="tabpanel"
            aria-labelledby={`tab-${tab}`}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line"
          >
            {body}
          </div>
        </section>
      </div>
    )
  return (
    <div
      data-testid="alerts-editor"
      className="flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1 max-[899px]:pb-[calc(64px+env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <Icon size={18} className="shrink-0 text-icon" aria-hidden="true" />
        {eventSelect}
        <div className="min-w-0 flex-1 max-[899px]:order-5 max-[899px]:basis-full">
          {variationTabs}
        </div>
      </div>
      <div className="relative min-h-0 bg-inset p-3 min-[900px]:grid min-[900px]:h-[min(64dvh,620px)] min-[900px]:grid-cols-[minmax(0,1fr)_clamp(268px,27vw,356px)] min-[900px]:gap-5 min-[900px]:p-5">
        <div className="relative aspect-video w-full min-[900px]:aspect-auto min-[900px]:h-full min-[900px]:min-h-0">
          {preview}
        </div>
        <section
          ref={inspectorRef}
          aria-label="Inspector"
          className={cx(
            'flex flex-col overflow-hidden border border-line-strong bg-surface-1 shadow-pop',
            'min-[900px]:h-full min-[900px]:min-h-0 min-[900px]:rounded-panel',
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
              {body}
            </div>
          )}
          {phone && <div className="border-t border-line">{tabs}</div>}
        </section>
      </div>
      <Timeline look={look} set={setLook} tick={tick} onCommit={onReplay} />
      <div ref={testBarRef} className="border-t border-line px-3 py-2.5">
        {testBar}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ A3: guided view

const STEPS = [
  { id: 'look', label: 'Look', sub: 'Pick a frame, a layout and a picture', icon: Palette },
  { id: 'text', label: 'Text', sub: 'What it says and how it looks', icon: TextAa },
  {
    id: 'sound',
    label: 'Sound',
    sub: 'A sound, and whether to read messages aloud',
    icon: SpeakerHigh,
  },
  { id: 'motion', label: 'Motion', sub: 'How it comes in and goes out', icon: Sparkle },
] as const

function GuidedView({
  ev,
  onEv,
  ruleOpen,
  draft,
  testBar,
  preview,
  props,
  variationTabs,
  motion,
  brand,
  saving,
  onSave,
  when,
  customCode,
  sendButton,
}: {
  sendButton: React.ReactNode
  ev: EventKey
  ownKey: EventKey
  onEv: (k: EventKey) => void
  /** A custom rule is open: no event is. */
  ruleOpen: boolean
  draft: AlertDesign
  testBar: React.ReactNode
  preview: React.ReactNode
  props: SectionProps
  variationTabs: React.ReactNode
  motion: MotionStage
  onReplay: () => void
  brand: React.ReactNode
  saving?: boolean
  onSave: () => void
  when: React.ReactNode
  customCode: React.ReactNode
}) {
  const [advanced, setAdvanced] = useState(false)
  const [step, setStep] = useState(0)
  const [done, setDone] = useState<Set<number>>(new Set())
  const cards = useRef<(HTMLElement | null)[]>([])
  const mobileBarRef = useRef<HTMLDivElement>(null)
  useToastAvoid(mobileBarRef)
  const p = { ...props, advanced }
  const goTo = (i: number, scroll: boolean) => {
    if (i > step)
      setDone((d) => new Set([...d, ...Array.from({ length: i - step }, (_, k) => step + k)]))
    setStep(i)
    if (scroll)
      requestAnimationFrame(() =>
        cards.current[i]?.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        }),
      )
  }
  useEffect(() => setStep((s) => s), [ev])
  const last = step === STEPS.length - 1
  return (
    <div className="flex flex-col gap-4 pb-[calc(72px)] lg:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-xl font-extrabold tracking-tight">
          Make your {EVENT_LABEL[ev].toLowerCase()} alert
        </h2>
        <span className="flex-1" />
        <div className="flex h-10 items-center gap-2.5 rounded-full border border-line bg-surface-1 pr-1.5 pl-3">
          <Switch checked={advanced} onChange={setAdvanced} label="Advanced" />
        </div>
      </div>
      <div
        role="group"
        aria-label="Which event is this for?"
        className="fc-focus-inset -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {EVENT_KEYS.map((k) => {
          const I = EVENT_ICON[k]
          return (
            <button
              key={k}
              type="button"
              aria-pressed={!ruleOpen && k === ev}
              onClick={() => onEv(k)}
              className={cx(
                'fc-press inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[14.5px] font-medium',
                !ruleOpen && k === ev
                  ? 'fc-picked border-transparent'
                  : 'border-line text-text-2 hover:border-line-strong',
                !draft.content.events[k] && 'border-dashed',
              )}
            >
              <I size={15} />
              {EVENT_LABEL[k]}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <div className="flex min-w-0 flex-col gap-2.5 max-lg:order-2">
          {variationTabs}
          <nav
            aria-label="Steps"
            className="fc-focus-inset flex gap-1.5 overflow-x-auto [scrollbar-width:none]"
          >
            {STEPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-current={i === step ? 'step' : undefined}
                onClick={() => goTo(i, false)}
                className={cx(
                  'flex min-h-10 flex-1 shrink-0 items-center gap-2 rounded-full border pr-3.5 pl-2 text-[14.5px] font-semibold',
                  i === step
                    ? 'border-accent-text bg-accent-soft text-text'
                    : 'border-line bg-surface-1 text-text-3',
                )}
              >
                <span
                  className={cx(
                    'grid size-6 place-items-center rounded-full font-mono text-[13.5px] font-bold',
                    done.has(i) && i !== step
                      ? 'bg-btn-primary text-on-btn-primary'
                      : i === step
                        ? 'bg-accent-text text-bg'
                        : 'bg-surface-3 text-text-2',
                  )}
                >
                  {done.has(i) && i !== step ? <Check size={13} weight="bold" /> : i + 1}
                </span>
                {s.label}
              </button>
            ))}
          </nav>
          {STEPS.map((s, i) => {
            const open = i === step
            return (
              <section
                key={s.id}
                ref={(el) => void (cards.current[i] = el)}
                aria-labelledby={`card-${s.id}`}
                className="overflow-hidden rounded-[18px] border border-line bg-surface-1"
              >
                <h3 className="m-0">
                  <button
                    type="button"
                    id={`card-${s.id}`}
                    aria-expanded={open}
                    aria-controls={`card-body-${s.id}`}
                    onClick={() => goTo(i, false)}
                    className="flex min-h-16 w-full items-center gap-3 px-4 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--fc-accent-text)] focus-visible:outline-none"
                  >
                    <span
                      className={cx(
                        'grid size-9 shrink-0 place-items-center rounded-[10px]',
                        open
                          ? 'bg-[color-mix(in_srgb,var(--fc-accent)_16%,transparent)] text-molten-text'
                          : 'bg-surface-3 text-text-2',
                      )}
                    >
                      <s.icon size={20} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <b className="font-display text-[18px] font-bold tracking-tight text-text">
                        {s.label}
                      </b>
                      <span className="truncate text-[14.5px] text-text-3" title={s.sub}>
                        {s.sub}
                      </span>
                    </span>
                  </button>
                </h3>
                {open && (
                  <div id={`card-body-${s.id}`} className="flex flex-col gap-4 px-4 pt-1 pb-4">
                    {s.id === 'look' && <StylePicker ev={ev} look={p.look} set={p.set} />}
                    {s.id === 'look' && <LookSection {...p} />}
                    {s.id === 'text' && <TextSection {...p} />}
                    {s.id === 'text' && advanced && <StyleSection {...p} />}
                    {s.id === 'sound' && <SoundSection {...p} />}
                    {s.id === 'motion' && <MotionSection {...p} stage={motion} timing={advanced} />}
                    {s.id === 'motion' && advanced && (
                      <div className="flex flex-col gap-3 rounded-[14px] border border-dashed border-line-strong bg-surface-2 p-3.5">
                        <span className="font-mono text-[13.5px] font-semibold text-accent-text">
                          Advanced
                        </span>
                        {when}
                        <CssSection {...p} />
                        {customCode}
                      </div>
                    )}
                    <div className="flex justify-end">
                      {i < STEPS.length - 1 ? (
                        <Button variant="secondary" onClick={() => goTo(i + 1, true)}>
                          Next: {STEPS[i + 1]?.label}
                          <CaretRight size={15} />
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          icon={<Check size={16} />}
                          busy={Boolean(saving)}
                          onClick={onSave}
                        >
                          Save alert
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )
          })}
        </div>
        <aside
          aria-label="Preview"
          className="flex flex-col gap-2.5 lg:sticky lg:top-[calc(var(--fc-top,56px)+16px)] max-lg:sticky max-lg:top-[var(--fc-top,56px)] max-lg:z-10 max-lg:-mx-4 max-lg:border-b max-lg:border-line max-lg:bg-bg max-lg:px-4 max-lg:py-2.5"
        >
          <div className="mx-auto w-full max-lg:max-w-[calc(32dvh*16/9)]">{preview}</div>
          <div className="max-lg:hidden">{testBar}</div>
          <div className="max-lg:hidden">{brand}</div>
        </aside>
      </div>
      <div className="flex flex-col gap-2 lg:hidden">{brand}</div>
      <div className="lg:hidden">{testBar}</div>
      <div
        ref={mobileBarRef}
        className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-line bg-surface-1 px-4 py-2.5 lg:hidden"
      >
        {sendButton}
        <Button
          variant="secondary"
          busy={last && Boolean(saving)}
          onClick={() => (last ? onSave() : goTo(step + 1, true))}
        >
          {last ? 'Save alert' : `Next: ${STEPS[step + 1]?.label}`}
        </Button>
      </div>
    </div>
  )
}

export function errorText(e: unknown): string {
  return errorSentence(e)
}
