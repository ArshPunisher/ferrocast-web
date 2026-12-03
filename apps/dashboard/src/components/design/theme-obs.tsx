// A theme into OBS (24 Oct board; owner's picks 1A, 2B, 3, 4, 5A, 6A, 7, 8). Use on a theme
// can set it up in OBS too, with each screen to tick (Simple) or a table for every scene
// (Advanced); then a checklist of what happened. "Make it yours" restyles a theme's colour,
// font, name and logo on every screen; "Your theme in OBS" sits on Studio's OBS tab.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowCounterClockwise,
  Check,
  ImageSquare,
  MonitorPlay,
  PaintBrush,
  Play,
  Swap,
  UploadSimple,
} from '@phosphor-icons/react'
import {
  MAX_OVERLAY_WIDGETS,
  ROLE_LABEL,
  checkThemePlan,
  isDesignChanged,
  obsThemeApi,
  planCounts,
  restyleTheme,
  themeAccent,
  type ObsTheme,
  type Restyle,
  type ScreenPlan,
  type ShowStep,
  type ThemeDesign,
  type ThemeFont,
  type ThemeObsPlan,
  type ThemePlace,
  type ThemePlan,
  type ThemeRole,
} from '@ferrocast/api'
import {
  Button,
  Dialog,
  Field,
  InfoTip,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  cx,
} from '@ferrocast/ui'
import { ScenePreview } from './previews'
import { StaleNotice } from './StaleNotice'
import { addPartToOverlay, extractThemeParts, partFitError } from './theme-parts'
import { LoadError, Panel } from '../Panel'
import { ModeSwitch } from '../ModeSwitch'
import { StatusIcon } from '../studio/common'
import { useAction, useClient, useResource } from '../../lib/hooks'
import { useUsesObs } from '../../lib/picture'
import { useMode } from '../../lib/mode'
import { useLive } from '../../lib/store'
import { isCloud } from '../../lib/boot'
import { go, href } from '../../lib/router'
import { rememberPrevAlert } from '../../lib/store-undo'
import { layoutOf } from '../../lib/themes-library'

export function useThemeObs() {
  const client = useClient()
  return useMemo(() => obsThemeApi(client), [client])
}

/** Whether OBS can be reached for a theme, and why not. */
function useObsReach(): { ok: boolean; why: string | null } {
  const cloud = isCloud(useLive((s) => s.conn))
  const obs = useLive((s) => s.connectors?.obs)
  if (cloud) return { ok: false, why: 'Open Ferrocast on your PC to put a theme in OBS.' }
  if (obs && obs.state !== 'connected') return { ok: false, why: 'Open OBS first.' }
  return { ok: true, why: null }
}

// ---------------------------------------------------------------- Use, with OBS (1A + 2B)

/** "Landscape" and "Vertical"; the theme's own name when two share a shape. */
function layoutOptions(all: readonly ThemeDesign[]) {
  const layouts = [...all].sort(
    (a, b) => Number(layoutOf(a) === 'vertical') - Number(layoutOf(b) === 'vertical'),
  )
  const labels = layouts.map((l) => (layoutOf(l) === 'vertical' ? 'Vertical' : 'Landscape'))
  const dup = new Set(labels).size !== labels.length
  return layouts.map((l, i) => ({ value: l.id, label: dup ? l.name : (labels[i] as string) }))
}

/** Use for a theme: new overlays, and with "Set it up in OBS too", the scenes in OBS. */
export function ThemeUseDialog({
  design,
  onClose,
  onClassic,
  initialScenes,
  layoutChoice,
  destination,
  onDestination,
  onAlertApplied,
}: {
  design: ThemeDesign
  onClose: () => void
  /** Where the person chose to put it, kept by the caller across a change of layout. */
  destination?: { intoObs: boolean; intoStudio: boolean } | null | undefined
  onDestination?: ((d: { intoObs: boolean; intoStudio: boolean }) => void) | undefined
  /** The theme's other layout (a landscape and a vertical one): the picker above the screens. */
  layoutChoice?: { layouts: readonly ThemeDesign[]; onPick: (designId: string) => void } | undefined
  /** Use without OBS (today's dialog: new overlays, or one screen on an overlay); `true`
   * also makes them scenes in the Studio. */
  onClassic: (intoStudio: boolean, scenes: string[]) => void
  initialScenes?: string[] | undefined
  onAlertApplied?: ((alertDesignId: string | null) => void) | undefined
}) {
  const api = useThemeObs()
  const client = useClient()
  const { run, busy } = useAction()
  const reach = useObsReach()
  // With Ferrocast's Studio the theme goes there (OBS only for those who use OBS).
  const usesObs = useUsesObs()
  const overlays = useResource((c) => c.overlays(), [design.id])
  const allKeys = useMemo(() => design.content.scenes.map((s) => s.key), [design])
  const parts = useMemo(() => extractThemeParts(design), [design])
  const [intoObs, setIntoObs] = useState(destination?.intoObs ?? (reach.ok && usesObs))
  const [intoStudio, setIntoStudio] = useState(destination?.intoStudio ?? !usesObs)
  useEffect(() => {
    onDestination?.({ intoObs, intoStudio })
  }, [intoObs, intoStudio, onDestination])
  const [importTab, setImportTab] = useState<'screens' | 'part'>('screens')
  const [alertOnly, setAlertOnly] = useState(true)
  const [partKey, setPartKey] = useState(() => parts[0]?.key ?? '')
  const [targetOverlayId, setTargetOverlayId] = useState('')
  const [result, setResult] = useState<{ steps: ShowStep[]; applied: ObsTheme | null } | null>(null)
  const [styling, setStyling] = useState(false)
  // The OBS form's own apply (it has its own action state): the layout picker waits for it.
  const [obsApplying, setObsApplying] = useState(false)

  const alreadyAdded = useMemo(() => {
    const keys = new Set<string>()
    for (const o of overlays.data ?? []) {
      if (o.design?.id === design.id && o.design.scene) keys.add(o.design.scene)
    }
    return keys
  }, [overlays.data, design.id])

  const defaultPicked = useMemo(
    () =>
      initialScenes
        ? allKeys.filter((k) => initialScenes.includes(k))
        : overlays.data && alreadyAdded.size > 0 && alreadyAdded.size < allKeys.length
          ? allKeys.filter((k) => !alreadyAdded.has(k))
          : allKeys,
    [initialScenes, overlays.data, alreadyAdded, allKeys],
  )
  const [pickedState, setPickedState] = useState<{ touched: boolean; list: string[] }>({
    touched: false,
    list: [],
  })
  const [retryingOverlays, setRetryingOverlays] = useState(false)
  const aliveRef = useRef(true)
  const opRef = useRef(0)
  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])
  useEffect(() => {
    if (!overlays.loading) setRetryingOverlays(false)
  }, [overlays.loading])
  const retryOverlays = () => {
    setRetryingOverlays(true)
    overlays.reload()
  }
  const userTouched = pickedState.touched
  const effectivePicked = userTouched ? pickedState.list : defaultPicked
  const loadingOverlays = !overlays.data && (overlays.loading || retryingOverlays)
  const resolvingOverlays =
    !userTouched &&
    initialScenes === undefined &&
    !overlays.data &&
    ((overlays.loading && !overlays.error) || retryingOverlays)
  const closeDialog = () => {
    opRef.current += 1
    onClose()
  }

  if (styling) return <MakeItYoursDialog design={design} onClose={closeDialog} />
  if (result)
    return (
      <ResultDialog
        design={design}
        steps={result.steps}
        applied={result.applied}
        onClose={closeDialog}
        onStyle={() => setStyling(true)}
        onUndone={closeDialog}
      />
    )
  const layoutPicker = layoutChoice ? (
    <Segmented<string>
      label="Layout"
      even
      disabled={busy !== null || obsApplying}
      value={design.id}
      onChange={(v) => {
        if (busy !== null || obsApplying) return
        opRef.current += 1
        layoutChoice.onPick(v)
      }}
      options={layoutOptions(layoutChoice.layouts)}
    />
  ) : null
  if (intoObs && reach.ok) {
    const obsSelection = userTouched || initialScenes !== undefined ? effectivePicked : undefined
    return (
      <IntoObsDialog
        design={design}
        above={layoutPicker}
        initialScenes={obsSelection}
        mergeApplied={!userTouched && initialScenes !== undefined}
        onClose={closeDialog}
        onOff={(selection) => {
          if (selection !== undefined) {
            setPickedState({ touched: true, list: selection })
          }
          opRef.current += 1
          setIntoObs(false)
        }}
        onDone={setResult}
        onApplying={setObsApplying}
        api={api}
      />
    )
  }

  const toggle = (key: string) => {
    if (resolvingOverlays) return
    setPickedState((prev) => {
      const base = prev.touched ? prev.list : defaultPicked
      const next = base.includes(key)
        ? base.filter((k) => k !== key)
        : allKeys.filter((k) => k === key || base.includes(k))
      return { touched: true, list: next }
    })
  }
  const setAll = (on: boolean) => {
    if (resolvingOverlays) return
    setPickedState({ touched: true, list: on ? allKeys : [] })
  }
  const selectedPart = parts.find((p) => p.key === partKey) ?? parts[0] ?? null
  const overlayList = overlays.data ?? []
  const targetOverlay = overlayList.find((o) => o.id === targetOverlayId) ?? null
  const partFull = !!targetOverlay && targetOverlay.widgets.length >= MAX_OVERLAY_WIDGETS
  const partFitProblem =
    selectedPart && targetOverlay && !partFull ? partFitError(targetOverlay, selectedPart) : null
  const alertOnlyPath = importTab === 'screens' && effectivePicked.length === 0
  const hasReimportPick = effectivePicked.some((k) => alreadyAdded.has(k))

  const submitAlertOnly = () => {
    const alertId = design.content.alert_design
    if (!alertId || !alertOnly || busy !== null) return
    const seq = ++opRef.current
    void run(
      'alert',
      async () => {
        await rememberPrevAlert(client, design)
        return client.useDesign(alertId)
      },
      {
        once: true,
        success: `${design.name}’s alert style now plays your alerts.`,
      },
    ).then((r) => {
      if (!r || !aliveRef.current || opRef.current !== seq) return
      onAlertApplied?.(r.alert_design)
      closeDialog()
    })
  }

  const submitPart = () => {
    if (!selectedPart || !targetOverlay || partFull || partFitProblem || busy !== null) return
    const seq = ++opRef.current
    void run(
      'part',
      () => client.saveOverlay(addPartToOverlay(targetOverlay, selectedPart, design)),
      {
        once: true,
        success: `${selectedPart.label} added to ${targetOverlay.name}.`,
      },
    ).then((saved) => {
      if (!saved || !aliveRef.current || opRef.current !== seq) return
      closeDialog()
      go({ name: 'overlay', id: saved.id })
    })
  }

  return (
    <Dialog
      open
      onClose={closeDialog}
      size="md"
      title={`Use ${design.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          {importTab === 'part' ? (
            <Button
              variant="primary"
              busy={busy === 'part'}
              disabled={
                !selectedPart || !targetOverlay || partFull || !!partFitProblem || busy !== null
              }
              onClick={submitPart}
            >
              Add part
            </Button>
          ) : alertOnlyPath && design.content.alert_design ? (
            <Button
              variant="primary"
              busy={busy === 'alert'}
              disabled={!alertOnly || busy !== null}
              onClick={submitAlertOnly}
            >
              Use alert style
            </Button>
          ) : (
            <Button
              variant="primary"
              busy={resolvingOverlays}
              disabled={effectivePicked.length === 0 || resolvingOverlays || busy !== null}
              onClick={() => {
                if (busy !== null) return
                opRef.current += 1
                onClassic(intoStudio && !usesObs, effectivePicked)
              }}
            >
              Next
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {layoutPicker}
        {parts.length > 0 && initialScenes === undefined && (
          <Segmented<'screens' | 'part'>
            label="What to import"
            even
            disabled={busy !== null}
            value={importTab}
            onChange={(v) => {
              if (busy !== null) return
              opRef.current += 1
              setImportTab(v)
            }}
            options={[
              { value: 'screens', label: 'Screens' },
              { value: 'part', label: 'One part' },
            ]}
          />
        )}
        {importTab === 'part' ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[13.5px] text-text-2">
              Copy a single widget from this theme into an existing overlay without changing the
              rest of its layout.
            </p>
            <Field label="Part">
              {(p) => (
                <Select
                  {...p}
                  value={selectedPart?.key ?? ''}
                  disabled={busy !== null}
                  onChange={(e) => setPartKey(e.target.value)}
                >
                  {parts.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label} ({item.sceneName})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Add to overlay">
              {(p) => (
                <Select
                  {...p}
                  value={targetOverlayId}
                  onChange={(e) => setTargetOverlayId(e.target.value)}
                  disabled={busy !== null || loadingOverlays || overlayList.length === 0}
                >
                  <option value="">
                    {loadingOverlays
                      ? 'Loading overlays…'
                      : overlayList.length === 0
                        ? 'No overlays yet'
                        : 'Choose an overlay…'}
                  </option>
                  {overlayList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.widgets.length}/{MAX_OVERLAY_WIDGETS})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {overlays.error && !overlays.data && !retryingOverlays ? (
              <p className="m-0 flex items-center gap-2 text-[13px] text-text-3">
                <span>Couldn’t load existing overlays.</span>
                <button
                  type="button"
                  onClick={retryOverlays}
                  className="font-semibold text-accent-text hover:underline"
                >
                  Retry
                </button>
              </p>
            ) : (
              overlayList.length === 0 &&
              !loadingOverlays && (
                <p className="m-0 text-[13px] text-text-3">
                  Create an overlay first in Overlays before adding a single part.
                </p>
              )
            )}
            {partFull && (
              <p role="alert" className="m-0 text-[13px] font-semibold text-danger">
                That overlay already has {MAX_OVERLAY_WIDGETS} widgets. Pick another or remove one
                first.
              </p>
            )}
            {partFitProblem && (
              <p role="alert" className="m-0 text-[13px] font-semibold text-danger">
                {partFitProblem}
              </p>
            )}
          </div>
        ) : (
          <>
            <Screens
              design={design}
              picked={effectivePicked}
              onToggle={toggle}
              onSetAll={setAll}
              alreadyAdded={alreadyAdded}
              disabled={resolvingOverlays}
            />
            {overlays.error &&
              !userTouched &&
              initialScenes === undefined &&
              !overlays.data &&
              !retryingOverlays && (
                <p className="m-0 flex items-center gap-2 text-[13px] text-text-3">
                  <span>
                    Couldn’t check existing overlays. Continuing uses your selection below.
                  </span>
                  <button
                    type="button"
                    onClick={retryOverlays}
                    className="font-semibold text-accent-text hover:underline"
                  >
                    Retry
                  </button>
                </p>
              )}
            {hasReimportPick && (
              <p className="m-0 text-[13px] text-text-3">
                Already-added screens will be created as new overlays.
              </p>
            )}
            {effectivePicked.length === 0 ? (
              design.content.alert_design ? (
                <>
                  <Switch
                    label="Use its alert style"
                    description="Applies this theme’s alert style without creating screen overlays."
                    checked={alertOnly}
                    onChange={setAlertOnly}
                  />
                  {!alertOnly && (
                    <p className="m-0 text-[13px] text-text-3">
                      Tick at least one screen or turn on its alert style.
                    </p>
                  )}
                </>
              ) : (
                <p className="m-0 text-[13px] text-text-3">Tick at least one screen to continue.</p>
              )
            ) : usesObs ? (
              <ObsSwitch reach={reach} checked={false} onChange={setIntoObs} />
            ) : (
              <Switch
                label="Set it up in the Studio"
                description="A scene per screen with its overlay; your game and camera go under the gameplay screens."
                checked={intoStudio}
                onChange={setIntoStudio}
              />
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}

function ObsSwitch({
  reach,
  checked,
  onChange,
}: {
  reach: { ok: boolean; why: string | null }
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <Switch
      label="Set it up in OBS too"
      description={
        reach.why ??
        'A scene per screen, your game and camera under it, and Start show’s scenes set. Undo takes out only what it added.'
      }
      checked={checked && reach.ok}
      disabled={!reach.ok}
      onChange={onChange}
    />
  )
}

/** The theme's screens, small; tickable when `picked` is given. */
function Screens({
  design,
  picked,
  onToggle,
  onSetAll,
  alreadyAdded,
  disabled,
}: {
  design: ThemeDesign
  picked?: string[]
  onToggle?: (key: string) => void
  onSetAll?: (on: boolean) => void
  alreadyAdded?: ReadonlySet<string>
  disabled?: boolean
}) {
  const allPicked = !!picked && picked.length >= design.content.scenes.length
  return (
    <div className="flex flex-col gap-2">
      {picked && onToggle && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-text-2">
            Screens ({picked.length} of {design.content.scenes.length})
          </span>
          {onSetAll && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSetAll(!allPicked)}
              className="fc-press -my-1.5 min-h-[44px] rounded-control px-2 text-[13px] font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-50 disabled:no-underline sm:min-h-[32px]"
            >
              {allPicked ? 'Select none' : 'Select all'}
            </button>
          )}
        </div>
      )}
      <ul
        className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-5"
        aria-label="Screens"
        aria-busy={disabled || undefined}
      >
        {design.content.scenes.map((s) => {
          const on = !picked || picked.includes(s.key)
          const added = alreadyAdded?.has(s.key) ?? false
          const addedId = added ? `screen-added-${s.key}` : undefined
          const body = (
            <>
              <span
                className={cx(
                  'relative block overflow-hidden rounded-[8px] border',
                  on ? 'border-line' : 'border-line opacity-45',
                  picked && on && 'border-arc shadow-[0_0_0_1px_var(--fc-arc)]',
                )}
              >
                <ScenePreview design={design} sceneKey={s.key} lazy />
                {picked && (
                  <span
                    aria-hidden="true"
                    data-screen-check
                    className={cx(
                      'absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-[5px] border transition-colors',
                      on
                        ? 'border-pick bg-pick text-on-pick shadow-sm'
                        : 'border-white/75 bg-black/55',
                    )}
                  >
                    {on && <Check size={12} weight="bold" />}
                  </span>
                )}
              </span>
              <span
                title={s.name}
                className={cx(
                  'truncate text-[13px] font-semibold',
                  on ? 'text-text-2' : 'text-text-3',
                )}
              >
                {s.name}
              </span>
            </>
          )
          return (
            <li key={s.key} className="min-w-0">
              {onToggle ? (
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  aria-describedby={addedId}
                  onClick={() => onToggle(s.key)}
                  className="fc-press flex w-full min-w-0 flex-col gap-1 rounded-[10px] text-left focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-wait"
                >
                  {body}
                </button>
              ) : (
                <div className="flex min-w-0 flex-col gap-1">{body}</div>
              )}
              {added && (
                <span
                  id={addedId}
                  title="Already added"
                  className="mt-0.5 block truncate text-[11px] font-medium text-accent-text"
                >
                  Already added
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function IntoObsDialog({
  design,
  above,
  initialScenes,
  mergeApplied,
  onClose,
  onOff,
  onDone,
  onApplying,
  api,
}: {
  design: ThemeDesign
  /** The layout picker, when the theme has two. */
  above?: ReactNode
  initialScenes?: string[] | undefined
  mergeApplied?: boolean
  onClose: () => void
  onOff: (selection?: string[]) => void
  onDone: (r: { steps: ShowStep[]; applied: ObsTheme | null }) => void
  onApplying: (applying: boolean) => void
  api: ReturnType<typeof obsThemeApi>
}) {
  const guess = useResource(() => api.plan(design.id), [design.id])
  return (
    <Dialog open onClose={onClose} size="lg" title={`Use ${design.name}`} footer={null}>
      {above && <div className="mb-4">{above}</div>}
      {guess.error && !guess.data ? (
        <LoadError error={guess.error} onRetry={guess.reload} />
      ) : !guess.data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <PlanForm
          key={design.id}
          design={design}
          data={guess.data}
          initialScenes={initialScenes}
          mergeApplied={!!mergeApplied}
          onClose={onClose}
          onOff={onOff}
          onDone={onDone}
          onApplying={onApplying}
          api={api}
        />
      )}
    </Dialog>
  )
}

function enableObsScreen(s: ScreenPlan, guessed: ScreenPlan | undefined): ScreenPlan {
  if (s.place.kind !== 'skip') return s
  if (guessed && guessed.place.kind !== 'skip') {
    return {
      ...s,
      place: guessed.place,
      under: guessed.under ?? null,
      role: guessed.role ?? null,
    }
  }
  return { ...s, place: { kind: 'new' }, under: null, role: null }
}

function PlanForm({
  design,
  data,
  initialScenes,
  mergeApplied,
  onClose,
  onOff,
  onDone,
  onApplying,
  api,
}: {
  design: ThemeDesign
  data: ThemeObsPlan
  initialScenes?: string[] | undefined
  mergeApplied?: boolean
  onClose: () => void
  onOff: (selection?: string[]) => void
  onDone: (r: { steps: ShowStep[]; applied: ObsTheme | null }) => void
  onApplying: (applying: boolean) => void
  api: ReturnType<typeof obsThemeApi>
}) {
  const client = useClient()
  const [mode] = useMode('theme-obs')
  const [selectionEdited, setSelectionEdited] = useState(false)
  const [plan, setPlan] = useState<ThemePlan>(() => {
    if (!initialScenes) return data.plan
    const keepApplied =
      mergeApplied && data.applied?.design_id === design.id
        ? new Set(data.applied.screens.map((a) => a.key))
        : null
    return {
      ...data.plan,
      screens: data.plan.screens.map((s) =>
        initialScenes.includes(s.key) || keepApplied?.has(s.key)
          ? enableObsScreen(s, s)
          : { ...s, place: { kind: 'skip' }, under: null, role: null },
      ),
    }
  })
  const { run, busy } = useAction()
  const applying = busy === 'apply'
  useEffect(() => {
    onApplying(applying)
    return () => onApplying(false)
  }, [applying, onApplying])
  const sources = data.obs_cameras
  const problem = checkThemePlan(plan, data.screens, data.obs_scenes, [
    ...sources,
    ...data.obs_scenes,
  ])
  const counts = planCounts(plan, data.obs_scenes, data.screens, data.applied)
  const picked = plan.screens.filter((s) => s.place.kind !== 'skip').map((s) => s.key)
  const setScreen = (key: string, patch: Partial<ScreenPlan>) => {
    const cur = plan.screens.find((x) => x.key === key)
    if (
      cur &&
      patch.place !== undefined &&
      (patch.place.kind === 'skip') !== (cur.place.kind === 'skip')
    ) {
      setSelectionEdited(true)
    }
    setPlan({
      ...plan,
      screens: plan.screens.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    })
  }
  const toggle = (key: string) => {
    const s = plan.screens.find((x) => x.key === key)
    const guessed = data.plan.screens.find((x) => x.key === key)
    if (!s || !guessed) return
    setSelectionEdited(true)
    setScreen(
      key,
      s.place.kind === 'skip'
        ? enableObsScreen(s, guessed)
        : { place: { kind: 'skip' }, under: null, role: null },
    )
  }
  const setAll = (on: boolean) => {
    setSelectionEdited(true)
    setPlan({
      ...plan,
      screens: plan.screens.map((s) => {
        if (!on) return { ...s, place: { kind: 'skip' }, under: null, role: null }
        const guessed = data.plan.screens.find((x) => x.key === s.key)
        return enableObsScreen(s, guessed)
      }),
    })
  }
  const switching = data.applied && data.applied.design_id !== design.id
  const same = data.applied?.design_id === design.id
  const out = counts.removed ? `, take out ${counts.removed}` : ''
  const nothing = counts.added + counts.changed + counts.removed === 0
  const label = nothing
    ? 'Nothing to add'
    : switching
      ? `Switch to ${design.name}${out}`
      : same
        ? `Update OBS${out}`
        : counts.changed
          ? `Add ${counts.added} scene${counts.added === 1 ? '' : 's'}, change ${counts.changed}${out}`
          : `Add ${counts.added} scene${counts.added === 1 ? '' : 's'} to OBS${out}`
  const submit = () =>
    void run('apply', async () => {
      if (plan.alert_style !== false) await rememberPrevAlert(client, design)
      return api.apply(design.id, plan)
    }).then((r) => r && onDone(r))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ObsSwitch
          reach={{ ok: true, why: null }}
          checked
          onChange={(v) => !v && onOff(selectionEdited ? picked : undefined)}
        />
        <ModeSwitch screen="theme-obs" />
      </div>
      {switching && (
        <p className="m-0 flex items-center gap-1.5 text-[14px] text-text-2">
          <Swap size={15} aria-hidden className="text-accent-text" />
          Takes {data.applied?.design_name}’s place in OBS.
        </p>
      )}
      {mode === 'advanced' ? (
        <Table design={design} data={data} plan={plan} setPlan={setPlan} setScreen={setScreen} />
      ) : (
        <>
          <Screens design={design} picked={picked} onToggle={toggle} onSetAll={setAll} />
          <Under plan={plan} />
        </>
      )}
      {data.old_widgets.length > 0 && (
        <OldWidgets data={data} plan={plan} setPlan={setPlan} detailed={mode === 'advanced'} />
      )}
      {design.content.alert_design && (
        <Switch
          label="Use its alert style"
          checked={plan.alert_style !== false}
          onChange={(v) => setPlan({ ...plan, alert_style: v })}
        />
      )}
      {problem && (
        <p role="alert" className="m-0 text-[14px] font-semibold text-danger">
          {problem.replace(/^[\w.]+:\s*/, '')}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          icon={<MonitorPlay size={16} />}
          busy={busy === 'apply'}
          disabled={!!problem || nothing}
          onClick={submit}
        >
          {label}
        </Button>
      </div>
    </div>
  )
}

/** One line: what goes under In game and Just chatting (Simple). */
function Under({ plan }: { plan: ThemePlan }) {
  const under = plan.screens.filter((s) => s.under && s.place.kind !== 'skip')
  if (!under.length) return null
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-1 text-[14px] text-text-2">
      Under them:
      {under.map((s, i) => (
        <span key={s.key}>
          <b className="font-semibold text-text">{s.under}</b>
          {i < under.length - 1 ? ',' : ''}
        </span>
      ))}
      <InfoTip>
        Your own scenes (game, camera, mic) go under the theme, so you don’t set them up again.
        Switch to Advanced to pick others.
      </InfoTip>
    </p>
  )
}

const PLACE_NEW = '__new'
const PLACE_SKIP = '__skip'

/** Advanced (board item 4): every screen's scene, what's under it and its job. */
function Table({
  design,
  data,
  plan,
  setPlan,
  setScreen,
}: {
  design: ThemeDesign
  data: ThemeObsPlan
  plan: ThemePlan
  setPlan: (p: ThemePlan) => void
  setScreen: (key: string, patch: Partial<ScreenPlan>) => void
}) {
  const placeValue = (p: ThemePlace) =>
    p.kind === 'new' ? PLACE_NEW : p.kind === 'skip' ? PLACE_SKIP : `${p.kind}:${p.scene}`
  const fromValue = (v: string): ThemePlace =>
    v === PLACE_NEW
      ? { kind: 'new' }
      : v === PLACE_SKIP
        ? { kind: 'skip' }
        : v.startsWith('on_top:')
          ? { kind: 'on_top', scene: v.slice(7) }
          : { kind: 'replace', scene: v.slice(8) }
  const ownScenes = data.obs_scenes.filter((n) => !n.startsWith(plan.prefix) || !plan.prefix)
  return (
    <div className="flex flex-col gap-3">
      <div className="hidden grid-cols-[96px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)] gap-2 font-mono text-[12px] text-text-3 sm:grid">
        <span>Screen</span>
        <span>In OBS</span>
        <span>Under it</span>
        <span>Start show</span>
      </div>
      {plan.screens.map((p) => {
        const s = design.content.scenes.find((x) => x.key === p.key)
        if (!s) return null
        const off = p.place.kind === 'skip'
        return (
          <div
            key={p.key}
            className="grid grid-cols-2 items-center gap-2 border-t border-line pt-3 sm:grid-cols-[96px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)]"
          >
            <div
              className={cx(
                'col-span-2 flex items-center gap-2 sm:col-span-1 sm:flex-col sm:items-start sm:gap-1',
                off && 'opacity-50',
              )}
            >
              <span className="block w-20 overflow-hidden rounded-[6px] border border-line sm:w-full">
                <ScenePreview design={design} sceneKey={s.key} lazy />
              </span>
              <span className="text-[13px] font-semibold text-text-2">{s.name}</span>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span aria-hidden="true" className="text-[12px] text-text-3 sm:hidden">
                In OBS
              </span>
              <Select
                aria-label={`${s.name}: in OBS`}
                className="h-9 text-[14px]"
                value={placeValue(p.place)}
                onChange={(e) => {
                  const place = fromValue(e.target.value)
                  setScreen(
                    p.key,
                    place.kind === 'skip' ? { place, under: null, role: null } : { place },
                  )
                }}
              >
                <option value={PLACE_NEW}>New: {s.name}</option>
                {ownScenes.map((n) => (
                  <option key={`t${n}`} value={`on_top:${n}`}>
                    On top of {n}
                  </option>
                ))}
                {ownScenes.map((n) => (
                  <option key={`r${n}`} value={`replace:${n}`}>
                    Replace {n}’s look
                  </option>
                ))}
                <option value={PLACE_SKIP}>Leave out</option>
              </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span aria-hidden="true" className="text-[12px] text-text-3 sm:hidden">
                Under it
              </span>
              <Select
                aria-label={`${s.name}: under it`}
                className="h-9 text-[14px]"
                disabled={off}
                value={p.under ?? ''}
                onChange={(e) => setScreen(p.key, { under: e.target.value || null })}
              >
                <option value="">Nothing</option>
                {ownScenes.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
                {data.obs_cameras.map((n) => (
                  <option key={`c${n}`} value={n}>
                    {n} (camera)
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span aria-hidden="true" className="text-[12px] text-text-3 sm:hidden">
                Start show
              </span>
              <Select
                aria-label={`${s.name}: Start show uses it for`}
                className="h-9 text-[14px]"
                disabled={off}
                value={p.role ?? ''}
                onChange={(e) =>
                  setScreen(p.key, { role: (e.target.value || null) as ThemeRole | null })
                }
              >
                <option value="">Nothing</option>
                {(Object.keys(ROLE_LABEL) as ThemeRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )
      })}
      <div className="grid grid-cols-1 items-end gap-3 border-t border-line pt-3 sm:grid-cols-2">
        <Field label="Scene names start with" hint="Empty: just the screen’s name.">
          {(f) => (
            <Input
              {...f}
              value={plan.prefix}
              name="prefix"
              spellCheck={false}
              maxLength={40}
              onChange={(e) => setPlan({ ...plan, prefix: e.target.value })}
            />
          )}
        </Field>
        <Switch
          label="Mic on break screens"
          description="Starting, BRB and Ending get your mic. Off keeps them quiet."
          checked={plan.mic_on_breaks === true}
          onChange={(v) => setPlan({ ...plan, mic_on_breaks: v })}
        />
        <Switch
          label="Switch OBS to Starting when done"
          checked={plan.switch_to_starting !== false}
          onChange={(v) => setPlan({ ...plan, switch_to_starting: v })}
        />
      </div>
    </div>
  )
}

/** Old StreamElements / Streamlabs widgets (board item 7): hidden, not deleted. */
function OldWidgets({
  data,
  plan,
  setPlan,
  detailed,
}: {
  data: ThemeObsPlan
  plan: ThemePlan
  setPlan: (p: ThemePlan) => void
  detailed: boolean
}) {
  const hide = plan.hide_old ?? []
  const all = data.old_widgets.map((w) => w.source)
  if (!detailed)
    return (
      <Switch
        label={`Hide old widgets (${data.old_widgets.length})`}
        description={`${data.old_widgets.map((w) => `${w.source} (${w.vendor})`).join(', ')}. Hidden, not deleted, so two alert boxes never play at once.`}
        checked={hide.length > 0}
        onChange={(v) => setPlan({ ...plan, hide_old: v ? all : [] })}
      />
    )
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="sr-only">Hide old widgets</legend>
      <div className="mb-1 flex items-center gap-1 text-[14.5px] font-semibold text-text">
        <span aria-hidden>Hide old widgets</span>
        <InfoTip>Hidden, not deleted. Undo shows them again.</InfoTip>
      </div>
      {data.old_widgets.map((w) => (
        <label key={w.source} className="flex items-center gap-2.5 text-[14.5px] text-text">
          <input
            type="checkbox"
            className="size-4 accent-[var(--fc-arc)]"
            checked={hide.includes(w.source)}
            onChange={(e) =>
              setPlan({
                ...plan,
                hide_old: e.target.checked
                  ? [...hide, w.source]
                  : hide.filter((x) => x !== w.source),
              })
            }
          />
          {w.source}
          <span className="ml-auto text-[13px] text-text-3">
            {w.vendor} · {w.scenes.join(', ')}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

// ---------------------------------------------------------------- after (2A's "when it's done")

function ResultDialog({
  design,
  steps,
  applied,
  onClose,
  onStyle,
  onUndone,
}: {
  design: ThemeDesign
  steps: ShowStep[]
  applied: ObsTheme | null
  onClose: () => void
  onStyle: () => void
  onUndone: () => void
}) {
  const api = useThemeObs()
  const { run, busy } = useAction()
  const failed = steps.filter((s) => s.status === 'failed').length
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={failed ? `${design.name} is partly in OBS` : `${design.name} is in OBS`}
      footer={
        <>
          <Button
            variant="ghost"
            icon={<ArrowCounterClockwise size={15} />}
            busy={busy === 'undo'}
            onClick={() =>
              void run('undo', () => api.takeOut(), { success: 'Taken out of OBS.' }).then(
                (r) => r && onUndone(),
              )
            }
          >
            Undo
          </Button>
          <Button icon={<PaintBrush size={15} />} onClick={onStyle}>
            Make it yours
          </Button>
          <Button
            variant="primary"
            icon={<Play size={15} weight="fill" />}
            onClick={() => {
              onClose()
              go({ name: 'studio', section: 'show' })
            }}
          >
            Start show
          </Button>
        </>
      }
    >
      <StepList steps={steps} />
      {applied && (
        <p className="m-0 mt-3 text-[13.5px] text-text-3">
          {applied.screens.length} scenes · nothing of yours removed
        </p>
      )}
    </Dialog>
  )
}

function StepList({ steps }: { steps: ShowStep[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="What happened">
      {steps.map((s) => (
        <li key={s.id} className="flex items-start gap-2.5 text-[14.5px]">
          <StatusIcon status={s.status} className="mt-0.5" />
          <span className="min-w-0 flex-1 font-medium text-text">{s.label}</span>
          {s.detail && <InfoTip>{s.detail}</InfoTip>}
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------- Make it yours (5A)

const SWATCHES = ['#ffa424', '#2bb673', '#33a8ff', '#ff4fa3', '#f2c94c', '#9b6bff']
const FONT_LABEL: Record<ThemeFont, string> = {
  theme: 'Theme',
  bold: 'Bold',
  clean: 'Clean',
  mono: 'Mono',
}

export function MakeItYoursDialog({
  design,
  onClose,
  onSaved,
}: {
  design: ThemeDesign
  onClose: () => void
  onSaved?: (saved: ThemeDesign) => void
}) {
  const client = useClient()
  const api = useThemeObs()
  const { run, busy } = useAction()
  const [loaded, setLoaded] = useState<ThemeDesign>(design)
  const lastPropId = useRef(design.id)
  const madeCopy = useRef<ThemeDesign | null>(null)
  const [stale, setStale] = useState(false)
  useEffect(() => {
    if (lastPropId.current !== design.id) {
      lastPropId.current = design.id
      madeCopy.current = null
      setStale(false)
      setLoaded(design)
      return
    }
    setLoaded((prev) => (design.updated_at > prev.updated_at ? design : prev))
  }, [design])
  const start = themeAccent(loaded)
  const [r, setR] = useState<Restyle>({ accent: start, font: 'theme', handle: '', logo: null })
  const [logoName, setLogoName] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const preview = useMemo(() => restyleTheme(loaded, r), [loaded, r])
  const swatches = start && !SWATCHES.includes(start) ? [start, ...SWATCHES.slice(0, 5)] : SWATCHES
  const upload = (f: File) =>
    void run('logo', () => client.upload(f, f.name)).then((m) => {
      if (!m) return
      setR((cur) => ({ ...cur, logo: m.id }))
      setLogoName(f.name)
    })
  const reloadLatest = async () => {
    const targetId = madeCopy.current?.id ?? loaded.id
    const fresh = await client.design(targetId)
    if (fresh.kind !== 'theme') throw new Error('not a theme')
    if (madeCopy.current) {
      madeCopy.current = fresh
    } else {
      setLoaded(fresh)
      onSaved?.(fresh)
    }
    setStale(false)
    return fresh
  }
  const save = () =>
    void run(
      'save',
      async () => {
        let base: ThemeDesign = madeCopy.current ?? loaded
        if (base.built_in) {
          const copy = await client.duplicateDesign(base.id, `${base.name} (mine)`)
          if (copy.kind !== 'theme') throw new Error('not a theme')
          base = {
            ...base,
            ...copy,
            content: { ...base.content, alert_design: copy.content.alert_design },
          } as ThemeDesign
          // Remember this copy so retrying after a later failure never creates a second duplicate.
          madeCopy.current = base
        }
        let saved: ThemeDesign
        try {
          const res = await client.saveDesign(restyleTheme(base, r), base.updated_at)
          if (res.kind !== 'theme') throw new Error('not a theme')
          saved = res
        } catch (e) {
          if (isDesignChanged(e)) {
            setStale(true)
            return undefined
          }
          throw e
        }
        setStale(false)
        if (madeCopy.current) {
          madeCopy.current = {
            ...madeCopy.current,
            ...saved,
            content: {
              ...madeCopy.current.content,
              alert_design: saved.content.alert_design,
            },
          } as ThemeDesign
        } else {
          setLoaded(saved)
        }
        onSaved?.(saved)
        // The theme in OBS was the built-in: the copy takes its place (same scenes, same URLs).
        const inObs = await api.current()
        if (inObs && inObs.design_id === loaded.id && saved.id !== loaded.id)
          await api.apply(saved.id)
        return {
          saved,
          inObs: !!inObs && (inObs.design_id === loaded.id || inObs.design_id === saved.id),
        }
      },
      {
        once: true,
        success: (x) =>
          x ? (x.inObs ? 'Saved. OBS shows it now.' : 'Saved as your own theme.') : null,
      },
    ).then((x) => x && onClose())
  const fullDesignerId = madeCopy.current?.id ?? loaded.id
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={`Make ${loaded.name} yours`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <a
            href={href({ name: 'designer', id: fullDesignerId })}
            className="mr-auto self-center text-[14.5px] font-semibold text-accent-text hover:underline sm:order-first"
            onClick={onClose}
          >
            Full designer
          </a>
          <Button variant="primary" busy={busy === 'save'} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {stale && <StaleNotice onReload={reloadLatest} />}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div className="flex flex-col gap-4">
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 text-[14.5px] font-semibold text-text">Colour</legend>
              <div className="flex flex-wrap items-center gap-2">
                {swatches.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={r.accent === c}
                    onClick={() => setR((cur) => ({ ...cur, accent: c }))}
                    className={cx(
                      'size-8 rounded-full border-2 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      r.accent === c ? 'border-text' : 'border-transparent',
                    )}
                    style={{ background: c }}
                  />
                ))}
                <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border-2 border-transparent bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] has-[:focus-visible]:shadow-[var(--fc-focus)]">
                  <span className="sr-only">Any colour</span>
                  <input
                    type="color"
                    className="absolute inset-0 cursor-pointer opacity-0"
                    value={r.accent ?? '#ffa424'}
                    onChange={(e) => setR((cur) => ({ ...cur, accent: e.target.value }))}
                  />
                </label>
              </div>
            </fieldset>
            <div className="flex flex-col gap-2">
              <span className="text-[14.5px] font-semibold text-text">Font</span>
              <Segmented<ThemeFont>
                label="Font"
                value={r.font ?? 'theme'}
                options={(Object.keys(FONT_LABEL) as ThemeFont[]).map((f) => ({
                  value: f,
                  label: FONT_LABEL[f],
                }))}
                onChange={(f) => setR((cur) => ({ ...cur, font: f }))}
              />
            </div>
            <Field
              label="Your name"
              hint="Fills twitch.tv/…, youtube.com/@… and kick.com/… on every screen."
            >
              {(f) => (
                <Input
                  {...f}
                  placeholder="yourname…"
                  name="handle"
                  spellCheck={false}
                  value={r.handle ?? ''}
                  maxLength={40}
                  onChange={(e) => setR((cur) => ({ ...cur, handle: e.target.value }))}
                />
              )}
            </Field>
            <div className="flex flex-col gap-2">
              <span className="flex items-center gap-1 text-[14.5px] font-semibold text-text">
                Logo
                <InfoTip>Where the theme has its mark. PNG, JPG or WebP.</InfoTip>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  icon={r.logo ? <ImageSquare size={15} /> : <UploadSimple size={15} />}
                  busy={busy === 'logo'}
                  onClick={() => file.current?.click()}
                >
                  {r.logo ? 'Change' : 'Upload'}
                </Button>
                {r.logo && (
                  <>
                    <span
                      className="max-w-40 truncate text-[13.5px] text-text-3"
                      title={logoName ?? undefined}
                    >
                      {logoName}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setR((cur) => ({ ...cur, logo: null }))}
                    >
                      Remove
                    </Button>
                  </>
                )}
                <input
                  ref={file}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) upload(f)
                    e.target.value = ''
                  }}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2" aria-label="Preview" role="group">
            <span className="block overflow-hidden rounded-[10px] border border-line">
              <ScenePreview design={preview} sceneKey="starting_soon" />
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {preview.content.scenes
                .filter((s) => s.key !== 'starting_soon')
                .slice(0, 4)
                .map((s) => (
                  <span
                    key={s.key}
                    className="block overflow-hidden rounded-[6px] border border-line"
                  >
                    <ScenePreview design={preview} sceneKey={s.key} />
                  </span>
                ))}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Your theme in OBS (6)

export function ThemeInObsCard() {
  const api = useThemeObs()
  const current = useResource(() => api.current(), [api])
  const design = useResource(
    (c) => (current.data ? c.design(current.data.design_id) : Promise.resolve(null)),
    [current.data?.design_id],
  )
  const { run, busy } = useAction()
  const [asking, setAsking] = useState(false)
  const [styling, setStyling] = useState(false)
  const stylingRef = useRef(styling)
  stylingRef.current = styling
  // Changed from elsewhere (another tab, the phone): look again when this window comes back.
  const reload = current.reload
  const reloadDesign = design.reload
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible') return
      reload()
      if (!stylingRef.current) reloadDesign()
    }
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    const every = window.setInterval(again, 30_000)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
      window.clearInterval(every)
    }
  }, [reload, reloadDesign])
  const t = current.data
  const theme = design.data?.kind === 'theme' ? (design.data as ThemeDesign) : null
  const found = t?.screens.filter((s) => s.found).length ?? 0
  const takeOut = () =>
    void run('out', () => api.takeOut(), {
      success: (r) =>
        r.applied ? 'Partly taken out. Try again with OBS open.' : 'Taken out of OBS.',
    }).then(() => {
      setAsking(false)
      current.reload()
    })
  return (
    <Panel
      id="theme-in-obs"
      title="Your theme in OBS"
      description="Change it here; the scenes in OBS follow. Take it out removes only what Ferrocast added."
    >
      {current.error && !current.data ? (
        <LoadError error={current.error} onRetry={current.reload} />
      ) : current.loading && !current.data ? (
        <Skeleton className="h-20 w-full" />
      ) : !t ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14.5px] text-text-3">None yet.</span>
          <a
            href={href({ name: 'designs', tab: 'themes' })}
            className="fc-press inline-flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface-2 px-3 text-[14.5px] font-semibold text-text hover:border-text-3"
          >
            <MonitorPlay size={16} aria-hidden />
            Pick a theme
          </a>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="block w-28 shrink-0 overflow-hidden rounded-[8px] border border-line">
              {theme ? (
                <ScenePreview design={theme} sceneKey="in_game" lazy />
              ) : (
                <Skeleton className="aspect-video w-full" />
              )}
            </span>
            <div className="min-w-0">
              <p className="m-0 truncate text-[16px] font-semibold text-text" title={t.design_name}>
                {t.design_name}
              </p>
              <p
                className={cx(
                  'm-0 text-[14px]',
                  t.screens.some((s) => s.found === false) ? 'text-warn' : 'text-text-3',
                )}
              >
                {t.screens.some((s) => s.found === null)
                  ? `${t.screens.length} scenes`
                  : found === t.screens.length
                    ? `${found} scenes in OBS`
                    : `${t.screens.length - found} of ${t.screens.length} scenes missing in OBS`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              icon={<PaintBrush size={15} />}
              disabled={!theme}
              onClick={() => setStyling(true)}
            >
              Make it yours
            </Button>
            <a
              href={href({ name: 'designs', tab: 'themes' })}
              className="fc-press inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-surface-2 px-3 text-[14px] font-semibold text-text hover:border-text-3"
            >
              <Swap size={15} aria-hidden />
              Switch theme
            </a>
            <Button
              size="sm"
              variant="ghost"
              icon={<ArrowCounterClockwise size={15} />}
              onClick={() => setAsking(true)}
            >
              Take it out
            </Button>
          </div>
        </div>
      )}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        size="sm"
        title={`Take ${t?.design_name ?? 'the theme'} out of OBS?`}
        description="Only what Ferrocast added goes. Start show’s scenes go back."
        footer={
          <>
            <Button onClick={() => setAsking(false)}>Keep it</Button>
            <Button variant="danger" busy={busy === 'out'} onClick={takeOut}>
              Take it out
            </Button>
          </>
        }
      />
      {styling && theme && (
        <MakeItYoursDialog
          design={theme}
          onSaved={(saved) => {
            if (current.data?.design_id === saved.id) design.set(saved)
            current.reload()
          }}
          onClose={() => {
            setStyling(false)
            current.reload()
            design.reload()
          }}
        />
      )}
    </Panel>
  )
}
