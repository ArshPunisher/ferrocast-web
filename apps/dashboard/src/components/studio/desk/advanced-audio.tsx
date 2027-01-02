// OBS's Advanced Audio Properties: every sound in one table, with its volume, mono, balance,
// sync offset, who hears it and the audio tracks (1 to 6) it goes into. Each change is one
// undo step (slider moves join into one).

import { useEffect, useState } from 'react'
import { type EngineAudio, type EngineAudioChange, type EngineMonitor } from '@ferrocast/api'
import {
  Button,
  Dialog,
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
import { useAction, useResource } from '../../../lib/hooks'
import { sendAudio, useDesk } from './common'
import { pretty } from './settings'

const HEAR: { value: EngineMonitor; label: string }[] = [
  { value: 'off', label: 'Stream only' },
  { value: 'only_me', label: 'Only me' },
  { value: 'me_and_stream', label: 'Me and the stream' },
]

const TRACKS = [1, 2, 3, 4, 5, 6]

/** True when a source plays on live Track 1 while staying out of the Twitch VOD track. */
export function isVodSafeTracks(tracks?: number[], vodTrack = 2): boolean {
  const t = tracks ?? TRACKS
  const vt = vodTrack >= 2 && vodTrack <= 6 ? vodTrack : 2
  return t.includes(1) && !t.includes(vt)
}

/** Computes the next track list when toggling 1-click "Keep out of VOD". */
export function toggleVodSafeTracks(
  tracks: number[] | undefined,
  vodSafe: boolean,
  vodTrack = 2,
): number[] {
  const vt = vodTrack >= 2 && vodTrack <= 6 ? vodTrack : 2
  const cur = (tracks ?? TRACKS).filter((n) => n >= 1 && n <= 6)
  const next = new Set(cur)
  if (vodSafe) {
    next.add(1)
    next.delete(vt)
  } else {
    next.add(vt)
  }
  return [...next].sort((a, b) => a - b)
}

/** Balance as people read it: "Centre", "L 40%", "R 25%". */
export function balanceLabel(b: number): string {
  const off = Math.round((b - 0.5) * 200)
  if (off === 0) return 'Centre'
  return off < 0 ? `L ${-off}%` : `R ${off}%`
}

/** Opens on `focus` (a sound's name) or on every sound (an empty string); null is closed. */
export function AdvancedAudio({ focus, onClose }: { focus: string | null; onClose: () => void }) {
  const {
    api,
    audio: deskAudio,
    scene,
    pictureScenes,
    canvas: deskCanvas,
    prefs,
    refresh,
    openSettings,
    goLive,
  } = useDesk()
  const activeVodTrack =
    (prefs.data?.twitch_vod_track ?? 0) >= 2 ? prefs.data!.twitch_vod_track! : 2
  const vodTrackEnabled = (prefs.data?.twitch_vod_track ?? 0) >= 2
  const hasTwitch =
    !goLive?.destinations ||
    goLive.destinations.length === 0 ||
    goLive.destinations.some((d) => d.kind === 'twitch')
  const [vodRestartNote, setVodRestartNote] = useState<string | null>(null)
  // Volume and mute are the vertical mix's on the vertical picture; the rest is the sound's own.
  const canvas = deskCanvas === 'vertical' ? 'vertical' : 'main'
  const { run, busy } = useAction()
  const [scope, setScope] = useState<'scene' | 'all'>('all')
  const names = pictureScenes.map((s) => s.name).join('\n')
  const open = focus !== null
  const list = useResource(async () => {
    if (!open) return null
    const from = scope === 'all' && names ? names.split('\n') : [scene]
    const lists = await Promise.all(from.map((n) => api.audio(n, canvas)))
    const seen = new Set<string>()
    return lists.flat().filter((a) => !seen.has(a.name) && seen.add(a.name))
  }, [api, open, scope, names, scene, canvas])
  // The row asked for comes into view.
  useEffect(() => {
    if (!focus || !list.data) return
    document.getElementById(rowId(focus))?.scrollIntoView({ block: 'nearest' })
  }, [focus, list.data])

  const change = (name: string, patch: EngineAudioChange) => {
    // Shown at once; roll back cleanly if the engine rejects the update.
    const prevList = list.data?.find((x) => x.name === name)
    const prevDesk = deskAudio.data?.find((x) => x.name === name)
    list.set((l) => (l ?? []).map((x) => (x.name === name ? { ...x, ...patch } : x)))
    deskAudio.set((l) => (l ?? []).map((x) => (x.name === name ? { ...x, ...patch } : x)))
    void run(
      `audio:${name}`,
      async () => {
        await sendAudio(api, name, patch, canvas)
        return true
      },
      { quiet: false },
    ).then((ok) => {
      if (ok) {
        refresh()
      } else {
        if (prevList) {
          list.set((l) => (l ?? []).map((x) => (x.name === name ? prevList : x)))
        }
        if (prevDesk) {
          deskAudio.set((l) => (l ?? []).map((x) => (x.name === name ? prevDesk : x)))
        }
        list.reload()
        deskAudio.reload()
      }
    })
  }

  const anyVodSafe = (list.data ?? []).some((a) => isVodSafeTracks(a.tracks, activeVodTrack))
  const vodTrackDisabled = hasTwitch && prefs.data?.twitch_vod_track === 0
  const enableTwitchVodTrack = () => {
    if (!prefs.data || typeof api.setStudioSettings !== 'function') {
      openSettings('advanced')
      return
    }
    const next = { ...prefs.data, twitch_vod_track: 2 }
    void run(
      'vod-track',
      async () => {
        const res = await api.setStudioSettings(next)
        const saved = res?.settings && Object.keys(res.settings).length > 0 ? res.settings : next
        prefs.set(() => saved)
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
    <Dialog
      compact
      open={open}
      onClose={onClose}
      size="xl"
      title="Advanced audio"
      description="Every sound's balance, timing and tracks."
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          label="Which sounds"
          value={scope}
          options={[
            { value: 'scene', label: 'This scene' },
            { value: 'all', label: 'All' },
          ]}
          onChange={setScope}
        />
        <InfoTip label="About tracks">
          Recordings can keep up to 6 audio tracks. Track 1 is what the stream hears; Track 2 is
          used for Twitch VOD audio when enabled in Advanced settings.
        </InfoTip>
      </div>
      {((anyVodSafe && vodTrackDisabled) || vodRestartNote) && (
        <div
          data-vod-track-hint=""
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-2 px-3 py-2 text-[12.5px] font-medium text-text-2"
        >
          <span>
            {vodRestartNote ??
              'Twitch VOD Track 2 is currently off in Studio settings. Turn it on so VOD-safe sources stay out of saved Twitch VODs.'}
          </span>
          {!vodRestartNote && (
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="secondary"
                disabled={busy === 'vod-track'}
                onClick={enableTwitchVodTrack}
              >
                Turn on Track 2
              </Button>
              <Button size="xs" variant="ghost" onClick={() => openSettings('advanced')}>
                Advanced settings
              </Button>
            </div>
          )}
        </div>
      )}
      {list.error && !list.data ? (
        <LoadError error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : list.data.length === 0 ? (
        <p className="m-0 text-[14.5px] font-medium text-text-2">No sound here yet.</p>
      ) : (
        <div className="flex flex-col gap-2 min-[1100px]:gap-0">
          <div
            aria-hidden
            className="hidden h-8 grid-cols-[minmax(120px,1.4fr)_80px_48px_minmax(150px,1.2fr)_96px_168px_196px] items-center gap-3 border-b border-line-strong bg-dock-head px-2 text-[11px] font-bold tracking-[0.06em] text-text-3 uppercase min-[1100px]:grid"
          >
            <span>Sound</span>
            <span>Volume</span>
            <span>Mono</span>
            <span>Balance</span>
            <span>Sync (ms)</span>
            <span>Hear it</span>
            <span>Tracks</span>
          </div>
          {list.data.map((a) => (
            <SoundRow
              key={a.name}
              a={a}
              focused={a.name === focus}
              vodTrack={activeVodTrack}
              vodTrackEnabled={vodTrackEnabled}
              onChange={(p) => change(a.name, p)}
            />
          ))}
        </div>
      )}
    </Dialog>
  )
}

const rowId = (name: string) => `adv-audio-${encodeURIComponent(name)}`

function SoundRow({
  a,
  focused,
  vodTrack,
  vodTrackEnabled,
  onChange,
}: {
  a: EngineAudio
  focused: boolean
  vodTrack: number
  vodTrackEnabled: boolean
  onChange: (p: EngineAudioChange) => void
}) {
  const [volume, setVolume] = useState(a.volume_db.toFixed(1))
  const [sync, setSync] = useState(String(a.sync_ms ?? 0))
  useEffect(() => setVolume(a.volume_db.toFixed(1)), [a.volume_db])
  useEffect(() => setSync(String(a.sync_ms ?? 0)), [a.sync_ms])
  const tracks = a.tracks ?? TRACKS
  const commitVolume = () => {
    const v = Math.min(26, Math.max(-100, Number(volume)))
    // Unchanged (or not a number): nothing is sent, so no empty undo step.
    if (Number.isFinite(v) && v.toFixed(1) !== a.volume_db.toFixed(1)) onChange({ volume_db: v })
    else setVolume(a.volume_db.toFixed(1))
  }
  const commitSync = () => {
    const v = Math.min(20000, Math.max(-950, Math.round(Number(sync))))
    if (Number.isFinite(v) && v !== (a.sync_ms ?? 0)) onChange({ sync_ms: v })
    else setSync(String(a.sync_ms ?? 0))
  }
  const cell = 'flex items-center gap-2 min-[1100px]:block'
  const small =
    'w-[72px] shrink-0 whitespace-nowrap text-[13px] font-bold text-text-3 min-[1100px]:hidden'
  return (
    <div
      id={rowId(a.name)}
      className={cx(
        'grid grid-cols-1 gap-x-4 gap-y-2 rounded-[10px] sm:grid-cols-2 border border-line p-3 min-[1100px]:grid-cols-[minmax(120px,1.4fr)_80px_48px_minmax(150px,1.2fr)_96px_168px_196px] min-[1100px]:min-h-10 min-[1100px]:items-center min-[1100px]:gap-x-3 min-[1100px]:gap-y-1 min-[1100px]:rounded-none min-[1100px]:border-0 min-[1100px]:border-b min-[1100px]:px-2 min-[1100px]:py-1',
        focused && 'bg-accent/8',
      )}
    >
      <span
        className="truncate text-[13px] font-semibold text-text sm:col-span-2 min-[1100px]:col-span-1"
        title={a.name}
      >
        {a.name}
      </span>
      <label className={cell}>
        <span className={small}>Volume</span>
        <Input
          aria-label={`Volume of ${a.name}, dB`}
          inputMode="decimal"
          name="volume_db"
          autoComplete="off"
          className="h-7! w-20 rounded-[5px]! px-2! font-mono text-[12px]! tabular-nums"
          value={volume}
          onChange={(e) => setVolume(e.target.value)}
          onBlur={commitVolume}
          onKeyDown={(e) => e.key === 'Enter' && commitVolume()}
        />
      </label>
      <div className={cell}>
        <span className={small}>Mono</span>
        <Switch
          hideLabel
          label={`Mono for ${a.name}`}
          checked={!!a.mono}
          onChange={(on) => onChange({ mono: on })}
        />
      </div>
      <label className={cx(cell, 'min-w-0')}>
        <span className={small}>Balance</span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            aria-label={`Balance of ${a.name}`}
            aria-valuetext={balanceLabel(a.balance ?? 0.5)}
            className="fc-slim min-w-0 flex-1"
            style={{
              ['--from' as string]: `${Math.min(50, (a.balance ?? 0.5) * 100)}%`,
              ['--fill' as string]: `${Math.max(50, (a.balance ?? 0.5) * 100)}%`,
            }}
            value={a.balance ?? 0.5}
            disabled={!!a.mono}
            onChange={(e) => onChange({ balance: Number(e.target.value) })}
            onDoubleClick={() => onChange({ balance: 0.5 })}
          />
          <span className="w-14 flex-none text-right font-mono text-[11.5px] text-text-2 tabular-nums">
            {balanceLabel(a.balance ?? 0.5)}
          </span>
        </span>
      </label>
      <label className={cell}>
        <span className={small}>Sync (ms)</span>
        <Input
          aria-label={`Sync offset of ${a.name}, ms`}
          inputMode="numeric"
          name="sync_ms"
          autoComplete="off"
          className="h-7! w-24 rounded-[5px]! px-2! font-mono text-[12px]! tabular-nums"
          value={sync}
          onChange={(e) => setSync(e.target.value)}
          onBlur={commitSync}
          onKeyDown={(e) => e.key === 'Enter' && commitSync()}
        />
      </label>
      <label className={cell}>
        <span className={small}>Hear it</span>
        <Select
          aria-label={`Who hears ${a.name}`}
          className="h-7! w-full rounded-[5px]! py-0! pl-2! text-[12.5px]!"
          value={a.monitor}
          onChange={(e) => onChange({ monitor: e.target.value as EngineMonitor })}
        >
          {HEAR.map((h) => (
            <option key={h.value} value={h.value}>
              {h.label}
            </option>
          ))}
        </Select>
      </label>
      <div className={cell} role="group" aria-label={`Audio tracks for ${a.name}`}>
        <span className={small}>Tracks</span>
        {/* Three by two on a phone (six touch-size buttons and the label don't fit 375 px in one row). */}
        <span className="grid w-fit min-w-0 grid-cols-3 gap-1 sm:flex">
          {TRACKS.map((t) => {
            const on = tracks.includes(t)
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                aria-label={`Track ${t}`}
                className={cx(
                  'grid size-9 touch-manipulation place-items-center rounded-[5px] border font-mono text-[11.5px] font-semibold tabular-nums transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none active:scale-[0.96] min-[1100px]:size-6',
                  on
                    ? 'border-accent-line bg-accent-soft text-accent-text'
                    : 'border-line bg-surface-2 text-text-3 hover:border-line-strong',
                )}
                onClick={() =>
                  onChange({
                    tracks: on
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
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-2 min-[1100px]:col-span-full min-[1100px]:pl-1">
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-text">
          <Switch
            hideLabel
            label={`Keep ${a.name} out of VOD`}
            checked={isVodSafeTracks(tracks, vodTrack)}
            onChange={(on) => onChange({ tracks: toggleVodSafeTracks(tracks, on, vodTrack) })}
          />
          Keep out of VOD
        </label>
        {isVodSafeTracks(tracks, vodTrack) && (
          <span
            data-vod-safe=""
            className={cx(
              'rounded-full border px-2 py-0.5 text-[11px] font-bold',
              vodTrackEnabled
                ? 'border-accent-line bg-accent-soft text-accent-text'
                : 'border-warn/30 bg-warn-soft text-warn',
            )}
          >
            {vodTrackEnabled ? 'VOD-safe' : 'VOD track off'}
          </span>
        )}
        <span className="text-[12px] font-medium text-text-3">
          {isVodSafeTracks(tracks, vodTrack)
            ? vodTrackEnabled
              ? `Heard live on Track 1, left out of Twitch VOD Track ${vodTrack}.`
              : `Heard live on Track 1; turn on Twitch VOD Track ${vodTrack} to keep it out of VODs.`
            : `Turn on to keep this sound live on Track 1 and out of Twitch VOD Track ${vodTrack}.`}
        </span>
      </div>
      <PushRows a={a} onChange={onChange} />
    </div>
  )
}

/** Push to talk and push to mute for a sound (OBS's per-source ones): on or off, the release delay,
 *  and the key (set in Settings, Shortcuts). The details are behind (i). */
function PushRows({ a, onChange }: { a: EngineAudio; onChange: (p: EngineAudioChange) => void }) {
  const { prefs } = useDesk()
  const keys = prefs.data?.hotkeys ?? {}
  const row = (talk: boolean) => {
    const on = !!(talk ? a.push_to_talk : a.push_to_mute)
    const ms = (talk ? a.push_to_talk_ms : a.push_to_mute_ms) ?? 0
    const label = talk ? 'Push to talk' : 'Push to mute'
    const key = keys[`${talk ? 'push_to_talk' : 'push_to_mute'}:${a.name}`]
    return (
      <div
        key={label}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-2 min-[1100px]:col-span-full min-[1100px]:pl-1"
      >
        <span className="flex items-center gap-2 text-[13px] font-semibold text-text">
          <Switch
            hideLabel
            label={`${label} for ${a.name}`}
            checked={on}
            onChange={(v) => onChange(talk ? { push_to_talk: v } : { push_to_mute: v })}
          />
          {label}
        </span>
        <InfoTip label={`About ${label.toLowerCase()}`}>
          {talk
            ? 'The sound is muted unless its key is held, and stays heard for the delay after you let go (so the end of a word isn’t cut). Pick the key in Settings, Shortcuts.'
            : 'The sound is muted while its key is held, and stays muted for the delay after you let go. Pick the key in Settings, Shortcuts.'}
        </InfoTip>
        {on && (
          <>
            <label className="flex items-center gap-1.5 text-[12.5px] text-text-3">
              Delay
              <Input
                aria-label={`${label} delay for ${a.name}, ms`}
                inputMode="numeric"
                name={talk ? 'push_to_talk_ms' : 'push_to_mute_ms'}
                autoComplete="off"
                className="h-7! w-20 rounded-[5px]! px-2! text-right font-mono text-[12px]! tabular-nums"
                defaultValue={String(ms)}
                key={ms}
                onBlur={(e) => {
                  const v = Math.min(5000, Math.max(0, Math.round(Number(e.target.value))))
                  if (Number.isFinite(v) && v !== ms)
                    onChange(talk ? { push_to_talk_ms: v } : { push_to_mute_ms: v })
                  else e.target.value = String(ms)
                }}
              />
              ms
            </label>
            <span className="text-[12.5px] text-text-3">
              {key ? `Key: ${pretty(key)}` : 'No key yet: set it in Settings, Shortcuts'}
            </span>
          </>
        )}
      </div>
    )
  }
  return (
    <>
      {row(true)}
      {row(false)}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-2 min-[1100px]:col-span-full min-[1100px]:pl-1">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-text">
          <Switch
            hideLabel
            label={`This is a mic: ${a.name}`}
            checked={!!a.mic}
            onChange={(v) => onChange({ mic: v })}
          />
          This is a mic
        </span>
        <InfoTip label="About This is a mic">
          While you stream, Ferrocast warns you about a mic that is muted while you talk, very
          quiet, or sends nothing. Only sounds marked as a mic are watched: a capture card’s sound,
          an app or the desktop is not one unless you say so.
        </InfoTip>
      </div>
    </>
  )
}
