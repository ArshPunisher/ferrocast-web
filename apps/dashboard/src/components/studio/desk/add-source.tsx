// "Add a source": kinds by what they're for, with icons. Capture kinds list this computer's
// cameras, screens and mics to pick in one click; any kind can reuse a source from another
// scene; sound devices can play in every scene. Every other kind OBS has is under "More".

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowClockwise,
  CheckCircle,
  Cube,
  ListBullets,
  MagnifyingGlass,
  ShieldWarning,
  SquaresFour,
} from '@phosphor-icons/react'
import {
  ApiError,
  describeError,
  type EngineAudio,
  type EngineAudioCanvas,
  type EngineItem,
  type EngineKind,
  type EngineKinds,
  type EngineOption,
  type EngineSettings,
  type EngineSourceUse,
  isEverywhere,
} from '@ferrocast/api'
import {
  Button,
  Dialog,
  Field,
  IconButton,
  InfoTip,
  Input,
  Skeleton,
  Switch,
  cx,
  toast,
} from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { inDesktopApp } from '../../../lib/external'
import { useAction, useResource } from '../../../lib/hooks'
import {
  KIND_GROUPS,
  KindTile,
  PLAIN_TONE,
  SOUND_ONLY,
  kindMatches,
  pickKind,
  useDesk,
  type EngineApi,
  type KindEntry,
} from './common'
import { GuestInvites } from './guests'
import { readAhead, useKindForm } from './kind-cache'
import { OptionsForm } from './options'
import { ScreenStill, type StillState } from './screen-still'
import { invalidateKindStills, isPickerChoice, isStillCapable } from './thumb-cache'

export interface Choice {
  entry: KindEntry
  kind: string
  /** Its group's colour. */
  tone: string
}

/** A name not used yet in the collection, within the engine's 100-character limit. */
function freeName(base: string, taken: Set<string>): string {
  const chars = [...base.trim()]
  const stem = chars.slice(0, 100).join('').trimEnd()
  if (!taken.has(stem)) return stem
  for (let i = 2; ; i++) {
    const suffix = ` ${i}`
    const cand = `${chars
      .slice(0, Math.max(0, 100 - suffix.length))
      .join('')
      .trimEnd()}${suffix}`
    if (!taken.has(cand)) return cand
  }
}

/** The option listing devices, from the entry's candidates (or none). */
/** What a copy (Source Clone) can show: every source, then the scenes but the one it goes
 *  into (a scene can't hold a copy of itself). */
export function cloneChoices(sources: string[], scenes: string[], into: string): string[] {
  return [...sources, ...scenes.filter((n) => n !== into)]
}

function deviceOption(opts: EngineOption[], keys: string[] | undefined): EngineOption | null {
  if (!keys) return null
  for (const k of keys) {
    const o = opts.find((x) => x.key === k && x.kind === 'list' && x.choices.length > 0)
    if (o) return o
  }
  return null
}

const SOUND = new Set(['mic', 'desktop', 'app'])

/** Words that name what a device is rather than which one it is. */
const DEVICE_WORDS = new Set([
  'video',
  'audio',
  'digital',
  'camera',
  'microphone',
  'mic',
  'input',
  'capture',
  'device',
  'usb',
  'hd',
  'the',
])

/**
 * The sound device that belongs to a video device (a capture card's "USB2 Digital Audio" for
 * "USB2 Video", an iPhone's microphone for its camera): the one sharing the most naming words,
 * as OBS brings a capture card's own sound with it.
 */
export function pairedSound(video: string, sounds: readonly string[]): string | null {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[’']/g, "'")
      .split(/[^a-z0-9']+/)
      .filter((w) => w && !DEVICE_WORDS.has(w))
  const mine = new Set(words(video))
  if (mine.size === 0) return null
  let best: { name: string; score: number } | null = null
  for (const s of sounds) {
    const score = words(s).filter((w) => mine.has(w)).length
    if (score > 0 && (!best || score > best.score)) best = { name: s, score }
  }
  return best?.name ?? null
}

/** The entry that lists video devices (cameras and capture cards): the ones that can bring a sound. */
const VIDEO_DEVICE = 'camera'

/** A device named like a capture card brings its sound with it by default; a webcam does not. */
/** A device choice as people know it ("BenQ EW270Q", not "BenQ EW270Q: 2560x1440 @ 2560,0"), or
 * null for a choice the desktop's picker makes ("Pick a screen"), so the source keeps its kind's
 * name. */
export function deviceTitle(label: string | undefined): string | null {
  if (label === undefined || isPickerChoice(label)) return null
  return label.replace(/:\s*\d+x\d+(\s*@.*)?$/, '').trim()
}

export function looksLikeCaptureCard(deviceName: string | null): boolean {
  if (!deviceName) return false
  // Elgato also makes webcams (Facecam) and microphones (Wave) that have no card's sound.
  if (/facecam|webcam|wave|stream ?deck|key ?light/i.test(deviceName)) return false
  return /capture|elgato|cam ?link|avermedia|hdmi|game ?cap|usb\d? video/i.test(deviceName)
}

/** The calm note after adding a camera or card that was already open elsewhere. */
export function reusedNote(name: string): string {
  return `${name} uses a device that is already open in your Studio, so it shares the same picture.`
}

/** Kinds that need macOS's Screen Recording switch (screens, windows, and their sound). */
const NEEDS_SCREEN = new Set(['screen', 'window', 'desktop', 'app'])

/**
 * Screen Recording is off for this Ferrocast: ask macOS again (forgetting an older build's
 * answer, which System Settings can still show switched on), then open Ferrocast again.
 */
function ScreenAccess() {
  const { api } = useDesk()
  const { busy, run } = useAction()
  const access = useResource(() => api.screenAccess(), [api])
  const [asked, setAsked] = useState(false)
  if (!inDesktopApp() || access.data?.granted !== false) return null
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-[6px] border border-[color-mix(in_oklab,var(--fc-warn)_45%,transparent)] bg-warn-soft p-4"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[6px] bg-surface-1 text-warn">
          <ShieldWarning size={20} weight="fill" aria-hidden />
        </span>
        <p className="m-0 flex flex-1 items-center gap-1 text-[13px] font-bold text-text">
          Allow Screen Recording
          <InfoTip label="Why it asks again">
            Each Ferrocast update is new to macOS, so a switch that looks on can belong to an older
            one.
          </InfoTip>
        </p>
      </div>
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-[13px] font-semibold text-text-2">
        <li>Press Ask again, then Open System Settings.</li>
        <li>Switch Ferrocast on.</li>
        <li>Press Reopen.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={asked ? 'secondary' : 'primary'}
          busy={busy === 'ask'}
          onClick={() =>
            void run('ask', () => api.fixScreenAccess()).then((r) => {
              if (!r) return
              setAsked(true)
              if (r.granted) access.reload()
            })
          }
        >
          <ShieldWarning size={16} weight="bold" /> Ask again
        </Button>
        <Button
          type="button"
          variant={asked ? 'primary' : 'secondary'}
          busy={busy === 'restart'}
          onClick={() => void run('restart', () => api.restart())}
        >
          <ArrowClockwise size={16} weight="bold" /> Reopen Ferrocast
        </Button>
      </div>
    </div>
  )
}

/** The kinds whose forms list devices, as this engine names them (to read them ahead). */
function deviceKinds(kinds: EngineKinds | null): string[] {
  const out: string[] = []
  for (const g of KIND_GROUPS)
    for (const e of g.entries) {
      const k = e.device ? pickKind(e, kinds) : null
      if (k) out.push(k)
    }
  return out
}

export function AddSourceDialog() {
  const { adding, setAdding, scene, api, kinds } = useDesk()
  const open = adding !== null
  // The cameras, screens and mics are read ahead, once the Studio has settled and again as the
  // dialog opens, so picking a kind shows its list at once.
  useEffect(() => {
    if (!kinds.data || !inDesktopApp()) return
    const ahead = deviceKinds(kinds.data)
    if (open) return readAhead(api, ahead)
    const t = window.setTimeout(() => readAhead(api, ahead), 2000)
    return () => window.clearTimeout(t)
  }, [api, kinds.data, open])
  return (
    <Dialog
      compact
      open={adding !== null}
      onClose={() => setAdding(null)}
      size="xl"
      title={`Add to ${scene}`}
    >
      {adding !== null && <AddSource start={adding} onDone={() => setAdding(null)} />}
    </Dialog>
  )
}

function AddSource({ start, onDone }: { start: string; onDone: () => void }) {
  const { kinds, pictureScenes, scene } = useDesk()
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const k = kinds.data
    const used = new Set<string>()
    const out = KIND_GROUPS.map((g) => ({
      label: g.label,
      choices: g.entries
        .map((entry) => ({ entry, kind: pickKind(entry, k), tone: g.tone }))
        .filter((c): c is Choice => {
          if (!c.kind) return false
          if (c.entry.scene) return pictureScenes.length > 1
          c.entry.kinds.forEach((x) => used.add(x))
          return true
        }),
    }))
    // Every other kind OBS has, by its own name.
    const more: Choice[] = (k?.inputs ?? [])
      .filter((x) => !used.has(x.id))
      .map((x: EngineKind) => ({
        entry: { key: `more:${x.id}`, label: x.name || x.id, icon: Cube, kinds: [x.id] },
        kind: x.id,
        tone: PLAIN_TONE,
      }))
    if (more.length) out.push({ label: 'More', choices: more })
    return out.filter((g) => g.choices.length > 0)
  }, [kinds.data, pictureScenes])
  const all = groups.flatMap((g) => g.choices)
  const [pick, setPick] = useState<string>(start)
  const chosen = all.find((c) => c.entry.key === pick) ?? all[0] ?? null
  const needle = q.trim().toLowerCase()

  if (kinds.error && !kinds.data) return <LoadError error={kinds.error} onRetry={kinds.reload} />
  if (!kinds.data) return <Skeleton className="h-80" />
  return (
    <div className="-mx-1 flex flex-col gap-3 sm:grid sm:h-full sm:grid-cols-[210px_minmax(0,1fr)] sm:gap-4">
      <nav aria-label="Kinds" className="flex min-h-0 flex-col gap-2">
        <div className="relative">
          <MagnifyingGlass
            size={15}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-icon"
          />
          <Input
            type="search"
            aria-label="Search kinds"
            data-keep-placeholder
            placeholder="Search…"
            className="h-8! rounded-[6px]! pl-8! text-[13px]!"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex gap-1 overflow-x-auto sm:min-h-0 sm:flex-1 sm:flex-col sm:overflow-y-auto sm:pr-1">
          {groups.map((g) => {
            const shown = g.choices.filter((c) => !needle || kindMatches(c.entry, needle))
            if (!shown.length) return null
            return (
              <div key={g.label} className="flex gap-1 sm:flex-col sm:gap-px">
                <h3 className="m-0 hidden px-2 pt-2.5 pb-1 text-[10.5px] font-bold tracking-[0.07em] text-text-3 uppercase sm:block">
                  {g.label}
                </h3>
                {shown.map((c) => {
                  const on = chosen?.entry.key === c.entry.key
                  return (
                    <button
                      key={c.entry.key}
                      type="button"
                      aria-current={on ? 'true' : undefined}
                      onClick={() => setPick(c.entry.key)}
                      className={cx(
                        'flex h-8 shrink-0 items-center gap-2.5 rounded-[5px] px-2 text-left text-[13px] font-semibold whitespace-nowrap text-text hover:bg-surface-2',
                        on && 'fc-picked',
                      )}
                    >
                      <KindTile icon={c.entry.icon} tone={c.tone} size={20} />
                      <span className="truncate" title={c.entry.label}>
                        {c.entry.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </nav>
      <div className="min-h-0 min-w-0 sm:overflow-y-auto sm:pr-3 sm:[scrollbar-gutter:stable]">
        {chosen &&
          (chosen.entry.guest ? (
            <GuestInvites />
          ) : (
            <Pick key={chosen.entry.key} c={chosen} scene={scene} onDone={onDone} />
          ))}
      </div>
    </div>
  )
}

/** The sources last read from this engine, so the form shows while they're read again. Only
 * names in use come from it (the engine refuses a taken name anyway); the ones offered to
 * reuse wait for the fresh list (CodeRabbit). */
let lastSources: { api: unknown; list: EngineSourceUse[] } | null = null

const VIEW_KEY = 'fc-add-source-view'
type PickView = 'grid' | 'list'

/** Devices as tiles or a list, remembered on this computer (owner, 8 Nov). */
export function usePickView(): [PickView, (v: PickView) => void] {
  const [view, setView] = useState<PickView>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const set = (v: PickView) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Not kept (storage off): it still applies until the app closes.
    }
  }
  return [view, set]
}

/** What each device kind is called when there's none, and what to try. */
const NONE: Record<string, { title: string; tips: string[] }> = {
  clone: { title: 'Nothing to copy yet', tips: ['Add a source first, then copy it.'] },
  camera: {
    title: 'No video device found',
    tips: [
      'Plug the camera or capture card in, or switch it on.',
      'Close other apps using it (Zoom, Teams, the Camera app).',
    ],
  },
  screen: {
    title: 'No screens to show',
    tips: ['Allow Screen Recording for Ferrocast, then look again.'],
  },
  window: {
    title: 'No windows to show',
    tips: ['Open the window or game you want, then look again.', 'Minimised windows are left out.'],
  },
  mic: {
    title: 'No microphone found',
    tips: ['Plug the microphone in.', 'Check it is switched on in the computer’s sound settings.'],
  },
  app: {
    title: 'No apps playing sound',
    tips: ['Open the app you want to hear, then look again.'],
  },
}

/** Nothing to pick: what's missing, what to try, and a button to look again. */
export function NoDevices({
  c,
  checking,
  onLook,
}: {
  c: Choice
  checking: boolean
  onLook: () => void
}) {
  const none = NONE[c.entry.key] ?? {
    title: 'Nothing to pick',
    tips: ['Plug it in, then look again.'],
  }
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-4 rounded-control border border-dashed border-line-strong bg-inset px-6 py-9 text-center"
    >
      <KindTile icon={c.entry.icon} tone={c.tone} size={56} />
      <div className="flex flex-col gap-1.5">
        <p className="m-0 font-display text-[18px] font-extrabold text-text">{none.title}</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] font-semibold text-text-2">
          {none.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <Button type="button" variant="secondary" busy={checking} onClick={onLook}>
        <ArrowClockwise size={16} weight="bold" /> Look again
      </Button>
    </div>
  )
}

/** The device each visible source of these kinds on the stage has open (`key`'s value). */
function useOnStageDevices(
  api: EngineApi,
  kinds: readonly string[],
  key: string | null,
  items: EngineItem[] | null | undefined,
): ReadonlySet<string> {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const names: string[] = []
  const walk = (list: EngineItem[]) => {
    for (const it of list) {
      if (it.group) walk(it.children)
      else if (it.visible && kinds.includes(it.kind) && !names.includes(it.name))
        names.push(it.name)
    }
  }
  if (items) walk(items)
  const sig = names.join('\n')
  useEffect(() => {
    if (!key || sig === '') {
      setOpen(new Set())
      return
    }
    let alive = true
    void Promise.all(
      sig.split('\n').map((n) =>
        api
          .settings(n)
          .then((s) => s[key])
          .catch(() => undefined),
      ),
    ).then((vals) => {
      if (!alive) return
      setOpen(
        new Set(
          vals.filter((v) => v !== undefined && v !== null && v !== '').map((v) => String(v)),
        ),
      )
    })
    return () => {
      alive = false
    }
  }, [api, key, sig])
  return open
}

/** One selectable device tile or row with lazy cached still frame and non-nested retry action. */
function DeviceTile({
  label,
  on,
  view,
  tone,
  icon: Icon,
  capable,
  kind,
  optionKey,
  value,
  refreshKey,
  repeat,
  onSelect,
}: {
  label: string
  on: boolean
  view: PickView
  tone: string
  icon: KindEntry['icon']
  capable: boolean
  kind: string
  optionKey: string
  value: unknown
  refreshKey: number
  /** The device is open on the stage: its tile keeps refreshing. */
  repeat: boolean
  onSelect: () => void
}) {
  const [stillStatus, setStillStatus] = useState<StillState>('idle')
  const retryRef = useRef<(() => void) | null>(null)
  const handleStatus = useCallback((status: StillState, retry: () => void) => {
    setStillStatus(status)
    retryRef.current = retry
  }, [])
  const ring = on ? { borderColor: tone, boxShadow: `0 0 0 1px ${tone}` } : undefined
  const check = on && (
    <CheckCircle size={18} weight="fill" aria-hidden className="shrink-0" style={{ color: tone }} />
  )

  if (view === 'list') {
    return (
      <div
        style={ring}
        className="relative flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface-2 pr-2 transition-[border-color,box-shadow] duration-150 hover:border-line-strong"
      >
        <button
          type="button"
          aria-pressed={on}
          onClick={onSelect}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left active:scale-[0.99] focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
        >
          {capable ? (
            <span
              className="relative grid h-7 w-12 shrink-0 place-items-center overflow-hidden rounded-[4px]"
              style={{
                background: `color-mix(in oklab, ${tone} ${on ? 22 : 10}%, var(--fc-surface-inset))`,
                color: tone,
              }}
            >
              <Icon size={16} weight={on ? 'fill' : 'bold'} aria-hidden />
              <ScreenStill
                id={value}
                label={label}
                kind={kind}
                optionKey={optionKey}
                window={optionKey === 'window'}
                refreshKey={refreshKey}
                live
                repeat={repeat}
                onStatusChange={handleStatus}
                compact
              />
            </span>
          ) : (
            <KindTile icon={Icon} tone={tone} size={30} />
          )}
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-text" title={label}>
            {label}
          </span>
          {check}
        </button>
        {capable && stillStatus === 'error' && (
          <button
            type="button"
            aria-label={`Retry preview for ${label}`}
            title="Retry preview"
            onClick={() => retryRef.current?.()}
            className="fc-press inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface-1 px-2 text-[12px] font-semibold text-text hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <ArrowClockwise size={13} weight="bold" aria-hidden />
            Retry
          </button>
        )}
      </div>
    )
  }

  return (
    <div
      style={ring}
      className="relative flex flex-col overflow-hidden rounded-control border border-line bg-surface-2 transition-[border-color,box-shadow] duration-150 hover:border-line-strong"
    >
      <button
        type="button"
        aria-pressed={on}
        onClick={onSelect}
        className="flex flex-1 flex-col text-left active:scale-[0.98] focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
      >
        <span
          className="relative grid aspect-video w-full place-items-center overflow-hidden"
          style={{
            background: `color-mix(in oklab, ${tone} ${on ? 22 : 9}%, var(--fc-surface-inset))`,
            color: tone,
          }}
        >
          <Icon size={34} weight={on ? 'fill' : 'bold'} aria-hidden />
          {capable && (
            <ScreenStill
              id={value}
              label={label}
              kind={kind}
              optionKey={optionKey}
              window={optionKey === 'window'}
              refreshKey={refreshKey}
              live
              repeat={repeat}
              onStatusChange={handleStatus}
            />
          )}
        </span>
        <span className="flex w-full items-center gap-2 px-3 py-2.5">
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-text" title={label}>
            {label}
          </span>
          {check}
        </span>
      </button>
      {capable && stillStatus === 'error' && (
        <button
          type="button"
          aria-label={`Retry preview for ${label}`}
          title="Retry preview"
          onClick={() => retryRef.current?.()}
          className="fc-press absolute top-2 right-2 z-10 inline-flex h-7 items-center gap-1 rounded-full border border-line-strong bg-surface-1/95 px-2.5 text-[12px] font-bold text-text shadow-sm hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
        >
          <ArrowClockwise size={13} weight="bold" aria-hidden />
          Retry
        </button>
      )}
    </div>
  )
}

/**
 * Whether a new sound starts as heard in every scene. On the wide picture it does (the desktop and
 * mic channels, as before), except an app's sound. On the vertical picture it starts in that
 * vertical scene alone: it would otherwise come up in every wide scene too, and play there.
 */
export function soundIsEverywhereByDefault(_key: string, _canvas: 'main' | 'vertical'): boolean {
  // A new sound belongs to the scene it was added in, on either picture (owner, 29 Nov);
  // "Every scene" stays one click away in the dialog.
  return false
}

/**
 * The global channels (1 to 6) in use on either picture. A sound that plays Everywhere on the wide
 * picture only is not in the vertical picture's list (and the other way round), so a free spot
 * is looked for in both: putting a new sound on a spot replaces what is there.
 */
export async function usedChannels(
  api: { audio: (scene: string, canvas?: EngineAudioCanvas) => Promise<EngineAudio[]> },
  wideScene: string | undefined,
  tallScene: string | undefined,
): Promise<Set<number>> {
  const lists = await Promise.all([
    wideScene ? api.audio(wideScene) : Promise.resolve([]),
    tallScene ? api.audio(tallScene, 'vertical') : Promise.resolve([]),
  ])
  const used = new Set<number>()
  for (const a of lists.flat()) if (a.channel !== null) used.add(a.channel)
  return used
}

/** The free global channel for a new sound: a mic's 3 to 6, or the desktop's 1 and 2. */
export function freeChannel(isMic: boolean, used: ReadonlySet<number>): number | null {
  return (isMic ? [3, 4, 5, 6] : [1, 2]).find((ch) => !used.has(ch)) ?? null
}

export interface ExistingSoundInfo {
  name: string
  kind: string
  scenes: string[]
  settings: EngineSettings | null
  channel: number | null
  globalMain: boolean
  globalVertical: boolean
}

/** Finds an existing sound source matching the chosen device (or desktop output when device-less). */
export function matchSoundDevice(
  candidates: readonly ExistingSoundInfo[],
  deviceKey: string | null,
  deviceValue: unknown,
  entryKey: string,
): ExistingSoundInfo | null {
  let matches: ExistingSoundInfo[] = []
  if (deviceKey !== null) {
    if (deviceValue === undefined || deviceValue === null || deviceValue === '') return null
    const target = String(deviceValue)
    matches = candidates.filter((c) => {
      const v = c.settings?.[deviceKey]
      return v !== undefined && v !== null && String(v) === target
    })
  } else if (entryKey === 'desktop') {
    matches = candidates.filter((c) => {
      const t = c.settings?.type
      return t === undefined || t === 0
    })
  }
  return matches.find((m) => m.channel !== null) ?? matches[0] ?? null
}

/** Existing sound source names already surfaced by picking a device in `Pick one`. */
export function matchedSoundDeviceNames(
  candidates: readonly ExistingSoundInfo[],
  deviceKey: string | null,
  deviceValues: readonly unknown[],
  entryKey: string,
): Set<string> {
  const names = new Set<string>()
  if (deviceKey === null) return names
  for (const val of deviceValues) {
    const match = matchSoundDevice(candidates, deviceKey, val, entryKey)
    if (match) names.add(match.name)
  }
  return names
}

/** How to share an existing sound into `canvas` / `scene`: global route when it plays everywhere, else scene item. */
export function soundShareAction(
  match: Pick<ExistingSoundInfo, 'scenes' | 'channel'>,
  canvas: 'main' | 'vertical',
  scene: string,
): { kind: 'audio'; flag: 'global_main' | 'global_vertical' } | { kind: 'scene'; needed: boolean } {
  if (match.channel !== null) {
    return { kind: 'audio', flag: canvas === 'vertical' ? 'global_vertical' : 'global_main' }
  }
  return { kind: 'scene', needed: !match.scenes.includes(scene) }
}

type PairedSoundOutcome =
  { ok: true } | { ok: false; stage: 'add' | 'monitor'; soundSource?: string; err: unknown }

/** Adds or reuses a video device's paired microphone source in `scene`, returning any failure instead of hiding it. */
async function addPairedSound(opts: {
  api: EngineApi
  scene: string
  soundName: string
  micKind: string
  micKey: string
  micVal: unknown
  sourcesFallback: readonly EngineSourceUse[]
  audioNow: readonly EngineAudio[]
  taken: ReadonlySet<string>
  cameraSourceName: string
  made: { item: EngineItem; reused?: boolean }
}): Promise<PairedSoundOutcome> {
  if (opts.micVal === undefined || opts.micVal === null || opts.micVal === '') {
    return {
      ok: false,
      stage: 'add',
      err: new ApiError(
        422,
        'studio_no_sound_device',
        `Couldn’t find "${opts.soundName}" in audio devices.`,
        `Check that ${opts.soundName} is connected.`,
      ),
    }
  }
  let addedSoundName: string | undefined
  try {
    const freshSources = await opts.api.sources().catch(() => null)
    const knownSources = freshSources ?? opts.sourcesFallback
    const hasDevice = async (sourceName: string): Promise<boolean> => {
      const set = await opts.api.settings(sourceName).catch(() => null)
      const cur = set?.[opts.micKey]
      return cur !== undefined && cur !== null && String(cur) === String(opts.micVal)
    }
    for (const m of knownSources) {
      if (m.kind !== opts.micKind) continue
      if (!(await hasDevice(m.name))) continue
      const onChannel = opts.audioNow.some((a) => a.name === m.name && a.channel !== null)
      if (!onChannel && !m.scenes.includes(opts.scene)) {
        await opts.api.addExisting(opts.scene, m.name)
      }
      return { ok: true }
    }
    for (const a of opts.audioNow) {
      if (a.kind !== opts.micKind || a.channel === null) continue
      if (await hasDevice(a.name)) return { ok: true }
    }
    // Include the just-created camera name and fresh sources so identical video/mic device names
    // (e.g. "Owl 4K PRO Camera") never collide with studio_name_taken.
    const soundTaken = new Set([
      ...opts.taken,
      ...knownSources.map((s) => s.name),
      ...opts.audioNow.map((a) => a.name),
      ...(opts.made.reused ? [] : [opts.cameraSourceName]),
      opts.made.item.name,
    ])
    const snd = {
      kind: opts.micKind,
      name: freeName(opts.soundName, soundTaken),
      settings: { [opts.micKey]: opts.micVal },
    }
    await opts.api.addSource(opts.scene, snd)
    addedSoundName = snd.name
    await opts.api.setAudio(snd.name, { monitor: 'me_and_stream' })
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      stage: addedSoundName ? 'monitor' : 'add',
      ...(addedSoundName ? { soundSource: addedSoundName } : {}),
      err,
    }
  }
}

/** Loads device settings and global-channel info for sound sources matching the picked kind. */
function useSoundInventory(
  api: EngineApi,
  enabled: boolean,
  candidates: readonly EngineSourceUse[],
  wideScene: string | undefined,
  tallScene: string | undefined,
  currentAudio: readonly EngineAudio[] | null | undefined,
): { list: ExistingSoundInfo[]; ready: boolean } {
  const requestKey =
    enabled && candidates.length > 0
      ? JSON.stringify([
          wideScene ?? '',
          tallScene ?? '',
          candidates.map((c) => [c.name, c.scenes]),
        ])
      : ''
  const [state, setState] = useState<{ key: string; list: ExistingSoundInfo[] }>({
    key: '',
    list: [],
  })
  useEffect(() => {
    if (!enabled || candidates.length === 0) {
      setState({ key: '', list: [] })
      return
    }
    let alive = true
    void Promise.all([
      wideScene
        ? api.audio(wideScene, 'main').catch(() => [] as EngineAudio[])
        : Promise.resolve([]),
      tallScene
        ? api.audio(tallScene, 'vertical').catch(() => [] as EngineAudio[])
        : Promise.resolve([]),
      ...candidates.map((s) => api.settings(s.name).catch(() => null)),
    ]).then(([wideList, tallList, ...settingsList]) => {
      if (!alive) return
      const byName = new Map<string, EngineAudio>()
      for (const a of [...(currentAudio ?? []), ...wideList, ...tallList]) {
        const prev = byName.get(a.name)
        if (!prev || (prev.channel === null && a.channel !== null)) byName.set(a.name, a)
      }
      setState({
        key: requestKey,
        list: candidates.map((s, i) => {
          const row = byName.get(s.name)
          const globalMain = row ? isEverywhere(row, 'main') : false
          const globalVertical = row ? isEverywhere(row, 'vertical') : false
          return {
            name: s.name,
            kind: s.kind,
            scenes: s.scenes,
            settings: settingsList[i] ?? null,
            channel: row?.channel ?? null,
            globalMain,
            globalVertical,
          }
        }),
      })
    })
    return () => {
      alive = false
    }
  }, [api, enabled, candidates, wideScene, tallScene, currentAudio, requestKey])
  const ready = requestKey === '' || state.key === requestKey
  return { list: requestKey !== '' && ready ? state.list : [], ready }
}

/** The right side: devices or settings for the kind, a name, and Add. */
function Pick({ c, scene, onDone }: { c: Choice; scene: string; onDone: () => void }) {
  const { api, allScenes, pictureScenes, audio, refresh, kinds, select, items, canvas, scenes } =
    useDesk()
  // A scene of each picture, to read the global channels both of them use.
  const wideScene = scenes.data?.scenes[0]?.name ?? (canvas === 'main' ? scene : undefined)
  const tallScene =
    scenes.data?.vertical?.scenes[0]?.name ?? (canvas === 'vertical' ? scene : undefined)
  const { run, busy } = useAction()
  const isScene = !!c.entry.scene
  // The form shows at once from what was read before; the devices are read again meanwhile.
  const form = useKindForm(api, isScene ? null : c.kind)
  const srcs = useResource(
    () =>
      api.sources().then((l) => {
        lastSources = { api, list: l }
        return l
      }),
    [api],
  )
  const [view, setView] = usePickView()
  const usedNow = useResource(
    () => usedChannels(api, wideScene, tallScene).catch(() => null),
    [api, wideScene, tallScene, audio.data],
  )
  const [stillRefresh, setStillRefresh] = useState(0)
  // Back to the app after plugging a camera in or opening a window: look again by itself.
  const reloadForm = form.reload
  useEffect(() => {
    const again = () => {
      if (!document.hidden) reloadForm()
    }
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [reloadForm])
  const overlays = useResource(
    (client) => (c.entry.overlays ? client.overlays() : Promise.resolve([])),
    [c.entry.overlays],
  )
  const [device, setDevice] = useState<number | null>(null)
  const [edits, setEdits] = useState<EngineSettings>({})
  const [name, setName] = useState<string | null>(null)
  const [visible, setVisible] = useState(true)
  const [actionError, setActionError] = useState<{ message: string; hint: string | null } | null>(
    null,
  )
  const sound = SOUND.has(c.entry.key)
  const [everywhere, setEverywhere] = useState(soundIsEverywhereByDefault(c.entry.key, canvas))
  // A capture card or camera: its own sound device, to add with it.
  const pairs = c.entry.key === VIDEO_DEVICE
  const micEntry = KIND_GROUPS.flatMap((g) => g.entries).find((e) => e.key === 'mic')
  const micKind = pairs && micEntry ? pickKind(micEntry, kinds.data) : null
  const micForm = useKindForm(api, micKind)
  // Until it is switched by hand, it follows the device: on for a capture card, off for a webcam.
  const [soundPick, setSoundPick] = useState<boolean | null>(null)

  // Devices a source on the stage already has open: their frames cost nothing, so their tiles
  // keep refreshing. Every other device is asked for once (asking opens it, and a camera's
  // light would blink).
  const deviceKey =
    form.data && c.entry.device ? (deviceOption(form.data[0], c.entry.device)?.key ?? null) : null
  const onStage = useOnStageDevices(api, c.entry.kinds, deviceKey, items.data)

  const sourcesNow = srcs.data ?? (lastSources?.api === api ? lastSources.list : null)
  const soundCandidates = useMemo(
    () =>
      sound
        ? (sourcesNow ?? []).filter(
            (s) =>
              c.entry.kinds.includes(s.kind) &&
              (s.capture === undefined ||
                typeof c.entry.settings?.type !== 'number' ||
                s.capture === c.entry.settings.type),
          )
        : [],
    [sound, sourcesNow, c.entry.kinds, c.entry.settings],
  )
  const { list: soundInventory, ready: soundInventoryReady } = useSoundInventory(
    api,
    sound && !isScene,
    soundCandidates,
    wideScene,
    tallScene,
    audio.data,
  )
  if (form.error) return <LoadError error={form.error} onRetry={form.reload} />
  if (srcs.error && !sourcesNow) return <LoadError error={srcs.error} onRetry={srcs.reload} />
  const formNow: [EngineOption[], EngineSettings] | null = isScene ? [[], {}] : form.data
  if (!formNow || !sourcesNow) return <Skeleton className="h-72" />
  const [kindOpts, defaults] = formNow
  const sources = sourcesNow
  // A copy picks what it shows from this collection: the sources, then the other scenes (not
  // the one it goes into: a scene can't hold a copy of itself).
  const opts =
    c.entry.key === 'clone'
      ? kindOpts.map((o) => {
          if (o.key !== 'clone') return o
          // Only what has a picture: a copy of a mic shows nothing.
          const names = cloneChoices(
            sources.filter((s) => !SOUND_ONLY.has(s.kind)).map((s) => s.name),
            allScenes.map((s) => s.name),
            scene,
          )
          return { ...o, choices: names, values: names }
        })
      : kindOpts
  // Names are one list across both pictures.
  const sceneNames = new Set(allScenes.map((s) => s.name))
  const taken = new Set([...sources.map((s) => s.name), ...sceneNames])
  const dev = deviceOption(opts, c.entry.device)
  // A kind that lists devices with none to list now (no camera plugged in): say so plainly
  // instead of falling back to its settings form (owner, 8 Nov: "it shows a settings bar").
  const noDevices =
    !!c.entry.device && !c.entry.overlays && (!dev || dev.choices.every((l) => !l.trim()))
  // A screen is named as people know it ("BenQ EW270Q"), not with its size and place
  // ("BenQ EW270Q: 2560x1440 @ 2560,0").
  const devName = dev && device !== null ? deviceTitle(dev.choices[device]) : null
  const shownName =
    name ??
    freeName(
      c.entry.key === 'clone' && devName ? `${devName} copy` : (devName ?? c.entry.label),
      taken,
    )
  const micDev = deviceOption(micForm.data?.[0] ?? [], micEntry?.device)
  const soundName = devName && micDev ? pairedSound(devName, micDev.choices) : null
  const withSound = soundPick ?? looksLikeCaptureCard(devName)
  // An image, video or slideshow with no file yet would add an empty source.
  const now = { ...defaults, ...(c.entry.settings ?? {}), ...edits }
  const needsFile =
    ['image', 'video', 'slides'].includes(c.entry.key) &&
    opts.some((o) => {
      if (!o.visible || !(o.kind === 'path' || (o.kind === 'editable_list' && o.path === 'files')))
        return false
      if (o.key === 'local_file' && now.is_local_file === false) return false
      const v = now[o.key]
      return Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim()
    })
  // Scenes and sources share one set of names (as in OBS): say which one has it, and offer
  // a free one, right under the field (a toast would sit behind this dialog).
  const clash = taken.has(shownName.trim())
    ? sceneNames.has(shownName.trim())
      ? 'scene'
      : 'source'
    : null
  const pickedDeviceVal = dev && device !== null ? dev.values[device] : undefined
  const matchedSound =
    sound && !isScene
      ? matchSoundDevice(soundInventory, dev ? dev.key : null, pickedDeviceVal, c.entry.key)
      : null
  const devMatchedNames =
    sound && !isScene && dev && soundInventoryReady
      ? matchedSoundDeviceNames(soundInventory, dev.key, dev.values, c.entry.key)
      : new Set<string>()
  type ReuseOption = {
    name: string
    where: string
    globalMatch: ExistingSoundInfo | null
  }
  const reuse: ReuseOption[] = isScene
    ? // A scene shown in a scene: one of the same picture's.
      pictureScenes
        .filter((s) => s.name !== scene)
        .map((s) => ({ name: s.name, where: `${s.items} sources`, globalMatch: null }))
    : sound && !soundInventoryReady
      ? []
      : (srcs.data ?? [])
          .filter((s) => c.entry.kinds.includes(s.kind) && !s.scenes.includes(scene))
          // A screen capture's mode must match: "Window" doesn't offer a whole screen.
          .filter(
            (s) =>
              s.capture === undefined ||
              typeof c.entry.settings?.type !== 'number' ||
              s.capture === c.entry.settings.type,
          )
          .filter(
            (s) => (!matchedSound || s.name !== matchedSound.name) && !devMatchedNames.has(s.name),
          )
          .flatMap((s): ReuseOption[] => {
            if (sound) {
              const info = soundInventory.find((x) => x.name === s.name) ?? null
              if (info && info.channel !== null) {
                const alreadyHere = canvas === 'vertical' ? info.globalVertical : info.globalMain
                if (alreadyHere) return []
                return [
                  {
                    name: s.name,
                    where: canvas === 'vertical' ? 'Everywhere on main' : 'Everywhere on vertical',
                    globalMatch: info,
                  },
                ]
              }
            }
            return [
              {
                name: s.name,
                where: s.scenes.length > 0 ? `In ${s.scenes.join(', ')}` : 'In your Studio',
                globalMatch: null,
              },
            ]
          })
  // Sound devices heard everywhere go on a free global channel (desktop 1-2, mics 3-6).
  // The spots both pictures use are counted, not only this picture's list.
  const used =
    usedNow.data ??
    new Set(audio.data?.map((a) => a.channel).filter((ch): ch is number => ch !== null))
  const channel = freeChannel(c.entry.key === 'mic', used)
  const global = sound && everywhere && channel !== null
  const tallSide = canvas === 'vertical'

  /** One of Ferrocast's overlays, as a web page at its own size, fitted to the screen. */
  const addOverlay = async (o: { name: string; url: string; width: number; height: number }) => {
    setActionError(null)
    const source = {
      kind: c.kind,
      name: freeName(o.name, taken),
      settings: { url: o.url, width: o.width, height: o.height, reroute_audio: true },
    }
    const overlay = await run(
      'overlay',
      async () => {
        try {
          const made = await api.addSource(scene, source, true)
          // Alert sounds: heard by you as well as the stream (OBS's browser source plays them
          // on the computer too). Without this they only reached viewers.
          await api.setAudio(source.name, { monitor: 'me_and_stream' }).catch(() => undefined)
          return made
        } catch (err) {
          setActionError(describeError(err))
          throw err
        }
      },
      { quiet: true, success: `Added ${source.name}.` },
    )
    finish(overlay, overlay?.item.id)
  }
  const finish = (ok: unknown, picked?: number) => {
    if (!ok) return
    if (picked !== undefined) select(picked)
    refresh()
    onDone()
  }
  const shareExisting = async (match: Pick<ExistingSoundInfo, 'name' | 'scenes' | 'channel'>) => {
    setActionError(null)
    const plan = soundShareAction(match, canvas, scene)
    const ok = await run(
      'share',
      async () => {
        try {
          if (plan.kind === 'audio') {
            await api.setAudio(match.name, { [plan.flag]: true })
            return true
          }
          if (plan.needed) {
            return await api.addExisting(scene, match.name)
          }
          return true
        } catch (err) {
          setActionError(describeError(err))
          throw err
        }
      },
      {
        quiet: true,
        once: true,
        success:
          plan.kind === 'audio'
            ? `${match.name} plays in every ${tallSide ? 'vertical ' : ''}scene.`
            : `Using ${match.name}.`,
      },
    )
    if (ok && typeof ok === 'object' && 'item' in ok) {
      finish(ok, ok.item.id)
    } else {
      finish(ok)
    }
  }
  const addExisting = async (n: string) => {
    setActionError(null)
    const r = await run(
      'reuse',
      async () => {
        try {
          return await api.addExisting(scene, n)
        } catch (err) {
          setActionError(describeError(err))
          throw err
        }
      },
      { quiet: true, success: `Added ${n}.` },
    )
    finish(r, r?.item.id)
  }
  const add = async () => {
    setActionError(null)
    const settings: EngineSettings = {
      ...(c.entry.settings ?? {}),
      ...edits,
      ...(dev && device !== null ? { [dev.key]: dev.values[device] } : {}),
    }
    const source = { kind: c.kind, name: shownName.trim(), settings }
    if (global && channel !== null) {
      return finish(
        await run(
          'add',
          async () => {
            try {
              // Read again just now: a spot taken since the dialog opened is never overwritten.
              // A read that fails stops it: a spot is never chosen from half the picture.
              const now = await usedChannels(api, wideScene, tallScene)
              const spot = freeChannel(c.entry.key === 'mic', now)
              if (spot === null) throw new Error('All six device spots are used.')
              // Everywhere on this picture only: the other one does not play it.
              await api.setChannel(spot, source, { main: !tallSide, vertical: tallSide })
              return true
            } catch (err) {
              setActionError(describeError(err))
              throw err
            }
          },
          {
            quiet: true,
            success: `${source.name} plays in every ${tallSide ? 'vertical ' : ''}scene.`,
          },
        ),
      )
    }
    const wantsSound = Boolean(withSound && soundName && micKind && micDev)
    const made = await run(
      'add',
      async () => {
        try {
          return await api.addSource(scene, source, !!c.entry.fit)
        } catch (err) {
          setActionError(describeError(err))
          throw err
        }
      },
      {
        quiet: true,
        ...(wantsSound
          ? {}
          : { success: (m) => (m.reused ? reusedNote(m.item.name) : `Added ${source.name}.`) }),
      },
    )
    if (made && !visible) await api.editItem(scene, made.item.id, 'hide').catch(() => undefined)
    // The new source is the one selected: its properties are what is edited next (S18 B3).
    // Its own sound, in this scene, heard by you and the stream (a console through a capture
    // card is heard like in OBS). A card already used elsewhere brings the sound source it has
    // there (the same one, not the device opened again); else its sound is added new.
    if (made && wantsSound && soundName && micKind && micDev) {
      const at = micDev.choices.indexOf(soundName)
      const micVal = at >= 0 ? micDev.values[at] : undefined
      const soundRes = await run(
        'add-sound',
        () =>
          addPairedSound({
            api,
            scene,
            soundName,
            micKind,
            micKey: micDev.key,
            micVal,
            sourcesFallback: sourcesNow,
            audioNow: audio.data ?? [],
            taken,
            cameraSourceName: source.name,
            made,
          }),
        { quiet: true },
      )
      finish(made, made.item.id)
      if (soundRes?.ok) {
        toast({
          tone: 'ok',
          message: made.reused ? reusedNote(made.item.name) : `Added ${source.name}.`,
        })
      } else {
        const d = describeError(soundRes?.err)
        const detail = d.hint ? `${d.message} ${d.hint}` : d.message
        if (soundRes?.stage === 'monitor' && soundRes.soundSource) {
          toast({
            tone: 'error',
            message: `Added ${made.item.name} and ${soundRes.soundSource}, but couldn’t turn on monitoring.`,
            hint: `${detail} Turn on monitoring in the mixer if you want to hear it.`,
          })
        } else {
          toast({
            tone: 'error',
            message: `Added ${made.item.name}, but its sound couldn’t be added.`,
            hint: `${detail} Add ${soundName} from Sound → Microphone.`,
          })
        }
      }
      return
    }
    finish(made, made?.item.id)
  }

  const Icon = c.entry.icon
  const waitingForSounds =
    sound && !isScene && !srcs.error && (srcs.loading || !soundInventoryReady)
  const addDisabled =
    !shownName.trim() ||
    !!clash ||
    noDevices ||
    (!!dev && device === null) ||
    needsFile ||
    waitingForSounds ||
    busy !== null
  const nameBlock = !isScene && !c.entry.overlays && (
    <>
      <div className="flex flex-col gap-3">
        <Field label="Name" className="min-w-0">
          {(p) => (
            <Input
              {...p}
              className="h-8! rounded-[6px]! text-[13px]!"
              value={shownName}
              maxLength={100}
              required
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              aria-invalid={clash ? true : undefined}
              aria-describedby={clash ? 'add-name-clash' : undefined}
            />
          )}
        </Field>
      </div>
      {clash && (
        <p
          id="add-name-clash"
          role="alert"
          className="-mt-2 m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold text-danger"
        >
          There&apos;s already a {clash} called &ldquo;{shownName.trim()}&rdquo;. Scenes and sources
          need different names.
          <button
            type="button"
            className="font-bold text-accent-text underline underline-offset-2"
            onClick={() => setName(freeName(shownName.trim(), taken))}
          >
            Use &ldquo;{freeName(shownName.trim(), taken)}&rdquo;
          </button>
        </p>
      )}
    </>
  )
  const settingsDetails = !isScene && !c.entry.overlays && !dev && !noDevices && (
    <details className="group rounded-control border border-line" open={!c.entry.device}>
      <summary className="cursor-pointer list-none px-3 py-2.5 text-[13px] font-semibold text-accent-text">
        Settings
      </summary>
      <div className="border-t border-line p-3">
        <OptionsForm
          opts={opts}
          values={{ ...defaults, ...(c.entry.settings ?? {}), ...edits }}
          onChange={(k, v) => setEdits((p) => ({ ...p, [k]: v }))}
        />
      </div>
    </details>
  )
  const soundSwitch = sound && (
    <div>
      <Switch
        label="Every scene"
        checked={global}
        disabled={channel === null || busy !== null}
        description={
          channel === null
            ? 'All six device spots are used.'
            : `On: heard in every ${canvas === 'vertical' ? 'vertical' : 'main'} scene, not on the other picture.`
        }
        onChange={setEverywhere}
      />
    </div>
  )
  const errorBanner = actionError && (
    <div
      role="alert"
      data-testid="add-source-error"
      className="flex flex-col gap-0.5 rounded-control border border-danger/30 bg-danger-soft px-3 py-2.5 text-[13px]"
    >
      <p className="m-0 font-semibold text-danger">{actionError.message}</p>
      {actionError.hint && <p className="m-0 text-text-2">{actionError.hint}</p>}
    </div>
  )
  return (
    <form
      className="flex min-h-full min-w-0 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void add()
      }}
    >
      {/* The name first unless a duplicate sound device already is a source: then "Use <name>"
          comes before adding a separate copy. */}
      {!matchedSound && nameBlock}
      {!matchedSound && errorBanner}
      {!!srcs.error && !srcs.data && <LoadError error={srcs.error} onRetry={srcs.reload} />}
      {NEEDS_SCREEN.has(c.entry.key) && <ScreenAccess />}
      {noDevices && (
        <NoDevices
          c={c}
          checking={form.checking}
          onLook={() => {
            form.reload()
            srcs.reload()
          }}
        />
      )}
      {dev && !noDevices && (
        <div role="group" aria-labelledby="add-pick-one" className="flex flex-col gap-2.5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h4 id="add-pick-one" className="m-0 text-[13px] font-bold text-text-2">
              Pick one
            </h4>
            <span className="flex-1" />
            {form.checking && (
              <span
                role="status"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-text-3"
              >
                <ArrowClockwise
                  size={13}
                  weight="bold"
                  aria-hidden
                  className="animate-spin motion-reduce:animate-none"
                />
                Looking for new ones
              </span>
            )}
            <IconButton
              size="sm"
              label="Look again"
              disabled={form.checking}
              onClick={() => {
                invalidateKindStills(c.kind)
                setStillRefresh((n) => n + 1)
                form.reload()
              }}
            >
              <ArrowClockwise size={16} weight="bold" />
            </IconButton>
            <div
              role="group"
              aria-label="Show devices as"
              className="inline-flex gap-1 rounded-control border border-line bg-inset p-0.5"
            >
              {(
                [
                  ['grid', 'Tiles', SquaresFour],
                  ['list', 'List', ListBullets],
                ] as const
              ).map(([v, label, Glyph]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  aria-label={label}
                  title={label}
                  onClick={() => setView(v)}
                  className={cx(
                    'grid size-8 place-items-center rounded-[8px] transition-colors duration-150 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    view === v
                      ? 'fc-picked shadow-[var(--fc-shadow-1)]'
                      : 'text-text-2 hover:bg-surface-3 hover:text-text',
                  )}
                >
                  <Glyph size={16} weight="bold" aria-hidden />
                </button>
              ))}
            </div>
          </div>
          <div
            className={cx(
              view === 'grid'
                ? 'grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3'
                : 'flex flex-col gap-1.5',
            )}
          >
            {dev.choices.map((label, i) => {
              if (!label.trim()) return null
              const on = device === i
              const capable = isStillCapable(c.kind, dev.key, label)
              return (
                <DeviceTile
                  key={`${i}-${String(dev.values[i])}-${label}`}
                  label={label}
                  on={on}
                  view={view}
                  tone={c.tone}
                  icon={Icon}
                  capable={capable}
                  kind={c.kind}
                  optionKey={dev.key}
                  value={dev.values[i]}
                  refreshKey={stillRefresh}
                  repeat={onStage.has(String(dev.values[i]))}
                  onSelect={() => {
                    setDevice(i)
                    setActionError(null)
                  }}
                />
              )
            })}
          </div>
        </div>
      )}
      {matchedSound && (
        <div className="flex flex-col gap-3">
          {errorBanner}
          <div
            data-testid="sound-reuse-option"
            className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-accent/40 bg-surface-2 p-3.5"
          >
            <div className="min-w-0 flex-1">
              <p className="m-0 text-[13px] font-semibold text-text-2">
                Already a source in your Studio (
                <span className="text-text">{matchedSound.name}</span>)
              </p>
              <p className="m-0 text-[12.5px] text-text-3">same filters</p>
            </div>
            <Button
              type="button"
              variant="primary"
              busy={busy === 'share'}
              disabled={busy !== null}
              className="max-w-full min-w-0"
              onClick={() => void shareExisting(matchedSound)}
            >
              <span className="min-w-0 truncate">Use {matchedSound.name}</span>
            </Button>
            {busy === 'share' && (
              <span role="status" className="sr-only">
                Sharing {matchedSound.name}
              </span>
            )}
          </div>
          <div
            data-testid="sound-copy-option"
            className="flex flex-col gap-3 rounded-control border border-line bg-surface-1 p-3.5"
          >
            <h4 className="m-0 text-[13.5px] font-bold text-text">Add a separate copy</h4>
            {nameBlock}
            {settingsDetails}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {soundSwitch}
              <Button
                type="submit"
                variant="secondary"
                busy={busy === 'add'}
                disabled={addDisabled}
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}
      {c.entry.overlays && (
        <div className="flex flex-col gap-2.5">
          <h4 className="m-0 font-display text-[16px] font-extrabold text-text">Pick an overlay</h4>
          {overlays.error && !overlays.data ? (
            <LoadError error={overlays.error} onRetry={overlays.reload} />
          ) : !overlays.data ? (
            <Skeleton className="h-24" />
          ) : overlays.data.length === 0 ? (
            <p className="m-0 text-[13px] text-text-2">
              No overlays yet. Make one in Overlays, then add it here.
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
              {overlays.data.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void addOverlay(o)}
                  className="flex items-center gap-3 rounded-[6px] border border-line bg-surface-2 px-2.5 py-2 text-left hover:border-line-strong active:scale-[0.98]"
                >
                  <KindTile icon={Icon} tone={c.tone} size={34} />
                  <span className="min-w-0">
                    <b className="block truncate text-[13px] text-text" title={o.name}>
                      {o.name}
                    </b>
                    <span className="block font-mono text-[13px] text-text-3 tabular-nums">
                      {o.width}×{o.height}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {reuse.length > 0 && (
        <div role="group" aria-labelledby="add-reuse-heading" className="flex flex-col gap-2.5">
          <h4
            id="add-reuse-heading"
            className="m-0 font-display text-[16px] font-extrabold text-text"
          >
            {isScene ? 'Show a scene inside this one' : 'Or use one you already have'}
          </h4>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
            {reuse.map((r) => {
              return (
                <button
                  key={r.name}
                  type="button"
                  aria-label={
                    isScene ? `Show ${r.name} (${r.where})` : `Use ${r.name} (${r.where})`
                  }
                  disabled={busy !== null}
                  onClick={() =>
                    void (r.globalMatch ? shareExisting(r.globalMatch) : addExisting(r.name))
                  }
                  className="flex items-center gap-3 rounded-control border border-line bg-surface-2 px-2.5 py-2 text-left hover:border-line-strong focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none active:scale-[0.98]"
                >
                  {isScene ? (
                    <KindTile kind="scene" size={34} />
                  ) : (
                    <KindTile icon={Icon} tone={c.tone} size={34} />
                  )}
                  <span className="min-w-0">
                    <b className="block truncate text-[13px] text-text" title={r.name}>
                      {r.name}
                    </b>
                    <span className="block truncate text-[13px] text-text-3" title={r.where}>
                      {r.where}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {!matchedSound && settingsDetails}
      {!matchedSound && !isScene && !c.entry.overlays && (
        <div className="sticky bottom-0 z-10 -mx-1 mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-surface-1 px-1 pt-3 pb-2">
          {sound ? (
            soundSwitch
          ) : (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Switch label="Show it now" checked={visible} onChange={setVisible} />
              {soundName && (
                <Switch
                  label={`With its sound (${soundName})`}
                  description="Adds its sound to this scene and lets you hear it."
                  checked={withSound}
                  onChange={setSoundPick}
                />
              )}
            </div>
          )}
          <span className="flex-1" />
          {needsFile && <span className="text-[12.5px] text-text-3">Pick a file first.</span>}
          <Button type="submit" variant="primary" busy={busy === 'add'} disabled={addDisabled}>
            Add
          </Button>
        </div>
      )}
    </form>
  )
}
