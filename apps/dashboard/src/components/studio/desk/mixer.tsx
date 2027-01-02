// The Audio panel: every sound in the scene on air, like OBS's mixer but easier to read. Each
// has live meters (green, yellow, red, with a peak line and a clip light), a fader, mute and
// "hear it". Rows or a mixing desk of columns; right-click a sound for the rest (lock its
// volume, hide it, rename, filters). Devices heard in every scene come first.

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  Columns,
  DotsThree,
  Eye,
  EyeSlash,
  Faders,
  Funnel,
  GearSix,
  Headphones,
  LinkSimple,
  LinkSimpleBreak,
  LockSimple,
  LockSimpleOpen,
  PencilSimple,
  Plus,
  Rows,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
  Globe,
} from '@phosphor-icons/react'
import {
  type EngineAudio,
  type EngineItem,
  type EngineLevel,
  type EngineLoudnessReading,
  type EngineMonitor,
  isEverywhere,
} from '@ferrocast/api'
import {
  Button,
  ConfirmDialog,
  Dialog,
  IconButton,
  InfoTip,
  Input,
  Segmented,
  Skeleton,
  cx,
  toast,
  useToastAvoid,
} from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { done, useAction, useResource } from '../../../lib/hooks'
import {
  KindTile,
  SOUND_ONLY,
  otherPictureKeeps,
  sendAudio,
  useDesk,
  useDeskStats,
  type EngineApi,
} from './common'
import { itemFor } from './shown-in'
import { DockHeader } from './layout'
import { filterItems, useContextMenu, type MenuItem } from './menu'
import { AdvancedAudio, isVodSafeTracks, toggleVodSafeTracks } from './advanced-audio'
import {
  applyChannelStrip,
  findPrimaryMic,
  isMicAudio,
  type ChannelStripId,
} from './channel-strips'
import {
  FLOOR,
  initialMeter,
  onFrame,
  stepMeter,
  useLatest,
  useLevelFeed,
  useSourceLost,
  type LevelFeed,
} from './meter-feed'

/** The fader is cubic like OBS's: halfway is about -18 dB, the top is 0 dB. */
export const toDb = (pos: number): number =>
  pos <= 0 ? -100 : Math.max(-100, 60 * Math.log10(pos))
export const toPos = (db: number): number => (db <= -100 ? 0 : Math.min(1, 10 ** (db / 60)))
/** Where a level sits on the meter: -60 dB at one end, 0 at the other. */
export const meterPct = (db: number): number => Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
const SCALE = [-60, -50, -40, -30, -20, -10, 0]
/** OBS's zones: green to -20 dB, yellow to -9, red above. */
const ZONES =
  'linear-gradient(var(--dir),var(--fc-meter-ok,var(--fc-ok)) 0 66.6%,var(--fc-meter-warn,var(--fc-warn)) 66.6% 85%,var(--fc-meter-clip,var(--fc-danger)) 85% 100%)'

function qDb(v: number | undefined): number {
  if (v === undefined || v <= -60) return -100
  return Math.round(v * 2) / 2
}

function levelsSame(a: Record<string, EngineLevel>, b: Record<string, EngineLevel>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const k of keysA) {
    const la = a[k]
    const lb = b[k]
    if (!la || !lb) return false
    if (
      qDb(la.peak[0]) !== qDb(lb.peak[0]) ||
      qDb(la.peak[1]) !== qDb(lb.peak[1]) ||
      qDb(la.magnitude[0]) !== qDb(lb.magnitude[0]) ||
      qDb(la.magnitude[1]) !== qDb(lb.magnitude[1]) ||
      qDb(la.input_peak?.[0]) !== qDb(lb.input_peak?.[0]) ||
      qDb(la.input_peak?.[1]) !== qDb(lb.input_peak?.[1])
    )
      return false
  }
  return true
}

/** Live levels as React state, for panels that read numbers (a gate's line, the ready check):
 * only a change of 0.5 dB or more re-renders, and no faster than 150 ms apart. The meters
 * themselves use `useLevelFeed` and never re-render. */
export function useLevels(
  api: EngineApi,
  names: string[],
  canvas: 'main' | 'vertical' = 'main',
): Record<string, EngineLevel> {
  const [levels, setLevels] = useState<Record<string, EngineLevel>>({})
  const feed = useLevelFeed(api, names, canvas)
  const key = names.join('\n')
  useEffect(() => {
    // Another feed (the other canvas's, other sounds): what was read from the last one goes.
    setLevels((l) => (Object.keys(l).length ? {} : l))
    if (!key) return
    const list = key.split('\n')
    let prev: Record<string, EngineLevel> = {}
    let lastAt = 0
    return feed.subscribe(() => {
      const now = performance.now()
      if (now - lastAt < 150) return
      const v: Record<string, EngineLevel> = {}
      for (const n of list) {
        const l = feed.get(n)
        if (l) v[n] = l
      }
      if (levelsSame(prev, v)) return
      lastAt = now
      prev = v
      setLevels(v)
    })
  }, [feed, key])
  return levels
}

/** How fast a meter falls after a peak, as OBS's Meter Decay Rate: dB per second. */
export const DECAY = { fast: 23.53, medium: 11.76, slow: 8.57 } as const
export type Decay = keyof typeof DECAY

/** A meter's shown level: up at once, down no faster than `rate` dB/s. */
export function decayed(prev: number, next: number, rate: number, dtMs: number): number {
  if (next >= prev) return next
  return Math.max(next, prev - (rate * dtMs) / 1000)
}

/** The fader's handle across (or up), pixels: w-3 / h-3. */
const THUMB = 12

/** A volume fader over the meter: drag, click, arrows (1 dB), Page keys (6 dB), Home/End. */
function Fader({
  pos,
  onMove,
  label,
  vertical,
  disabled,
}: {
  pos: number
  /** `last`: the pointer or key let go. */
  onMove: (pos: number, last: boolean) => void
  label: string
  vertical?: boolean | undefined
  disabled?: boolean | undefined
}) {
  const ref = useRef<HTMLDivElement>(null)
  const at = (e: PointerEvent) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return pos
    // The handle stays on the bar: its middle runs from half its size in to half its size
    // short of the end.
    const f = vertical
      ? 1 - (e.clientY - r.top - THUMB / 2) / (r.height - THUMB)
      : (e.clientX - r.left - THUMB / 2) / (r.width - THUMB)
    return Math.max(0, Math.min(1, f))
  }
  const step = (db: number) => {
    const d = toDb(pos)
    const next = d <= -100 && db > 0 ? toPos(-60) : toPos(Math.min(0, d + db))
    onMove(next, true)
  }
  const key = (e: KeyboardEvent) => {
    const map: Record<string, () => void> = {
      ArrowUp: () => step(1),
      ArrowRight: () => step(1),
      ArrowDown: () => step(-1),
      ArrowLeft: () => step(-1),
      PageUp: () => step(6),
      PageDown: () => step(-6),
      Home: () => onMove(0, true),
      End: () => onMove(1, true),
    }
    const f = map[e.key]
    if (!f || disabled) return
    e.preventDefault()
    f()
  }
  const db = toDb(pos)
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={-100}
      aria-valuemax={0}
      aria-valuenow={Math.round(db * 10) / 10}
      aria-valuetext={db <= -100 ? 'Silent' : `${db.toFixed(1)} dB`}
      aria-disabled={disabled || undefined}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        onMove(at(e), false)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(at(e), false)
      }}
      onPointerUp={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        e.currentTarget.releasePointerCapture(e.pointerId)
        onMove(at(e), true)
      }}
      className={cx(
        'group/f absolute inset-0 touch-none rounded-[6px] outline-none focus-visible:shadow-[var(--fc-focus)]',
        disabled ? 'cursor-not-allowed' : vertical ? 'cursor-ns-resize' : 'cursor-ew-resize',
      )}
    >
      <span
        aria-hidden
        className={cx(
          'absolute rounded-[5px] border-2 border-surface-1 bg-text shadow-[0_1px_4px_rgb(0_0_0/0.4)] transition-transform group-active/f:scale-110 motion-reduce:transition-none',
          vertical ? 'inset-x-0 h-3' : 'inset-y-0 w-3',
          disabled && 'bg-text-3',
        )}
        // All of the handle stays on the bar, so at full volume it reaches the bar's end and
        // nothing of the bar shows past it (owner, 28 Oct).
        style={
          vertical
            ? { top: `calc(${1 - pos} * (100% - ${THUMB}px))` }
            : { left: `calc(${pos} * (100% - ${THUMB}px))` }
        }
      />
    </div>
  )
}

/** Meters for both sides with the fader on top. Held peaks show as a line; `scale` adds dB
 * marks. Used by the mixer and a source's own panel. */
export function Meter({
  level,
  feed,
  feedName,
  muted,
  volumeDb,
  label,
  onVolume,
  tall,
  vertical,
  locked,
  scale,
  decay = DECAY.fast,
}: {
  /** A level to show as it is (the live way is `feed` + `feedName`). */
  level?: EngineLevel | undefined
  /** Live levels drawn every animation frame, with no React render per tick. */
  feed?: LevelFeed
  feedName?: string
  muted: boolean
  volumeDb: number
  label: string
  onVolume: (db: number) => void
  tall?: boolean
  vertical?: boolean
  locked?: boolean
  scale?: boolean
  /** dB per second the bar falls at. */
  decay?: number
}) {
  const [pos, setPos] = useState<number | null>(null)
  const shown = pos ?? toPos(volumeDb)
  const last = useRef(0)
  const covers = useRef<(HTMLDivElement | null)[]>([])
  const holds = useRef<(HTMLDivElement | null)[]>([])
  const light = useRef<HTMLSpanElement | null>(null)
  // The bars' colour, dimmed while a push-to-talk / push-to-mute key holds the sound muted.
  const zones = useRef<(HTMLDivElement | null)[]>([])
  const input = useLatest({ level, feed, feedName, decay, vertical: !!vertical })
  useEffect(() => {
    const st = [initialMeter(), initialMeter()]
    const shown: string[] = ['', '', '', '']
    let last = performance.now()
    let clipAt = -1e9
    let clipOn = false
    let gatedOn = false
    return onFrame((now) => {
      const t = input.current
      const lv = t.feed && t.feedName !== undefined ? t.feed.get(t.feedName) : t.level
      const gated = !!lv?.gated
      if (gated !== gatedOn) {
        gatedOn = gated
        for (const z of zones.current) {
          if (z) {
            z.style.opacity = gated ? '0.35' : ''
            z.style.filter = gated ? 'grayscale(1)' : ''
          }
        }
      }
      const dt = now - last
      last = now
      for (let i = 0; i < 2; i++) {
        const peak = lv?.peak[i] ?? FLOOR
        const s = (st[i] = stepMeter(st[i]!, peak, dt, now, t.decay, DECAY.fast))
        if (peak >= -0.5) clipAt = now
        const pct = meterPct(s.level)
        const held = meterPct(s.hold)
        const cover = t.vertical ? `translate3d(0, ${-pct}%, 0)` : `translate3d(${pct}%, 0, 0)`
        const tick = t.vertical
          ? `translate3d(0, ${100 - held}%, 0)`
          : `translate3d(${held - 100}%, 0, 0)`
        const c = covers.current[i]
        if (c && shown[i * 2] !== cover) c.style.transform = shown[i * 2] = cover
        const h = holds.current[i]
        if (h && shown[i * 2 + 1] !== tick) {
          shown[i * 2 + 1] = tick
          h.style.transform = tick
          h.style.display = held > 0 ? '' : 'none'
        }
      }
      const clip = now - clipAt < 2000
      if (clip !== clipOn && light.current) {
        clipOn = clip
        light.current.dataset.clip = String(clip)
        light.current.title = clip ? 'Too loud: it clipped' : ''
      }
    })
  }, [input])
  const move = (p: number, end: boolean) => {
    // Sent as it moves, at most every 80 ms; the last value always goes.
    const now = Date.now()
    if (end) {
      setPos(null)
      onVolume(toDb(p))
    } else {
      setPos(p)
      if (now - last.current > 80) {
        last.current = now
        onVolume(toDb(p))
      }
    }
  }
  const bars = [0, 1].map((i) => (
    <div
      key={i}
      className={cx(
        'relative overflow-hidden rounded-full bg-inset',
        vertical ? 'h-full w-[7px]' : tall ? 'h-[8px]' : 'h-[6px]',
      )}
      style={{ ['--dir' as string]: vertical ? '0deg' : '90deg' }}
    >
      {/* GPU-composited meter: the gradient sits static; the cover and the peak tick are moved
          every animation frame by direct style writes (no React render, no layout). */}
      <div
        aria-hidden
        ref={(el) => {
          zones.current[i] = el
        }}
        className={cx('absolute inset-0', muted && 'opacity-40 grayscale')}
        style={{ background: ZONES }}
      />
      <div
        aria-hidden
        ref={(el) => {
          covers.current[i] = el
        }}
        className="pointer-events-none absolute inset-0 bg-inset/80 will-change-transform transition-none"
      />
      <div
        aria-hidden
        ref={(el) => {
          holds.current[i] = el
        }}
        className="pointer-events-none absolute inset-0 will-change-transform transition-none"
        style={{ display: 'none' }}
      >
        <span
          className={cx(
            'absolute bg-text',
            vertical ? 'inset-x-0 top-0 h-[2px]' : 'inset-y-0 right-0 w-[2px]',
          )}
        />
      </div>
    </div>
  ))
  const marks = scale && (
    <div
      aria-hidden
      className={cx(
        'pointer-events-none relative font-mono text-[10.5px] font-semibold text-text-3 tabular-nums',
        vertical ? 'h-full w-5' : 'fc-scale-h h-3 w-full',
      )}
    >
      {SCALE.map((d) => (
        <span
          key={d}
          className={cx(
            'absolute leading-none',
            vertical ? 'right-0 translate-y-1/2' : '-translate-x-1/2',
          )}
          style={
            vertical
              ? { bottom: `${meterPct(d)}%` }
              : { left: `${Math.min(97, Math.max(3, meterPct(d)))}%` }
          }
        >
          {Math.abs(d)}
        </span>
      ))}
    </div>
  )
  const clipLight = (
    <span
      aria-hidden
      ref={light}
      data-clip="false"
      className="size-2 shrink-0 rounded-full bg-surface-3 transition-colors data-[clip=true]:bg-[var(--fc-meter-clip,var(--fc-danger-fill))] data-[clip=true]:shadow-[0_0_6px_var(--fc-meter-clip,var(--fc-danger))]"
    />
  )
  if (vertical)
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5">
        {clipLight}
        <div className="flex min-h-0 flex-1 gap-1">
          {marks}
          <div className="relative flex h-full gap-[3px] px-1">
            {bars}
            <Fader pos={shown} onMove={move} label={label} vertical disabled={locked} />
          </div>
        </div>
      </div>
    )
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <div className={cx('relative min-w-0 flex-1', tall ? 'h-[30px]' : 'h-6')}>
          <div
            className={cx(
              'absolute inset-x-0 flex flex-col',
              tall ? 'top-[6px] gap-1' : 'top-[5px] gap-[3px]',
            )}
          >
            {bars}
          </div>
          <Fader pos={shown} onMove={move} label={label} disabled={locked} />
        </div>
        {clipLight}
      </div>
      {marks && <div className="pr-3.5">{marks}</div>}
    </div>
  )
}

type AudioPatch = Partial<
  Pick<EngineAudio, 'volume_db' | 'muted' | 'monitor' | 'vertical_linked' | 'tracks'>
>

export interface LoudnessStatus {
  kind: 'silent' | 'quiet' | 'ok' | 'hot'
  label: string
  toneClass: string
}

/** Classifies a Track 1 BS.1770 loudness reading into semantic status + pill label. */
export function loudnessStatus(reading?: EngineLoudnessReading | null): LoudnessStatus {
  if (
    !reading ||
    reading.short_term_lufs === null ||
    !Number.isFinite(reading.short_term_lufs) ||
    reading.short_term_lufs <= -70
  ) {
    return {
      kind: 'silent',
      label: 'Silent',
      toneClass: 'border-line bg-surface-2 text-text-3',
    }
  }
  const rounded = Math.round(reading.short_term_lufs) || 0
  const peakHot =
    reading.true_peak_db !== null &&
    Number.isFinite(reading.true_peak_db) &&
    reading.true_peak_db > -0.8
  if (reading.short_term_lufs > -11.5 || peakHot) {
    const label =
      reading.short_term_lufs > -11.5
        ? `Hot (${rounded} LUFS)`
        : `Peak hot (${reading.true_peak_db!.toFixed(1)} dBTP)`
    return {
      kind: 'hot',
      label,
      toneClass: 'border-warn/30 bg-warn-soft text-warn',
    }
  }
  if (reading.short_term_lufs >= -17.0) {
    return {
      kind: 'ok',
      label: `On target (${rounded} LUFS)`,
      toneClass: 'border-ok/30 bg-ok-soft text-ok',
    }
  }
  return {
    kind: 'quiet',
    label: `Quiet (${rounded} LUFS)`,
    toneClass: 'border-line bg-surface-2 text-text-2',
  }
}

function loudnessTooltip(reading?: EngineLoudnessReading | null): string {
  const parts: string[] = []
  if (reading?.short_term_lufs !== null && reading?.short_term_lufs !== undefined) {
    parts.push(`Short-term: ${reading.short_term_lufs.toFixed(1)} LUFS`)
  }
  if (reading?.true_peak_db !== null && reading?.true_peak_db !== undefined) {
    parts.push(`True peak: ${reading.true_peak_db.toFixed(1)} dBTP`)
  }
  if (reading?.target_lufs !== null && reading?.target_lufs !== undefined) {
    const sign = reading.gain_db >= 0 ? '+' : ''
    parts.push(
      `Auto-Master target ${reading.target_lufs.toFixed(0)} LUFS (${sign}${reading.gain_db.toFixed(1)} dB)`,
    )
  }
  return parts.length > 0
    ? parts.join(' | ')
    : 'Live Track 1 broadcast loudness meter (ITU-R BS.1770 short-term LUFS and true peak).'
}

// What's kept per browser: the view, sounds whose volume is locked, and hidden sounds.
interface Prefs {
  vertical: boolean
  locked: string[]
  hidden: string[]
  /** How fast meters fall (OBS's decay rate). */
  decay: Decay
  /** Only sounds making sound now (OBS's "active" filter). */
  activeOnly: boolean
}
const PREFS_KEY = 'fc-studio-mixer'
function prefsKey(collectionId?: string | null): string {
  return collectionId ? `${PREFS_KEY}:${collectionId}` : PREFS_KEY
}
function loadPrefs(collectionId?: string | null): Prefs {
  try {
    const key = prefsKey(collectionId)
    const raw = localStorage.getItem(key)
    const v = JSON.parse(raw ?? 'null') as Partial<Prefs> | null
    if (!v && collectionId) {
      const globalPrefs = JSON.parse(
        localStorage.getItem(PREFS_KEY) ?? 'null',
      ) as Partial<Prefs> | null
      return {
        vertical: !!globalPrefs?.vertical,
        locked: [],
        hidden: [],
        decay:
          globalPrefs?.decay === 'medium' || globalPrefs?.decay === 'slow'
            ? globalPrefs.decay
            : 'fast',
        activeOnly: !!globalPrefs?.activeOnly,
      }
    }
    return {
      vertical: !!v?.vertical,
      locked: Array.isArray(v?.locked) ? v.locked : [],
      hidden: Array.isArray(v?.hidden) ? v.hidden : [],
      decay: v?.decay === 'medium' || v?.decay === 'slow' ? v.decay : 'fast',
      activeOnly: !!v?.activeOnly,
    }
  } catch {
    return { vertical: false, locked: [], hidden: [], decay: 'fast', activeOnly: false }
  }
}
function usePrefs(collectionId?: string | null): [Prefs, (f: (p: Prefs) => Prefs) => void] {
  const [p, setP] = useState(() => loadPrefs(collectionId))
  useEffect(() => {
    setP(loadPrefs(collectionId))
  }, [collectionId])
  const set = (f: (p: Prefs) => Prefs) =>
    setP((old) => {
      const n = f(old)
      try {
        localStorage.setItem(prefsKey(collectionId), JSON.stringify(n))
      } catch {
        // Private mode: kept for this visit.
      }
      return n
    })
  return [p, set]
}
const toggle = (list: string[], name: string) =>
  list.includes(name) ? list.filter((x) => x !== name) : [...list, name]

const HEAR: { value: EngineMonitor; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'only_me', label: 'Only me' },
  { value: 'me_and_stream', label: 'Me and the stream' },
]

type Side = 'main' | 'vertical'

interface ChannelProps {
  a: EngineAudio
  /** Which mix its fader, mute and meter are: the wide picture's or the vertical one's. */
  side: Side
  feed: LevelFeed
  locked: boolean
  vodTrack: number
  vodTrackEnabled: boolean
  onAudio: (patch: AudioPatch) => void
  onMenu: (e: React.MouseEvent) => void
  decay: number
}

function MuteButton({ a, onAudio }: Pick<ChannelProps, 'a' | 'onAudio'>) {
  return (
    <IconButton
      size="xs"
      variant="ghost"
      label={a.muted ? `Unmute ${a.name}` : `Mute ${a.name}`}
      aria-pressed={a.muted}
      // Filled both ways (owner, 11 Nov, as the eye and lock); muted is a solid red chip.
      className={cx(
        // `!`: the ghost button's own hover would clear the fill (owner, 11 Nov).
        a.muted ? 'bg-danger-fill! text-white! hover:brightness-110' : 'text-icon hover:text-text',
      )}
      onClick={() => onAudio({ muted: !a.muted })}
    >
      {a.muted ? <SpeakerSlash size={15} weight="fill" /> : <SpeakerHigh size={15} weight="fill" />}
    </IconButton>
  )
}

function HearButton({ a, onAudio }: Pick<ChannelProps, 'a' | 'onAudio'>) {
  const hearing = a.monitor !== 'off'
  return (
    <IconButton
      size="xs"
      variant="ghost"
      label={hearing ? `Stop hearing ${a.name}` : `Hear ${a.name} in your headphones`}
      aria-pressed={hearing}
      // Filled both ways; on, a solid green chip with a white icon (owner, 11 Nov), kept on
      // hover (`!` over the ghost button's own hover).
      className={cx(
        hearing
          ? 'bg-[var(--fc-ok-fill)]! text-white! hover:brightness-110'
          : 'text-icon hover:text-text',
      )}
      onClick={() => onAudio({ monitor: hearing ? 'off' : 'me_and_stream' })}
    >
      <Headphones size={15} weight="fill" />
    </IconButton>
  )
}

/** Vertical side only: whether this sound's volume and mute follow the main ones. Moving or muting
 * it here unlinks it; clicking links it again (it takes the main values back). */
function LinkButton({
  a,
  onAudio,
  small,
}: Pick<ChannelProps, 'a' | 'onAudio'> & { small?: boolean }) {
  const linked = a.vertical_linked !== false
  const Icon = linked ? LinkSimple : LinkSimpleBreak
  return (
    <IconButton
      size="xs"
      variant="ghost"
      label={`Follow main for ${a.name}`}
      title={linked ? 'Follows the main mix' : 'Its own volume and mute: click to follow main'}
      aria-pressed={linked}
      data-vertical-link={linked ? 'linked' : 'unlinked'}
      className={cx(linked ? 'text-accent-text' : 'text-icon hover:text-text', small && 'size-5!')}
      onClick={() => onAudio({ vertical_linked: !linked })}
    >
      <Icon size={small ? 12 : 15} weight="bold" />
    </IconButton>
  )
}

/** The vertical side's note when every vertical destination is cut from the main stream: that
 * stream carries the main sound, so these faders and meters are for looking, not for the stream. */
function UsesMainSound() {
  return (
    <div
      data-uses-main-sound=""
      className="flex items-center gap-1 px-3 pt-1.5 text-[12px] font-semibold text-text-2"
    >
      Uses main sound
      <InfoTip label="About the vertical stream's sound">
        The vertical stream is cut from your main stream, so it carries the main sound. These faders
        show what a vertical stream of its own would hear.
      </InfoTip>
    </div>
  )
}

const dbText = (a: EngineAudio) =>
  a.muted ? 'Muted' : a.volume_db <= -100 ? 'Silent' : `${a.volume_db.toFixed(1)} dB`

function Row({
  a,
  side,
  feed,
  locked,
  vodTrack,
  vodTrackEnabled,
  onAudio,
  onMenu,
  decay,
}: ChannelProps) {
  const lost = useSourceLost(feed, a.name)
  return (
    <div
      onContextMenu={onMenu}
      className={cx(
        'group/row border-b border-line pt-1.5 pr-1.5 pb-1 pl-3 transition-colors hover:bg-surface-2',
        a.muted && 'bg-danger-soft/40',
      )}
    >
      <div className="flex items-center gap-2 text-[13.5px]">
        <KindTile kind={a.kind} size={20} dim={a.muted} />
        <span
          className={cx(
            'min-w-0 flex-1 truncate font-semibold',
            a.muted ? 'text-text-3' : 'text-text',
          )}
          title={a.name}
        >
          {a.name}
        </span>
        {lost && (
          <span
            data-not-connected=""
            title="No sound is coming from it. Is the device plugged in and switched on?"
            className="shrink-0 rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-bold text-text-3"
          >
            Not connected
          </span>
        )}
        {(a.push_to_talk || a.push_to_mute) && (
          <span
            title={
              a.push_to_talk
                ? 'Push to talk: muted unless its key is held.'
                : 'Push to mute: muted while its key is held.'
            }
            className="shrink-0 rounded-full border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-text-2"
          >
            {a.push_to_talk ? 'PTT' : 'PTM'}
          </span>
        )}
        {vodTrackEnabled && isVodSafeTracks(a.tracks, vodTrack) && (
          <span
            data-vod-safe=""
            title={`Heard live on Track 1, left out of Twitch VOD Track ${vodTrack}.`}
            className="shrink-0 rounded-full border border-accent-line bg-accent-soft px-1.5 py-0.5 text-[11px] font-bold text-accent-text"
          >
            VOD-safe
          </span>
        )}
        {isEverywhere(a, side) && (
          <>
            <span className="hidden shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-bold text-accent-text @[300px]:inline">
              Everywhere
            </span>
            <Globe
              size={15}
              weight="bold"
              className="shrink-0 text-accent-text @[300px]:hidden"
              aria-label={`Everywhere: in every ${side === 'vertical' ? 'vertical ' : ''}scene`}
            />
          </>
        )}
        {locked && <LockSimple size={13} weight="bold" className="text-icon" aria-label="Locked" />}
        {/* The fader's setting, not the sound: 0 dB is full volume, as in OBS. The bar below
            shows how loud it is. */}
        <span
          title="Volume: 0 dB is full (unchanged). The bar shows how loud it is."
          className={cx(
            'flex shrink-0 items-baseline justify-end gap-1 text-right font-mono text-[12.5px] font-semibold tabular-nums',
            a.muted ? 'text-danger' : 'text-text',
          )}
        >
          {!a.muted && (
            <span className="hidden font-sans text-[12px] font-semibold text-text-3 @[260px]:inline">
              Vol
            </span>
          )}
          {/* Wide enough for the longest ("-99.9 dB") on one line: the row never shifts as the
              fader moves (owner, 29 Oct). */}
          <span className="w-[8.5ch] whitespace-nowrap">{dbText(a)}</span>
        </span>
      </div>
      <div className="mt-0.5 flex items-start gap-0.5">
        <MuteButton a={a} onAudio={onAudio} />
        <div className="min-w-0 flex-1 pt-0.5">
          <Meter
            feed={feed}
            feedName={a.name}
            muted={a.muted}
            volumeDb={a.volume_db}
            label={`${a.name} volume`}
            locked={locked}
            decay={decay}
            scale
            onVolume={(volume_db) => onAudio({ volume_db: Math.round(volume_db * 10) / 10 })}
          />
        </div>
        {side === 'vertical' && <LinkButton a={a} onAudio={onAudio} />}
        <HearButton a={a} onAudio={onAudio} />
        <IconButton
          size="xs"
          variant="ghost"
          label={`More for ${a.name}`}
          onClick={onMenu}
          // Narrow (owner's pick N1): there on hover or focus; right-click opens it too.
          className="fc-quiet"
        >
          <DotsThree size={15} weight="bold" />
        </IconButton>
      </div>
    </div>
  )
}

/**
 * A slim channel strip for the mixing desk (owner's pick D1, 29 Oct): the level on top, a tall
 * meter with its fader, mute and hear, and the name at the bottom (it opens the sound's menu).
 * The dB scale is printed once beside the strips (DeskScale), not on each.
 */
function Strip({
  a,
  side,
  feed,
  locked,
  vodTrack,
  vodTrackEnabled,
  onAudio,
  onMenu,
  decay,
}: ChannelProps) {
  const lost = useSourceLost(feed, a.name)
  const vodSafe = vodTrackEnabled && isVodSafeTracks(a.tracks, vodTrack)
  const vodHint = vodSafe ? `VOD-safe: live on Track 1, off Twitch VOD Track ${vodTrack}.` : ''
  return (
    <div
      onContextMenu={onMenu}
      className={cx(
        'flex h-full w-[72px] shrink-0 flex-col items-center gap-1.5 rounded-[10px] border border-line bg-surface-2 px-1 pt-2 pb-1.5',
        a.muted && 'border-danger/30',
      )}
    >
      <span className="flex h-5 items-center gap-0.5">
        <span
          className={cx(
            'font-mono text-[12.5px] leading-5 font-bold tabular-nums',
            a.muted ? 'text-danger' : 'text-text-2',
          )}
        >
          {a.muted ? 'Muted' : a.volume_db <= -100 ? 'Silent' : a.volume_db.toFixed(1)}
        </span>
        {side === 'vertical' && <LinkButton a={a} onAudio={onAudio} small />}
      </span>
      {lost && (
        <span
          data-not-connected=""
          title="No sound is coming from it. Is the device plugged in and switched on?"
          className="-mt-1 text-[10.5px] font-bold text-text-3"
        >
          No signal
        </span>
      )}
      <Meter
        vertical
        feed={feed}
        feedName={a.name}
        muted={a.muted}
        volumeDb={a.volume_db}
        label={`${a.name} volume`}
        locked={locked}
        decay={decay}
        onVolume={(volume_db) => onAudio({ volume_db: Math.round(volume_db * 10) / 10 })}
      />
      <div className="flex h-8 items-center gap-1">
        <MuteButton a={a} onAudio={onAudio} />
        <HearButton a={a} onAudio={onAudio} />
      </div>
      <button
        type="button"
        onClick={onMenu}
        title={[isEverywhere(a, side) ? `${a.name} (in every scene)` : a.name, vodHint]
          .filter(Boolean)
          .join(' — ')}
        aria-label={`More for ${a.name}`}
        className={cx(
          'flex h-6 w-full min-w-0 items-center justify-center gap-1 rounded-[6px] px-1 text-[12px] font-bold outline-none hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus)]',
          a.muted ? 'text-text-3' : 'text-text',
        )}
      >
        {vodSafe && (
          <span
            data-vod-safe=""
            title={vodHint}
            aria-label="VOD-safe"
            className="size-2 shrink-0 rounded-full bg-accent"
          />
        )}
        {isEverywhere(a, side) && (
          <Globe size={11} weight="bold" className="shrink-0 text-accent-text" aria-hidden />
        )}
        <span className="min-w-0 truncate" title={a.name}>
          {a.name}
        </span>
      </button>
    </div>
  )
}

/** The mixing desk's dB scale, once, lined up with the strips' meters. */
function DeskScale() {
  return (
    <div aria-hidden className="flex h-full w-6 shrink-0 flex-col items-center gap-1.5 pt-2 pb-1.5">
      <span className="h-5" />
      <span className="flex w-full flex-1 flex-col">
        {/* The meter's clip light and gap above its bars (CodeRabbit). */}
        <span className="h-[14px] shrink-0" />
        <span className="relative w-full flex-1 font-mono text-[10.5px] font-semibold text-text-3 tabular-nums">
          {SCALE.map((d) => (
            <span
              key={d}
              className="absolute right-0 translate-y-1/2 leading-none"
              style={{ bottom: `${meterPct(d)}%` }}
            >
              {Math.abs(d)}
            </span>
          ))}
        </span>
      </span>
      <span className="h-8" />
      <span className="h-6" />
    </div>
  )
}

export type RemoveTarget =
  /** Everywhere on one picture: it comes off that picture only. `keeps`: the other picture still
   * plays it (else it is used nowhere else and goes for good). */
  | { mode: 'global'; audio: EngineAudio; side: Side; keeps: boolean; scoped: boolean }
  | { mode: 'scene'; audio: EngineAudio; scene: string; itemId: number }
  | { mode: 'lookup_scene'; audio: EngineAudio; scene: string }
  | { mode: 'drawer'; audio: EngineAudio; scenes: string[] }

export type ConfirmRemoveTarget = Extract<RemoveTarget, { mode: 'global' | 'scene' }>

/** Resolves how a mixer row/strip Remove action should remove or hand off a sound source. */
export function resolveRemoveTarget(args: {
  audio: EngineAudio
  scene: string
  items: EngineItem[]
  selected: number | null
  ownerScenes: string[]
  otherItems?: EngineItem[]
  otherSelected?: number | null
  /** The picture the mixer shows (main when left out). */
  side?: Side
  /** The other picture still uses the sound (it is Everywhere there, or a scene shows it). */
  keeps?: boolean
  /** The vertical picture exists (it is on): a sound is taken off one picture, not both. */
  hasVertical?: boolean
}): RemoveTarget {
  const { audio, scene, items, selected, ownerScenes, otherItems, otherSelected = null } = args
  const side = args.side ?? 'main'
  if (isEverywhere(audio, side)) {
    // An app from before 3.8.3 has one switch for both pictures: it comes off both, and nothing
    // is kept.
    const perPicture = audio.global_main !== undefined
    return {
      mode: 'global',
      audio,
      side,
      keeps:
        perPicture &&
        (args.hasVertical ?? true) &&
        (args.keeps ?? isEverywhere(audio, side === 'main' ? 'vertical' : 'main')),
      // Always off one picture where the app knows pictures (what the other picture uses may
      // change before the click: a scoped removal never deletes it); with no vertical picture
      // it goes from both, so a hidden switch cannot keep it alive.
      scoped: perPicture && (side === 'vertical' || (args.hasVertical ?? true)),
    }
  }
  const hit = itemFor(items, audio.name, selected)
  if (hit) {
    return { mode: 'scene', audio, scene, itemId: hit.id }
  }
  if (ownerScenes.length === 1) {
    const targetScene = ownerScenes[0]!
    if (otherItems) {
      const otherHit = itemFor(otherItems, audio.name, otherSelected)
      if (otherHit) {
        return { mode: 'scene', audio, scene: targetScene, itemId: otherHit.id }
      }
      return { mode: 'drawer', audio, scenes: ownerScenes }
    }
    return { mode: 'lookup_scene', audio, scene: targetScene }
  }
  return { mode: 'drawer', audio, scenes: ownerScenes }
}

/** Confirmation copy shown before removing a global device or scene source from the mixer. */
export function removeConfirmCopy(
  target: ConfirmRemoveTarget,
  live: boolean,
): { title: string; description: string } {
  if (target.mode === 'global') {
    const picture = target.side === 'vertical' ? 'the vertical picture' : 'the main picture'
    const other = target.side === 'vertical' ? 'main' : 'vertical'
    return {
      title: `Remove ${target.audio.name} from ${picture}?`,
      description: target.keeps
        ? `It stops playing in ${picture}; the ${other} picture keeps it. Press Undo to bring it back.${live ? ' Viewers of that picture will stop hearing it right away.' : ''}`
        : `Nothing else uses it, so it is deleted. Press Undo to bring it back with its volume and filters.${live ? ' Viewers will stop hearing it right away.' : ''}`,
    }
  }
  if (SOUND_ONLY.has(target.audio.kind)) {
    return {
      title: `Remove ${target.audio.name} from ${target.scene}?`,
      description: 'Other scenes keep it. Press Undo to bring it back.',
    }
  }
  return {
    title: `Remove ${target.audio.name} from ${target.scene}?`,
    description: `This removes both its picture and sound from ${target.scene}. Use Hide to keep it in the scene.`,
  }
}

export function AudioDock() {
  const desk = useDesk()
  const {
    api,
    audio,
    pictureScenes,
    setAdding,
    openSettings,
    edit,
    refresh,
    collectionId: rawCollectionId,
    collectionKey: rawCollectionKey,
    scenesSettling: rawSettling,
  } = desk
  const collectionId = typeof rawCollectionId === 'string' ? rawCollectionId : null
  const collectionKey = typeof rawCollectionKey === 'number' ? rawCollectionKey : 0
  const scenesSettling = rawSettling === true
  // On the vertical picture the faders are the vertical canvas's own mix's.
  const canvas = desk.canvas === 'vertical' ? 'vertical' : 'main'
  const live = useDeskStats((s) => Boolean(s?.stream?.active))
  const statsLoudness = useDeskStats((s) => s?.engine?.loudness)
  const [loudnessOverride, setLoudnessOverride] = useState<EngineLoudnessReading | null>(null)
  const loudnessGenRef = useRef(0)
  const collectionGenRef = useRef(collectionKey)
  collectionGenRef.current = collectionKey
  const [vodRestartNote, setVodRestartNote] = useState<string | null>(null)
  const { run, busy } = useAction()
  const [all, setAll] = useState(false)
  const [prefs, setPrefs] = usePrefs(collectionId)
  const [naming, setNaming] = useState<{ from: string; value: string } | null>(null)
  const [removing, setRemoving] = useState<ConfirmRemoveTarget | null>(null)
  // Advanced audio: open on one sound's name, or '' for all.
  const [advanced, setAdvanced] = useState<string | null>(null)
  const { open, menu } = useContextMenu()
  const footerRef = useRef<HTMLElement>(null)
  useToastAvoid(footerRef)
  // The vertical picture is on (and Studio Mode isn't hiding it): "All" then lists both mixes.
  const verticalOn = !desk.scenes.data?.preview && !!desk.scenes.data?.vertical
  const wideNames = (desk.scenes.data?.scenes ?? []).map((x) => x.name)
  const tallNames = (desk.scenes.data?.vertical?.scenes ?? []).map((x) => x.name)
  const pictureNames = pictureScenes.map((x) => x.name)
  const wanted: { side: Side; scenes: string[] }[] = verticalOn
    ? [
        { side: 'main', scenes: wideNames },
        { side: 'vertical', scenes: tallNames },
      ]
    : [{ side: canvas, scenes: pictureNames }]
  const names = wanted.map((w) => `${w.side}:${w.scenes.join('\n')}`).join('\u0001')
  // Every scene's sounds, each once per mix, plus which scenes contain each sound for All-view
  // removal.
  const every = useResource(async () => {
    if (!all || !wanted.some((w) => w.scenes.length) || scenesSettling) return null
    const groups = await Promise.all(
      wanted.map(async (w) => {
        const lists = await Promise.all(
          w.scenes.map(async (n) => [n, await api.audio(n, w.side)] as const),
        )
        const scenesByName: Record<string, string[]> = {}
        const seen = new Set<string>()
        const list: EngineAudio[] = []
        for (const [sc, items] of lists) {
          for (const a of items) {
            const owners = (scenesByName[a.name] ??= [])
            if (!owners.includes(sc)) owners.push(sc)
            if (!seen.has(a.name)) {
              seen.add(a.name)
              list.push(a)
            }
          }
        }
        return { side: w.side, list, scenesByName }
      }),
    )
    return { groups }
    // `wanted` is read through `names`, its signature.
  }, [api, all, names, audio.data, collectionKey, scenesSettling])
  // Clear pending optimistic loudness override when switching scene collections.
  useEffect(() => {
    loudnessGenRef.current += 1
    setLoudnessOverride(null)
    setVodRestartNote(null)
  }, [collectionKey])
  // Sync initial loudness reading once if engine stats haven't provided it yet and API supports it.
  useEffect(() => {
    if (statsLoudness !== undefined || typeof api.audioLoudness !== 'function') return
    let alive = true
    const reqGen = ++loudnessGenRef.current
    const reqCol = collectionGenRef.current
    void api
      .audioLoudness()
      .then((reading) => {
        if (
          alive &&
          reading &&
          reqGen === loudnessGenRef.current &&
          reqCol === collectionGenRef.current
        ) {
          setLoudnessOverride(reading)
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [api, statsLoudness])
  // Once stats reflect the target we toggled to, hand back to live stats.
  useEffect(() => {
    if (
      loudnessOverride &&
      statsLoudness &&
      statsLoudness.target_lufs === loudnessOverride.target_lufs
    ) {
      setLoudnessOverride(null)
    }
  }, [loudnessOverride, statsLoudness])

  const effectiveLoudness = loudnessOverride ?? statsLoudness ?? undefined
  const autoMasterOn = (effectiveLoudness?.target_lufs ?? null) !== null
  const loudnessPill = loudnessStatus(effectiveLoudness)
  const toggleBroadcastLevel = () => {
    const nextTarget = autoMasterOn ? null : -14
    const prev = effectiveLoudness
    const reqGen = ++loudnessGenRef.current
    const reqCol = collectionGenRef.current
    setLoudnessOverride({
      short_term_lufs: prev?.short_term_lufs ?? null,
      true_peak_db: prev?.true_peak_db ?? null,
      target_lufs: nextTarget,
      gain_db: nextTarget === null ? 0 : (prev?.gain_db ?? 0),
    })
    void run(
      'loudness',
      async () => {
        if (typeof api.setAudioLoudness === 'function') {
          const updated = await api.setAudioLoudness(nextTarget)
          if (updated && reqGen === loudnessGenRef.current && reqCol === collectionGenRef.current) {
            setLoudnessOverride(updated)
          }
          return true
        }
        if (typeof api.setAudioCare === 'function') {
          const cur = typeof api.audioCare === 'function' ? await api.audioCare() : null
          await api.setAudioCare({ ducking: cur?.ducking ?? null, loudness_lufs: nextTarget })
          return true
        }
        return false
      },
      { quiet: false, once: true },
    ).then((ok) => {
      if (!ok && reqGen === loudnessGenRef.current && reqCol === collectionGenRef.current) {
        setLoudnessOverride(null)
      }
    })
  }

  // What is shown: one list, or (All, with the vertical picture on) a Main one and a Vertical one.
  const lists: { side: Side; list: EngineAudio[] }[] | null = all
    ? (every.data?.groups.map((g) => ({ side: g.side, list: g.list })) ?? null)
    : audio.data
      ? [{ side: canvas, list: audio.data }]
      : null
  const groups = lists?.map((g) => ({
    side: g.side,
    shown: g.list.filter(
      (a) => !prefs.hidden.includes(a.name) && (!prefs.activeOnly || a.active !== false),
    ),
  }))
  const labelled = !!groups && groups.length > 1
  const total = lists?.reduce((n, g) => n + g.list.length, 0) ?? 0
  const shownCount = groups?.reduce((n, g) => n + g.shown.length, 0) ?? 0
  const hiddenHere = total - shownCount
  const namesOf = (side: Side) =>
    groups?.filter((g) => g.side === side).flatMap((g) => g.shown.map((a) => a.name)) ?? []
  // One poller per mix: the vertical meters read the sound as the vertical mix would hear it.
  const feeds: Record<Side, LevelFeed> = {
    main: useLevelFeed(api, namesOf('main'), 'main'),
    vertical: useLevelFeed(api, namesOf('vertical'), 'vertical'),
  }
  // The vertical stream is cut from the main one: it carries the main sound.
  const usesMain =
    verticalOn &&
    desk.goLive?.cut?.source === 'cut' &&
    (desk.goLive.destinations ?? []).some((d) => d.canvas === 'vertical' && d.enabled)
  const ownersOf = (name: string) => [
    ...new Set(every.data?.groups.flatMap((g) => g.scenesByName[name] ?? []) ?? []),
  ]

  const setAudio = (name: string, patch: AudioPatch, side: Side) => {
    const touches = patch.volume_db !== undefined || patch.muted !== undefined
    // Shown at once; the engine follows. A change on the vertical side unlinks it, a change on the
    // main one moves the vertical row of a sound that is still linked.
    const apply = (x: EngineAudio, on: Side): EngineAudio => {
      if (x.name !== name) return x
      if (on === side) {
        return {
          ...x,
          ...patch,
          ...(side === 'vertical' && touches ? { vertical_linked: false } : {}),
        }
      }
      // The headphones are the sound's own (one monitor): the same on both mixes' rows.
      const own: Partial<EngineAudio> = {
        ...(patch.monitor !== undefined ? { monitor: patch.monitor } : {}),
        ...(patch.tracks !== undefined ? { tracks: patch.tracks } : {}),
      }
      if (side === 'vertical') {
        const flag = patch.vertical_linked ?? (touches ? false : undefined)
        return { ...x, ...own, ...(flag === undefined ? {} : { vertical_linked: flag }) }
      }
      if (x.vertical_linked === false) return { ...x, ...own }
      return {
        ...x,
        ...own,
        ...(patch.volume_db !== undefined ? { volume_db: patch.volume_db } : {}),
        ...(patch.muted !== undefined ? { muted: patch.muted } : {}),
      }
    }
    const prevAudio = audio.data?.find((x) => x.name === name)
    const prevEvery = new Map<Side, EngineAudio>()
    for (const g of every.data?.groups ?? []) {
      const match = g.list.find((x) => x.name === name)
      if (match) prevEvery.set(g.side, match)
    }
    audio.set((l) => (l ?? []).map((x) => apply(x, canvas)))
    every.set(
      (prev) =>
        prev && {
          ...prev,
          groups: prev.groups.map((g) => ({ ...g, list: g.list.map((x) => apply(x, g.side)) })),
        },
    )
    void run(
      `audio:${name}`,
      async () => {
        await sendAudio(api, name, patch, side)
        return true
      },
      { quiet: false },
    ).then((ok) => {
      if (!ok) {
        if (prevAudio) {
          audio.set((l) => (l ?? []).map((x) => (x.name === name ? prevAudio : x)))
        }
        if (prevEvery.size > 0) {
          every.set(
            (prev) =>
              prev && {
                ...prev,
                groups: prev.groups.map((g) => {
                  const snap = prevEvery.get(g.side)
                  return snap ? { ...g, list: g.list.map((x) => (x.name === name ? snap : x)) } : g
                }),
              },
          )
        }
        audio.reload()
        every.reload()
        return
      }
      // Linking again takes the main values: read them.
      if (patch.vertical_linked === true) {
        audio.reload()
        every.reload()
      }
    })
  }

  const requestRemove = async (a: EngineAudio, side: Side) => {
    const target = resolveRemoveTarget({
      audio: a,
      scene: desk.scene,
      items: side === canvas ? (desk.items.data ?? []) : [],
      selected: side === canvas ? desk.selected : null,
      ownerScenes: [],
      side,
      hasVertical: tallNames.length > 0,
    })
    if (target.mode === 'global') {
      // Only the sound's own picture goes; say whether the other one keeps it. A read that fails
      // leaves what the switches say (the removal itself never deletes what the other uses).
      const keeps = await run(
        'remove-lookup',
        () => otherPictureKeeps(api, a, side, side === 'main' ? tallNames : wideNames),
        { once: true, quiet: true },
      )
      setRemoving({
        ...target,
        keeps: target.audio.global_main === undefined ? false : (keeps ?? target.keeps),
      })
      return
    }
    if (target.mode === 'scene') {
      setRemoving(target)
      return
    }
    const resolved = await run(
      'remove-lookup',
      async () => {
        let ownerScenes = ownersOf(a.name)
        try {
          const srcs = await api.sources()
          const match = srcs.find((s) => s.name === a.name)
          if (match?.scenes.length) ownerScenes = match.scenes
        } catch {
          // Fall back to All-view scene ownership if sources() fails.
        }
        // A row on the other picture than the one edited (All view): its own scenes, never the
        // edited picture's scene or items.
        if (verticalOn && side !== canvas) {
          const mine = side === 'vertical' ? tallNames : wideNames
          ownerScenes = ownerScenes.filter((n) => mine.includes(n))
        }
        const next = resolveRemoveTarget({
          audio: a,
          scene: side === canvas ? desk.scene : (ownerScenes[0] ?? desk.scene),
          items: side === canvas ? (desk.items.data ?? []) : [],
          selected: side === canvas ? desk.selected : null,
          ownerScenes,
          side,
        })
        if (next.mode !== 'lookup_scene') return next
        const otherItems = await api.items(next.scene)
        return resolveRemoveTarget({
          audio: a,
          scene: side === canvas ? desk.scene : (ownerScenes[0] ?? desk.scene),
          items: side === canvas ? (desk.items.data ?? []) : [],
          selected: side === canvas ? desk.selected : null,
          ownerScenes,
          otherItems,
          side,
        })
      },
      { once: true },
    )
    if (!resolved) return
    if (resolved.mode === 'drawer') {
      edit(a.name, 'sound')
      return
    }
    if (resolved.mode === 'scene') {
      setRemoving(resolved)
    }
  }

  const confirmRemove = async () => {
    const target = removing
    if (!target) return
    const ok = await run(
      'remove',
      () =>
        target.mode === 'global'
          ? done(
              api.setChannel(
                target.audio.channel!,
                null,
                // Older apps know no pictures to take it off, and with no vertical picture there
                // is no other one: it comes off both.
                target.scoped ? { from: target.side } : undefined,
              ),
            )
          : done(api.editItem(target.scene, target.itemId, 'remove')),
      { once: true },
    )
    if (!ok) return
    setRemoving(null)
    if (desk.editing === target.audio.name) edit(null)
    refresh()
    if (all) every.reload()
    toast({
      tone: 'info',
      key: `audio-removed:${target.audio.name}`,
      message: `${target.audio.name} removed.`,
      duration: 6000,
      action: {
        label: 'Undo',
        run: () =>
          run(
            'undo',
            async () => {
              await api.undo()
              refresh()
              if (all) every.reload()
              desk.bumpUndone?.()
            },
            { once: true },
          ),
      },
    })
  }
  const rename = async () => {
    if (!naming) return
    const to = naming.value.trim()
    if (!to || to === naming.from) return setNaming(null)
    const ok = await run('rename', () => done(api.rename(naming.from, to)))
    if (ok) {
      // Locks and hiding follow the new name.
      setPrefs((p) => ({
        ...p,
        locked: p.locked.map((x) => (x === naming.from ? to : x)),
        hidden: p.hidden.map((x) => (x === naming.from ? to : x)),
      }))
      setNaming(null)
      refresh()
    }
  }
  const unhideAll: MenuItem = {
    label: 'Show hidden sounds',
    icon: Eye,
    disabled: prefs.hidden.length === 0,
    onSelect: () => setPrefs((p) => ({ ...p, hidden: [] })),
  }
  const activeVodTrack =
    (desk.prefs?.data?.twitch_vod_track ?? 0) >= 2 ? desk.prefs!.data!.twitch_vod_track! : 2
  const vodTrackEnabled = (desk.prefs?.data?.twitch_vod_track ?? 0) >= 2
  const hasTwitch =
    !desk.goLive?.destinations ||
    desk.goLive.destinations.length === 0 ||
    desk.goLive.destinations.some((d) => d.kind === 'twitch')
  const applyPreset = (a: EngineAudio, id: ChannelStripId, label: string) => {
    const allAudio = lists?.flatMap((g) => g.list) ?? audio.data ?? []
    void run(
      `strip:${a.name}`,
      async () => {
        const existing = typeof api.filters === 'function' ? await api.filters(a.name) : []
        const res = await applyChannelStrip(api, a.name, id, existing, allAudio)
        if (!res.ok) {
          toast({ tone: 'info', message: res.reason })
          return false
        }
        if (res.skippedAll) {
          toast({ tone: 'info', message: `${label} is already set up on ${a.name}.` })
        } else {
          toast({ tone: 'ok', message: `${label} applied to ${a.name}.` })
          refresh()
        }
        return true
      },
      { quiet: false, once: true },
    )
  }
  const channelMenu = (a: EngineAudio, side: Side): MenuItem[] => {
    const locked = prefs.locked.includes(a.name)
    const allAudio = lists?.flatMap((g) => g.list) ?? audio.data ?? []
    const primaryMic = findPrimaryMic(allAudio, a.name)
    const presetItems: MenuItem[] = isMicAudio(a)
      ? [
          {
            label: 'Clean Voice',
            hint: 'Noise, gate, level, ceiling',
            onSelect: () => applyPreset(a, 'clean_voice', 'Clean Voice'),
          },
          {
            label: 'Late-Night Mic',
            hint: 'Quiet speech boost',
            onSelect: () => applyPreset(a, 'late_night_mic', 'Late-Night Mic'),
          },
        ]
      : [
          {
            label: primaryMic ? `Duck under ${primaryMic}` : 'Duck under voice',
            hint: 'Lowers while you speak',
            onSelect: () =>
              applyPreset(
                a,
                'duck_under_mic',
                primaryMic ? `Duck under ${primaryMic}` : 'Duck under voice',
              ),
          },
        ]
    return [
      {
        label: a.muted ? 'Unmute' : 'Mute',
        icon: a.muted ? SpeakerHigh : SpeakerSlash,
        onSelect: () => setAudio(a.name, { muted: !a.muted }, side),
      },
      {
        label: 'Hear it',
        icon: Headphones,
        items: HEAR.map((h) => ({
          label: h.label,
          checked: a.monitor === h.value,
          onSelect: () => setAudio(a.name, { monitor: h.value }, side),
        })),
      },
      {
        label: locked ? 'Unlock volume' : 'Lock volume',
        icon: locked ? LockSimpleOpen : LockSimple,
        onSelect: () => setPrefs((p) => ({ ...p, locked: toggle(p.locked, a.name) })),
      },
      { sep: true },
      {
        label: 'Hide',
        icon: EyeSlash,
        onSelect: () => setPrefs((p) => ({ ...p, hidden: toggle(p.hidden, a.name) })),
      },
      unhideAll,
      { sep: true },
      {
        label: 'Rename',
        icon: PencilSimple,
        onSelect: () => setNaming({ from: a.name, value: a.name }),
      },
      { label: 'Filters', icon: Funnel, onSelect: () => edit(a.name, 'filters') },
      { label: 'Sound preset', icon: Sparkle, items: presetItems },
      { label: 'Settings', icon: SlidersHorizontal, onSelect: () => edit(a.name, 'settings') },
      {
        label: 'Keep out of VOD',
        checked: isVodSafeTracks(a.tracks, activeVodTrack),
        hint: `Track 1 only, off Track ${activeVodTrack}`,
        onSelect: () =>
          setAudio(
            a.name,
            {
              tracks: toggleVodSafeTracks(
                a.tracks,
                !isVodSafeTracks(a.tracks, activeVodTrack),
                activeVodTrack,
              ),
            },
            side,
          ),
      },
      {
        label: 'Advanced audio',
        icon: Faders,
        hint: 'Balance, sync, tracks',
        onSelect: () => setAdvanced(a.name),
      },
      ...filterItems(a.name, {
        ...desk,
        paste: (from) =>
          void run('filters', () => done(api.pasteFilters(a.name, from)), {
            success: `Filters pasted onto ${a.name}.`,
          }),
      }),
      { sep: true },
      {
        label: 'Remove',
        icon: Trash,
        danger: true,
        onSelect: () => void requestRemove(a, side),
      },
    ]
  }
  const props = (a: EngineAudio, side: Side): ChannelProps => ({
    a,
    side,
    feed: feeds[side],
    locked: prefs.locked.includes(a.name),
    vodTrack: activeVodTrack,
    vodTrackEnabled,
    onAudio: (p) => setAudio(a.name, p, side),
    onMenu: (e) => open(e, a.name, channelMenu(a, side)),
    decay: DECAY[prefs.decay],
  })
  const error = all ? every.error : audio.error
  const title = (side: Side) => (side === 'vertical' ? 'Vertical' : 'Main')
  // Once, where the vertical side begins: its own list, or above the desk's columns.
  const note =
    usesMain &&
    (prefs.vertical ? labelled || canvas === 'vertical' : !labelled && canvas === 'vertical')
  const anyVodSafe =
    lists?.some((g) => g.list.some((a) => isVodSafeTracks(a.tracks, activeVodTrack))) ?? false
  const vodTrackHint = hasTwitch && anyVodSafe && desk.prefs?.data?.twitch_vod_track === 0
  const enableVodTrack = () => {
    const cur = desk.prefs?.data
    if (!cur || typeof api.setStudioSettings !== 'function') {
      openSettings('advanced')
      return
    }
    const next = { ...cur, twitch_vod_track: 2 }
    void run(
      'vod-track',
      async () => {
        const res = await api.setStudioSettings(next)
        const saved = res?.settings && Object.keys(res.settings).length > 0 ? res.settings : next
        desk.prefs.set(() => saved)
        if (res?.restart) {
          setVodRestartNote(res.restart)
          toast({ tone: 'info', message: res.restart })
        }
        return true
      },
      { quiet: false, once: true },
    )
  }

  return (
    <section aria-label="Audio" className="flex min-h-0 flex-1 flex-col">
      <DockHeader
        id="audio"
        info={
          <InfoTip label="About audio">
            Every scene has its own sounds. Everywhere: in all scenes. Right-click a sound for more.
            {verticalOn &&
              ' The vertical picture has its own volume and mute for each sound; the link keeps them the same as the main ones.'}
          </InfoTip>
        }
        actions={
          <>
            {/* Narrow (owner's pick N1): one button that says which, instead of both. */}
            <span className="hidden @[320px]:contents">
              <Segmented
                size="sm"
                label="Which sounds"
                value={all ? 'all' : 'scene'}
                options={[
                  { value: 'scene', label: 'This scene' },
                  { value: 'all', label: 'All' },
                ]}
                onChange={(v) => setAll(v === 'all')}
              />
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={all}
              title={all ? 'Showing every scene’s sounds' : 'Showing this scene’s sounds'}
              className="h-8 px-2 text-[13px] @[320px]:hidden"
              onClick={() => setAll(!all)}
            >
              {all ? 'All' : 'Scene'}
            </Button>
            <IconButton
              size="sm"
              variant="ghost"
              label={prefs.vertical ? 'Show as rows' : 'Show as a mixing desk'}
              onClick={() => setPrefs((p) => ({ ...p, vertical: !p.vertical }))}
            >
              {prefs.vertical ? (
                <Rows size={16} weight="bold" />
              ) : (
                <Columns size={16} weight="bold" />
              )}
            </IconButton>
          </>
        }
      />
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface-1 px-2.5 py-1"
      >
        <span
          data-loudness-pill=""
          data-loudness-state={loudnessPill.kind}
          aria-label={`Broadcast loudness: ${loudnessPill.label}`}
          title={loudnessTooltip(effectiveLoudness)}
          className={cx(
            'inline-flex h-6 shrink-0 items-center rounded-full border px-2 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums',
            loudnessPill.toneClass,
          )}
        >
          {loudnessPill.label}
        </span>
        <Button
          size="xs"
          variant="ghost"
          aria-pressed={autoMasterOn}
          disabled={busy === 'loudness'}
          title={
            autoMasterOn
              ? 'Auto-Master is on: steering Track 1 to -14 LUFS and keeping true peaks at or below -1 dBTP. Click to turn off.'
              : 'Steer Track 1 toward -14 LUFS and keep true peaks at or below -1 dBTP.'
          }
          className={cx(
            'h-6 shrink-0 rounded-full border px-2 text-[11.5px] font-bold whitespace-nowrap',
            autoMasterOn
              ? 'border-accent-line bg-accent-soft text-accent-text hover:brightness-105'
              : 'border-line bg-surface-2 text-text-2 hover:border-line-strong hover:text-text',
          )}
          onClick={toggleBroadcastLevel}
        >
          Broadcast level
        </Button>
      </div>
      <div
        className={cx(
          'min-h-0 flex-1',
          prefs.vertical && 'p-1.5',
          prefs.vertical ? 'overflow-auto' : 'overflow-y-auto',
        )}
        onContextMenu={(e) =>
          open(e, 'Audio', [
            { label: 'Add sound', icon: Plus, onSelect: () => setAdding('mic') },
            unhideAll,
            { label: 'Advanced audio', icon: Faders, onSelect: () => setAdvanced('') },
            {
              label: 'Only sounds making sound',
              checked: prefs.activeOnly,
              onSelect: () => setPrefs((p) => ({ ...p, activeOnly: !p.activeOnly })),
            },
            {
              label: 'Meters fall',
              items: (['fast', 'medium', 'slow'] as const).map((d) => ({
                label: d === 'fast' ? 'Fast' : d === 'medium' ? 'Medium' : 'Slow',
                checked: prefs.decay === d,
                onSelect: () => setPrefs((p) => ({ ...p, decay: d })),
              })),
            },
            { label: 'Audio settings', icon: GearSix, onSelect: () => openSettings('audio') },
          ])
        }
      >
        {note && <UsesMainSound />}
        {(vodTrackHint || vodRestartNote) && (
          <div
            data-vod-track-hint=""
            className="mx-2 mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-2 px-2.5 py-1.5 text-[12px] font-medium text-text-2"
          >
            <span>
              {vodRestartNote ?? 'VOD-safe tracks set, but Twitch VOD Track 2 is off in settings.'}
            </span>
            {!vodRestartNote && (
              <Button
                size="xs"
                variant="secondary"
                disabled={busy === 'vod-track'}
                onClick={enableVodTrack}
              >
                Turn on Track 2
              </Button>
            )}
          </div>
        )}
        {error && !lists ? (
          <LoadError error={error} onRetry={all ? every.reload : audio.reload} />
        ) : !lists || !groups ? (
          <Skeleton className="m-1.5 h-28" />
        ) : shownCount === 0 && !labelled ? (
          <p className="m-0 p-3 text-[13.5px] font-medium text-text-2">
            {total > 0 ? 'Every sound here is hidden.' : 'No sound here yet.'}
          </p>
        ) : prefs.vertical ? (
          // Short of room the desk scrolls, so Mute, Hear and the name stay reachable.
          <div className="flex h-full min-h-[200px] gap-1.5">
            <DeskScale />
            {groups.map((g) => (
              <div
                key={g.side}
                role={labelled ? 'group' : undefined}
                aria-label={labelled ? title(g.side) : undefined}
                data-mix={g.side}
                className="flex gap-1.5"
              >
                {labelled && (
                  <span className="flex w-4 shrink-0 flex-col items-center gap-1 text-[11px] font-extrabold text-text-3 [writing-mode:vertical-rl] rotate-180">
                    {title(g.side)}
                  </span>
                )}
                {g.shown.map((a) => (
                  <Strip key={`${g.side}:${a.name}`} {...props(a, g.side)} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="@container flex flex-col pb-2">
            {groups.map((g) => (
              <section
                key={g.side}
                data-mix={g.side}
                {...(labelled ? { 'aria-labelledby': `audio-mix-${g.side}` } : {})}
              >
                {labelled && (
                  <>
                    <h3
                      id={`audio-mix-${g.side}`}
                      className="m-0 border-b border-line bg-surface-2 px-3 py-1 text-[12px] font-extrabold tracking-wide text-text-2 uppercase"
                    >
                      {title(g.side)}
                    </h3>
                    {g.side === 'vertical' && usesMain && <UsesMainSound />}
                    {g.shown.length === 0 && (
                      <p className="m-0 p-3 text-[13.5px] font-medium text-text-2">
                        No sound here yet.
                      </p>
                    )}
                  </>
                )}
                {g.shown.map((a) => (
                  <Row key={`${g.side}:${a.name}`} {...props(a, g.side)} />
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
      <footer
        ref={footerRef}
        className="fc-dock-bar fc-focus-inset flex h-8 flex-none items-center gap-0.5 overflow-x-hidden border-t border-line px-1"
      >
        <Button size="xs" variant="ghost" onClick={() => setAdding('mic')}>
          <Plus size={14} weight="bold" /> Add sound
        </Button>
        {hiddenHere > 0 && (
          <Button size="xs" variant="ghost" onClick={() => setPrefs((p) => ({ ...p, hidden: [] }))}>
            <Eye size={14} weight="bold" /> {hiddenHere} hidden
          </Button>
        )}
        <span className="flex-1" />
        <IconButton
          size="sm"
          variant="ghost"
          label="Advanced audio: balance, sync, mono, tracks"
          onClick={() => setAdvanced('')}
        >
          <Faders size={15} weight="bold" />
        </IconButton>
        <IconButton
          size="sm"
          variant="ghost"
          label="Audio settings"
          onClick={() => openSettings('audio')}
        >
          <GearSix size={15} weight="bold" />
        </IconButton>
      </footer>
      {menu}
      <AdvancedAudio focus={advanced} onClose={() => setAdvanced(null)} />
      <Dialog
        compact
        open={naming !== null}
        onClose={() => setNaming(null)}
        size="sm"
        title={`Rename ${naming?.from ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setNaming(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void rename()}>
              Save
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void rename()
          }}
        >
          <Input
            autoFocus
            data-autofocus
            aria-label="New name"
            maxLength={100}
            value={naming?.value ?? ''}
            onChange={(e) => setNaming((n) => n && { ...n, value: e.target.value })}
          />
        </form>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        busy={busy === 'remove'}
        closeOnConfirm={false}
        onClose={() => {
          if (busy !== 'remove') setRemoving(null)
        }}
        {...(removing ? removeConfirmCopy(removing, live) : { title: '' })}
        confirm="Remove"
        danger
        onConfirm={() => void confirmRemove()}
      />
    </section>
  )
}
