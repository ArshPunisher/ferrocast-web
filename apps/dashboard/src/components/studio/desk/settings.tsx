// Studio settings (2.1): what OBS's Settings window has for streaming, sound, the picture,
// recording, shortcuts and reconnecting, as plain choices first and the details under "More
// options". Saved together; what can't change now (live, or until a restart) says so.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowCounterClockwise,
  CaretLeft,
  CheckCircle,
  Broadcast,
  EyeSlash,
  FolderOpen,
  GearSix,
  Keyboard,
  Monitor,
  Plus,
  Record,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  Trash,
  Info,
  Warning,
  X,
} from '@phosphor-icons/react'
import {
  MAX_KEYS,
  addKey,
  keysOf,
  removeKey,
  sharedWith,
  usersOf,
  usesKey,
  withKeys,
} from './shortcut-keys'
import {
  WRITTEN_RECORD_FORMATS,
  describeError,
  goliveApi,
  writtenFormat,
  type AudioCare,
  type DestinationView,
  type EncodeBudgetCheck,
  type QualitySource,
  type WrittenRecordFormat,
  type PrivacyGuard,
  type StudioSettings,
} from '@ferrocast/api'
import {
  Button,
  Dialog,
  IconButton,
  InfoTip,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  cx,
  toast,
} from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { useResource } from '../../../lib/hooks'
import { useLive } from '../../../lib/store'
import { describeSettingsBitrates, describeStreamCap } from '../bitrate-summary'
import { useDesk, useDeskStats, type EngineApi } from './common'
import { sharedNote } from './record-notes'
import { AutoConfigBody } from './auto-config'
import { LogBody } from './log-viewer'
import { RemoteControlSection } from './remote-control'
import { OOPS_MIN_DELAY_S, oopsPatch } from './oops'
import { OptionsForm } from './options'
import { TRANSITIONS } from './preview'
import { inDesktopApp } from '../../../lib/external'
import { defaultRecordingsFolder, examplePath, hardwareEncoderName, os } from '../../../lib/os'

export type Page = 'stream' | 'audio' | 'picture' | 'record' | 'keys' | 'general' | 'advanced'

const PAGES: { id: Page; label: string; icon: typeof Broadcast }[] = [
  { id: 'stream', label: 'Stream quality', icon: Broadcast },
  { id: 'audio', label: 'Audio', icon: SpeakerHigh },
  { id: 'picture', label: 'Picture', icon: Monitor },
  { id: 'record', label: 'Recording', icon: Record },
  { id: 'keys', label: 'Shortcuts', icon: Keyboard },
  { id: 'general', label: 'General', icon: GearSix },
  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
]

export function SettingsDialog({
  open,
  onClose,
  start,
}: {
  open: boolean
  onClose: () => void
  start?: Page | undefined
}) {
  // The auto setup and the log open inside this dialog, with a way back, not on top of it:
  // one dialog at a time, and the changes not saved yet stay put.
  const [sub, setSub] = useState<SubView>(null)
  useEffect(() => {
    if (!open) setSub(null)
  }, [open])
  return (
    <Dialog
      compact
      open={open}
      onClose={() => (sub ? setSub(null) : onClose())}
      size="wide"
      flush
      title="Studio settings"
    >
      {open && (
        <SubViewContext.Provider value={setSub}>
          <Settings
            start={start ?? 'stream'}
            onClose={onClose}
            sub={sub}
            onBack={() => setSub(null)}
          />
        </SubViewContext.Provider>
      )}
    </Dialog>
  )
}

type SubView = 'wizard' | 'log' | null
const SubViewContext = createContext<(v: SubView) => void>(() => undefined)

/** A Mac (the only place the drawing choice applies). */
const isMac = os === 'mac'

function mergeAutoConfigOutput(target: StudioSettings, source: StudioSettings): StudioSettings {
  return {
    ...target,
    encoder: source.encoder,
    video_encoder: source.video_encoder ?? null,
    encoder_settings: { ...(source.encoder_settings ?? {}) },
    scale: source.scale ? [...source.scale] : null,
    fps: source.fps,
    video_kbps: source.video_kbps,
  }
}

function outputSignature(s: StudioSettings): string {
  return JSON.stringify([
    s.encoder,
    s.video_encoder ?? null,
    s.encoder_settings ?? {},
    s.scale ?? null,
    s.fps,
    s.video_kbps,
  ])
}

/**
 * Whether the preferences changed since they were last looked at: the first look only records
 * what they are (cached preferences are not a newer update than the fresh read), and a later
 * different signature is a real change (an auto-config applied elsewhere).
 */
export function prefsChanged(
  seen: string | null,
  next: string,
): { changed: boolean; seen: string } {
  if (seen === null) return { changed: false, seen: next }
  return { changed: next !== seen, seen: next }
}

function Settings({
  start,
  onClose,
  sub,
  onBack,
}: {
  start: Page
  onClose: () => void
  sub: SubView
  onBack: () => void
}) {
  const { api, prefs } = useDesk()
  const loaded = useResource(() => api.studioSettings(), [api])
  const [page, setPage] = useState<Page>(start)
  const [draft, setDraft] = useState<StudioSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const lastOutputSigRef = useRef<string | null>(null)
  // The preferences as last looked at, apart from the settings read: a stale cached copy that
  // differs from the fresh read is not a newer update.
  const seenPrefsSigRef = useRef<string | null>(null)
  useEffect(() => {
    if (loaded.data && !draft) {
      setDraft(loaded.data)
      lastOutputSigRef.current = outputSignature(loaded.data)
    }
  }, [loaded.data, draft])
  const prefsData = prefs?.data ?? null
  useEffect(() => {
    if (!prefsData || !draft) return
    const look = prefsChanged(seenPrefsSigRef.current, outputSignature(prefsData))
    seenPrefsSigRef.current = look.seen
    if (look.changed) {
      lastOutputSigRef.current = look.seen
      loaded.set((prev) => (prev ? mergeAutoConfigOutput(prev, prefsData) : prefsData))
      setDraft((d) => (d ? mergeAutoConfigOutput(d, prefsData) : d))
    }
  }, [prefsData, draft, loaded])
  const syncFromAutoConfig = useCallback(
    (next: StudioSettings) => {
      lastOutputSigRef.current = outputSignature(next)
      seenPrefsSigRef.current = outputSignature(next)
      loaded.set((prev) => (prev ? mergeAutoConfigOutput(prev, next) : next))
      prefs.set(next)
      setDraft((d) => (d ? mergeAutoConfigOutput(d, next) : d))
    },
    [loaded, prefs],
  )
  if (loaded.error && !loaded.data)
    return (
      <div className="p-6">
        <LoadError error={loaded.error} onRetry={loaded.reload} />
      </div>
    )
  if (!draft || !loaded.data) return <Skeleton className="m-6 h-96" />
  const set = (patch: Partial<StudioSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const changed = JSON.stringify(draft) !== JSON.stringify(loaded.data)
  const save = async () => {
    setSaving(true)
    try {
      const r = await api.setStudioSettings(draft)
      lastOutputSigRef.current = outputSignature(r.settings)
      seenPrefsSigRef.current = outputSignature(r.settings)
      loaded.set(r.settings)
      prefs.set(r.settings)
      setDraft(r.settings)
      const conn = useLive.getState().conn
      if (conn) {
        const askedAt = Date.now()
        void Promise.resolve()
          .then(() => goliveApi(conn.client).view())
          .then((v) => {
            if (v) useLive.getState().setGoLiveView(v, askedAt)
          })
          .catch(() => undefined)
      }
      toast(
        r.restart
          ? {
              tone: 'warn',
              message: 'Saved.',
              hint: r.restart,
              detail: r.restart_detail,
              // Only a restart of Ferrocast applies some settings (the sound rate, broadcast
              // timing): offered right here. It refuses while streaming or recording, and says so.
              ...(/restart/i.test(r.restart)
                ? {
                    action: {
                      label: 'Restart',
                      run: () =>
                        void api.restart().catch((err: unknown) => {
                          const d = describeError(err)
                          toast({
                            tone: 'error',
                            message: d.message,
                            ...(d.hint ? { hint: d.hint } : {}),
                          })
                        }),
                    },
                  }
                : {}),
            }
          : { tone: 'ok', message: 'Saved.' },
      )
      // Saved: done here (owner, 29 Oct). A failure keeps it open to fix.
      onClose()
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
    } finally {
      setSaving(false)
    }
  }
  const here = PAGES.find((p) => p.id === page)
  if (sub) {
    return (
      <div className="flex min-h-0 flex-1 flex-col border-t border-line">
        <div className="flex flex-none items-center gap-2 border-b border-line bg-surface-2 px-3 py-2">
          <Button size="xs" variant="ghost" onClick={onBack}>
            <CaretLeft size={14} weight="bold" /> Settings
          </Button>
          <h3 className="m-0 font-display text-[15px] font-bold">
            {sub === 'wizard' ? 'Set up for me' : 'Log'}
          </h3>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {sub === 'wizard' ? (
            <AutoConfigBody
              s={draft}
              onApply={set}
              onSynced={syncFromAutoConfig}
              onClose={onBack}
            />
          ) : (
            <LogBody />
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-line">
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {/* The pages: a side list like the system's settings (a strip on phones). */}
        <nav
          aria-label="Settings"
          className="flex shrink-0 flex-wrap gap-1 border-b border-line bg-surface-2 p-2 sm:w-[220px] sm:flex-col sm:flex-nowrap sm:overflow-x-hidden sm:overflow-y-auto sm:border-r sm:border-b-0 sm:p-3"
        >
          {PAGES.map((p) => {
            const Icon = p.icon
            const on = page === p.id
            return (
              <button
                key={p.id}
                type="button"
                aria-current={on ? 'page' : undefined}
                onClick={() => setPage(p.id)}
                className={cx(
                  'flex h-8 shrink-0 items-center gap-2.5 rounded-[5px] px-2.5 text-left text-[13px] font-semibold whitespace-nowrap transition-colors',
                  on ? 'fc-picked' : 'text-text-2 hover:bg-surface-3 hover:text-text',
                )}
              >
                <Icon size={18} weight={on ? 'fill' : 'regular'} aria-hidden />
                {p.label}
              </button>
            )
          })}
        </nav>
        <div
          key={page}
          className="@container relative flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto [scrollbar-gutter:stable] [&>*]:shrink-0 overscroll-contain px-5 py-5 sm:px-8 sm:py-6"
        >
          {here && (
            <h3 className="m-0 hidden font-display text-[17px] font-bold tracking-tight sm:block">
              {here.label}
            </h3>
          )}
          {page === 'stream' && <StreamPage s={draft} set={set} />}
          {page === 'audio' && <AudioPage s={draft} set={set} />}
          {page === 'picture' && <PicturePage s={draft} set={set} />}
          {page === 'record' && <RecordPage s={draft} set={set} />}
          {page === 'keys' && <KeysPage s={draft} set={set} />}
          {page === 'general' && <GeneralPage s={draft} set={set} />}
          {page === 'advanced' && <AdvancedPage s={draft} set={set} />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-5 py-3 sm:px-6">
        {changed ? (
          <>
            <span className="text-[14px] font-semibold text-warn">Not saved yet</span>
            <Button variant="ghost" onClick={() => setDraft(loaded.data)}>
              Undo changes
            </Button>
          </>
        ) : null}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button variant="primary" busy={saving} disabled={!changed} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  )
}

interface PageProps {
  s: StudioSettings
  set: (patch: Partial<StudioSettings>) => void
}

function Heading({ children, info }: { children: ReactNode; info?: string }) {
  return (
    <h3 className="m-0 flex items-center gap-1 text-[11px] font-bold tracking-[0.07em] text-text-2 uppercase">
      {children}
      {info && <InfoTip label={`About ${String(children).toLowerCase()}`}>{info}</InfoTip>}
    </h3>
  )
}

/** A choice drawn as a card; the picked one is outlined. */
/** A group of `Choice` cards: one radio group, the arrow keys move between its cards. */
function ChoiceGrid({
  label,
  className,
  children,
}: {
  label: string
  className: string
  children: ReactNode
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={className}
      onKeyDown={(e) => {
        const step =
          e.key === 'ArrowRight' || e.key === 'ArrowDown'
            ? 1
            : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
              ? -1
              : 0
        if (!step) return
        const cards = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'))
        const at = cards.indexOf(document.activeElement as HTMLElement)
        if (at < 0) return
        e.preventDefault()
        const next = cards[(at + step + cards.length) % cards.length]
        next?.focus()
        next?.click()
      }}
    >
      {children}
    </div>
  )
}

function Choice({
  on,
  title,
  sub,
  note,
  onPick,
}: {
  on: boolean
  title: string
  sub?: string
  note?: string
  onPick: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={cx(
        'relative flex min-w-0 flex-col items-start gap-0.5 rounded-control border px-3.5 py-3 text-left transition-colors',
        // Picked: the same solid fill as every other pick (owner, 27 Oct), with a tick.
        on
          ? 'fc-picked border-transparent'
          : 'border-line-strong bg-surface-2 hover:border-text-3 hover:bg-surface-3',
      )}
    >
      {on && (
        <CheckCircle size={18} weight="fill" aria-hidden className="absolute top-2.5 right-2.5" />
      )}
      <b className="pr-6 font-display text-[14px]">{title}</b>
      {sub && <span className="font-mono text-[13.5px] text-text-2 tabular-nums">{sub}</span>}
      {note && <span className="text-[13.5px] text-text-3">{note}</span>}
    </button>
  )
}

/** One setting as a row: the label left, its control right (stacked on a phone). */
function Row({
  label,
  sub,
  subInfo,
  children,
  info,
}: {
  label: string
  sub?: ReactNode
  subInfo?: { label: string; detail: string } | undefined
  children: ReactNode
  info?: string
}) {
  return (
    <div className="grid min-h-9 grid-cols-1 items-center gap-2 border-t border-line py-1.5 first:border-t-0 @lg:grid-cols-[minmax(0,1fr)_minmax(0,260px)] @lg:gap-4">
      <div className="flex min-w-0 items-center gap-1 text-[13px]">
        <span className="min-w-0">
          {label}
          {sub && (
            <span className="flex flex-wrap items-center gap-1 text-[11.5px] text-text-3">
              <span className="min-w-0 break-words">{sub}</span>
              {subInfo && <InfoTip label={subInfo.label}>{subInfo.detail}</InfoTip>}
            </span>
          )}
        </span>
        {info && <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip>}
      </div>
      <div className="flex items-center justify-start gap-2 @lg:justify-end">{children}</div>
    </div>
  )
}

function NumberBox({
  label,
  value,
  min,
  max,
  unit,
  disabled,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  unit?: string
  disabled?: boolean
  onChange: (n: number) => void
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <span className="flex items-center gap-2">
      <Input
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        disabled={disabled}
        className="w-24! text-right tabular-nums"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = Math.round(Number(text))
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
          else setText(String(value))
        }}
      />
      {/* A steady width, so boxes with different units line up. */}
      {unit && <span className="w-10 shrink-0 text-[14px] text-text-3">{unit}</span>}
    </span>
  )
}

const PRESETS = [
  {
    id: 'smooth',
    title: 'Smooth',
    kbps: 4500,
    scale: [1280, 720] as [number, number],
    note: 'Steady on a slow upload',
  },
  { id: 'sharp', title: 'Sharp', kbps: 6000, scale: null, note: 'What Twitch takes' },
  { id: 'max', title: 'Max', kbps: 12000, scale: null, note: 'YouTube only' },
] as const

/** The recording card picked: an unknown value from the engine is "Your own", never nothing. */
export function recordChoice(q: string | null | undefined): StudioSettings['record_quality'] {
  return q === 'stream' || q === 'high' || q === 'balanced' || q === 'lossless' ? q : 'custom'
}

/** The encoder card picked: anything but software is the hardware one. */
export function encoderChoice(e: string | null | undefined): StudioSettings['encoder'] {
  return e === 'software' ? 'software' : 'hardware'
}

type Preset = (typeof PRESETS)[number]

/** The picture size a preset sends on a canvas this tall: its own scale only when that is smaller. */
function presetScale(p: Preset, height: number): [number, number] | null {
  return p.scale && p.scale[1] < height ? [p.scale[0], p.scale[1]] : null
}

/**
 * The quality card the settings match: a preset when both the bitrate and the sent size are
 * the preset's, else `custom` (Your own), so exactly one card is always picked.
 */
export function streamQuality(
  s: Pick<StudioSettings, 'video_kbps' | 'height' | 'scale'>,
): Preset['id'] | 'custom' {
  const sent = s.scale ? `${s.scale[0]}x${s.scale[1]}` : ''
  const hit = PRESETS.find((p) => {
    const want = presetScale(p, s.height)
    return p.kbps === s.video_kbps && (want ? `${want[0]}x${want[1]}` : '') === sent
  })
  return hit?.id ?? 'custom'
}

const HARDWARE_H264 = 'com.apple.videotoolbox.videoencoder.ave.avc'

/** The encoder used: the one picked, else the Mac's hardware H.264 or x264. */
function effectiveEncoder(picked: string | null, encoder: StudioSettings['encoder']): string {
  return picked ?? (encoder === 'hardware' ? HARDWARE_H264 : 'obs_x264')
}

/** What the plain controls set on the encoder, shown under its own options. */
function baseOptions(s: StudioSettings): Record<string, unknown> {
  return {
    bitrate: s.video_kbps,
    rate_control: s.vbr ? 'VBR' : 'CBR',
    keyint_sec: s.keyframe_s,
    profile: s.profile,
    bframes: s.b_frames,
  }
}

/** Every video encoder on this computer, or "picked for you". */
function EncoderSelect({
  label,
  value,
  onChange,
}: {
  label: string
  value: string | null
  onChange: (id: string | null) => void
}) {
  const { kinds } = useDesk()
  // Video encoders only (OBS lists sound ones alongside).
  const list = kinds.data?.encoders.filter((e) => !/aac|opus|pcm|alac|flac|audio/i.test(e.id)) ?? []
  return (
    <Select
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">Picked for you</option>
      {list.map((e) => (
        <option key={e.id} value={e.id}>
          {e.name}
        </option>
      ))}
      {value && !list.some((e) => e.id === value) && (
        <option value={value}>{value} (not here)</option>
      )}
    </Select>
  )
}

/**
 * OBS's Advanced output options for one encoder (preset, tune, lookahead, x264 options, GPU…),
 * drawn from what the encoder describes. Only changed keys are kept; they win over the plain
 * controls above.
 */
export function EncoderOptions({
  id,
  base,
  settings,
  onChange,
}: {
  id: string
  base: Record<string, unknown>
  settings: Record<string, unknown>
  onChange: (next: Record<string, unknown>) => void
}) {
  const { api } = useDesk()
  const [open, setOpen] = useState(false)
  const merged = useMemo(() => ({ ...base, ...settings }), [base, settings])
  const key = JSON.stringify(merged)
  const got = useResource(
    () => (open ? api.encoderOptions(id, merged) : Promise.resolve(null)),

    [api, id, open, key],
  )
  const changed = Object.keys(settings).length
  return (
    <details
      className="my-1 rounded-control border border-line"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer px-3 py-2 text-[14px] font-semibold text-accent-text">
        Every option of this encoder{changed ? ` (${changed} changed)` : ''}
      </summary>
      <div className="flex flex-col gap-3 border-t border-line p-3">
        {got.error && !got.data ? (
          <LoadError error={got.error} onRetry={got.reload} />
        ) : !got.data ? (
          <Skeleton className="h-32" />
        ) : (
          <OptionsForm
            opts={got.data.options}
            values={{ ...got.data.values, ...merged }}
            onChange={(k, v) => onChange({ ...settings, [k]: v })}
          />
        )}
        {changed > 0 && (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange({})}>
            Back to the plain settings
          </Button>
        )}
      </div>
    </details>
  )
}

export function StreamPage({
  s,
  set,
  destinations,
  ignoreServiceLimits,
  live,
  encodeBudget,
  qualitySource,
}: PageProps & {
  destinations?: DestinationView[]
  ignoreServiceLimits?: boolean
  live?: boolean
  encodeBudget?: EncodeBudgetCheck | null
  qualitySource?: QualitySource
}) {
  const openSub = useContext(SubViewContext)
  const [more, setMore] = useState(false)
  const sentW = s.scale?.[0] ?? s.width
  const sentH = s.scale?.[1] ?? s.height
  const sent: [number, number] = [sentW, sentH]
  const quality = streamQuality(s)
  const conn = useLive((st) => st.conn)
  const goliveView = useLive((st) => st.goliveView)
  const storeFrame = useLive((st) => st.studio.golive)
  const liveDests = goliveView?.destinations ?? storeFrame?.destinations
  const [fetchRev, setFetchRev] = useState(0)
  const [fetched, setFetched] = useState<{
    conn: typeof conn
    rev: number
    dests: DestinationView[]
    ignoreServiceLimits: boolean
    live: boolean
    encodeBudget: EncodeBudgetCheck | null
    source: QualitySource
    error: boolean
  } | null>(null)
  const needsFetch = !destinations && !goliveView && !liveDests && !!conn
  useEffect(() => {
    if (
      (destinations && ignoreServiceLimits !== undefined && live !== undefined) ||
      goliveView ||
      !conn
    )
      return
    let alive = true
    void Promise.resolve()
      .then(() => goliveApi(conn.client).view())
      .then(
        (v) =>
          alive &&
          v &&
          setFetched({
            conn,
            rev: fetchRev,
            dests: v.destinations,
            ignoreServiceLimits: Boolean(v.advanced?.ignore_service_limits),
            live: Boolean(v.live),
            encodeBudget: v.encode_budget ?? null,
            source: v.obs.streaming && v.obs.points_here && !v.live ? 'obs' : 'studio',
            error: false,
          }),
      )
      .catch(
        () =>
          alive &&
          setFetched({
            conn,
            rev: fetchRev,
            dests: [],
            ignoreServiceLimits: false,
            live: false,
            encodeBudget: null,
            source: 'studio',
            error: true,
          }),
      )
    return () => {
      alive = false
    }
  }, [conn, destinations, fetchRev, goliveView, ignoreServiceLimits, live])
  const fetchedData = fetched && fetched.conn === conn && fetched.rev === fetchRev ? fetched : null
  const fetchLoading = needsFetch && !fetchedData
  const fetchFailed = Boolean(needsFetch && fetchedData?.error)
  const ignoreLimits =
    ignoreServiceLimits ??
    goliveView?.advanced?.ignore_service_limits ??
    fetchedData?.ignoreServiceLimits ??
    false
  const isLive = live ?? goliveView?.live ?? storeFrame?.live ?? fetchedData?.live ?? false
  const effectiveDests = useMemo(
    () => destinations ?? liveDests ?? fetchedData?.dests ?? [],
    [destinations, liveDests, fetchedData],
  )
  const effectiveBudget =
    encodeBudget !== undefined
      ? encodeBudget
      : (goliveView?.encode_budget ??
        storeFrame?.encode_budget ??
        fetchedData?.encodeBudget ??
        null)
  const effectiveSource =
    qualitySource ??
    (goliveView
      ? goliveView.obs.streaming && goliveView.obs.points_here && !goliveView.live
        ? 'obs'
        : 'studio'
      : fetchedData && !fetchedData.error
        ? fetchedData.source
        : undefined)
  const hasDestContext = Boolean(destinations || liveDests || (fetchedData && !fetchedData.error))
  const capSummary = useMemo(
    () =>
      describeStreamCap(s.video_kbps, effectiveDests, {
        ignoreServiceLimits: ignoreLimits,
        live: isLive,
        encodeBudget: effectiveBudget,
        source: effectiveSource,
        draftWidth: sentW,
        draftHeight: sentH,
        draftFps: s.fps,
      }),
    [
      s.video_kbps,
      effectiveDests,
      ignoreLimits,
      isLive,
      effectiveBudget,
      effectiveSource,
      sentW,
      sentH,
      s.fps,
    ],
  )
  const bitrateBreakdown = useMemo(
    () =>
      describeSettingsBitrates(
        { videoKbps: s.video_kbps, width: sentW, height: sentH, fps: s.fps },
        effectiveDests,
        {
          ignoreServiceLimits: ignoreLimits,
          encodeBudget: effectiveBudget,
          source: effectiveSource,
        },
      ),
    [
      s.video_kbps,
      sentW,
      sentH,
      s.fps,
      effectiveDests,
      ignoreLimits,
      effectiveBudget,
      effectiveSource,
    ],
  )
  const bitrateSub: ReactNode = fetchLoading ? (
    'Checking platform limits…'
  ) : fetchFailed ? (
    <span>
      Couldn’t check platform limits.{' '}
      <button
        type="button"
        onClick={() => setFetchRev((r) => r + 1)}
        className="underline text-accent-text hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        Retry
      </button>
    </span>
  ) : hasDestContext ? (
    (bitrateBreakdown.line ?? 'No platforms enabled')
  ) : (
    'Video sent to each platform'
  )
  const bitrateSubInfo =
    !fetchLoading && !fetchFailed && hasDestContext
      ? bitrateBreakdown.line && bitrateBreakdown.detail
        ? { label: 'About bitrate per platform', detail: bitrateBreakdown.detail }
        : {
            label: 'About platform bitrates',
            detail: 'Turn on a platform in Go live to see how your bitrate applies to each one.',
          }
      : undefined
  return (
    <>
      <button
        type="button"
        onClick={() => openSub('wizard')}
        className="fc-press flex items-center gap-3 rounded-panel border border-accent-line bg-accent-soft px-4 py-3 text-left hover:border-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        <Sparkle size={22} weight="fill" className="shrink-0 text-accent-text" aria-hidden />
        <span className="flex flex-col">
          <b className="font-display text-[14px] text-text">Set up for me</b>
          <span className="text-[13.5px] text-text-2">
            Benchmarks your encoder and upload, with automatic rollback protection.
          </span>
        </span>
      </button>
      <Heading info="Higher quality needs a faster upload. Kick refuses over 8 Mbps.">
        Quality
      </Heading>
      <ChoiceGrid label="Stream quality" className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
        {PRESETS.map((p) => {
          const size = p.scale ?? [s.width, s.height]
          return (
            <Choice
              key={p.id}
              on={quality === p.id}
              title={p.title}
              sub={`${size[1]}p · ${s.fps} fps · ${(p.kbps / 1000).toFixed(1)} Mbps`}
              note={p.note}
              onPick={() => {
                const scale = presetScale(p, s.height)
                set({ video_kbps: p.kbps, scale })
              }}
            />
          )
        })}
        <Choice
          on={quality === 'custom'}
          title="Your own"
          sub={`${sent[1]}p · ${s.fps} fps · ${(s.video_kbps / 1000).toFixed(1)} Mbps`}
          note="Set in More options"
          onPick={() => setMore(true)}
        />
      </ChoiceGrid>
      {capSummary.settingsNote && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-2 px-3 py-2 text-[13.5px] leading-snug text-text-2"
        >
          <Info size={16} weight="fill" aria-hidden className="shrink-0 text-accent-text" />
          <span className="min-w-0 flex-1">{capSummary.settingsNote}</span>
          {capSummary.settingsDetail && (
            <InfoTip label="About bitrate caps">{capSummary.settingsDetail}</InfoTip>
          )}
        </p>
      )}
      <Heading
        info={
          isMac
            ? "The encoder turns the picture into video. The Mac's own is light on the computer."
            : 'The encoder turns the picture into video. Your graphics card’s own (NVIDIA NVENC, AMD or Intel Quick Sync) is light on the computer.'
        }
      >
        Encoder
      </Heading>
      <ChoiceGrid label="Encoder" className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
        <Choice
          on={encoderChoice(s.encoder) === 'hardware'}
          title={hardwareEncoderName()}
          note={
            isMac
              ? 'Recommended. Keeps games smooth.'
              : 'Recommended. NVIDIA, AMD or Intel; keeps games smooth.'
          }
          onPick={() => set({ encoder: 'hardware' })}
        />
        <Choice
          on={encoderChoice(s.encoder) === 'software'}
          title="Software (x264)"
          note="Sharper at low bitrates, uses more CPU."
          onPick={() => set({ encoder: 'software' })}
        />
      </ChoiceGrid>
      <details
        className="rounded-control border border-line"
        open={more}
        onToggle={(e) => setMore(e.currentTarget.open)}
      >
        <summary className="cursor-pointer px-3.5 py-2.5 text-[13px] font-semibold text-accent-text">
          More options
        </summary>
        <div className="border-t border-line px-3.5 py-1">
          <Row label="Bitrate" sub={bitrateSub} subInfo={bitrateSubInfo}>
            <NumberBox
              label="Bitrate"
              value={s.video_kbps}
              min={500}
              max={60000}
              unit="Kbps"
              onChange={(video_kbps) => set({ video_kbps })}
            />
          </Row>
          <Row label="Rate control" info="Platforms ask for steady (CBR).">
            <Segmented
              label="Rate control"
              value={s.vbr ? 'vbr' : 'cbr'}
              options={[
                { value: 'cbr', label: 'Steady' },
                { value: 'vbr', label: 'Varies' },
              ]}
              onChange={(v) => set({ vbr: v === 'vbr' })}
            />
          </Row>
          <Row label="Keyframe every">
            <Select
              aria-label="Keyframe every"
              value={String(s.keyframe_s)}
              onChange={(e) => set({ keyframe_s: Number(e.target.value) })}
            >
              <option value="2">2 s (recommended)</option>
              <option value="1">1 s</option>
              <option value="4">4 s</option>
              <option value="0">Auto (2 s for streams, 10 s for recordings)</option>
            </Select>
          </Row>
          <Row label="Profile">
            <Select
              aria-label="Profile"
              value={s.profile}
              onChange={(e) => set({ profile: e.target.value as StudioSettings['profile'] })}
            >
              <option value="high">High</option>
              <option value="main">Main</option>
              <option value="baseline">Baseline</option>
            </Select>
          </Row>
          <Row
            label="B-frames"
            info="A cleaner picture for the same bitrate, as OBS has by default. Only the Mac's own encoder uses it (x264 and Windows encoders send none). Takes effect the next time you go live or record. Baseline profile has none. If a destination looks wrong, turn it off."
          >
            <Switch
              label="B-frames"
              hideLabel
              checked={Boolean(s.b_frames)}
              onChange={(b_frames) => set({ b_frames })}
            />
          </Row>
          <Row label="Send at" sub="Smaller than the picture saves upload">
            <Select
              aria-label="Send at"
              value={s.scale ? s.scale.join('x') : 'canvas'}
              onChange={(e) =>
                set({
                  scale:
                    e.target.value === 'canvas'
                      ? null
                      : (e.target.value.split('x').map(Number) as [number, number]),
                })
              }
            >
              <option value="canvas">
                The picture&apos;s size ({s.width}×{s.height})
              </option>
              {[
                [1920, 1080],
                [1600, 900],
                [1280, 720],
                [960, 540],
                [852, 480],
              ]
                .filter(([, h]) => (h ?? 0) < s.height)
                .map(([w, h]) => (
                  <option key={`${w}x${h}`} value={`${w}x${h}`}>
                    {w}×{h}
                  </option>
                ))}
              {/* A size typed below stays in the list. */}
              {s.scale &&
                !['1920x1080', '1600x900', '1280x720', '960x540', '852x480'].includes(
                  s.scale.join('x'),
                ) && (
                  <option value={s.scale.join('x')}>
                    {s.scale[0]}×{s.scale[1]} (custom)
                  </option>
                )}
            </Select>
          </Row>
          {s.scale && (
            <>
              <Row label="Custom size" sub="Even numbers; the picture is scaled to fit">
                <span className="flex flex-wrap items-center gap-2">
                  <NumberBox
                    label="Width"
                    value={s.scale[0]}
                    min={128}
                    max={7680}
                    unit=""
                    onChange={(w) => set({ scale: [w & ~1, s.scale?.[1] ?? 720] })}
                  />
                  ×
                  <NumberBox
                    label="Height"
                    value={s.scale[1]}
                    min={72}
                    max={4320}
                    unit="px"
                    onChange={(h) => set({ scale: [s.scale?.[0] ?? 1280, h & ~1] })}
                  />
                </span>
              </Row>
              <Row label="Scaling" sub="How the picture is made smaller. Bicubic suits most">
                <Select
                  aria-label="Scaling"
                  value={s.scale_filter ?? 'bicubic'}
                  onChange={(e) =>
                    set({
                      scale_filter: e.target.value as NonNullable<StudioSettings['scale_filter']>,
                    })
                  }
                >
                  <option value="bilinear">Bilinear (fastest)</option>
                  <option value="bicubic">Bicubic</option>
                  <option value="lanczos">Lanczos (sharpest)</option>
                  <option value="area">Area</option>
                </Select>
              </Row>
            </>
          )}
          <Row label="Encoder" info="One you pick here wins over the choice above (HEVC, AV1…).">
            <EncoderSelect
              label="Encoder"
              value={s.video_encoder ?? null}
              onChange={(video_encoder) => set({ video_encoder, encoder_settings: {} })}
            />
          </Row>
          <EncoderOptions
            id={effectiveEncoder(s.video_encoder ?? null, s.encoder)}
            base={baseOptions(s)}
            settings={s.encoder_settings ?? {}}
            onChange={(encoder_settings) => set({ encoder_settings })}
          />
          <Row label="Audio quality">
            <Select
              aria-label="Audio quality"
              value={String(s.audio_kbps)}
              onChange={(e) => set({ audio_kbps: Number(e.target.value) })}
            >
              {[96, 128, 160, 192, 256, 320].map((k) => (
                <option key={k} value={k}>
                  {k} Kbps{k === 160 ? ' (recommended)' : ''}
                </option>
              ))}
            </Select>
          </Row>
        </div>
      </details>
    </>
  )
}

function AudioPage({ s, set }: PageProps) {
  const { api } = useDesk()
  const devices = useResource(() => api.monitoring(), [api])
  const current = s.monitoring ? s.monitoring[1] : 'default'
  return (
    <>
      <Heading info="Where sounds set to Hear it play.">Listening</Heading>
      <div className="flex flex-col">
        <Row label="Hear sounds on">
          {devices.data ? (
            <Select
              aria-label="Hear sounds on"
              value={current}
              onChange={(e) => {
                const d = devices.data?.devices.find((x) => x.id === e.target.value)
                set({ monitoring: !d || d.id === 'default' ? null : [d.name, d.id] })
              }}
            >
              {!devices.data.devices.some((d) => d.id === 'default') && (
                <option value="default">
                  {isMac ? 'The Mac’s output' : 'The computer’s output'}
                </option>
              )}
              {devices.data.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id === 'default'
                    ? isMac
                      ? 'The Mac’s output'
                      : 'The computer’s output'
                    : d.name}
                </option>
              ))}
            </Select>
          ) : (
            <Skeleton className="h-9 w-48" />
          )}
        </Row>
      </div>
      <Heading info="Changes apply at once.">Sound</Heading>
      <div className="flex flex-col">
        <Row
          label="Sample rate"
          info="The rate sound is mixed and recorded at. 48 kHz suits video; 44.1 kHz for music-first files. Applies from the next start. The strong noise removal needs 48 kHz."
        >
          <Select
            aria-label="Sample rate"
            value={String(s.sample_rate ?? 48000)}
            onChange={(e) => set({ sample_rate: Number(e.target.value) as 44100 | 48000 })}
          >
            <option value="48000">48 kHz</option>
            <option value="44100">44.1 kHz</option>
          </Select>
        </Row>
        <Row
          label="True peak meters"
          info="Catches peaks between samples (OBS's True Peak), a little more work for the computer."
        >
          <Switch
            label="True peak meters"
            hideLabel
            checked={!!s.true_peak}
            onChange={(true_peak) => set({ true_peak })}
          />
        </Row>
        <Row
          label="Low latency sound"
          info="Sound waits at most 60 ms for a late device (plus what a filter like Strong noise removal needs) instead of up to a second, so you hear yourself sooner. A device that keeps running late may click."
        >
          <Switch
            label="Low latency sound"
            hideLabel
            checked={!!s.low_latency_audio}
            onChange={(low_latency_audio) => set({ low_latency_audio })}
          />
        </Row>
      </div>
      <Heading info="Changes apply at once and are kept with your scenes.">
        Sound that looks after itself
      </Heading>
      <SoundCare />
      <Heading info="Heard in every scene. Changes apply at once.">Everywhere</Heading>
      <EverywhereDevices />
    </>
  )
}

const DEPTHS = [
  { db: -6, label: 'A little' },
  { db: -12, label: 'Clearly' },
  { db: -18, label: 'A lot' },
] as const

/** Steady loudness, and music quieter while you talk (kept with the scenes). */
function SoundCare() {
  const { api, scene } = useDesk()
  const liveLoudness = useDeskStats((s) => s?.engine?.loudness?.target_lufs)
  const loaded = useResource(() => api.audioCare(), [api])
  const sounds = useResource(async () => (await api.audio(scene)).map((a) => a.name), [api, scene])
  const [care, setCare] = useState<AudioCare | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (liveLoudness === undefined) return
    setCare((prev) => (prev ? { ...prev, loudness_lufs: liveLoudness } : prev))
    loaded.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveLoudness])
  const now = care ?? loaded.data ?? null
  if (loaded.error) return <LoadError error={loaded.error} onRetry={loaded.reload} />
  if (!now) return <Skeleton className="h-24 w-full" />
  const save = async (next: AudioCare) => {
    setBusy(true)
    try {
      setCare(await api.setAudioCare(next))
    } catch (e) {
      toast({ tone: 'error', message: describeError(e).message })
    } finally {
      setBusy(false)
    }
  }
  const duck = now.ducking
  const toggle = (list: 'voices' | 'music', name: string) => {
    if (!duck) return
    const other = list === 'voices' ? 'music' : 'voices'
    const has = duck[list].includes(name)
    void save({
      ...now,
      ducking: {
        ...duck,
        [list]: has ? duck[list].filter((n) => n !== name) : [...duck[list], name],
        // One source is a voice or music, not both.
        [other]: duck[other].filter((n) => n !== name),
      },
    })
  }
  const chips = (list: 'voices' | 'music', label: string) => (
    <div className="flex flex-col gap-2">
      <span className="text-[13.5px] font-semibold text-text-2">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {(sounds.data ?? []).map((n) => {
          const on = duck?.[list].includes(n) ?? false
          return (
            <button
              key={n}
              type="button"
              aria-pressed={on}
              disabled={busy}
              onClick={() => toggle(list, n)}
              className={cx(
                'fc-press inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-[13.5px] font-semibold',
                'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-60',
                on
                  ? 'border-accent-line bg-accent-soft text-text'
                  : 'border-line bg-surface-2 text-text-2 hover:text-text',
              )}
            >
              {on && (
                <CheckCircle size={14} weight="fill" className="text-accent-text" aria-hidden />
              )}
              <span className="min-w-0 truncate" title={n}>
                {n}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
  return (
    <div className="flex flex-col">
      <Row
        label="Steady loudness"
        info="Every track at the loudness platforms use (-14 LUFS), raised or lowered slowly, never clipping."
      >
        <Switch
          label="Steady loudness"
          hideLabel
          disabled={busy}
          checked={now.loudness_lufs !== null}
          onChange={(on) => void save({ ...now, loudness_lufs: on ? -14 : null })}
        />
      </Row>
      <Row
        label="Music quieter when you talk"
        info="While your voice is heard, the music fades down, and back up half a second after you stop."
      >
        <Switch
          label="Music quieter when you talk"
          hideLabel
          disabled={busy}
          checked={duck !== null}
          onChange={(on) =>
            void save({ ...now, ducking: on ? { voices: [], music: [], depth_db: -12 } : null })
          }
        />
      </Row>
      {duck && (
        <div className="flex flex-col gap-3 py-2">
          {chips('voices', 'Your voice')}
          {chips('music', 'Music')}
          <Row label="How much quieter">
            <Segmented
              label="How much quieter"
              value={String(duck.depth_db)}
              options={DEPTHS.map((d) => ({ value: String(d.db), label: d.label }))}
              onChange={(v) => void save({ ...now, ducking: { ...duck, depth_db: Number(v) } })}
            />
          </Row>
        </div>
      )}
    </div>
  )
}

/** The six sounds heard in every scene: desktop sound 1 and 2, mics 1 to 4. */
const SLOTS = [
  { ch: 1, label: 'Desktop sound', kind: 'desktop' as const },
  { ch: 2, label: 'Desktop sound 2', kind: 'desktop' as const },
  { ch: 3, label: 'Mic', kind: 'mic' as const },
  { ch: 4, label: 'Mic 2', kind: 'mic' as const },
  { ch: 5, label: 'Mic 3', kind: 'mic' as const },
  { ch: 6, label: 'Mic 4', kind: 'mic' as const },
]

function EverywhereDevices() {
  const { api, scene, kinds, refresh } = useDesk()
  const [busy, setBusy] = useState<number | null>(null)
  const have = (ids: string[]) =>
    ids.find((k) => kinds.data?.inputs.some((i) => i.id === k)) ?? null
  const micKind = have(['coreaudio_input_capture', 'wasapi_input_capture'])
  const deskKind = have(['sck_audio_capture', 'wasapi_output_capture'])
  const now = useResource(async () => {
    const list = await api.audio(scene)
    const on = list.filter((a) => a.channel !== null)
    const devices = await Promise.all(
      on.map(async (a) => [a.channel, (await api.settings(a.name)).device_id, a.name] as const),
    )
    return devices
  }, [api, scene])
  const mics = useResource(
    () => (micKind ? api.options(micKind) : Promise.resolve([])),
    [api, micKind],
  )
  const devOpt = mics.data?.find((o) => o.key === 'device_id')
  const set = async (slot: (typeof SLOTS)[number], value: string) => {
    setBusy(slot.ch)
    try {
      const kind = slot.kind === 'mic' ? micKind : deskKind
      if (value === 'off' || !kind) await api.setChannel(slot.ch, null)
      else
        await api.setChannel(slot.ch, {
          kind,
          name: slot.label,
          // Desktop sound on macOS is ScreenCaptureKit's type 0 (the whole computer).
          settings: slot.kind === 'mic' ? { device_id: value } : { type: 0 },
        })
      now.reload()
      refresh()
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
    } finally {
      setBusy(null)
    }
  }
  if (!now.data) return <Skeleton className="h-40" />
  return (
    <div className="flex flex-col">
      {SLOTS.map((slot) => {
        const cur = now.data?.find((d) => d[0] === slot.ch)
        const value = !cur ? 'off' : slot.kind === 'mic' ? String(cur[1] ?? 'default') : 'on'
        return (
          <Row key={slot.ch} label={cur ? cur[2] : slot.label}>
            <Select
              aria-label={`${slot.label}, heard everywhere`}
              value={value}
              disabled={busy === slot.ch}
              onChange={(e) => void set(slot, e.target.value)}
            >
              <option value="off">Off</option>
              {slot.kind === 'desktop' ? (
                <option value="on">The computer&apos;s sound</option>
              ) : (
                (devOpt?.values ?? ['default']).map((v, i) => (
                  <option key={String(v)} value={String(v)}>
                    {devOpt?.choices[i] ?? 'Default'}
                  </option>
                ))
              )}
            </Select>
          </Row>
        )
      })}
    </div>
  )
}

const CANVASES = [
  { w: 1920, h: 1080, title: '1920×1080', note: 'Landscape, most streams' },
  { w: 2560, h: 1440, title: '2560×1440', note: 'Sharper, needs more upload' },
  { w: 1280, h: 720, title: '1280×720', note: 'Light on slow computers' },
  { w: 1080, h: 1920, title: '1080×1920', note: 'Vertical, for Shorts' },
]

/** Whether a canvas size is one of the cards; if not, "Your own" is the one picked. */
export function isPresetCanvas(w: number, h: number): boolean {
  return CANVASES.some((c) => c.w === w && c.h === h)
}

export function PicturePage({ s, set }: PageProps) {
  return (
    <>
      <Heading info="What scenes are built on. It can't change while you're live or recording.">
        Canvas
      </Heading>
      <ChoiceGrid label="Canvas size" className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
        {CANVASES.map((c) => (
          <Choice
            key={c.title}
            on={s.width === c.w && s.height === c.h}
            title={c.title}
            note={c.note}
            onPick={() =>
              set({ width: c.w, height: c.h, scale: s.scale && s.scale[1] < c.h ? s.scale : null })
            }
          />
        ))}
        {!isPresetCanvas(s.width, s.height) && (
          <Choice
            on
            title="Your own"
            sub={`${s.width}×${s.height}`}
            note="The size this setup has"
            onPick={() => {}}
          />
        )}
      </ChoiceGrid>
      <div className="flex flex-col">
        <Row label="Frame rate">
          <Select
            aria-label="Frame rate"
            value={String(s.fps)}
            onChange={(e) => {
              const fps = Number(e.target.value)
              // Broadcast timing only exists for 24, 30 and 60.
              set(s.fps_ntsc && ![24, 30, 60].includes(fps) ? { fps, fps_ntsc: false } : { fps })
            }}
          >
            {[24, 25, 30, 48, 50, 60, 120].map((f) => (
              <option key={f} value={f}>
                {f} fps{f === 60 ? ' (smooth games)' : f === 30 ? ' (most streams)' : ''}
              </option>
            ))}
          </Select>
        </Row>
        {[24, 30, 60].includes(s.fps) && (
          <Row
            label={`Broadcast timing (${{ 24: '23.976', 30: '29.97', 60: '59.94' }[s.fps as 24 | 30 | 60]} fps)`}
            info="A thousandth slower, as TV and most capture cards run. Use it when your sources are 29.97 or 59.94 and the picture stutters now and then. Applies from the next start."
          >
            <Switch
              label="Broadcast timing"
              hideLabel
              checked={!!s.fps_ntsc}
              onChange={(fps_ntsc) => set({ fps_ntsc })}
            />
          </Row>
        )}
      </div>
      <Heading info="A projector of every scene at once; a click puts one on air (in Studio Mode, in the preview).">
        Multiview
      </Heading>
      <div className="flex flex-col">
        <Row label="What's on air goes">
          <Select
            aria-label="Multiview layout"
            value={s.multiview_layout ?? 'top'}
            onChange={(e) =>
              set({
                multiview_layout: e.target.value as NonNullable<StudioSettings['multiview_layout']>,
              })
            }
          >
            <option value="top">Above the scenes</option>
            <option value="bottom">Below the scenes</option>
            <option value="left">Left of the scenes</option>
            <option value="right">Right of the scenes</option>
            <option value="scenes_only">Scenes only</option>
          </Select>
        </Row>
        <Row label="Scene names">
          <Switch
            label="Scene names"
            hideLabel
            checked={s.multiview_labels ?? true}
            onChange={(multiview_labels) => set({ multiview_labels })}
          />
        </Row>
        <Row label="Safe areas" info="EBU R95: where text and action stay clear of a TV's edges.">
          <Switch
            label="Safe areas"
            hideLabel
            checked={!!s.multiview_safe_areas}
            onChange={(multiview_safe_areas) => set({ multiview_safe_areas })}
          />
        </Row>
      </div>
      <PrivacySection />
    </>
  )
}

/** The Privacy section, only where the computer can leave apps out (a Mac). */
function PrivacySection() {
  const { api } = useDesk()
  const here = useResource(() => api.privacy(), [api])
  if (here.data && here.data.supported === false) return null
  return (
    <>
      <Heading info="Your screen captures leave these out, so a message never reaches the stream. Applies at once.">
        Privacy
      </Heading>
      <Privacy />
    </>
  )
}

/** Apps that often show private things, offered first. */
const PRIVATE_APPS = ['Messages', 'Mail', 'WhatsApp', 'Discord', 'Slack', 'Telegram', '1Password']

/** Notifications and chosen apps left out of screen captures (kept with the scenes). */
function Privacy() {
  const { api } = useDesk()
  const loaded = useResource(() => api.privacy(), [api])
  const running = useResource(async () => (await api.apps()).running, [api])
  const [p, setP] = useState<PrivacyGuard | null>(null)
  const [busy, setBusy] = useState(false)
  const now = p ?? loaded.data ?? null
  if (loaded.error) return <LoadError error={loaded.error} onRetry={loaded.reload} />
  if (!now) return <Skeleton className="h-24 w-full" />
  const save = async (next: PrivacyGuard) => {
    setBusy(true)
    try {
      setP(await api.setPrivacy(next))
    } catch (e) {
      toast({ tone: 'error', message: describeError(e).message })
    } finally {
      setBusy(false)
    }
  }
  // Some apps hide marks in their names (WhatsApp's starts with U+200E); match without them.
  const plain = (a: string) =>
    a.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').trim()
  const same = (a: string, b: string) => plain(a).toLowerCase() === plain(b).toLowerCase()
  const hidden = (n: string) => now.hide_apps.some((a) => same(a, n))
  // Chosen first, then the usual suspects, then whatever else is open.
  const names: string[] = []
  for (const n of [...now.hide_apps, ...PRIVATE_APPS, ...(running.data ?? [])])
    if (plain(n) && !names.some((m) => same(m, n))) names.push(plain(n))
  const toggle = (n: string) =>
    void save({
      ...now,
      hide_apps: hidden(n) ? now.hide_apps.filter((a) => !same(a, n)) : [...now.hide_apps, n],
    })
  return (
    <div className="flex flex-col">
      <Row label="Hide notifications" info="Banners and alerts never show on stream.">
        <Switch
          label="Hide notifications"
          hideLabel
          disabled={busy}
          checked={now.hide_notifications}
          onChange={(hide_notifications) => void save({ ...now, hide_notifications })}
        />
      </Row>
      <div className="flex flex-col gap-2 border-t border-line py-2.5">
        <span className="flex items-center gap-1 text-[13px]">
          Hide these apps
          <InfoTip label="About hiding apps" above>
            Their windows are cut out of a display capture, even when opened later. A window capture
            of one still shows it.
          </InfoTip>
        </span>
        <div role="group" aria-label="Hide these apps" className="flex flex-wrap gap-2">
          {names.map((n) => {
            const on = hidden(n)
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                title={n}
                disabled={busy}
                onClick={() => toggle(n)}
                className={cx(
                  'fc-press inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[13.5px] font-semibold',
                  'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-60',
                  on
                    ? 'border-accent-line bg-accent-soft text-text'
                    : 'border-line bg-surface-2 text-text-2 hover:text-text',
                )}
              >
                {on && (
                  <EyeSlash
                    size={14}
                    weight="fill"
                    className="shrink-0 text-accent-text"
                    aria-hidden
                  />
                )}
                <span className="truncate" title={n}>
                  {n}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

const FORMAT_LABEL: Record<WrittenRecordFormat, string> = {
  mp4: 'MP4',
  mov: 'MOV',
  mkv: 'MKV',
}

/** OBS's name pattern with today's date, for a preview (the common specifiers). */
export function previewName(
  pattern: string,
  s: Pick<StudioSettings, 'fps' | 'width' | 'height'>,
  at = new Date(),
): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const map: Record<string, string> = {
    '%CCYY': String(at.getFullYear()),
    '%YY': p(at.getFullYear() % 100),
    '%MM': p(at.getMonth() + 1),
    '%DD': p(at.getDate()),
    '%hh': p(at.getHours()),
    '%mm': p(at.getMinutes()),
    '%ss': p(at.getSeconds()),
    '%FPS': String(s.fps),
    '%CRES': `${s.width}x${s.height}`,
    '%%': '%',
  }
  return pattern.replace(/%CCYY|%YY|%MM|%DD|%hh|%mm|%ss|%FPS|%CRES|%%/g, (m) => map[m] ?? m)
}

/** OBS's Remux: pick a recording, an MP4 is made beside it (progress shows in the Studio). */
function RemuxButton() {
  const { api } = useDesk()
  const [busy, setBusy] = useState(false)
  const pick = async () => {
    setBusy(true)
    try {
      const got = await api.pickFile('file', 'Recordings (*.mkv *.flv *.ts *.mov *.mp4)')
      if (!got.path) return
      const r = await api.remux(got.path)
      toast({ tone: 'ok', message: 'Making an MP4.', hint: r.to })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="sm" busy={busy} onClick={() => void pick()}>
      Pick a file…
    </Button>
  )
}

/** Megabytes shown plainly: "46 MB", "1.2 GB". */
export function sizeText(mb: number): string {
  if (mb < 100) return `${Math.max(1, Math.round(mb))} MB`
  // Rounded to tens, 995 would read "1000 MB": that's 1 GB.
  if (mb < 995) return `${Math.round(mb / 10) * 10} MB`
  const gb = mb / 1000
  return `${gb < 10 ? Number(gb.toFixed(1)) : Math.round(gb)} GB`
}

/** Rough recording sizes per minute for these settings, in MB. Same as stream is the stream's
 *  own bitrate; High (constant quality 16) and Lossless (x264 at 0) depend on what's on
 *  screen, so they're estimates from the picture's size and frame rate: about 0.18 bits a
 *  pixel for High, 0.6 to 1.8 for Lossless (a still screen to a busy game). */
/** The replay buffer's memory cap as the engine applies it: 0 (an older profile) is 512 MB. */
export function replayCapMb(s: Pick<StudioSettings, 'replay_mb'>): number {
  return s.replay_mb ? s.replay_mb : 512
}

export function recordSizes(
  s: Pick<StudioSettings, 'video_kbps' | 'audio_kbps' | 'width' | 'height' | 'fps'>,
) {
  const perMin = (bitsPerSecond: number) => (bitsPerSecond * 60) / 8 / 1_000_000
  const pixels = Math.max(1, s.width) * Math.max(1, s.height) * Math.max(1, s.fps)
  return {
    stream: perMin((s.video_kbps + s.audio_kbps) * 1000),
    high: perMin(pixels * 0.18),
    balanced: perMin(pixels * 0.09),
    lossless: [perMin(pixels * 0.6), perMin(pixels * 1.8)] as const,
  }
}

export function RecordPage({ s, set }: PageProps) {
  const sizes = recordSizes(s)
  const chip = s.encoder === 'hardware' ? 'your graphics chip' : 'your processor (x264)'
  const QUALITY: Record<
    'stream' | 'high' | 'balanced' | 'lossless' | 'custom',
    { minute: string; hour: string; facts: string[]; warn?: string }
  > = {
    stream: {
      minute: sizeText(sizes.stream),
      hour: sizeText(sizes.stream * 60),
      facts: [
        'Looks exactly like what your viewers saw.',
        `Uses ${chip}. It reuses the stream's encode while live, when they can share.`,
        'Good for keeping a copy of each stream.',
      ],
    },
    high: {
      minute: sizeText(sizes.high),
      hour: sizeText(sizes.high * 60),
      facts: [
        'Sharper than the stream. Text and fast motion stay clean when you pause.',
        `Uses ${chip}, a little more than streaming.`,
        'Best for editing videos and clips.',
      ],
    },
    balanced: {
      minute: sizeText(sizes.balanced),
      hour: sizeText(sizes.balanced * 60),
      facts: [
        'Looks very close to High at about half the size.',
        `Uses ${chip}, about as much as High.`,
        'Good for long sessions and everyday recordings.',
      ],
    },
    lossless: {
      minute: `${sizeText(sizes.lossless[0])} to ${sizeText(sizes.lossless[1])}`,
      hour: `${sizeText(sizes.lossless[0] * 60)} to ${sizeText(sizes.lossless[1] * 60)}`,
      facts: [
        'Every pixel exact. On screen it looks the same as High.',
        'Only if an editor asks you for lossless files.',
      ],
      warn: 'Uses your processor (x264), not the graphics chip: while live, frames can drop.',
    },
    custom: {
      minute: '',
      hour: '',
      facts: ['Pick the encoder and its settings yourself, as in OBS.'],
    },
  }
  const choice = recordChoice(s.record_quality)
  const picked = QUALITY[choice]
  // What the engine writes: an older profile's FLV, TS or HLS records as MKV, and so on.
  const format = writtenFormat(s.record_format)
  const ext = format
  const pattern = s.record_name ?? '%CCYY-%MM-%DD %hh-%mm-%ss'
  const spaces = s.record_spaces ?? true
  const name = useMemo(() => {
    const n = previewName(pattern, s)
    return `${spaces ? n : n.replace(/ /g, '_')}.${ext}`
  }, [pattern, spaces, ext, s])
  // No folder set: the real default path shows, so you see where recordings go.
  const defaultFolder = s.record_folder_default ?? ''
  const [folder, setFolder] = useState(s.record_folder ?? defaultFolder)
  const { api } = useDesk()
  const [picking, setPicking] = useState(false)
  const pickFolder = async () => {
    setPicking(true)
    try {
      const got = await api.pickFile('folder')
      if (typeof got.path === 'string' && got.path) {
        setFolder(got.path)
        set({ record_folder: got.path })
      }
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
    } finally {
      setPicking(false)
    }
  }
  const [namePattern, setNamePattern] = useState(pattern)
  // Follows the draft (Undo changes, or a value the engine saved).
  useEffect(() => setFolder(s.record_folder ?? defaultFolder), [s.record_folder, defaultFolder])
  useEffect(() => setNamePattern(pattern), [pattern])
  const tracks = s.record_tracks ?? [1]
  // What streaming and recording at once ask of this computer's video encoder, for the
  // settings as they're picked (not yet saved). A Mac with one encoder does one 4K60 (19 Nov).
  const budget = useResource(
    () => api.encodeBudget(s),
    [
      api,
      s.width,
      s.height,
      s.fps,
      s.record_quality,
      tracks.join(','),
      s.scale?.join('x'),
      s.encoder,
      s.video_encoder,
      s.record_encoder,
      s.twitch_vod_track,
      s.replay_when_streaming,
    ],
  )
  const over = budget.data?.level === 'over'
  const atLimit = budget.data?.level === 'limit'
  // When it can't share (a source for one side only, a VOD track…), say why whatever the level.
  const cantShare = sharedNote(choice, budget.data)
  return (
    <>
      <Heading>Quality</Heading>
      <ChoiceGrid label="Recording quality" className="grid grid-cols-2 gap-2.5 @md:grid-cols-3">
        <Choice
          on={choice === 'stream'}
          title="Same as stream"
          sub={`${QUALITY.stream.minute} a minute`}
          note="Smallest files"
          onPick={() => set({ record_quality: 'stream' })}
        />
        <Choice
          on={choice === 'high'}
          title="High"
          sub={`${QUALITY.high.minute} a minute`}
          note="For editing"
          onPick={() => set({ record_quality: 'high' })}
        />
        <Choice
          on={choice === 'balanced'}
          title="Balanced"
          sub={`${QUALITY.balanced.minute} a minute`}
          note="Half of High's size"
          onPick={() => set({ record_quality: 'balanced' })}
        />
        <Choice
          on={choice === 'lossless'}
          title="Lossless"
          sub={`${sizeText(sizes.lossless[0])}+ a minute`}
          note="Huge files"
          onPick={() => set({ record_quality: 'lossless' })}
        />
        <Choice
          on={choice === 'custom'}
          title="Your own"
          note="Any encoder"
          onPick={() => set({ record_quality: 'custom' })}
        />
      </ChoiceGrid>
      {/* What the picked quality means: size, what it costs the computer, when to use it. */}
      <div
        aria-live="polite"
        className="flex flex-col gap-1.5 rounded-control border border-line bg-surface-2 px-3.5 py-3 text-[14px]"
      >
        {picked.hour && (
          <span>
            One hour of recording: <b className="tabular-nums">{picked.hour}</b>
          </span>
        )}
        {picked.facts.map((f) => (
          <span key={f} className="text-text-2">
            {f}
          </span>
        ))}
        {picked.warn && (
          <span className="flex items-start gap-1.5 font-semibold text-warn">
            <Warning size={16} weight="fill" aria-hidden className="mt-0.5 shrink-0" />
            {picked.warn}
          </span>
        )}
        {cantShare && !over && (
          <span data-testid="not-shared" className="flex items-start gap-1.5 text-text-2">
            <Info
              size={16}
              weight="fill"
              aria-hidden
              className="mt-0.5 shrink-0 text-accent-text"
            />
            <span>{cantShare}</span>
          </span>
        )}
        {over && (
          <span className="flex items-start gap-1.5 font-semibold text-warn">
            <Warning size={16} weight="fill" aria-hidden className="mt-0.5 shrink-0" />
            <span>
              When you stream and record at once, this is more than this computer&apos;s video
              encoder does: both drop frames.{' '}
              {budget.data?.why_not_shared && s.record_quality === 'stream'
                ? `Same as stream can't share here: ${budget.data.why_not_shared}.`
                : 'Same as stream shares one encode.'}
              {budget.data?.replay ? ' The replay buffer is an encode of its own.' : ''}
            </span>
          </span>
        )}
        {atLimit && !over && (
          <span className="text-text-2">
            {budget.data?.shared
              ? "Shares the stream's encode: one is all this computer's video encoder does at this size."
              : "When you stream and record at once, this uses all of this computer's video encoder."}
          </span>
        )}
        {picked.hour && (
          <span className="text-[12.5px] text-text-3">
            Rough sizes for {s.width}×{s.height} at {s.fps} fps. A busy, moving picture makes bigger
            files.
          </span>
        )}
      </div>
      {s.record_quality === 'custom' && (
        <div className="flex flex-col">
          <Row label="Encoder">
            <EncoderSelect
              label="Recording encoder"
              value={s.record_encoder ?? null}
              onChange={(record_encoder) => set({ record_encoder, record_encoder_settings: {} })}
            />
          </Row>
          <EncoderOptions
            id={effectiveEncoder(s.record_encoder ?? null, s.encoder)}
            base={baseOptions(s)}
            settings={s.record_encoder_settings ?? {}}
            onChange={(record_encoder_settings) => set({ record_encoder_settings })}
          />
        </div>
      )}
      <div className="flex flex-col">
        <Row
          label="File type"
          info="All three stay playable if the app or the computer stops while recording. MOV is the same file as MP4 with a .mov name. MKV can become an MP4 when the recording ends."
        >
          <Select
            aria-label="File type"
            value={format}
            onChange={(e) => set({ record_format: e.target.value as WrittenRecordFormat })}
          >
            {WRITTEN_RECORD_FORMATS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABEL[f]}
              </option>
            ))}
          </Select>
        </Row>
        {format === 'mkv' && (
          <Row label="Make an MP4 when it ends" sub="The original is kept">
            <Switch
              label="Make an MP4 when it ends"
              hideLabel
              checked={s.record_remux ?? true}
              onChange={(record_remux) => set({ record_remux })}
            />
          </Row>
        )}
        {/* A path is long: the box takes the row's full width under its label. */}
        <div className="flex flex-col gap-2 border-t border-line py-2.5">
          <span className="text-[13px]">
            Save to
            {!s.record_folder && (
              <span className="block text-[13px] text-text-3">
                The usual place{defaultFolder ? '' : `, ${defaultRecordingsFolder()}`}
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Recordings folder"
              name="record_folder"
              placeholder={examplePath(isMac ? 'Movies' : 'Videos', 'Ferrocast')}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1"
              title={folder}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              onBlur={() => {
                const v = folder.trim()
                // Emptied, or the usual place: no folder of its own (follows the default).
                const next = !v || v === defaultFolder ? null : v
                if (!v) setFolder(defaultFolder)
                if (next !== (s.record_folder ?? null)) set({ record_folder: next })
              }}
            />
            {/* The computer's own folder picker: nobody types a path. */}
            {inDesktopApp() && (
              <Button
                type="button"
                variant="secondary"
                busy={picking}
                onClick={() => void pickFolder()}
                className="shrink-0"
              >
                <FolderOpen size={16} weight="bold" /> Browse
              </Button>
            )}
          </div>
        </div>
        <Row
          label="File names"
          sub={name}
          info="%CCYY year, %MM month, %DD day, %hh %mm %ss the time, %FPS frame rate, %CRES picture size."
        >
          <Input
            aria-label="File name pattern"
            name="record_name"
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-[13.5px]"
            value={namePattern}
            onChange={(e) => setNamePattern(e.target.value)}
            onBlur={() => {
              const next = namePattern.trim() || '%CCYY-%MM-%DD %hh-%mm-%ss'
              // Unchanged: no draft change (nothing to save).
              if (next !== pattern) set({ record_name: next })
              else setNamePattern(next)
            }}
          />
        </Row>
        <Row label="Spaces in names">
          <Switch
            label="Spaces in names"
            hideLabel
            checked={spaces}
            onChange={(record_spaces) => set({ record_spaces })}
          />
        </Row>
        <Row label="Replace a file of the same name" sub="Off: “(2)” is added">
          <Switch
            label="Replace a file of the same name"
            hideLabel
            checked={s.record_overwrite ?? false}
            onChange={(record_overwrite) => set({ record_overwrite })}
          />
        </Row>
        <Row label="New file every" sub="0: one file">
          <NumberBox
            label="New file every minutes"
            value={s.record_split_minutes ?? 0}
            min={0}
            max={1440}
            unit="min"
            onChange={(record_split_minutes) => set({ record_split_minutes })}
          />
        </Row>
        <Row label="Or every" sub="0: no size limit">
          <NumberBox
            label="New file every megabytes"
            value={s.record_split_mb ?? 0}
            min={0}
            max={1000000}
            unit="MB"
            onChange={(record_split_mb) => set({ record_split_mb })}
          />
        </Row>
        <Row
          label="Audio tracks"
          info="Track 1 is what the stream hears. Pick which sounds go on which track in Advanced audio."
        >
          <span className="flex gap-1" role="group" aria-label="Audio tracks in recordings">
            {[1, 2, 3, 4, 5, 6].map((t) => {
              const on = tracks.includes(t)
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Track ${t}`}
                  disabled={on && tracks.length === 1}
                  className={cx(
                    'grid size-9 touch-manipulation place-items-center rounded-[6px] border text-[13px] font-bold tabular-nums transition-colors active:scale-[0.96] disabled:opacity-60 sm:size-7',
                    on
                      ? 'border-accent/60 bg-accent/20 text-text'
                      : 'border-line bg-surface-2 text-text-3 hover:border-line-strong',
                  )}
                  onClick={() =>
                    set({
                      record_tracks: on
                        ? tracks.filter((x) => x !== t)
                        : [...tracks, t].sort((x, y) => x - y),
                    })
                  }
                >
                  {t}
                </button>
              )
            })}
          </span>
        </Row>
        <Row
          label="Track names"
          info="Shown by editors and players for each audio track in MP4 and MKV recordings (Mic, Game…). Leave empty for none."
        >
          <span className="flex flex-col gap-1.5">
            {tracks.map((t) => (
              <Input
                key={t}
                aria-label={`Name of track ${t}`}
                placeholder={`Track ${t}`}
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
                className="h-8 w-44"
                value={s.audio_track_names?.[t - 1] ?? ''}
                onChange={(e) => {
                  const names = [...(s.audio_track_names ?? [])]
                  while (names.length < 6) names.push('')
                  names[t - 1] = e.target.value
                  set({ audio_track_names: names })
                }}
              />
            ))}
          </span>
        </Row>
        <Row label="Replay buffer keeps" sub="The last seconds, saved on request">
          <NumberBox
            label="Replay buffer seconds"
            value={s.replay_seconds ?? 30}
            min={5}
            max={21600}
            unit="s"
            onChange={(replay_seconds) => set({ replay_seconds })}
          />
        </Row>
        <Row label="Replay buffer memory" sub="Most it may use; older seconds go first">
          <NumberBox
            label="Replay buffer memory"
            value={replayCapMb(s)}
            min={64}
            max={1_000_000}
            unit="MB"
            onChange={(replay_mb) => set({ replay_mb })}
          />
        </Row>
        <Row label="Replays as">
          <Select
            aria-label="Replays as"
            value={writtenFormat(s.replay_format)}
            onChange={(e) =>
              set({ replay_format: e.target.value as NonNullable<StudioSettings['replay_format']> })
            }
          >
            <option value="mp4">MP4</option>
            <option value="mkv">MKV</option>
            <option value="mov">MOV</option>
          </Select>
        </Row>
        <Row label="Remux a recording" sub="An MKV, FLV or TS into MP4, without encoding again">
          <RemuxButton />
        </Row>
      </div>
    </>
  )
}

/** "CmdOrCtrl+Shift+KeyL" → "⌘⇧L" on a Mac, "Ctrl Shift L" elsewhere. */
export function pretty(keys: string, mac = isMac): string {
  const sym: Record<string, string> = mac
    ? {
        CmdOrCtrl: '⌘',
        CommandOrControl: '⌘',
        Cmd: '⌘',
        Super: '⌘',
        Ctrl: '⌃',
        Control: '⌃',
        Alt: '⌥',
        Option: '⌥',
        Shift: '⇧',
      }
    : {
        CmdOrCtrl: 'Ctrl',
        CommandOrControl: 'Ctrl',
        Cmd: 'Win',
        Super: 'Win',
        Control: 'Ctrl',
        Option: 'Alt',
      }
  return keys
    .split('+')
    .map((k) => sym[k] ?? k.replace(/^Key/, '').replace(/^Digit/, ''))
    .join(' ')
}

/** One call at a time, in order: a stop and the next wait come close together. */
let captureChain: Promise<unknown> = Promise.resolve()
function captureKeys(api: EngineApi, on: boolean) {
  captureChain = captureChain.then(() => api.captureKeys(on)).catch(() => undefined)
}

/** How often a wait is renewed: the app puts its shortcuts back by itself 30 s after the last. */
const CAPTURE_RENEW_MS = 10_000

/**
 * Listens for the next key press with at least one modifier (or an F key) → its keys. While it
 * waits the app lets its global shortcuts go, so every key reaches the page (those already
 * assigned too: the pressed key is then shown as shared) and none runs its action; they come
 * back when the wait ends: a key, Escape, a click away, the window losing focus, the page closing.
 */
function KeyCapture({ onKeys, onCancel }: { onKeys: (k: string) => void; onCancel: () => void }) {
  const { api } = useDesk()
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  useEffect(() => {
    captureKeys(api, true)
    const renew = window.setInterval(() => captureKeys(api, true), CAPTURE_RENEW_MS)
    const away = () => cancel.current()
    window.addEventListener('blur', away)
    return () => {
      window.clearInterval(renew)
      window.removeEventListener('blur', away)
      captureKeys(api, false)
    }
  }, [api])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return onCancel()
      if (['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return
      const mods = [
        e.metaKey && 'Cmd',
        e.ctrlKey && 'Ctrl',
        e.altKey && 'Alt',
        e.shiftKey && 'Shift',
      ].filter(Boolean) as string[]
      const fkey = /^F\d{1,2}$/.test(e.code)
      if (!mods.length && !fkey) return
      onKeys([...mods, e.code].join('+'))
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [onKeys, onCancel])
  return (
    <span
      className="inline-flex h-8 items-center rounded-[8px] border border-arc bg-accent-soft px-2.5 text-[13.5px] font-semibold text-accent-text"
      aria-live="polite"
    >
      Press keys…
    </span>
  )
}

/** Every shortcut action, grouped as OBS's Hotkeys page is. */
export function shortcutGroups(
  scenes: { name: string }[],
  items: { scene: string; source: string }[],
  sounds: string[],
  filters: { source: string; filter: string }[],
  media: string[],
  quick: string[],
): { title: string; actions: { id: string; label: string }[] }[] {
  return [
    {
      title: 'Streaming',
      actions: [
        { id: 'go_live', label: 'Go live' },
        { id: 'end_stream', label: 'End stream' },
        { id: 'oops', label: 'Oops: take back the last seconds' },
        { id: 'remove_producer', label: 'Remove the producer' },
      ],
    },
    {
      title: 'Recording',
      actions: [
        { id: 'record', label: 'Start or stop recording' },
        { id: 'start_record', label: 'Start recording' },
        { id: 'stop_record', label: 'Stop recording' },
        { id: 'pause_record', label: 'Pause or resume recording' },
        { id: 'unpause_record', label: 'Resume recording' },
        { id: 'split_record', label: 'Start a new file' },
        { id: 'chapter', label: 'Add a chapter' },
        { id: 'replay', label: 'Replay buffer on or off' },
        { id: 'start_replay', label: 'Start the replay buffer' },
        { id: 'stop_replay', label: 'Stop the replay buffer' },
        { id: 'save_replay', label: 'Save replay' },
        { id: 'virtualcam', label: 'Virtual camera on or off' },
        { id: 'start_virtualcam', label: 'Start the virtual camera' },
        { id: 'stop_virtualcam', label: 'Stop the virtual camera' },
        { id: 'screenshot', label: 'Screenshot of what’s on air' },
      ],
    },
    {
      title: 'Studio Mode',
      actions: [
        { id: 'studio_mode', label: 'Studio Mode on or off' },
        { id: 'transition', label: 'Transition' },
        { id: 'swap_scenes', label: 'Swap preview and on air' },
        { id: 'fade_to_black', label: 'Fade to black' },
        ...quick.map((q, i) => ({ id: `quick:${i + 1}`, label: `Quick transition: ${q}` })),
      ],
    },
    {
      title: 'Vertical',
      actions: [
        { id: 'vertical:toggle_preview', label: 'Vertical picture on or off' },
        { id: 'vertical:show_preview', label: 'Show the vertical picture' },
        { id: 'vertical:hide_preview', label: 'Hide the vertical picture' },
        { id: 'vertical:screenshot', label: 'Screenshot of the vertical picture' },
      ],
    },
    {
      title: 'Scenes',
      actions: scenes.map((x) => ({ id: `scene:${x.name}`, label: x.name })),
    },
    {
      title: 'Show and hide',
      actions: items.flatMap((x) => [
        { id: `show:${x.scene}\n${x.source}`, label: `Show ${x.source} in ${x.scene}` },
        { id: `hide:${x.scene}\n${x.source}`, label: `Hide ${x.source} in ${x.scene}` },
      ]),
    },
    {
      title: 'Hold to show or hide',
      actions: items.flatMap((x) => [
        {
          id: `push_show:${x.scene}\n${x.source}`,
          label: `Hold to show ${x.source} in ${x.scene}`,
        },
        {
          id: `push_hide:${x.scene}\n${x.source}`,
          label: `Hold to hide ${x.source} in ${x.scene}`,
        },
      ]),
    },
    {
      title: 'Sound',
      actions: sounds.flatMap((n) => [
        { id: `mute:${n}`, label: `Mute or unmute ${n}` },
        { id: `push_to_talk:${n}`, label: `Push to talk: ${n}` },
        { id: `push_to_mute:${n}`, label: `Push to mute: ${n}` },
      ]),
    },
    {
      title: 'Filters',
      actions: filters.map((f) => ({
        id: `filter:${f.source}\n${f.filter}`,
        label: `${f.filter} on ${f.source}, on or off`,
      })),
    },
    {
      title: 'Hold a filter on or off',
      actions: filters.flatMap((f) => [
        {
          id: `push_filter_on:${f.source}\n${f.filter}`,
          label: `Hold to turn on ${f.filter} on ${f.source}`,
        },
        {
          id: `push_filter_off:${f.source}\n${f.filter}`,
          label: `Hold to turn off ${f.filter} on ${f.source}`,
        },
      ]),
    },
    {
      title: 'Media',
      actions: media.flatMap((n) => [
        { id: `media_play_pause:${n}`, label: `Play or pause ${n}` },
        { id: `media_restart:${n}`, label: `Restart ${n}` },
        { id: `media_stop:${n}`, label: `Stop ${n}` },
        { id: `media_next:${n}`, label: `Next in ${n}` },
        { id: `media_previous:${n}`, label: `Previous in ${n}` },
      ]),
    },
    {
      title: 'Performance',
      actions: [
        { id: 'performance_mode', label: 'Pause or resume the preview' },
        { id: 'performance_mode_on', label: 'Pause the preview' },
        { id: 'performance_mode_off', label: 'Resume the preview' },
      ],
    },
    {
      title: 'Editing',
      actions: [
        { id: 'undo', label: 'Undo' },
        { id: 'redo', label: 'Redo' },
      ],
    },
  ]
}

export function KeysPage({ s, set }: PageProps) {
  const { api, allScenes, scenes, audio } = useDesk()
  // The action taking a key now, and the key being looked for ("find by key").
  const [listening, setListening] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [finding, setFinding] = useState(false)
  const [keyFilter, setKeyFilter] = useState<string | null>(null)
  // What the shortcuts were when this page opened: Reset on a row goes back to it.
  const opened = useRef(s.hotkeys)
  // Every scene's sources, filters and media: what OBS lists on its Hotkeys page.
  const names = allScenes.map((x) => x.name).join('\n')
  const extra = useResource(async () => {
    const list = names ? names.split('\n') : []
    const per = await Promise.all(
      list.map(async (scene) => ({ scene, items: await api.items(scene) })),
    )
    const items = per.flatMap((p) =>
      p.items
        .flatMap((i) => [i, ...i.children])
        .map((i) => ({ scene: p.scene, source: i.name, media: !!i.media })),
    )
    const sources = [...new Set(items.map((i) => i.source))]
    const filters = (
      await Promise.all(
        sources.map(async (source) =>
          (await api.filters(source).catch(() => [])).map((f) => ({ source, filter: f.name })),
        ),
      )
    ).flat()
    return {
      items,
      filters,
      media: [...new Set(items.filter((i) => i.media).map((i) => i.source))],
    }
  }, [api, names])
  const groups = shortcutGroups(
    allScenes,
    extra.data?.items ?? [],
    (audio.data ?? []).map((a) => a.name),
    extra.data?.filters ?? [],
    extra.data?.media ?? [],
    (scenes.data?.quick ?? []).map(
      (q) => `${TRANSITIONS[q.kind] ?? q.kind}${q.ms ? ` ${q.ms / 1000}s` : ''}`,
    ),
  )
  const q = query.trim().toLowerCase()
  const labelOf = (id: string) =>
    groups.flatMap((g) => g.actions).find((a) => a.id === id)?.label ?? id
  const change = (next: Record<string, string>) => set({ hotkeys: next })
  const add = (id: string, key: string) => {
    // A key another action has is not taken from it: both run, and both rows say so.
    const others = usersOf(s.hotkeys, key).filter((x) => x !== id)
    if (others.length)
      toast({
        tone: 'warn',
        message: `${pretty(key)} is also used by ${others.map(labelOf).join(', ')}. Both will run.`,
      })
    change(addKey(s.hotkeys, id, key))
    setListening(null)
  }
  return (
    <>
      <Heading
        info={`They work while a game has the keyboard. An action can have up to ${MAX_KEYS} keys, and one key can run several actions. Push to talk mutes the sound until held; push to mute is the other way round. Hold to show or hide puts a source (or a filter) back as it was when you let go; nothing is saved.${isMac ? ' On a Mac keyboard, hold fn with F1 to F12.' : ''}`}
      >
        How they work
      </Heading>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Search shortcuts"
          name="shortcut-search"
          autoComplete="off"
          data-keep-placeholder
          placeholder="Search shortcuts…"
          className="min-w-0 flex-1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {finding ? (
          <KeyCapture
            onKeys={(k) => {
              setKeyFilter(k)
              setFinding(false)
            }}
            onCancel={() => setFinding(false)}
          />
        ) : keyFilter ? (
          <span className="inline-flex items-center gap-1">
            <kbd className={kbdClass}>{pretty(keyFilter)}</kbd>
            <IconButton
              size="sm"
              variant="ghost"
              label="Stop looking for that key"
              onClick={() => setKeyFilter(null)}
            >
              <X size={14} />
            </IconButton>
          </span>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setFinding(true)}>
            Find by key
          </Button>
        )}
      </div>
      {groups
        .map((g) => ({
          ...g,
          actions: g.actions.filter(
            (a) =>
              (!keyFilter || usesKey(s.hotkeys, a.id, keyFilter)) &&
              (!q ||
                a.label.toLowerCase().includes(q) ||
                g.title.toLowerCase().includes(q) ||
                keysOf(s.hotkeys[a.id]).some((k) => pretty(k).toLowerCase().includes(q))),
          ),
        }))
        .filter((g) => g.actions.length > 0)
        .map((g) => (
          <section key={g.title} aria-label={g.title} className="flex flex-col">
            <h4 className="m-0 mb-1 text-[13.5px] font-bold text-text-3">{g.title}</h4>
            {g.actions.map((a) => {
              const keys = keysOf(s.hotkeys[a.id])
              const shared = sharedWith(s.hotkeys, a.id)
              const changed = (s.hotkeys[a.id] ?? '') !== (opened.current[a.id] ?? '')
              return (
                <div
                  key={a.id}
                  className="flex flex-col gap-0.5 border-t border-line py-1 text-[13px]"
                >
                  <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 flex-1 basis-40 truncate" title={a.label}>
                      {a.label}
                    </span>
                    {keys.length === 0 && listening !== a.id && (
                      <span className="text-[14px] text-text-3">None</span>
                    )}
                    {keys.map((k) => (
                      <span key={k} className="inline-flex items-center gap-0.5">
                        <kbd
                          className={cx(kbdClass, shared[k] && 'border-warn text-warn')}
                          title={
                            shared[k]
                              ? `Also used by ${shared[k].map(labelOf).join(', ')}`
                              : undefined
                          }
                        >
                          {pretty(k)}
                        </kbd>
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={`Remove ${pretty(k)} from ${a.label}`}
                          onClick={() => change(removeKey(s.hotkeys, a.id, k))}
                        >
                          <X size={12} />
                        </IconButton>
                      </span>
                    ))}
                    {listening === a.id ? (
                      <KeyCapture
                        onKeys={(k) => add(a.id, k)}
                        onCancel={() => setListening(null)}
                      />
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={keys.length >= MAX_KEYS}
                        aria-label={`${keys.length ? 'Add another key to' : 'Set a key for'} ${a.label}`}
                        onClick={() => setListening(a.id)}
                      >
                        {keys.length ? <Plus size={14} /> : 'Set'}
                      </Button>
                    )}
                    {keys.length > 1 && (
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`Clear every shortcut for ${a.label}`}
                        onClick={() => change(withKeys(s.hotkeys, a.id, null))}
                      >
                        <Trash size={14} />
                      </IconButton>
                    )}
                    {changed && (
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`Reset ${a.label} to what it was when this page opened`}
                        onClick={() => change(withKeys(s.hotkeys, a.id, opened.current[a.id]))}
                      >
                        <ArrowCounterClockwise size={14} />
                      </IconButton>
                    )}
                  </div>
                  {Object.keys(shared).length > 0 && (
                    <p className="m-0 text-[12.5px] text-warn">
                      Shared with{' '}
                      {[...new Set(Object.values(shared).flat())].map(labelOf).join(', ')}: both
                      run.
                    </p>
                  )}
                </div>
              )
            })}
          </section>
        ))}
      {(q || keyFilter) &&
        groups.every((g) =>
          g.actions.every(
            (a) =>
              !(
                (!keyFilter || usesKey(s.hotkeys, a.id, keyFilter)) &&
                (!q ||
                  a.label.toLowerCase().includes(q) ||
                  g.title.toLowerCase().includes(q) ||
                  keysOf(s.hotkeys[a.id]).some((k) => pretty(k).toLowerCase().includes(q)))
              ),
          ),
        ) && (
          <p className="m-0 text-[14px] text-text-3">
            No shortcut matches{q ? ` “${query}”` : ''}
            {keyFilter ? ` with ${pretty(keyFilter)}` : ''}.
          </p>
        )}
    </>
  )
}

const kbdClass =
  'inline-flex h-7 items-center rounded-[8px] border border-line-strong bg-inset px-2 font-mono text-[13.5px] font-semibold shadow-[0_1px_0_var(--fc-line-strong)]'

/** OBS's General settings that apply here: snapping in the preview, and asking first. */
export function GeneralPage({ s, set }: PageProps) {
  const snapping = s.snapping ?? true
  const toggle = (label: string, checked: boolean, on: (v: boolean) => void, off = false) => (
    <Row label={label}>
      <Switch label={label} hideLabel checked={checked} disabled={off} onChange={on} />
    </Row>
  )
  return (
    <>
      <Heading info="Moving a source in the preview pulls it into line when it comes near. Hold Alt (Option) while moving to place it freely.">
        Snapping
      </Heading>
      <div className="flex flex-col">
        {toggle('Snap sources into line', snapping, (v) => set({ snapping: v }))}
        <Row label="How near">
          <NumberBox
            label="How near, in screen pixels"
            value={s.snap_px ?? 10}
            min={1}
            max={50}
            unit="px"
            disabled={!snapping}
            onChange={(snap_px) => set({ snap_px })}
          />
        </Row>
        {toggle(
          'To the edges of the screen',
          s.snap_screen ?? true,
          (v) => set({ snap_screen: v }),
          !snapping,
        )}
        {toggle(
          'To other sources',
          s.snap_sources ?? true,
          (v) => set({ snap_sources: v }),
          !snapping,
        )}
        {toggle(
          'To the middle of the screen',
          s.snap_center ?? true,
          (v) => set({ snap_center: v }),
          !snapping,
        )}
      </div>
      <Heading info="What starts when you go live. Ending the stream stops it too, unless kept going.">
        With the stream
      </Heading>
      <div className="flex flex-col">
        {toggle('Record while live', !!s.record_when_streaming, (v) =>
          set({ record_when_streaming: v }),
        )}
        {toggle(
          'Keep recording after the stream ends',
          !!s.keep_recording,
          (v) => set({ keep_recording: v }),
          !s.record_when_streaming,
        )}
        {toggle('Replay buffer while live', !!s.replay_when_streaming, (v) =>
          set({ replay_when_streaming: v }),
        )}
        {toggle(
          'Keep the buffer after the stream ends',
          !!s.keep_replay,
          (v) => set({ keep_replay: v }),
          !s.replay_when_streaming,
        )}
      </div>
      <Heading info="An “are you sure?” first, so a stray click doesn’t start or end anything.">
        Ask first
      </Heading>
      <div className="flex flex-col">
        {toggle('Before going live', !!s.confirm_go_live, (v) => set({ confirm_go_live: v }))}
        {toggle('Before ending the stream', s.confirm_end_stream ?? true, (v) =>
          set({ confirm_end_stream: v }),
        )}
        {toggle('Before stopping a recording', !!s.confirm_stop_record, (v) =>
          set({ confirm_stop_record: v }),
        )}
      </div>
      {inDesktopApp() && (
        <>
          <Heading info="Projectors are the full-screen or windowed copies of your picture (the projector button in the bar under the preview). A full-screen one is already above everything; “on top” is for windowed ones.">
            Projectors
          </Heading>
          <div className="flex flex-col">
            {toggle('Keep new projector windows on top', !!s.projector_on_top, (v) =>
              set({ projector_on_top: v }),
            )}
            {toggle('One full-screen projector per display', !!s.projector_one_per_screen, (v) =>
              set({ projector_one_per_screen: v }),
            )}
            {toggle('Open them again next time', !!s.projector_restore, (v) =>
              set({ projector_restore: v }),
            )}
            {toggle('Hide the mouse pointer over projectors', !!s.projector_hide_cursor, (v) =>
              set({ projector_hide_cursor: v }),
            )}
          </div>
        </>
      )}
    </>
  )
}

function AdvancedPage({ s, set }: PageProps) {
  const openSub = useContext(SubViewContext)
  return (
    <>
      <Heading info="What the app and the Studio's engine wrote down. Copy it into a bug report: stream keys and tokens are taken out first.">
        Log
      </Heading>
      <div className="flex flex-col">
        <Row label="See what happened">
          <Button size="sm" onClick={() => openSub('log')}>
            Open the log
          </Button>
        </Row>
      </div>
      <RemoteControlSection />
      <Heading>If the connection drops</Heading>
      <div className="flex flex-col">
        <Row label="Reconnect by itself">
          <Switch
            label="Reconnect by itself"
            hideLabel
            checked={s.reconnect}
            onChange={(reconnect) => set({ reconnect })}
          />
        </Row>
        {s.reconnect && (
          <>
            <Row label="Try again every">
              <NumberBox
                label="Try again every"
                value={s.reconnect_every_s}
                min={1}
                max={60}
                unit="s"
                onChange={(reconnect_every_s) => set({ reconnect_every_s })}
              />
            </Row>
            <Row label="Give up after">
              <NumberBox
                label="Give up after"
                value={s.reconnect_tries}
                min={1}
                max={10000}
                unit="tries"
                onChange={(reconnect_tries) => set({ reconnect_tries })}
              />
            </Row>
          </>
        )}
      </div>
      <Heading info="Viewers see everything this much later. Stops stream snipers. Oops takes back what they haven't seen yet; your recording on this computer keeps it.">
        Stream delay
      </Heading>
      <div className="flex flex-col">
        <Row label="Delay the stream">
          <Switch
            label="Delay the stream"
            hideLabel
            checked={s.delay_s > 0}
            onChange={(on) => set(on ? { delay_s: 20 } : { delay_s: 0, oops: false })}
          />
        </Row>
        <Row label="Oops button">
          <Switch
            label="Oops button"
            hideLabel
            checked={!!s.oops}
            onChange={(on) => set(oopsPatch(on, s.delay_s))}
          />
        </Row>
        {s.delay_s > 0 && (
          <Row label="Delay by">
            <NumberBox
              label="Delay"
              value={s.delay_s}
              min={s.oops ? OOPS_MIN_DELAY_S : 1}
              max={1800}
              unit="s"
              onChange={(delay_s) => set({ delay_s })}
            />
          </Row>
        )}
        {s.delay_s > 0 && (
          <Row label="Memory limit">
            <NumberBox
              label="Delay memory limit"
              value={s.delay_max_mb ?? 256}
              min={16}
              max={4096}
              unit="MB"
              onChange={(delay_max_mb) => set({ delay_max_mb })}
            />
          </Row>
        )}
      </div>
      <Heading info="Twitch keeps a second sound for your VOD. Play music only on track 1 and it stays out of the VOD (no muted parts), while viewers hear it live.">
        Twitch VOD
      </Heading>
      <div className="flex flex-col">
        <Row label="Music-free VOD">
          <Switch
            label="Music-free VOD"
            hideLabel
            checked={(s.twitch_vod_track ?? 0) >= 2}
            onChange={(on) => set({ twitch_vod_track: on ? 2 : 0 })}
          />
        </Row>
        {(s.twitch_vod_track ?? 0) >= 2 && (
          <Row label="VOD sound" sub="Untick this track on your music in its Plays in">
            <Select
              aria-label="VOD sound"
              value={String(s.twitch_vod_track)}
              onChange={(e) => set({ twitch_vod_track: Number(e.target.value) })}
            >
              {[2, 3, 4, 5, 6].map((t) => (
                <option key={t} value={t}>
                  Track {t}
                </option>
              ))}
            </Select>
          </Row>
        )}
      </div>
    </>
  )
}
