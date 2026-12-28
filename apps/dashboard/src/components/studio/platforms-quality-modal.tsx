import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  ArrowRight,
  Broadcast,
  CaretLeft,
  CheckCircle,
  Clock,
  DotsSixVertical,
  Lightning,
  LockSimple,
  Plus,
  Prohibit,
  Pulse,
  Trash,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import {
  ApiError,
  describeError,
  goingTo,
  type Canvas,
  type DestinationQuality,
  type DestinationView,
  type GoLiveQualityOptionsResponse,
  type GoLiveView,
} from '@ferrocast/api'
import {
  Button,
  IconButton,
  InfoTip,
  Skeleton,
  Switch,
  cx,
  lockPageScroll,
  notifyPreviewOverlays,
  usePreviewHole,
} from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { useMode } from '../../lib/mode'
import { ProtectionRule } from './golive-advanced'
import {
  AddDestinationFormBody,
  Logo,
  ReachLine,
  platformTileTone,
  useAddDestinationState,
  usePlatformsListController,
} from './platform-shared'
import {
  buildMatchMainComparison,
  buildModalModel,
  buildQualitySummaryText,
  clampDraftToHardLimits,
  evaluateModalDraft,
  formatEditorHeaderStatus,
  formatModalRate,
  formatModalResFps,
  initialDraftFromModel,
  MAX_CUSTOM_KBPS,
  mapQualityApiError,
  refusedByEngine,
  sameQuality,
  toDestinationQualityPayload,
  type ApiQualityErrorInfo,
  type ModalDraft,
  type ModalEvaluation,
  type ModalModel,
} from './quality-modal-model'

export { useQualityOptions } from './platform-shared'

export interface PlatformsQualityModalProps {
  open: boolean
  onClose: () => void
  view: GoLiveView
  onSaved: () => void
  onUpdated?: ((nextView: GoLiveView) => void) | undefined
  onProtect?: ((on: boolean) => void) | undefined
  onOptimisticSwitch?: ((destId: string, label: string | null) => void) | undefined
  initialDestId?: string | null | undefined
  initialMode?: 'editor' | 'add' | undefined
  addCanvas?: Canvas | undefined
  canvasFilter?: Canvas | 'all' | undefined
  triggerEl?: HTMLElement | null | undefined
  usesObs: boolean
  isRemote?: boolean | undefined
  videoKbps?: number | undefined
  audioKbps?: number | undefined
  optionsResponse: GoLiveQualityOptionsResponse | null
  loading: boolean
  error: string | null
  onReloadOptions: () => void
}

/** An on/off setting edited in the window: shown as edited until Apply sends it. */
function useStagedFlag(live: boolean) {
  const [staged, setStaged] = useState<boolean | null>(null)
  // What was last sent, until the view the engine reports catches up with it.
  const [sent, setSent] = useState<boolean | null>(null)
  useEffect(() => setSent(null), [live])
  const base = sent ?? live
  return {
    value: staged ?? base,
    dirty: staged !== null && staged !== base,
    stage: setStaged,
    committed: (v: boolean) => {
      setStaged(null)
      setSent(v)
    },
    reset: () => {
      setStaged(null)
      setSent(null)
    },
  }
}

/** One thing Apply could not save, said plainly. */
interface ApplyIssue {
  key: string
  label: string
  message: string
  hint: string | null
}

/** A platform whose quality was edited, with what it takes to send it. */
interface QualityPlan {
  dest: DestinationView
  model: ModalModel
  draft: ModalDraft
  ev: ModalEvaluation
}

function useIsCompactModal(): boolean {
  const query = '(max-width: 820px)'
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query)
    const update = () => setCompact(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return compact
}

export function PlatformsQualityModal({
  open,
  onClose,
  view,
  onSaved,
  onUpdated,
  onProtect,
  onOptimisticSwitch,
  initialDestId,
  initialMode = 'editor',
  addCanvas = 'main',
  canvasFilter = 'all',
  triggerEl,
  usesObs,
  isRemote = false,
  videoKbps,
  audioKbps,
  optionsResponse,
  loading,
  error,
  onReloadOptions,
}: PlatformsQualityModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const wasOpenRef = useRef(false)
  const lastActiveRef = useRef<HTMLElement | null>(null)
  const userEditedRef = useRef(false)
  const isCompact = useIsCompactModal()
  const [studioMode] = useMode('studio')

  const ctrl = usePlatformsListController({
    view,
    onSaved,
    onProtect,
    canvas: canvasFilter,
    videoKbps,
    audioKbps,
    usesObs,
    // The window saves everything at once with its one Apply.
    deferred: true,
  })
  const protect = useStagedFlag(view.protect)
  const autoQuality = useStagedFlag(view.auto_quality)

  const defaultSelectedId = useMemo(() => {
    if (initialDestId && ctrl.merged.some((d) => d.id === initialDestId)) return initialDestId
    return ctrl.merged.find((d) => d.enabled)?.id ?? ctrl.merged[0]?.id ?? null
  }, [initialDestId, ctrl.merged])

  const [selectedId, setSelectedId] = useState<string | null>(defaultSelectedId)
  const [rightView, setRightView] = useState<'editor' | 'add'>(initialMode)
  const [mobileStep, setMobileStep] = useState<'list' | 'editor'>(() =>
    initialMode === 'add' || (isCompact && Boolean(initialDestId)) ? 'editor' : 'list',
  )
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<ApiQualityErrorInfo | null>(null)
  const [clampNotice, setClampNotice] = useState<string | null>(null)
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)
  // What the last Apply could not save, and the quality errors by platform (the editor shows its
  // own platform's).
  const [issues, setIssues] = useState<ApplyIssue[]>([])
  const failedQualityRef = useRef<Record<string, ApiQualityErrorInfo>>({})
  const [failedIds, setFailedIds] = useState<string[]>([])
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [sliderShaking, setSliderShaking] = useState(false)
  const [addTarget, setAddTarget] = useState<Canvas>(addCanvas)
  const [kbpsText, setKbpsText] = useState<string | null>(null)
  // One number per time the dialog opens: a result for a closed session never speaks for a new one.
  const sessionRef = useRef(0)
  const [openEpoch, setOpenEpoch] = useState(0)
  // Edits not applied yet, kept per platform while the dialog is open.
  const draftsRef = useRef<Record<string, ModalDraft>>({})
  // What the engine last accepted, per platform, until the options feed catches up.
  const [accepted, setAccepted] = useState<Record<string, DestinationQuality>>({})
  const selectedIdRef = useRef<string | null>(null)
  const sliderTimerRef = useRef<number | undefined>(undefined)
  const radioRefs = useRef<Record<'match' | 'own', HTMLButtonElement | null>>({
    match: null,
    own: null,
  })
  const dismissAskRef = useRef(ctrl.saver.dismissAsk)
  dismissAskRef.current = ctrl.saver.dismissAsk

  // Initialize selection and mobile step only on open transition or explicit target change,
  // never resetting user navigation when background GoLive frames refresh `view`.
  const prevInitRef = useRef<{
    open: boolean
    destId: string | null | undefined
    mode: 'editor' | 'add'
  }>({ open: false, destId: initialDestId, mode: initialMode })

  const resetAddRef = useRef<() => void>(() => undefined)
  // Puts everything edited and not applied back as the engine has it.
  const resetStagedRef = useRef<() => void>(() => undefined)
  const onReloadOptionsRef = useRef(onReloadOptions)
  onReloadOptionsRef.current = onReloadOptions

  useEffect(() => {
    const prev = prevInitRef.current
    const becameOpen = open && !prev.open
    const explicitTargetChanged =
      open && (prev.destId !== initialDestId || prev.mode !== initialMode)
    prevInitRef.current = { open, destId: initialDestId, mode: initialMode }

    if (!open && prev.open) {
      // Closing ends the session: a question still waiting and any late result are dropped.
      sessionRef.current += 1
      dismissAskRef.current()
      // The next time it opens, the add form starts empty and no older add can act on it.
      resetAddRef.current()
    }
    if (becameOpen) {
      sessionRef.current += 1
      draftsRef.current = {}
      resetStagedRef.current()
      setAccepted({})
      setOpenEpoch((n) => n + 1)
      onReloadOptionsRef.current()
    }
    if (!becameOpen && !explicitTargetChanged) return
    setAddTarget(
      initialMode === 'add' ? addCanvas : canvasFilter === 'vertical' ? 'vertical' : 'main',
    )
    setRightView(initialMode)
    if (initialDestId) {
      setSelectedId(initialDestId)
      setMobileStep(isCompact ? 'editor' : 'list')
    } else if (initialMode === 'add') {
      setMobileStep(isCompact ? 'editor' : 'list')
    } else {
      setSelectedId(defaultSelectedId)
      setMobileStep('list')
    }
    setConfirmRemoveId(null)
    setApiError(null)
    setClampNotice(null)
    setAppliedNotice(null)
    setIssues([])
    setConfirmDiscard(false)
    failedQualityRef.current = {}
    setFailedIds([])
    userEditedRef.current = false
  }, [open, initialDestId, initialMode, defaultSelectedId, isCompact, addCanvas, canvasFilter])

  // Ensure selectedId stays valid if a custom destination is removed or added.
  useEffect(() => {
    if (!open) return
    if (selectedId && ctrl.merged.some((d) => d.id === selectedId)) return
    setSelectedId(ctrl.merged.find((d) => d.enabled)?.id ?? ctrl.merged[0]?.id ?? null)
  }, [open, selectedId, ctrl.merged])

  const selectedDest = useMemo(
    () => ctrl.merged.find((d) => d.id === selectedId) ?? ctrl.merged[0] ?? null,
    [ctrl.merged, selectedId],
  )

  const selectedDestOpts = selectedDest
    ? (optionsResponse?.destinations?.[selectedDest.id] ?? null)
    : null

  const model = useMemo(() => {
    if (!selectedDest) return null
    const acceptedQuality = accepted[selectedDest.id] ?? null
    return buildModalModel({
      dest: selectedDest,
      destOpts: selectedDestOpts,
      response: optionsResponse,
      accepted: acceptedQuality,
    })
  }, [selectedDest, selectedDestOpts, optionsResponse, accepted])

  selectedIdRef.current = selectedDest?.id ?? null

  // Once the options feed reports the accepted choice itself, it speaks for it again.
  useEffect(() => {
    setAccepted((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [id, q] of Object.entries(prev)) {
        const cur = optionsResponse?.destinations?.[id]?.current
        if (cur && sameQuality(cur, q)) {
          delete next[id]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [optionsResponse])

  const [draft, setDraft] = useState<ModalDraft>(() =>
    model
      ? initialDraftFromModel(model)
      : { matchMain: true, width: 1920, height: 1080, fps: 60, kbps: 6000, codec: null },
  )

  // Follow the engine while nothing is edited; keep each platform's own edits while the dialog is
  // open, and start clean every time it opens.
  const prevDestIdRef = useRef<string | null>(selectedDest?.id ?? null)
  const prevQualitySigRef = useRef<string>('')
  const prevEpochRef = useRef(openEpoch)
  const draftRef = useRef<ModalDraft | null>(null)
  const currentQualitySig = model
    ? `${model.dest.id}:${JSON.stringify(model.saved)}:${model.savedIsFresh}:${(() => {
        const r = model.savedIsFresh
          ? model.dest.resolved_quality
          : (model.destOpts?.resolved ?? model.dest.resolved_quality)
        return r ? `${r.width}x${r.height}@${r.fps}:${r.kbps}:${r.auto_fitted}` : ''
      })()}`
    : 'none'

  useLayoutEffect(() => {
    if (!model) return
    const destChanged = prevDestIdRef.current !== model.dest.id
    const reopened = prevEpochRef.current !== openEpoch
    const engineSynced = prevQualitySigRef.current !== currentQualitySig
    if (destChanged || reopened || (!userEditedRef.current && engineSynced)) {
      if (destChanged && userEditedRef.current && prevDestIdRef.current && draftRef.current) {
        draftsRef.current[prevDestIdRef.current] = draftRef.current
      }
      prevDestIdRef.current = model.dest.id
      prevQualitySigRef.current = currentQualitySig
      prevEpochRef.current = openEpoch
      const kept = destChanged && !reopened ? draftsRef.current[model.dest.id] : undefined
      setDraft(kept ?? initialDraftFromModel(model))
      setKbpsText(null)
      if (destChanged || reopened) {
        userEditedRef.current = Boolean(kept)
        setApiError(failedQualityRef.current[model.dest.id] ?? null)
        setClampNotice(null)
        setAppliedNotice(null)
      }
    }
  }, [model, currentQualitySig, openEpoch])

  draftRef.current = draft

  usePreviewHole(dialogRef, {
    active: open,
    deps: [
      selectedDest?.id,
      rightView,
      mobileStep,
      draft.matchMain,
      confirmRemoveId,
      apiError?.kind,
    ],
  })

  // Manage native <dialog> lifecycle and focus return without nested dialogs.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true
      // Safari and WKWebView do not focus a button on click, so activeElement is then the body:
      // the trigger the caller passed wins, and it is kept because callers clear it on close.
      lastActiveRef.current =
        triggerEl ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          try {
            dialog.showModal()
          } catch {
            dialog.setAttribute('open', '')
          }
        } else {
          dialog.setAttribute('open', '')
        }
      }
      // The step the dialog opens on, worked out here so it never reads the previous session's.
      const openStep = isCompact && (initialDestId || initialMode === 'add') ? 'editor' : 'list'
      requestAnimationFrame(() => {
        const preferred =
          dialog.querySelector<HTMLElement>(
            isCompact && openStep === 'list'
              ? '[data-select-platform], button:not([disabled])'
              : '.fc-om-pane-r [role="radio"][aria-checked="true"], .fc-om-pane-r button:not([disabled]), .fc-om-pane-l [data-select-platform], button:not([disabled])',
          ) ?? dialog
        preferred.focus({ preventScroll: true })
        // WebKit may still scroll the sliding dialog to the focused control.
        dialog.scrollTop = 0
      })
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close()
        else dialog.removeAttribute('open')
      }
      const back =
        lastActiveRef.current && document.contains(lastActiveRef.current)
          ? lastActiveRef.current
          : triggerEl && document.contains(triggerEl)
            ? triggerEl
            : null
      back?.focus({ preventScroll: true })
    }
  }, [open, triggerEl, isCompact, initialDestId, initialMode])

  // On a phone the two panes are steps: after one changes, focus goes to where the person now is.
  const prevStepRef = useRef({ step: mobileStep, view: rightView })
  useEffect(() => {
    const prev = prevStepRef.current
    prevStepRef.current = { step: mobileStep, view: rightView }
    const dialog = dialogRef.current
    if (!open || !isCompact || !dialog) return
    if (prev.step === mobileStep && prev.view === rightView) return
    const id = window.requestAnimationFrame(() => {
      const target =
        mobileStep === 'editor'
          ? dialog.querySelector<HTMLElement>(
              '.fc-om-pane-r [data-pane-focus], .fc-om-pane-r button:not([disabled]), .fc-om-pane-r input:not([disabled])',
            )
          : (dialog.querySelector<HTMLElement>(
              `[data-select-platform="${selectedIdRef.current ?? ''}"]`,
            ) ?? dialog.querySelector<HTMLElement>('.fc-om-pane-l button:not([disabled])'))
      target?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(id)
  }, [open, isCompact, mobileStep, rightView])

  useEffect(
    () => () => {
      window.clearTimeout(sliderTimerRef.current)
    },
    [],
  )

  // The page behind does not scroll while the dialog is open.
  useEffect(() => (open ? lockPageScroll() : undefined), [open])

  const liveForSelected = selectedDest
    ? selectedDest.canvas === 'vertical'
      ? view.vertical_live
      : view.live
    : false
  const ignoreLimits = Boolean(view.advanced?.ignore_service_limits)

  const evalResult = useMemo(() => {
    if (!model || !selectedDest) return null
    return evaluateModalDraft(model, draft, {
      dest: selectedDest,
      allDestinations: ctrl.merged,
      live: liveForSelected,
      budget: optionsResponse?.budget ?? view.encode_budget ?? null,
      ignoreServiceLimits: ignoreLimits,
    })
  }, [
    model,
    selectedDest,
    draft,
    ctrl.merged,
    liveForSelected,
    optionsResponse?.budget,
    view.encode_budget,
    ignoreLimits,
  ])

  const matchComparison = useMemo(
    () => (model ? buildMatchMainComparison(model, ignoreLimits) : null),
    [model, ignoreLimits],
  )

  // The one-tap fix after a refused quality: only when the client can tell what to change.
  const clampFix = useMemo(() => {
    if (!model || !evalResult) return null
    const fixed = evalResult.hardLimit?.fixedDraft ?? clampDraftToHardLimits(model, draft)
    const same =
      fixed.width === draft.width &&
      fixed.height === draft.height &&
      fixed.fps === draft.fps &&
      fixed.kbps === draft.kbps &&
      !draft.matchMain
    if (same) return null
    return {
      draft: fixed,
      label: `Use ${formatModalResFps(fixed.width, fixed.height, fixed.fps)} · ${formatModalRate(fixed.kbps)}`,
    }
  }, [model, evalResult, draft])

  const addState = useAddDestinationState({
    canvas: addTarget,
    onAdded: (createdId) => {
      onSaved()
      onReloadOptions()
      if (createdId) setSelectedId(createdId)
    },
    onClose: () => {
      setRightView('editor')
      if (isCompact) setMobileStep('list')
    },
  })

  resetAddRef.current = addState.reset

  const ffmpegDownloading =
    selectedDest?.canvas === 'vertical' &&
    view.cut.source === 'cut' &&
    view.cut.ffmpeg.state === 'downloading'
  const ffmpegPercent =
    selectedDest?.canvas === 'vertical' &&
    view.cut.source === 'cut' &&
    view.cut.ffmpeg.state === 'downloading'
      ? view.cut.ffmpeg.percent
      : undefined
  const activeLockedReason =
    (usesObs
      ? 'OBS sets the resolution, frame rate and bitrate. Change them in OBS, or switch Picture source to Ferrocast Studio.'
      : null) ??
    (isRemote ? 'Change destination quality from your PC.' : null) ??
    model?.lockedReason ??
    (ffmpegDownloading
      ? `Setting up vertical video${ffmpegPercent != null ? ` (${Math.round(ffmpegPercent)}%)` : ''}. Custom quality unlocks once ready.`
      : null)

  // A new edit: what the last Apply said about it no longer holds.
  // Counts the edits to the quality on show, so a save that finishes later never wipes a newer one.
  const qualityRevRef = useRef(0)
  const edited = () => {
    setAppliedNotice(null)
    setIssues([])
    failedQualityRef.current = {}
    setFailedIds([])
  }
  const commitDraft = (next: ModalDraft) => {
    edited()
    qualityRevRef.current += 1
    userEditedRef.current = true
    setKbpsText(null)
    setDraft(next)
    setApiError(null)
    setAppliedNotice(null)
    if (next.matchMain || next.kbps <= (model?.bitrateHardMaxKbps ?? next.kbps)) {
      setClampNotice(null)
    }
  }

  // The bitrate box was cleared or holds no real number: the draft still has the last good value,
  // which is not what the field shows, so nothing is sent until a number is typed.
  const bitrateBoxInvalid = kbpsText !== null && !(kbpsText.trim() !== '' && Number(kbpsText) > 0)
  const liveOf = (d: DestinationView) => (d.canvas === 'vertical' ? view.vertical_live : view.live)

  // Every platform whose quality was edited: the one on screen and those left earlier.
  const qualityPlans: QualityPlan[] = ctrl.merged.flatMap((d) => {
    const showing = d.id === selectedDest?.id
    const edited = showing ? draft : draftsRef.current[d.id]
    if (!edited) return []
    const m = showing
      ? model
      : buildModalModel({
          dest: d,
          destOpts: optionsResponse?.destinations?.[d.id] ?? null,
          response: optionsResponse,
          accepted: accepted[d.id] ?? null,
        })
    if (!m) return []
    const ev = evaluateModalDraft(m, edited, {
      dest: d,
      allDestinations: ctrl.merged,
      live: liveOf(d),
      budget: optionsResponse?.budget ?? view.encode_budget ?? null,
      ignoreServiceLimits: ignoreLimits,
    })
    return ev.isDirty ? [{ dest: d, model: m, draft: edited, ev }] : []
  })
  // A platform whose edit can't be sent: said by name, so it can be fixed or cancelled.
  const blockedPlan = qualityPlans.find((p) => !p.ev.canApply) ?? null
  const blockedWhy = blockedPlan
    ? (blockedPlan.ev.hardLimit?.reason ??
      blockedPlan.ev.engineBlock?.reason ??
      blockedPlan.model.lockedReason ??
      (blockedPlan.ev.budgetExceeded
        ? 'Your PC can’t run another separate encode.'
        : 'That quality can’t be sent right now.'))
    : null

  // Which rows carry an edit not applied yet.
  const unsavedIds = new Set<string>(qualityPlans.map((p) => p.dest.id))
  ctrl.merged.forEach((d, i) => {
    const was = ctrl.listBase.findIndex((b) => b.id === d.id)
    if (was !== i || ctrl.listBase[was]?.enabled !== d.enabled) unsavedIds.add(d.id)
  })
  const hasChanges = ctrl.listDirty || protect.dirty || autoQuality.dirty || qualityPlans.length > 0
  const unsavedNames = [
    ...ctrl.merged.filter((d) => unsavedIds.has(d.id)).map((d) => d.name),
    ...(protect.dirty ? ['upload protection'] : []),
    ...(autoQuality.dirty ? ['auto quality'] : []),
  ]
  const anySwitching = qualityPlans.some((p) => p.dest.switching_quality)
  const applyDisabled =
    !hasChanges ||
    bitrateBoxInvalid ||
    Boolean(blockedPlan) ||
    anySwitching ||
    (loading && !optionsResponse && qualityPlans.length > 0)

  // The engine takes a platform's quality; what it accepted is published whichever session is
  // showing now, and the draft is cleaned up only for the session that made the save.
  const sendQuality = async (
    plan: QualityPlan,
    session: number,
    overrideQuality?: DestinationQuality,
  ): Promise<{ ok: true } | { ok: false; error: ApiQualityErrorInfo }> => {
    const rev = qualityRevRef.current
    const destId = plan.dest.id
    const destName = plan.dest.name
    const payload = overrideQuality ?? toDestinationQualityPayload(plan.draft)
    // What the engine will send for the choice being saved: the custom numbers themselves, or
    // its own Match main result.
    const effective =
      payload.mode === 'custom' ? payload : (plan.model.sameAsMainResolved ?? plan.ev.effective)
    try {
      if (liveOf(plan.dest) && plan.dest.enabled) {
        onOptimisticSwitch?.(
          destId,
          `${formatModalResFps(effective.width, effective.height, effective.fps)} · ${formatModalRate(effective.kbps)}`,
        )
      }
      const nextView = await ctrl.api.setQuality(destId, payload)
      // The engine answered: the "Switching to ..." label ends unless it says it is still switching.
      if (!nextView.destinations.find((d) => d.id === destId)?.switching_quality) {
        onOptimisticSwitch?.(destId, null)
      }
      // The engine accepted it: publish that whichever session is showing now.
      setAccepted((prev) => ({ ...prev, [destId]: payload }))
      useLive.getState().setGoLiveView(nextView)
      onUpdated?.(nextView)
      onReloadOptions()
      onSaved()
      // The edit made while it was on its way stays edited: only what was sent is cleared.
      const edited = qualityRevRef.current !== rev && selectedIdRef.current === destId
      if (session === sessionRef.current && !edited) {
        delete draftsRef.current[destId]
        if (selectedIdRef.current === destId) userEditedRef.current = false
      }
      return { ok: true }
    } catch (e: unknown) {
      onOptimisticSwitch?.(destId, null)
      const error =
        e instanceof ApiError
          ? mapQualityApiError(e.code, e.message, destName)
          : mapQualityApiError(
              null,
              e instanceof Error ? e.message : 'Something went wrong.',
              destName,
            )
      return { ok: false, error }
    }
  }

  // One Apply for everything in the window, sent one step after another: the platform list, upload
  // protection, auto quality, then each platform's quality. A step that fails is named and stays
  // edited; the others are not held back by it.
  const handleApply = async (override?: { id: string; quality: DestinationQuality }) => {
    if (submitting) return
    if (!override && applyDisabled) return
    const plans = qualityPlans.slice()
    if (override && !plans.some((p) => p.dest.id === override.id)) {
      if (selectedDest?.id !== override.id || !model || !evalResult) return
      if (refusedByEngine(selectedDestOpts, override.quality)) return
      plans.push({ dest: selectedDest, model, draft, ev: evalResult })
    }
    const session = sessionRef.current
    const found: ApplyIssue[] = []
    const failedQuality: Record<string, ApiQualityErrorInfo> = {}
    const saved: string[] = []
    let asked = false
    setSubmitting(true)
    setApiError(null)
    setAppliedNotice(null)
    setIssues([])
    try {
      if (ctrl.listDirty) {
        try {
          const r = await ctrl.commitList()
          if (r === 'asked') asked = true
          else if (r === 'saved') saved.push('platforms')
        } catch (e: unknown) {
          const d = describeError(e)
          found.push({ key: 'list', label: 'Platforms', message: d.message, hint: d.hint })
        }
      }
      if (protect.dirty) {
        const on = protect.value
        try {
          const r = await ctrl.api.setProtect(on)
          protect.committed(r.protect)
          if (onProtect) onProtect(r.protect)
          else onSaved()
          saved.push('upload protection')
        } catch (e: unknown) {
          const d = describeError(e)
          found.push({
            key: 'protect',
            label: 'Upload protection',
            message: d.message,
            hint: d.hint,
          })
        }
      }
      if (autoQuality.dirty) {
        const on = autoQuality.value
        try {
          const r = await ctrl.api.setAutoQuality(on)
          autoQuality.committed(r.auto_quality)
          onSaved()
          saved.push('auto quality')
        } catch (e: unknown) {
          const d = describeError(e)
          found.push({ key: 'auto', label: 'Auto quality', message: d.message, hint: d.hint })
        }
      }
      for (const plan of plans) {
        const r = await sendQuality(
          plan,
          session,
          override?.id === plan.dest.id ? override.quality : undefined,
        )
        if (r.ok) saved.push(`${plan.dest.name} quality`)
        else {
          failedQuality[plan.dest.id] = r.error
          found.push({
            key: `quality:${plan.dest.id}`,
            label: `${plan.dest.name} quality`,
            message: r.error.title,
            hint: r.error.detail,
          })
        }
      }
    } finally {
      setSubmitting(false)
    }
    // A result for a closed session never speaks for a new one.
    if (session !== sessionRef.current) return
    failedQualityRef.current = failedQuality
    setFailedIds(Object.keys(failedQuality))
    const showing = selectedIdRef.current
    if (showing && failedQuality[showing]) setApiError(failedQuality[showing]!)
    setIssues(found)
    if (found.length === 0 && !asked) {
      // Opened from a platform's own row: done once it is saved.
      if (initialDestId) onClose()
      else if (saved.length > 0) setAppliedNotice(`Saved: ${saved.join(', ')}.`)
    }
  }

  // Closing with edits not applied asks first; Cancel is the answer already, and discards them.
  const discardAll = () => {
    resetStagedRef.current()
    setConfirmDiscard(false)
    setIssues([])
    onClose()
  }
  const requestClose = () => {
    if (submitting || !hasChanges) {
      onClose()
      return
    }
    setConfirmDiscard(true)
  }
  resetStagedRef.current = () => {
    ctrl.discardList()
    protect.reset()
    autoQuality.reset()
    draftsRef.current = {}
    userEditedRef.current = false
    failedQualityRef.current = {}
    setFailedIds([])
    if (model) setDraft(initialDraftFromModel(model))
    setKbpsText(null)
  }
  // Nothing left to lose: the question goes away by itself.
  useEffect(() => {
    if (!hasChanges) setConfirmDiscard(false)
  }, [hasChanges])
  // Focus goes into the question when it opens and back to the window when it closes, so the
  // keyboard never lands on a button that is gone (Escape would then reach the browser's own
  // close, not ours).
  const keepEditingRef = useRef<HTMLButtonElement>(null)
  const wasAskingRef = useRef(false)
  useEffect(() => {
    if (confirmDiscard) keepEditingRef.current?.focus({ preventScroll: true })
    else if (wasAskingRef.current) {
      const dialog = dialogRef.current
      if (dialog && !dialog.contains(document.activeElement)) {
        dialog
          .querySelector<HTMLElement>('[data-apply-quality]:not(:disabled), [data-cancel-all]')
          ?.focus({ preventScroll: true })
      } else if (document.activeElement === document.body) {
        dialog?.querySelector<HTMLElement>('[data-cancel-all]')?.focus({ preventScroll: true })
      }
    }
    wasAskingRef.current = confirmDiscard
  }, [confirmDiscard])

  // Escape and the browser's own cancel take one step back at a time: an open tip, the question
  // about discarding, a question about the list, the add form, then the dialog.
  const stepBack = (): 'tip' | 'done' => {
    if (dialogRef.current?.querySelector('[aria-expanded="true"]')) return 'tip'
    if (confirmDiscard) {
      setConfirmDiscard(false)
    } else if (confirmRemoveId) {
      setConfirmRemoveId(null)
    } else if (ctrl.saver.ask) {
      ctrl.saver.dismissAsk()
    } else if (rightView === 'add') {
      handleCancel()
    } else {
      requestClose()
    }
    return 'done'
  }

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (e.key === 'Escape') {
      // An open tip handles its own Escape first.
      if (dialogRef.current?.querySelector('[aria-expanded="true"]')) return
      e.stopPropagation()
      e.preventDefault()
      stepBack()
      return
    }
    if (e.key === 'Tab' && dialogRef.current) {
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.closest('[inert]') &&
          el.getAttribute('aria-hidden') !== 'true' &&
          !el.hidden &&
          el.getClientRects().length > 0,
      )
      if (focusables.length === 0) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (
        e.shiftKey &&
        (document.activeElement === first || document.activeElement === dialogRef.current)
      ) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  // The add form's own Cancel.
  const handleCancel = () => {
    addState.reset()
    setRightView('editor')
    if (isCompact) setMobileStep('list')
  }

  const headerStatus = selectedDest ? formatEditorHeaderStatus(selectedDest, liveForSelected) : null
  const isSelectedBusy = submitting || Boolean(selectedDest?.switching_quality)
  const titleText = canvasFilter === 'vertical' ? 'Your vertical platforms' : 'Your platforms'
  const showBackInHeader = isCompact && (mobileStep === 'editor' || rightView === 'add')

  const confirmRemoveDest = confirmRemoveId
    ? (ctrl.merged.find((d) => d.id === confirmRemoveId) ?? null)
    : null

  return (
    <dialog
      ref={dialogRef}
      data-platforms-modal=""
      aria-modal="true"
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault()
        stepBack()
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) requestClose()
      }}
      onKeyDown={handleKeyDown}
      onAnimationEnd={() => notifyPreviewOverlays()}
      data-over-preview
      className="fc-golive-modal fc-om-dialog"
    >
      {open && (
        <div className="flex h-full min-h-0 flex-col bg-surface-1 text-text">
          {/* Unified Top Header (never clipped) */}
          <div className="fc-om-head">
            <div className="flex min-w-0 items-center gap-2">
              {showBackInHeader && (
                <IconButton
                  label="Back to platforms"
                  size="sm"
                  onClick={() => {
                    setConfirmRemoveId(null)
                    if (rightView === 'add') {
                      addState.reset()
                      setRightView('editor')
                    }
                    setMobileStep('list')
                  }}
                >
                  <CaretLeft size={16} weight="bold" />
                </IconButton>
              )}
              <h2
                id={headingId}
                className="truncate font-display text-[15px] font-bold text-text"
                title={titleText}
              >
                {titleText}
              </h2>
            </div>
            <IconButton label="Close" size="sm" onClick={requestClose}>
              <X size={16} />
            </IconButton>
          </div>

          {/* A question about the list (the upload may not carry it, or it is the last platform). It sits above both panes so it is seen on every step. */}
          {ctrl.saver.ask && (
            <div
              role="alert"
              data-save-question=""
              className="mx-5 mt-3 flex shrink-0 flex-col gap-2.5 rounded-[12px] border border-warn/45 bg-warn-soft/35 p-3.5"
            >
              <div className="flex items-start gap-2">
                <Warning
                  size={17}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-warn"
                  aria-hidden
                />
                <div className="min-w-0 text-[13px] leading-snug">
                  <p className="m-0 font-semibold text-text">
                    {ctrl.saver.last
                      ? 'Stop sending to your last platform?'
                      : 'Your upload may not carry this'}
                  </p>
                  <p className="m-0 mt-0.5 text-text-2">
                    {ctrl.saver.ask.message} {ctrl.saver.ask.hint} {ctrl.saver.askFailed ?? ''}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button size="xs" variant="outline" onClick={ctrl.saver.dismissAsk}>
                  {ctrl.saver.last ? 'Keep it on' : 'Not now'}
                </Button>
                <Button
                  size="xs"
                  variant={ctrl.saver.last ? 'danger' : 'primary'}
                  busy={ctrl.saver.askBusy}
                  onClick={ctrl.saver.confirmAsk}
                >
                  {ctrl.saver.last ? 'Stop sending' : 'Add it anyway'}
                </Button>
              </div>
            </div>
          )}

          {/* Closing with edits not applied: asked here, in the window, never in a second dialog. */}
          {confirmDiscard && (
            <div
              role="alert"
              data-discard-question=""
              className="mx-5 mt-3 flex shrink-0 flex-col gap-2.5 rounded-[12px] border border-warn/45 bg-warn-soft/35 p-3.5"
            >
              <div className="min-w-0 text-[13px] leading-snug">
                <p className="m-0 font-semibold text-text">Discard changes?</p>
                <p className="m-0 mt-0.5 text-text-2">
                  {unsavedNames.length > 0
                    ? `Not applied yet: ${unsavedNames.join(', ')}.`
                    : 'What you changed has not been applied.'}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  ref={keepEditingRef}
                  size="xs"
                  variant="outline"
                  onClick={() => setConfirmDiscard(false)}
                >
                  Keep editing
                </Button>
                <Button size="xs" variant="danger" onClick={discardAll}>
                  Discard
                </Button>
              </div>
            </div>
          )}

          {/* What Apply could not save, by name; the rest was saved. */}
          {issues.length > 0 && (
            <div
              role="alert"
              data-apply-issues=""
              className="mx-5 mt-3 flex shrink-0 flex-col gap-1.5 rounded-[12px] border border-danger/45 bg-danger-soft/35 p-3.5 text-[13px] leading-snug"
            >
              <p className="m-0 flex items-center gap-2 font-semibold text-text">
                <Warning size={16} weight="fill" className="shrink-0 text-danger" aria-hidden />
                Some changes did not save
              </p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-text-2">
                {issues.map((i) => (
                  <li key={i.key}>
                    <b className="font-semibold text-text">{i.label}:</b> {i.message}
                    {i.hint ? ` ${i.hint}` : ''}
                  </li>
                ))}
              </ul>
              <p className="m-0 text-text-2">They are still edited here. Fix them, or Cancel.</p>
            </div>
          )}

          {/* Two-Pane Body (Side-by-side Desktop, Smooth 2-Step Drawer <= 820px) */}
          <div className="fc-om-stage">
            <div className="fc-om-panes" data-step={mobileStep}>
              {/* LEFT PANE: Platform List & Global Toggles */}
              <div
                className="fc-om-pane-l"
                inert={isCompact && mobileStep === 'editor' ? true : undefined}
              >
                <div className="fc-om-ltools">
                  <p className="m-0 min-w-0 flex-1 text-[12px] leading-snug text-text-3">
                    Drag to set what pauses first: bottom pauses first.
                  </p>
                  <Button
                    size="xs"
                    variant="outline"
                    icon={<Plus size={13} />}
                    aria-label="Add a destination"
                    disabled={isRemote}
                    title={isRemote ? 'Add a destination from your PC.' : undefined}
                    onClick={() => {
                      addState.reset()
                      setAddTarget(canvasFilter === 'vertical' ? 'vertical' : 'main')
                      setConfirmRemoveId(null)
                      setRightView('add')
                      if (isCompact) setMobileStep('editor')
                    }}
                  >
                    Add a destination
                  </Button>
                </div>

                <ul className="fc-om-list" aria-label="Platforms, top first">
                  {ctrl.merged.map((d, i) => {
                    const selected = rightView === 'editor' && selectedDest?.id === d.id
                    const destLive = d.canvas === 'vertical' ? view.vertical_live : view.live
                    const tone = platformTileTone(d, destLive)
                    const destOpts = optionsResponse?.destinations?.[d.id]
                    const sameResolved =
                      destOpts?.options.find((o) => o.quality.mode === 'same_as_main')?.resolved ??
                      destOpts?.resolved ??
                      null
                    const baseSummary = buildQualitySummaryText(
                      d,
                      ctrl.usesObs,
                      undefined,
                      sameResolved
                        ? {
                            width: sameResolved.width,
                            height: sameResolved.height,
                            fps: sameResolved.fps,
                            kbps: sameResolved.kbps,
                            auto_fitted: Boolean(
                              destOpts?.options.find((o) => o.quality.mode === 'same_as_main')
                                ?.auto_fitted ?? d.resolved_quality?.auto_fitted,
                            ),
                          }
                        : null,
                    )
                    const rowQualityLine = d.enabled ? baseSummary : `Off · ${baseSummary}`

                    return (
                      <li
                        key={d.id}
                        data-platform-tile={d.id}
                        data-selected={selected ? 'true' : undefined}
                        draggable
                        onDragStart={() => (ctrl.dragged.current = i)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (ctrl.dragged.current !== null) {
                            edited()
                            ctrl.move(ctrl.dragged.current, i)
                          }
                          ctrl.dragged.current = null
                        }}
                        className={cx('fc-om-row', selected && 'is-selected')}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <button
                            type="button"
                            className="grid size-7 shrink-0 cursor-grab place-items-center rounded-[6px] text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                            aria-label={`Move ${d.name}: arrow up or down`}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') edited()
                              ctrl.onGripKey(i)(e)
                            }}
                          >
                            <DotsSixVertical size={15} aria-hidden />
                          </button>

                          <button
                            type="button"
                            data-select-platform={d.id}
                            aria-current={selected ? 'true' : undefined}
                            onClick={() => {
                              setConfirmRemoveId(null)
                              setRightView('editor')
                              setSelectedId(d.id)
                              if (isCompact) setMobileStep('editor')
                            }}
                            className="fc-om-row-select"
                          >
                            <Logo kind={d.kind} size={26} />
                            <span className="min-w-0 flex-1 text-left">
                              <span className="flex items-center gap-1.5">
                                <b
                                  className="truncate text-[13.5px] font-semibold text-text"
                                  title={d.name}
                                >
                                  {d.name}
                                </b>
                                {d.canvas === 'vertical' && (
                                  <span className="rounded-full bg-surface-3 px-1.5 py-px text-[10px] font-semibold text-text-2">
                                    Vertical
                                  </span>
                                )}
                                {failedIds.includes(d.id) ? (
                                  <span
                                    role="img"
                                    aria-label="Did not save"
                                    title="Did not save"
                                    data-unsaved={d.id}
                                    className="size-2 shrink-0 rounded-full bg-danger"
                                  />
                                ) : unsavedIds.has(d.id) ? (
                                  <span
                                    role="img"
                                    aria-label="Changes not applied yet"
                                    title="Changes not applied yet"
                                    data-unsaved={d.id}
                                    className="size-2 shrink-0 rounded-full bg-accent-text"
                                  />
                                ) : null}
                                {d.enabled &&
                                  (tone.word === 'Live' ||
                                    tone.word === 'Reconnecting' ||
                                    tone.word === 'Failed') && (
                                    <span
                                      className={cx(
                                        'rounded-full px-1.5 py-px text-[10px] font-semibold',
                                        tone.badgeCls,
                                      )}
                                    >
                                      {tone.word}
                                    </span>
                                  )}
                              </span>
                              <span
                                data-row-quality={d.id}
                                className="block truncate text-[12px] text-text-2 tabular-nums"
                                title={rowQualityLine}
                              >
                                {rowQualityLine}
                              </span>
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            {(d.kind === 'custom' || d.connected) && (
                              <Button
                                size="xs"
                                variant="ghost"
                                aria-label={`Test connection to ${d.name}`}
                                title={`Test connection to ${d.name}`}
                                busy={ctrl.busy === `test:${d.id}`}
                                onClick={() => ctrl.test(d)}
                              >
                                <Pulse size={14} aria-hidden />
                              </Button>
                            )}
                            {d.kind === 'custom' && !isRemote && (
                              <IconButton
                                size="xs"
                                variant="ghost"
                                label={`Remove ${d.name}`}
                                disabled={ctrl.busy === `rm:${d.id}`}
                                onClick={() => {
                                  setConfirmRemoveId(d.id)
                                  if (isCompact) setMobileStep('editor')
                                }}
                              >
                                <Trash size={14} />
                              </IconButton>
                            )}
                            <Switch
                              label={`Stream to ${d.name}`}
                              hideLabel
                              checked={d.enabled}
                              disabled={
                                ctrl.busy === 'order' ||
                                (!d.enabled &&
                                  (Boolean(d.blocked) || (d.kind !== 'custom' && !d.connected)))
                              }
                              onChange={(on) => {
                                edited()
                                ctrl.toggle(d.id, on)
                              }}
                            />
                          </div>
                        </div>

                        {ctrl.tests[d.id] !== undefined && (
                          <ReachLine r={ctrl.tests[d.id]!} className="mt-1.5 pl-0 sm:pl-[92px]" />
                        )}
                      </li>
                    )
                  })}
                </ul>

                <div className="fc-om-lfoot">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[12.5px]">
                    <b className="font-semibold text-text">{goingTo(ctrl.merged)}.</b>
                    {ctrl.uploadSummary && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-text-2">{ctrl.uploadSummary.line}</span>
                        <InfoTip label="Why upload adds up">{ctrl.uploadSummary.detail}</InfoTip>
                      </div>
                    )}
                  </div>

                  {canvasFilter !== 'vertical' && (
                    <div className="flex flex-col gap-2.5 pt-1">
                      <Switch
                        label="Upload protection"
                        description="If your upload can’t carry every platform, the bottom one pauses for a while so the ones above stay smooth."
                        checked={protect.value}
                        disabled={submitting}
                        onChange={(on) => {
                          edited()
                          protect.stage(on)
                        }}
                      />
                      {studioMode === 'advanced' && protect.value && (
                        <ProtectionRule view={view} onSaved={onSaved} />
                      )}
                      <Switch
                        label="Auto quality"
                        description="If your upload struggles, the stream’s quality drops a little so it stays smooth, then comes back by itself."
                        checked={autoQuality.value}
                        disabled={submitting}
                        onChange={(on) => {
                          edited()
                          autoQuality.stage(on)
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT PANE: Quality Editor or Inline Add / Confirm */}
              <div
                className="fc-om-pane-r"
                inert={isCompact && mobileStep === 'list' ? true : undefined}
              >
                {/* Inline Remove Custom Destination Confirm (replaces nested Remove dialog) */}
                {confirmRemoveDest && (
                  <div
                    role="alert"
                    className="mx-5 mt-4 flex flex-col gap-2.5 rounded-[12px] border border-danger/45 bg-danger-soft/35 p-3.5"
                  >
                    <div className="min-w-0 text-[13px] leading-snug">
                      <p className="m-0 font-semibold text-text">
                        Remove {confirmRemoveDest.name}?
                      </p>
                      <p className="m-0 mt-0.5 text-text-2">
                        It stops getting your stream, and its stream key is deleted from this
                        computer.
                      </p>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="xs" variant="outline" onClick={() => setConfirmRemoveId(null)}>
                        Keep it
                      </Button>
                      <Button
                        size="xs"
                        variant="danger"
                        busy={ctrl.busy === `rm:${confirmRemoveDest.id}`}
                        onClick={() =>
                          ctrl.remove(confirmRemoveDest, () => {
                            setConfirmRemoveId(null)
                            if (isCompact) setMobileStep('list')
                          })
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                )}

                {rightView === 'add' ? (
                  <>
                    <div className="fc-om-rhead">
                      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-text-2">
                        <Broadcast size={18} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="m-0 truncate text-[15px] font-semibold text-text">
                          Add a destination
                        </h3>
                        <p className="m-0 text-[12px] text-text-2">
                          Paste a server address and stream key
                        </p>
                      </div>
                    </div>
                    <div className="fc-om-rbody">
                      <AddDestinationFormBody state={addState} canvas={addTarget} />
                    </div>
                    <div className="fc-om-rfoot">
                      <span className="flex items-center gap-1.5 text-[12px] text-text-2">
                        <Clock size={14} aria-hidden />
                        Applies from your next stream.
                      </span>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={handleCancel}>
                          Cancel
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          busy={addState.busy === 'test'}
                          disabled={!addState.url.trim()}
                          onClick={addState.tryIt}
                        >
                          Test
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          busy={addState.busy === 'add'}
                          disabled={!addState.canAdd}
                          onClick={addState.submit}
                        >
                          {addState.submitLabel}
                        </Button>
                      </div>
                    </div>
                  </>
                ) : selectedDest && model && evalResult && matchComparison && headerStatus ? (
                  <>
                    <div className="fc-om-rhead">
                      <Logo kind={selectedDest.kind} size={36} />
                      <div className="min-w-0 flex-1">
                        <h3 className="m-0 truncate text-[15px] font-semibold text-text">
                          {selectedDest.name} quality
                        </h3>
                        <p className="m-0 mt-0.5 flex items-center gap-1.5 text-[12px] text-text-2">
                          {selectedDest.canvas === 'vertical' && <span>Upright picture ·</span>}
                          {headerStatus.tone === 'live' && (
                            <span
                              aria-hidden
                              className="inline-block size-2 rounded-full bg-[var(--fc-ok)]"
                            />
                          )}
                          <span
                            className={cx(
                              headerStatus.tone === 'live' && 'font-semibold text-[var(--fc-ok)]',
                              headerStatus.tone === 'work' &&
                                'font-semibold text-[var(--fc-accent-text)]',
                              headerStatus.tone === 'warn' && 'font-semibold text-[var(--fc-warn)]',
                              headerStatus.tone === 'bad' &&
                                'font-semibold text-[var(--fc-danger)]',
                            )}
                          >
                            {headerStatus.text}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="fc-om-rbody">
                      {error && (
                        <div
                          role="alert"
                          className="mb-3 flex items-center justify-between gap-2 rounded-[10px] border border-danger/35 bg-danger-soft/45 px-3 py-2 text-[12.5px] text-text"
                        >
                          <span>Couldn’t load quality options ({error}).</span>
                          <Button size="xs" variant="outline" onClick={onReloadOptions}>
                            Retry
                          </Button>
                        </div>
                      )}

                      {(!selectedDest.connected || selectedDest.blocked) && (
                        <div className="mb-3 flex items-start gap-2 rounded-[10px] border border-line bg-surface-2 px-3 py-2.5 text-[12.5px] text-text-2">
                          <WarningCircle
                            size={15}
                            weight="fill"
                            className="mt-0.5 shrink-0 text-text-3"
                            aria-hidden
                          />
                          <span>
                            {selectedDest.blocked ??
                              `Connect ${selectedDest.name} in Settings, Platforms to stream there.`}{' '}
                            {!selectedDest.connected && selectedDest.kind !== 'custom' && (
                              <a
                                href="#/settings/accounts"
                                className="font-semibold text-accent-text hover:underline"
                              >
                                Connect
                              </a>
                            )}
                          </span>
                        </div>
                      )}

                      {(selectedDest.switching_quality || (isSelectedBusy && liveForSelected)) && (
                        <div
                          role="status"
                          className="mb-3 flex items-center gap-2 rounded-[10px] border border-accent-line/40 bg-accent-soft px-3 py-2 text-[12.5px] font-medium text-text"
                        >
                          Switching {selectedDest.name} stream…
                        </div>
                      )}

                      {evalResult.isReconnecting && (
                        <div
                          role="status"
                          className="mb-3 flex items-center gap-2 rounded-[10px] border border-warn/40 bg-warn-soft/50 px-3 py-2 text-[12.5px] text-text"
                        >
                          <Warning
                            size={15}
                            weight="fill"
                            className="shrink-0 text-warn"
                            aria-hidden
                          />
                          <span>
                            Waiting for {selectedDest.name} to reconnect — your change will apply as
                            soon as it’s back.
                          </span>
                        </div>
                      )}

                      {apiError && (
                        <div
                          role="alert"
                          className="mb-3 flex flex-col gap-2 rounded-[10px] border border-danger/45 bg-danger-soft/45 p-3 text-[12.5px]"
                        >
                          <div className="flex items-start gap-2">
                            <Warning
                              size={16}
                              weight="fill"
                              className="mt-0.5 shrink-0 text-danger"
                              aria-hidden
                            />
                            <div className="min-w-0">
                              <p className="m-0 font-semibold text-text">{apiError.title}</p>
                              <p className="m-0 mt-0.5 text-text-2">{apiError.detail}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {apiError.retryable && (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => void handleApply()}
                              >
                                Try again
                              </Button>
                            )}
                            {apiError.canClamp && clampFix && (
                              <Button
                                size="xs"
                                variant="outline"
                                data-clamp-fix=""
                                onClick={() => commitDraft(clampFix.draft)}
                              >
                                {clampFix.label}
                              </Button>
                            )}
                            {apiError.kind === 'budget' && evalResult.peerCandidate && (
                              <Button
                                size="xs"
                                variant="outline"
                                data-match-peer=""
                                onClick={() =>
                                  void handleApply({
                                    id: selectedDest.id,
                                    quality: evalResult.peerCandidate!.quality,
                                  })
                                }
                              >
                                Match {evalResult.peerCandidate.name} ·{' '}
                                {evalResult.peerCandidate.label}
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {loading && !optionsResponse && !usesObs ? (
                        <div
                          data-testid="quality-loading"
                          role="status"
                          aria-label="Loading quality options"
                          className="flex flex-col gap-4"
                        >
                          <Skeleton className="h-9 w-full rounded-[10px]" />
                          <Skeleton className="h-[132px] w-full rounded-[12px]" />
                          <Skeleton className="h-16 w-full rounded-[12px]" />
                        </div>
                      ) : activeLockedReason ? (
                        <div className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface-2 p-4">
                          <div className="flex items-start gap-2.5">
                            <LockSimple
                              size={17}
                              className="mt-0.5 shrink-0 text-text-2"
                              aria-hidden
                            />
                            <div>
                              <p className="m-0 text-[13.5px] font-semibold text-text">
                                Quality follows {usesObs ? 'OBS' : 'its current source'}
                              </p>
                              <p className="m-0 mt-1 text-[12.5px] text-text-2">
                                {activeLockedReason}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center justify-between border-t border-line pt-2.5 text-[12.5px] text-text-2">
                            <span>Currently sends</span>
                            <span className="font-mono font-semibold text-text tabular-nums">
                              {formatModalResFps(
                                evalResult.effective.width,
                                evalResult.effective.height,
                                evalResult.effective.fps,
                              )}{' '}
                              · {formatModalRate(evalResult.effective.kbps)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-4">
                          {/* Two-option switch: Match main stream | Set my own */}
                          <div
                            role="radiogroup"
                            aria-label="Quality source"
                            className="fc-om-srcseg"
                            onKeyDown={(e) => {
                              if (
                                e.key === 'ArrowRight' ||
                                e.key === 'ArrowDown' ||
                                e.key === 'ArrowLeft' ||
                                e.key === 'ArrowUp'
                              ) {
                                e.preventDefault()
                                const nextMatch = !draft.matchMain
                                commitDraft({ ...draft, matchMain: nextMatch })
                                // Focus follows the choice, as in a native radio group.
                                radioRefs.current[nextMatch ? 'match' : 'own']?.focus()
                              }
                            }}
                          >
                            <button
                              type="button"
                              role="radio"
                              ref={(el) => {
                                radioRefs.current.match = el
                              }}
                              tabIndex={draft.matchMain ? 0 : -1}
                              aria-checked={draft.matchMain}
                              onClick={() => commitDraft({ ...draft, matchMain: true })}
                              className={cx('fc-om-srcopt', draft.matchMain && 'is-on')}
                            >
                              {matchComparison.switchMatchLabel}
                            </button>
                            <button
                              type="button"
                              role="radio"
                              ref={(el) => {
                                radioRefs.current.own = el
                              }}
                              tabIndex={draft.matchMain ? -1 : 0}
                              aria-checked={!draft.matchMain}
                              onClick={() => commitDraft({ ...draft, matchMain: false })}
                              className={cx('fc-om-srcopt', !draft.matchMain && 'is-on')}
                            >
                              Set my own
                            </button>
                          </div>

                          {evalResult.engineBlock && (
                            <div
                              role="status"
                              data-engine-block=""
                              className="flex items-start gap-2 rounded-[10px] border border-warn/40 bg-warn-soft/50 px-3 py-2 text-[12.5px] text-text"
                            >
                              <Warning
                                size={15}
                                weight="fill"
                                className="mt-0.5 shrink-0 text-warn"
                                aria-hidden
                              />
                              <span>{evalResult.engineBlock.reason}</span>
                            </div>
                          )}

                          {draft.matchMain ? (
                            <div className="flex flex-col gap-3">
                              <div
                                data-quality-comparison=""
                                role="region"
                                aria-label="Quality comparison"
                                className="fc-om-cmpcard"
                              >
                                <div className="fc-om-cmp">
                                  <div className="fc-om-cmp-c">
                                    <span className="fc-om-cmp-k">{matchComparison.baseLabel}</span>
                                    <div className="fc-om-cmp-v">
                                      <span>{matchComparison.base.resFps}</span>
                                      <span className="text-text-3">·</span>
                                      <span>{matchComparison.base.rate}</span>
                                    </div>
                                    <span className="fc-om-cmp-sub">
                                      {matchComparison.base.dims}
                                    </span>
                                  </div>
                                  <ArrowRight
                                    size={16}
                                    className="shrink-0 text-icon"
                                    aria-hidden
                                  />
                                  <div className="fc-om-cmp-c">
                                    <span className="fc-om-cmp-k">{selectedDest.name} gets</span>
                                    <div className="fc-om-cmp-v">
                                      <span
                                        className={cx(
                                          (matchComparison.resCut || matchComparison.fpsCut) &&
                                            'is-cut',
                                        )}
                                      >
                                        {matchComparison.fitted.resFps}
                                      </span>
                                      <span className="text-text-3">·</span>
                                      <span className={cx(matchComparison.rateCut && 'is-cut')}>
                                        {matchComparison.fitted.rate}
                                      </span>
                                    </div>
                                    <span
                                      className={cx(
                                        'fc-om-cmp-sub',
                                        matchComparison.resCut && 'is-cut',
                                      )}
                                    >
                                      {matchComparison.fitted.dims}
                                    </span>
                                  </div>
                                </div>

                                {matchComparison.softTip && (
                                  <div className="fc-om-cmptip" data-soft-tip="">
                                    <Warning
                                      size={15}
                                      weight="fill"
                                      className="mt-0.5 shrink-0 text-warn"
                                      aria-hidden
                                    />
                                    <span className="min-w-0 flex-1">
                                      {matchComparison.softTip.text}
                                    </span>
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      data-soft-fix="1080p"
                                      onClick={() =>
                                        commitDraft(matchComparison.softTip!.targetDraft)
                                      }
                                    >
                                      {matchComparison.softTip.actionLabel}
                                    </Button>
                                  </div>
                                )}

                                {matchComparison.sharedCap && (
                                  <div className="fc-om-cmptip" data-budget-shared-cap="">
                                    <Warning
                                      size={15}
                                      weight="fill"
                                      className="mt-0.5 shrink-0 text-warn"
                                      aria-hidden
                                    />
                                    <span className="min-w-0 flex-1">
                                      {matchComparison.sharedCap.detail}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {!matchComparison.sharedCap && (
                                <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px] text-text-2">
                                  {matchComparison.reasons.map((line) => (
                                    <li key={line} className="flex items-start gap-2">
                                      <span
                                        aria-hidden
                                        className="mt-[6px] size-1.5 shrink-0 rounded-full bg-text-3"
                                      />
                                      <span>{line}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col gap-4">
                              {/* Single Result Box (neutral unless genuine warn/bad) */}
                              <div
                                data-quality-result=""
                                className={cx(
                                  'fc-om-result',
                                  evalResult.resultTone === 'warn' && 'is-warn',
                                  evalResult.resultTone === 'bad' && 'is-bad',
                                )}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[13px] font-semibold text-text">
                                    {selectedDest.name} gets{' '}
                                    {formatModalResFps(
                                      evalResult.effective.width,
                                      evalResult.effective.height,
                                      evalResult.effective.fps,
                                    )}{' '}
                                    at {formatModalRate(evalResult.effective.kbps)}
                                  </span>
                                  <span className="flex items-center gap-1.5">
                                    <span className="inline-flex items-center rounded-full border border-line bg-surface-1 px-2 py-0.5 text-[11px] font-semibold text-text-2">
                                      {evalResult.badgeText}
                                    </span>
                                    <InfoTip label={`About ${selectedDest.name} quality details`}>
                                      {evalResult.sharesWith.length > 0
                                        ? `Shares one encoder with ${evalResult.sharesWith.join(' & ')}.`
                                        : 'Uses its own video encode so your other platforms and recording keep their quality.'}
                                    </InfoTip>
                                  </span>
                                </div>
                                {(evalResult.hardLimit ||
                                  evalResult.budgetExceeded ||
                                  evalResult.softNote) && (
                                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2 text-[12px]">
                                    <span className="min-w-0 flex-1 text-text-2">
                                      {evalResult.hardLimit?.reason ??
                                        (evalResult.budgetExceeded
                                          ? `Your PC can run ${evalResult.budgetExceeded.maxSessions} ${evalResult.budgetExceeded.maxSessions === 1 ? 'encode' : 'encodes'} at once.`
                                          : evalResult.softNote)}
                                    </span>
                                    {evalResult.hardLimit && (
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        data-hard-fix=""
                                        onClick={() =>
                                          commitDraft(evalResult.hardLimit!.fixedDraft)
                                        }
                                      >
                                        {evalResult.hardLimit.fixLabel}
                                      </Button>
                                    )}
                                    {!evalResult.hardLimit &&
                                      evalResult.budgetExceeded?.peer &&
                                      evalResult.budgetExceeded.matchLabel && (
                                        <Button
                                          size="xs"
                                          variant="outline"
                                          onClick={() => {
                                            const p = evalResult.budgetExceeded!.peer!
                                            if (p.quality.mode === 'custom') {
                                              commitDraft({
                                                matchMain: false,
                                                width: p.quality.width,
                                                height: p.quality.height,
                                                fps: p.quality.fps,
                                                kbps: p.quality.kbps,
                                                codec: p.quality.codec ?? null,
                                              })
                                            } else {
                                              commitDraft({ ...draft, matchMain: true })
                                            }
                                          }}
                                        >
                                          {evalResult.budgetExceeded.matchLabel}
                                        </Button>
                                      )}
                                  </div>
                                )}
                              </div>

                              {/* Resolution chips */}
                              <div className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12px] font-semibold text-text-2">
                                    Resolution
                                  </span>
                                  <span className="flex items-center gap-3 text-[11px] text-text-3">
                                    <span className="inline-flex items-center gap-1">
                                      <Prohibit size={11} aria-hidden /> over limit
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      <span
                                        aria-hidden
                                        className="inline-block size-1.5 rounded-full bg-warn"
                                      />
                                      not recommended
                                    </span>
                                  </span>
                                </div>
                                <div
                                  role="group"
                                  aria-label="Resolution"
                                  className="flex flex-wrap gap-1.5"
                                >
                                  {model.resolutions.map((res) => {
                                    const selected =
                                      draft.width === res.width && draft.height === res.height
                                    const locked = res.state === 'hard' && !ignoreLimits
                                    return (
                                      <button
                                        key={`${res.width}x${res.height}`}
                                        type="button"
                                        disabled={locked}
                                        aria-pressed={selected}
                                        title={res.hardReason ?? res.softNote ?? undefined}
                                        onClick={() =>
                                          commitDraft({
                                            ...draft,
                                            matchMain: false,
                                            width: res.width,
                                            height: res.height,
                                          })
                                        }
                                        className={cx(
                                          'fc-press inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums',
                                          'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                                          locked && 'fc-om-chip-locked',
                                          !locked && selected
                                            ? 'border-accent-line bg-accent-soft text-text'
                                            : !locked &&
                                                'border-line bg-surface-2 text-text-2 hover:text-text',
                                        )}
                                      >
                                        {locked && <LockSimple size={11} aria-hidden />}
                                        {res.state === 'soft' && !locked && (
                                          <span
                                            aria-hidden
                                            className="size-1.5 rounded-full bg-warn"
                                          />
                                        )}
                                        <span>{res.label}</span>
                                        <span className="text-[11px] font-normal text-text-3">
                                          {res.width}×{res.height}
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                                {!ignoreLimits &&
                                  model.resolutions.find((r) => r.state === 'hard')?.hardReason && (
                                    <p
                                      data-chip-reason="resolution"
                                      className="m-0 text-[11.5px] text-text-3"
                                    >
                                      {
                                        model.resolutions.find((r) => r.state === 'hard')
                                          ?.hardReason
                                      }
                                    </p>
                                  )}
                              </div>

                              {/* Frame rate */}
                              <div className="flex flex-col gap-1.5">
                                <span className="text-[12px] font-semibold text-text-2">
                                  Frame rate
                                </span>
                                <div
                                  role="group"
                                  aria-label="Frame rate"
                                  className="flex flex-wrap gap-1.5"
                                >
                                  {model.fpsOptions.map((f) => {
                                    const locked = f.locked && !ignoreLimits
                                    const selected = draft.fps === f.fps
                                    return (
                                      <button
                                        key={f.fps}
                                        type="button"
                                        disabled={locked}
                                        aria-pressed={selected}
                                        title={f.reason ?? undefined}
                                        onClick={() =>
                                          commitDraft({
                                            ...draft,
                                            matchMain: false,
                                            fps: f.fps,
                                          })
                                        }
                                        className={cx(
                                          'fc-press inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1 text-[12.5px] font-semibold tabular-nums',
                                          'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                                          locked && 'fc-om-chip-locked',
                                          !locked && selected
                                            ? 'border-accent-line bg-accent-soft text-text'
                                            : !locked &&
                                                'border-line bg-surface-2 text-text-2 hover:text-text',
                                        )}
                                      >
                                        {locked && <LockSimple size={11} aria-hidden />}
                                        <span>{f.fps}</span>
                                      </button>
                                    )
                                  })}
                                </div>
                                {!ignoreLimits &&
                                  model.fpsOptions.find((f) => f.locked)?.reason && (
                                    <p
                                      data-chip-reason="fps"
                                      className="m-0 text-[11.5px] text-text-3"
                                    >
                                      {model.fpsOptions.find((f) => f.locked)?.reason}
                                    </p>
                                  )}
                              </div>

                              {/* Bitrate input + ceiling slider */}
                              <div className="flex flex-col gap-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label
                                    htmlFor={`${headingId}-kbps`}
                                    className="text-[12px] font-semibold text-text-2"
                                  >
                                    Bitrate (Mbps)
                                  </label>
                                  <span className="text-[12px] text-text-3 tabular-nums">
                                    {model.hasHardBitrateCeiling && !ignoreLimits
                                      ? `up to ${formatModalRate(model.bitrateHardMaxKbps)}`
                                      : 'No service ceiling'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <input
                                    id={`${headingId}-kbps`}
                                    type="number"
                                    aria-label="Bitrate in Mbps"
                                    min={Number((model.bitrateMinKbps / 1000).toFixed(1))}
                                    max={MAX_CUSTOM_KBPS / 1000}
                                    step={0.5}
                                    value={
                                      kbpsText ?? String(Number((draft.kbps / 1000).toFixed(1)))
                                    }
                                    onChange={(e) => {
                                      // What is typed stays as typed (so it can be cleared and "4."
                                      // can become "4.5"); only a real number changes the draft.
                                      const raw = e.target.value
                                      const m = Number(raw)
                                      if (raw.trim() !== '' && Number.isFinite(m) && m > 0) {
                                        commitDraft({
                                          ...draft,
                                          matchMain: false,
                                          kbps: Math.round(m * 1000),
                                        })
                                      }
                                      setKbpsText(raw)
                                    }}
                                    onBlur={() => setKbpsText(null)}
                                    className={cx(
                                      'h-8 w-24 rounded-[8px] border bg-surface-2 px-2.5 font-mono text-[13px] font-semibold text-text tabular-nums focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                                      evalResult.hardLimit?.kind === 'bitrate'
                                        ? 'border-danger'
                                        : 'border-line-strong',
                                    )}
                                  />
                                  <div className="relative flex h-7 min-w-0 flex-1 items-center">
                                    {(() => {
                                      const span = Math.max(
                                        1,
                                        model.bitrateRangeMaxKbps - model.bitrateMinKbps,
                                      )
                                      const clampedVal = Math.max(
                                        model.bitrateMinKbps,
                                        Math.min(draft.kbps, model.bitrateRangeMaxKbps),
                                      )
                                      const fillPct =
                                        ((clampedVal - model.bitrateMinKbps) / span) * 100
                                      const ceilingPct =
                                        model.hasHardBitrateCeiling && !ignoreLimits
                                          ? Math.max(
                                              0,
                                              Math.min(
                                                100,
                                                ((model.bitrateHardMaxKbps - model.bitrateMinKbps) /
                                                  span) *
                                                  100,
                                              ),
                                            )
                                          : 100
                                      return (
                                        <div
                                          aria-hidden="true"
                                          className="pointer-events-none absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full border border-line bg-surface-3"
                                        >
                                          {ceilingPct < 100 && (
                                            <div
                                              className="fc-golive-bitrate-hatch absolute inset-y-0 right-0"
                                              style={{ left: `${ceilingPct}%` }}
                                            />
                                          )}
                                          <div
                                            className={cx(
                                              'absolute inset-y-0 left-0 rounded-l-full',
                                              evalResult.hardLimit?.kind === 'bitrate'
                                                ? 'bg-danger'
                                                : 'bg-accent-text',
                                            )}
                                            style={{ width: `${fillPct}%` }}
                                          />
                                        </div>
                                      )
                                    })()}
                                    <input
                                      type="range"
                                      aria-label="Bitrate slider in Mbps"
                                      aria-valuetext={formatModalRate(
                                        Math.max(
                                          model.bitrateMinKbps,
                                          Math.min(draft.kbps, model.bitrateRangeMaxKbps),
                                        ),
                                      )}
                                      min={model.bitrateMinKbps}
                                      max={model.bitrateRangeMaxKbps}
                                      step={250}
                                      value={Math.max(
                                        model.bitrateMinKbps,
                                        Math.min(draft.kbps, model.bitrateRangeMaxKbps),
                                      )}
                                      onChange={(e) => {
                                        const raw = Number(e.target.value)
                                        if (
                                          model.hasHardBitrateCeiling &&
                                          !ignoreLimits &&
                                          raw > model.bitrateHardMaxKbps
                                        ) {
                                          setSliderShaking(true)
                                          window.clearTimeout(sliderTimerRef.current)
                                          sliderTimerRef.current = window.setTimeout(
                                            () => setSliderShaking(false),
                                            300,
                                          )
                                          setClampNotice(
                                            `Clamped at ${formatModalRate(model.bitrateHardMaxKbps)}, ${selectedDest.name}’s maximum.`,
                                          )
                                          commitDraft({
                                            ...draft,
                                            matchMain: false,
                                            kbps: model.bitrateHardMaxKbps,
                                          })
                                          return
                                        }
                                        setClampNotice(null)
                                        commitDraft({ ...draft, matchMain: false, kbps: raw })
                                      }}
                                      className={cx(
                                        'fc-golive-range relative z-10 w-full',
                                        sliderShaking && 'fc-golive-track-shake',
                                      )}
                                    />
                                  </div>
                                </div>
                                {clampNotice && (
                                  <p
                                    data-limit-stop=""
                                    className="m-0 text-[11.5px] font-medium text-warn"
                                  >
                                    {clampNotice}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right pane footer: what applying means for this platform. Apply and Cancel
                        for the whole window sit below both panes. */}
                    <div className="fc-om-rfoot">
                      <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-text-2">
                        {liveForSelected ? (
                          <Lightning
                            size={14}
                            weight="fill"
                            className="shrink-0 text-ok"
                            aria-hidden
                          />
                        ) : (
                          <Clock size={14} className="shrink-0 text-text-3" aria-hidden />
                        )}
                        <span className="truncate" title={evalResult.footerCopy}>
                          {evalResult.footerCopy}
                        </span>
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="grid flex-1 place-items-center p-6 text-center text-[13px] text-text-2">
                    Add a destination on the left to adjust its quality.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* One Apply for the whole window, and one Cancel. */}
          <div className="fc-om-foot">
            <p
              role="status"
              data-apply-summary=""
              className="m-0 flex min-w-0 flex-1 basis-48 items-center gap-1.5 text-[12.5px] leading-snug text-text-2"
            >
              {blockedPlan && blockedWhy ? (
                <>
                  <WarningCircle
                    size={15}
                    weight="fill"
                    className="shrink-0 text-warn"
                    aria-hidden
                  />
                  <span>
                    {blockedPlan.dest.name}: {blockedWhy} Fix it, or Cancel.
                  </span>
                </>
              ) : hasChanges ? (
                <span>
                  <b className="font-semibold text-text">Not applied yet:</b>{' '}
                  {unsavedNames.join(', ')}.
                </span>
              ) : appliedNotice ? (
                <>
                  <CheckCircle size={15} weight="fill" className="shrink-0 text-ok" aria-hidden />
                  <span>{appliedNotice}</span>
                </>
              ) : (
                <span>No changes.</span>
              )}
            </p>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" data-cancel-all="" onClick={discardAll}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                data-apply-quality=""
                busy={submitting || Boolean(selectedDest?.switching_quality)}
                disabled={applyDisabled}
                className="[&:not(:disabled)]:!text-white"
                onClick={() => void handleApply()}
              >
                {submitting
                  ? qualityPlans.some((p) => liveOf(p.dest))
                    ? 'Switching…'
                    : 'Saving…'
                  : 'Apply'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  )
}
