// A source's panel, beside the preview (it stays visible where the panel doesn't cover it):
// rename it; for a sound, its level, "hear it" and the scenes it plays in; its filters in
// plain words; and every setting OBS has for it, applied as you change them.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  Check,
  CursorClick,
  DotsSixVertical,
  DotsThree,
  Eye,
  EyeSlash,
  Funnel,
  MagicWand,
  Monitor,
  Plus,
  SpeakerHigh,
  SquaresFour,
  Trash,
  Waveform,
  X,
} from '@phosphor-icons/react'
import {
  describeError,
  isEverywhere,
  type EngineAudio,
  type EngineFilter,
  type EngineFollow,
  type EngineLevel,
  type EngineAudioChange,
  type EngineSourceUse,
  type EngineSettings,
} from '@ferrocast/api'
import {
  Button,
  IconButton,
  InfoTip,
  Input,
  Segmented,
  Skeleton,
  Switch,
  cx,
  notifyToastAvoid,
  toast,
  usePreviewHole,
} from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { done, useAction, useResource, type Resource } from '../../../lib/hooks'
import { VstForm } from './vst-form'
import {
  FILTERS,
  FILTER_OF,
  KindTile,
  NO_FORM,
  SOUND_ONLY,
  friendlyKind,
  filterTone,
  otherPictureKeeps,
  sendAudio,
  useDesk,
  useDeskStats,
  type DrawerTab,
} from './common'
import {
  DUCK_FILTER,
  MIC_KINDS,
  VOICE_FILTER,
  VOICE_STYLES,
  duckFilter,
  duckMic,
  voiceStyleOf,
  type VoiceStyle,
} from './cleanmic'
import { CleanMicControl } from './cleanmic-ui'
import { Meter, useLevels } from './mixer'
import { useLevelFeed } from './meter-feed'
import { RowLook } from './options'
import { Band, Pad, PositionTab, Prop, SoundRows } from './drawer-kit'
import { KindSettings, SourcePreview } from './kind-settings'
import { useFilterApi, useItemOf } from './item-filters'
import { AreaPicker, CaptureForm, FilterForm, hasMore } from './filter-forms'
import { readDefaults } from './kind-cache'
import { ShownIn, canChooseWhere, editForShow, itemFor, showOf } from './shown-in'

/** Sends edits once they've stopped changing for a moment (`live`: at once, one request at a
 *  time, the newest next, so a filter's picture follows the slider as a photo app's does;
 *  owner, 15 Nov). `fresh` is the settings as last read: an edit that went through is shown
 *  until they're read again, so the old value never flashes back between the two (owner,
 *  11 Nov: Screen → Window went back, then forward). */
function useApplied(
  apply: (edits: EngineSettings) => Promise<unknown>,
  after: () => void,
  fresh: unknown,
  live = false,
) {
  const { collectionKeyRef } = useDesk()
  const safeKeyRef =
    collectionKeyRef && typeof collectionKeyRef.current === 'number' ? collectionKeyRef : undefined
  const mountedCollection = useRef(safeKeyRef?.current ?? 0)
  const colRef = useRef(safeKeyRef)
  colRef.current = safeKeyRef
  const [edits, setEdits] = useState<EngineSettings>({})
  // Sent and taken, until the settings are read again.
  const [taken, setTaken] = useState<EngineSettings>({})
  useEffect(() => setTaken({}), [fresh])
  const applyRef = useRef(apply)
  applyRef.current = apply
  const afterRef = useRef(after)
  afterRef.current = after
  // One request at a time: edits made meanwhile go when it's back.
  const [busy, setBusy] = useState(false)
  // Live: the settings are read again once the slider has rested, not after every step.
  const settle = useRef<number | undefined>(undefined)
  // What's waiting to be sent: sent at once if the drawer closes first (a click outside it
  // right after a change), so a change is never lost (CodeRabbit).
  const waiting = useRef<EngineSettings>({})
  waiting.current = edits
  // Closed: an answer coming back later doesn't read the settings again.
  const open = useRef(true)
  useEffect(() => {
    // Set here too: React's StrictMode (dev builds) runs this cleanup once at mount, which
    // left it false for the drawer's whole life (review, 17 Nov).
    open.current = true
    const startCollection = mountedCollection.current
    return () => {
      open.current = false
      window.clearTimeout(settle.current)
      // Collection switched cleanly: don't flush old source edits into the next collection.
      if ((colRef.current?.current ?? 0) !== startCollection) return
      const left = waiting.current
      if (Object.keys(left).length === 0) return
      void applyRef.current(left).catch((err: unknown) => {
        const d = describeError(err)
        toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
      })
    }
  }, [])
  useEffect(() => {
    if (Object.keys(edits).length === 0 || busy) return
    const t = setTimeout(
      () => {
        const sent = edits
        setBusy(true)
        void applyRef
          .current(sent)
          .then(() => setTaken((t) => ({ ...t, ...sent })))
          .catch((err: unknown) => {
            // Not applied: say why, and show the engine's own values again.
            const d = describeError(err)
            toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
          })
          .finally(() => {
            if (waiting.current === sent) waiting.current = {}
            setEdits((e) => (e === sent ? {} : e))
            setBusy(false)
            if (!open.current) return
            if (live) {
              window.clearTimeout(settle.current)
              settle.current = window.setTimeout(() => afterRef.current(), 400)
            } else {
              afterRef.current()
            }
          })
      },
      // Text (a name, a file) still waits for the typing to stop: each key isn't sent.
      live && Object.values(edits).every((v) => typeof v !== 'string') ? 0 : 350,
    )
    return () => clearTimeout(t)
  }, [edits, busy, live])
  return [
    { ...taken, ...edits },
    (k: string, v: unknown) => setEdits((p) => ({ ...p, [k]: v })),
  ] as const
}

export function SourcePanel() {
  const { editing, edit, editTab } = useDesk()
  if (!editing) return null
  return (
    <Panel
      key={`${editing}\n${editTab ?? ''}`}
      name={editing}
      first={editTab}
      onClose={() => edit(null)}
    />
  )
}

type Tab = DrawerTab

/** Where a source is when it is not in the scene being edited. */
interface Elsewhere {
  /** Its entry in the collection's sources (null: gone). */
  use: EngineSourceUse | null
  /** Its sound, as the first scene that has it lists it. */
  audio: EngineAudio | null
}

function Panel({
  name,
  first,
  onClose,
}: {
  name: string
  /** The tab to open on (null: Sound for a sound, else Settings). */
  first: Tab | null
  onClose: () => void
}) {
  const {
    api,
    audio,
    items,
    scene,
    refresh,
    edit,
    kinds,
    canvas,
    undone,
    selected,
    allScenes,
    scenes,
  } = useDesk()
  const { run, busy } = useAction()
  const [rename, setRename] = useState(name)
  // Removing asks once more: the button turns into "Sure? Remove".
  const [sure, setSure] = useState(false)
  // Taking an Everywhere sound off a picture: whether the other picture keeps it.
  const [keeps, setKeeps] = useState(false)
  const here = audio.data?.find((x) => x.name === name) ?? null
  // A scene's own filters open the same drawer: a scene is not in the sources' list.
  const isScene = (allScenes ?? []).some((s) => s.name === name)
  // The one picked in the list when the same source is in the scene twice.
  const item = itemFor(items.data ?? [], name, selected)
  const parent = items.data?.find((i) => i.children.some((c) => c.id === item?.id)) ?? null
  // A source that is not in this scene (its "Plays in" was moved to other scenes) is still the
  // same source: found by name in the whole collection, with its sound read from a scene that has
  // it. It closes the drawer only when it is gone.
  const elsewhere = useResource(
    async (): Promise<Elsewhere> => {
      const use = (await api.sources()).find((u) => u.name === name) ?? null
      const first = use?.scenes[0]
      let row = first
        ? ((await api.audio(first, canvas)).find((x) => x.name === name) ?? null)
        : null
      // A global sound that plays on the other picture only (taken off this one just now) is not
      // in the sources' list or in this picture's lists: it is the same sound, found there.
      if (!row) {
        const asks = [
          ...(scenes.data?.scenes ?? []).map((s) => [s.name, 'main'] as const),
          ...(scenes.data?.vertical?.scenes ?? []).map((s) => [s.name, 'vertical'] as const),
        ]
        const rows = await Promise.all(
          asks.map(async ([sc, side]) =>
            (await api.audio(sc, side).catch(() => [] as EngineAudio[])).find(
              (x) => x.name === name,
            ),
          ),
        )
        row = rows.find((r) => r !== undefined) ?? null
      }
      return { use, audio: row }
    },
    // Read again when this scene's own lists change (a move out of it is one).
    [api, name, canvas, undone, audio.data, items.data],
    { enabled: !here && !item && !isScene && !!audio.data && !!items.data },
  )
  const away = !here && !item && !isScene ? (elsewhere.data ?? null) : null
  const a = here ?? away?.audio ?? null
  const kind = a?.kind ?? item?.kind ?? away?.use?.kind ?? ''
  // On the vertical picture, the meter reads what the vertical canvas's mix hears.
  const mix = canvas === 'vertical' ? 'vertical' : 'main'
  const levels = useLevels(api, a ? [name] : [], mix)
  const feed = useLevelFeed(api, a ? [name] : [], mix)
  const [tab, setTab] = useState<Tab | null>(first)
  // Read again after ⌘Z, which may bring a filter back.
  const fapi = useFilterApi(name)
  const filters = useResource(() => fapi.filters(name), [fapi, name, undone])
  const panel = useRef<HTMLElement>(null)
  usePreviewHole(panel, { active: true, deps: [name] })
  // Gone from the collection (removed from its last scene, or deleted): nothing to show.
  const gone = !here && !item && !!away && away.use === null && away.audio === null
  useEffect(() => {
    if (gone) onClose()
  }, [gone, onClose])
  // Only its X, Done and Escape close it: a click on the stage, a dock or the lists leaves it
  // open (owner, 29 Nov; it used to close on any click outside, 28 Oct). A pick in the Sources
  // list opens that source in it. What's in it is applied as it's changed, and what is still
  // waiting is sent when it closes.
  // Toasts move left of the drawer while it's open, so an "Undo" never covers Done.
  useEffect(() => {
    const el = panel.current
    const root = document.documentElement
    if (!el) return
    let last = ''
    let raf = 0
    const put = () => {
      const next = `${el.offsetWidth}px`
      if (next === last) return
      last = next
      root.style.setProperty('--fc-drawer', next)
      notifyToastAvoid()
    }
    put()
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        put()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        put()
      })
    }
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    o?.observe(el)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      o?.disconnect()
      root.style.removeProperty('--fc-drawer')
      notifyToastAvoid()
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An Escape something inside took first (closing the colour picker) isn't for the panel.
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const commitName = async () => {
    const to = rename.trim()
    if (!to || to === name) return setRename(name)
    const ok = await run('rename', () => done(api.rename(name, to)))
    if (ok) {
      refresh()
      // Opened again under its new name, on the same tab (CodeRabbit).
      edit(to, shown)
    } else setRename(name)
  }
  const setAudio = (patch: EngineAudioChange) => {
    audio.set((list) => (list ?? []).map((x) => (x.name === name ? { ...x, ...patch } : x)))
    void run('audio', () => sendAudio(api, name, patch, mix))
  }

  // Four tabs (owner's pick, design A, 10 Nov): Filters, Settings, then Position for a picture
  // in this scene and Sound for anything with sound. A sound opens on Sound, anything else on
  // Settings; "Filters" from a menu opens Filters.
  const picture = !SOUND_ONLY.has(kind)
  const tabs: { id: Tab; label: string; count?: number }[] = [
    {
      id: 'filters',
      label: 'Filters',
      ...(filters.data?.length ? { count: filters.data.length } : {}),
    },
    { id: 'settings', label: 'Settings' },
    ...(item && picture ? [{ id: 'position' as const, label: 'Position' }] : []),
    ...(a ? [{ id: 'sound' as const, label: 'Sound' }] : []),
  ]
  const wanted: Tab = tab ?? (a && !picture ? 'sound' : 'settings')
  const shown: Tab = tabs.some((t) => t.id === wanted) ? wanted : 'settings'
  // Where the header says it plays: Everywhere on one picture or both, else this scene.
  const everywhereOn =
    a && a.channel ? { main: isEverywhere(a, 'main'), tall: isEverywhere(a, 'vertical') } : null
  const where = everywhereOn
    ? everywhereOn.main && everywhereOn.tall
      ? 'Every scene'
      : everywhereOn.main
        ? 'Every main scene'
        : everywhereOn.tall
          ? 'Every vertical scene'
          : item
            ? scene
            : null
    : item
      ? scene
      : null
  const kindName = friendlyKind(kind) ?? kinds.data?.inputs.find((k) => k.id === kind)?.name
  const panelId = `source-tab-${shown}`

  return (
    <aside
      ref={panel}
      data-over-preview
      aria-label={`${name} settings`}
      className="fixed top-0 right-0 bottom-[var(--fc-statusbar,0px)] z-40 flex w-full max-w-[420px] flex-col border-t border-l border-line-strong bg-surface-1 shadow-pop"
    >
      <header className="flex items-center gap-2.5 py-2.5 pr-2 pl-3">
        <KindTile kind={kind} size={28} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Input
            aria-label="Name"
            title={rename}
            className="-ml-1.5 h-7! min-w-0 rounded-[5px]! border-transparent! bg-transparent! px-1.5! font-display text-[14.5px]! font-bold text-ellipsis hover:border-line-strong!"
            maxLength={100}
            value={rename}
            onChange={(e) => setRename(e.target.value)}
            onBlur={() => void commitName()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
          <span
            className="truncate text-[11.5px] text-text-3"
            title={[kindName, where].filter(Boolean).join(' · ') || '\u00a0'}
          >
            {[kindName, where].filter(Boolean).join(' · ') || '\u00a0'}
          </span>
        </div>
        {item && (
          <IconButton
            size="xs"
            variant="ghost"
            label={item.visible ? `Hide ${name}` : `Show ${name}`}
            disabled={busy !== null}
            className={cx(!item.visible && 'text-text-3')}
            onClick={() =>
              void run('eye', () =>
                done(api.editItem(scene, item.id, item.visible ? 'hide' : 'show')),
              ).then((ok) => ok && refresh())
            }
          >
            {item.visible ? <Eye size={15} /> : <EyeSlash size={15} />}
          </IconButton>
        )}
        <IconButton size="xs" label="Close" onClick={onClose}>
          <X size={15} />
        </IconButton>
      </header>
      {away?.use && away.use.scenes.length > 0 && !away.use.scenes.includes(scene) && (
        <p
          data-not-in-scene=""
          title={`Not in this scene · plays in ${away.use.scenes.join(', ')}`}
          className="m-0 truncate border-t border-line px-3 pb-2 text-[12px] font-medium text-text-2"
        >
          Not in this scene · plays in {away.use.scenes.join(', ')}
        </p>
      )}
      <div
        role="tablist"
        aria-label={`${name} settings`}
        className="flex h-[34px] flex-none gap-0.5 border-y border-line-strong bg-dock-head px-1.5"
        onKeyDown={(e) => {
          // Left and right move between the tabs, as tabs do.
          const at = tabs.findIndex((t) => t.id === shown)
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!step) return
          e.preventDefault()
          const next = tabs[(at + step + tabs.length) % tabs.length]
          if (!next) return
          setTab(next.id)
          e.currentTarget.querySelector<HTMLElement>(`#tab-${next.id}`)?.focus()
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={shown === t.id}
            aria-controls={panelId}
            tabIndex={shown === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={cx(
              '-mb-px flex items-center gap-1.5 border-b-2 px-2.5 text-[12.5px] font-semibold outline-none focus-visible:shadow-[var(--fc-focus)]',
              shown === t.id
                ? 'border-arc text-text'
                : 'border-transparent text-text-3 hover:text-text',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={cx(
                  'rounded-full px-1.5 font-mono text-[10.5px] tabular-nums',
                  shown === t.id ? 'bg-accent-soft text-accent-text' : 'bg-surface-3 text-text-2',
                )}
              >
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`tab-${shown}`}
        // No room kept for a scrollbar: it was an empty strip down the right when nothing
        // scrolled (owner, 17 Nov).
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
      >
        {shown === 'sound' && a && (
          <RowLook.Provider value="lined">
            <section aria-label="Sound" className="flex flex-col">
              <Band icon={SpeakerHigh} tone="var(--fc-ok)" title="Sound" />
              <Pad>
                <Meter
                  tall
                  scale
                  feed={feed}
                  feedName={name}
                  muted={a.muted}
                  volumeDb={a.volume_db}
                  label={`${name} volume`}
                  onVolume={(d) => setAudio({ volume_db: Math.round(d * 10) / 10 })}
                />
              </Pad>
              <SoundRows a={a} onAudio={setAudio} />
              {!MIC_KINDS.has(kind) && <Duck name={name} list={filters} />}
            </section>
            <section aria-label="Plays in" className="flex flex-col">
              <Band icon={SquaresFour} tone="var(--fc-accent-text)" title="Plays in" />
              <Pad>{a.channel ? <GlobalPlays sound={a} /> : <PlaysIn name={name} />}</Pad>
            </section>
            {MIC_KINDS.has(kind) && (
              <section aria-label="Clean up" className="flex flex-col">
                <Band icon={Waveform} tone="var(--fc-ok)" title="Clean up" />
                <Pad>
                  <CleanMic
                    name={name}
                    level={levels[name]}
                    list={filters}
                    footer={<VoiceStyleRow name={name} list={filters} />}
                  />
                </Pad>
              </section>
            )}
          </RowLook.Provider>
        )}
        {shown === 'filters' && (
          <Filters
            name={name}
            picture={picture}
            sound={!!a}
            list={filters}
            reveal={first === 'filters'}
          />
        )}
        {shown === 'position' && item && <PositionTab scene={scene} item={item} />}
        {shown === 'settings' && (
          <RowLook.Provider value="lined">
            {/* Smart vertical (plan item 8): a picture in a vertical scene can follow a face. */}
            {canvas === 'vertical' && picture && item && (
              <Pad>
                <FollowFace scene={scene} item={item.id} />
              </Pad>
            )}
            {/* Where it is shown: the stream, the recording or both (a source in this scene). */}
            {item && canChooseWhere(kind, canvas) && (
              <Pad>
                <ShownIn
                  item={item}
                  parent={parent ? { name: parent.name, show: showOf(parent) } : null}
                  busy={busy === 'shown'}
                  onChoose={(to) =>
                    void run('shown', () =>
                      done(api.editItem(scene, item.id, editForShow(to))),
                    ).then((ok) => ok && refresh())
                  }
                />
              </Pad>
            )}
            {/* A group has no settings of its own to read: only where it is shown, above. */}
            {kind !== 'group' && <Settings name={name} kind={kind} />}
            {kind === 'ferrocast_web' && (
              <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2.5">
                <Button
                  size="xs"
                  variant="outline"
                  busy={busy === 'reload'}
                  onClick={() => void run('reload', () => done(api.web(name, 'reload')))}
                >
                  <ArrowClockwise size={14} weight="bold" /> Reload
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  busy={busy === 'interact'}
                  onClick={() => void run('interact', () => done(api.web(name, 'interact')))}
                >
                  <CursorClick size={14} weight="bold" /> Click on it
                </Button>
              </div>
            )}
          </RowLook.Provider>
        )}
      </div>
      <footer className="flex h-[46px] flex-none items-center gap-2 border-t border-line pr-2 pl-1.5">
        {item ? (
          <Button
            size="xs"
            variant="ghost"
            className="min-w-0! shrink! text-danger hover:bg-danger-soft"
            busy={busy === 'remove'}
            onBlur={() => setSure(false)}
            onClick={() =>
              !sure
                ? setSure(true)
                : void run('remove', () => done(api.editItem(scene, item.id, 'remove'))).then(
                    (ok) => {
                      if (!ok) return
                      refresh()
                      onClose()
                    },
                  )
            }
          >
            <Trash size={15} className="shrink-0" />
            <span className="min-w-0 truncate" title={`Remove from ${scene}`}>
              {sure ? `Sure? Remove from ${scene}` : `Remove from ${scene}`}
            </span>
          </Button>
        ) : a?.channel && isEverywhere(a, mix) ? (
          <Button
            size="xs"
            variant="ghost"
            className="min-w-0! shrink! text-danger hover:bg-danger-soft"
            busy={busy === 'remove' || busy === 'remove-lookup'}
            onBlur={() => setSure(false)}
            onClick={async () => {
              // An app from before 3.8.3 knows one switch for both pictures: it comes off both.
              const perPicture = a.global_main !== undefined
              // Off the one picture; with no vertical picture there is no other, it goes from both.
              const hasTall = (scenes.data?.vertical?.scenes.length ?? 0) > 0
              const scoped = perPicture && (mix === 'vertical' || hasTall)
              if (!sure) {
                // What the other picture does with it decides what the second click says.
                const kept = scoped
                  ? await run('remove-lookup', () =>
                      otherPictureKeeps(
                        api,
                        a,
                        mix,
                        (mix === 'main' ? scenes.data?.vertical?.scenes : scenes.data?.scenes)?.map(
                          (s) => s.name,
                        ) ?? [],
                      ),
                    )
                  : false
                setKeeps(kept ?? false)
                setSure(true)
                return
              }
              const ok = await run('remove', () =>
                done(api.setChannel(a.channel ?? 0, null, scoped ? { from: mix } : undefined)),
              )
              if (!ok) return
              refresh()
              onClose()
            }}
          >
            <Trash size={15} className="shrink-0" />
            <span
              className="min-w-0 truncate"
              title={
                keeps === false && sure ? 'Nothing else plays it, so it is deleted.' : undefined
              }
            >
              {sure
                ? keeps
                  ? `Sure? Remove from ${mix}`
                  : 'Sure? Delete it'
                : a.global_main === undefined
                  ? 'Remove'
                  : `Remove from ${mix}`}
            </span>
          </Button>
        ) : null}
        <span className="flex-1" />
        <Button size="xs" variant="primary" onClick={onClose}>
          Done
        </Button>
      </footer>
    </aside>
  )
}

/** Scenes grouped by a shared first part ("Lo-fi loft · Ending" goes in "Lo-fi loft"), when
 * two or more share it; the rest are "Your scenes". */
export function groupScenes(
  names: string[],
): { title: string; scenes: { name: string; label: string }[] }[] {
  const prefix = (n: string) => (n.includes(' · ') ? n.slice(0, n.indexOf(' · ')) : null)
  const counts = new Map<string, number>()
  for (const n of names) {
    const p = prefix(n)
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  const mine: { name: string; label: string }[] = []
  const groups = new Map<string, { name: string; label: string }[]>()
  for (const n of names) {
    const p = prefix(n)
    if (p && (counts.get(p) ?? 0) >= 2) {
      const g = groups.get(p) ?? []
      g.push({ name: n, label: n.slice(p.length + 3) })
      groups.set(p, g)
    } else mine.push({ name: n, label: n })
  }
  return [
    ...(mine.length ? [{ title: 'Your scenes', scenes: mine }] : []),
    ...[...groups].map(([title, scenes]) => ({ title, scenes })),
  ]
}

/** The scene tiles a sound is switched in and out of, grouped as the scenes are named. */
function SceneTiles({
  scenes,
  on,
  disabled,
  onToggle,
}: {
  scenes: string[]
  on: (scene: string) => boolean
  disabled: boolean
  onToggle: (scene: string, on: boolean) => void
}) {
  return (
    <>
      {groupScenes(scenes).map((g) => (
        <section
          key={g.title}
          aria-label={g.title}
          className="overflow-hidden rounded-[6px] border border-line"
        >
          <h3 className="m-0 flex items-center bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold tracking-[0.06em] text-text-2 uppercase">
            {g.title}
            <span className="ml-auto font-mono text-[10.5px] text-text-3">{g.scenes.length}</span>
          </h3>
          <div className="grid grid-cols-2 gap-1.5 p-1.5">
            {g.scenes.map((sc) => {
              const picked = on(sc.name)
              return (
                <button
                  key={sc.name}
                  type="button"
                  aria-pressed={picked}
                  title={sc.name}
                  disabled={disabled}
                  onClick={() => onToggle(sc.name, !picked)}
                  className={cx(
                    'flex h-7 min-w-0 items-center gap-1.5 rounded-[5px] border px-2 text-left text-[12px] transition-colors',
                    picked
                      ? 'border-[var(--fc-accent)] bg-[color-mix(in_srgb,var(--fc-accent)_9%,transparent)] font-extrabold text-text'
                      : 'border-line font-semibold text-text-2 hover:bg-surface-2',
                  )}
                >
                  <span
                    aria-hidden
                    className={cx(
                      'grid size-[14px] shrink-0 place-items-center rounded-[3px] border-[1.5px]',
                      picked
                        ? 'border-[var(--fc-btn-primary)] bg-[var(--fc-btn-primary)] text-white'
                        : 'border-line-strong',
                    )}
                  >
                    {picked && <Check size={11} weight="bold" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={sc.label}>
                    {sc.label}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </>
  )
}

type PlayMode = 'every' | 'some' | 'none'

/**
 * Where a global sound plays, one picture at a time (3.8.3): the main picture and the vertical
 * one each have "Every scene", "Some scenes" or "Not on it", and a sound added as Everywhere on
 * one picture plays on that one only. Some scenes puts the sound in the scenes picked there
 * and takes it off "every scene" of that picture alone.
 */
function GlobalPlays({ sound }: { sound: EngineAudio }) {
  const { api, scenes, undone, audio, refresh } = useDesk()
  const wide = (scenes.data?.scenes ?? []).map((s) => s.name)
  const tall = (scenes.data?.vertical?.scenes ?? []).map((s) => s.name)
  // The scenes of each picture that show it: a sound that is not Everywhere on a picture is in
  // its scenes' lists only where one of them shows it.
  const shown = useResource(
    async () => {
      const read = async (list: string[], side: 'main' | 'vertical') =>
        (
          await Promise.all(
            list.map(async (n) => {
              const rows = await api.audio(n, side)
              return rows.some((r) => r.name === sound.name) ? n : null
            }),
          )
        ).filter((n): n is string => n !== null)
      const [main, vertical] = await Promise.all([read(wide, 'main'), read(tall, 'vertical')])
      return { main, vertical }
    },
    // Read again after a change here, an undo or a list change.
    [
      api,
      sound.name,
      sound.global_main,
      sound.global_vertical,
      undone,
      audio.data,
      wide.join('\n'),
      tall.join('\n'),
    ],
  )
  // A failed read is not "Not on vertical": it says so, and asks again.
  if (shown.error) return <LoadError error={shown.error} onRetry={shown.reload} />
  if (sound.global_main === undefined) {
    // An app from before 3.8.3: one switch for both pictures.
    return <p className="m-0 text-[12.5px] text-text-2">Every scene, on both pictures.</p>
  }
  const mineOf = (side: 'main' | 'vertical') =>
    (side === 'main' ? shown.data?.main : shown.data?.vertical) ?? []
  const modeOf = (side: 'main' | 'vertical'): PlayMode =>
    isEverywhere(sound, side) ? 'every' : mineOf(side).length > 0 ? 'some' : 'none'
  const hasTall = tall.length > 0
  return (
    <div className="flex flex-col gap-3">
      <PictureBlock
        sound={sound}
        side="main"
        scenes={wide}
        mine={mineOf('main')}
        mode={modeOf('main')}
        // Another picture still plays it: this one may drop it.
        otherPlays={hasTall && modeOf('vertical') !== 'none'}
        showNone={hasTall}
        loaded={!!shown.data}
        onChanged={() => {
          shown.reload()
          refresh()
        }}
      />
      {hasTall && (
        <PictureBlock
          sound={sound}
          side="vertical"
          scenes={tall}
          mine={mineOf('vertical')}
          mode={modeOf('vertical')}
          otherPlays={modeOf('main') !== 'none'}
          showNone
          loaded={!!shown.data}
          onChanged={() => {
            shown.reload()
            refresh()
          }}
        />
      )}
    </div>
  )
}

function PictureBlock({
  sound,
  side,
  scenes,
  mine,
  mode,
  otherPlays,
  showNone,
  loaded,
  onChanged,
}: {
  sound: EngineAudio
  side: 'main' | 'vertical'
  scenes: string[]
  /** The scenes of this picture that show it (when it is not Everywhere there). */
  mine: string[]
  mode: PlayMode
  /** The other picture still plays it, so this one can let it go without deleting it. */
  otherPlays: boolean
  showNone: boolean
  loaded: boolean
  onChanged: () => void
}) {
  const { api } = useDesk()
  const { run, busy } = useAction()
  const [choosing, setChoosing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const id = useId()
  const title = side === 'vertical' ? 'Vertical picture' : 'Main picture'
  const flag = side === 'vertical' ? 'global_vertical' : 'global_main'
  const off = busy !== null || !loaded
  const ch = sound.channel
  const everyScene = async () => {
    const ok = await run(`in:${side}:every`, () => done(api.setAudio(sound.name, { [flag]: true })))
    if (ok) {
      setChoosing(false)
      setPicked([])
      onChanged()
    }
  }
  const notHere = async () => {
    if (ch === null) return
    const ok = await run(`in:${side}:none`, () => done(api.setChannel(ch, null, { from: side })))
    if (ok) {
      setChoosing(false)
      setPicked([])
      onChanged()
    }
  }
  // Not Everywhere here: a tile adds the sound to that scene or takes it out.
  const toggle = async (scene: string, on: boolean) => {
    const ok = await run(`in:${side}:${scene}`, async () => {
      if (on) return done(api.addExisting(scene, sound.name))
      const items = await api.items(scene)
      for (const it of items
        .flatMap((i) => [i, ...i.children])
        .filter((i) => i.name === sound.name)) {
        await api.editItem(scene, it.id, 'remove')
      }
      return true
    })
    if (ok) onChanged()
  }
  // From Everywhere: the scenes picked first, then this picture's "every scene" goes, so nothing
  // is ever silent in between.
  const playOnlyIn = async () => {
    const ok = await run(`in:${side}:some`, async () => {
      // Read what is there now: a scene that already shows it keeps that item, only the missing
      // ones are added (a retry after a failure never doubles one).
      for (const sc of picked) {
        const there = (await api.items(sc))
          .flatMap((i) => [i, ...i.children])
          .some((i) => i.name === sound.name)
        if (!there) await api.addExisting(sc, sound.name)
      }
      // Only the scenes picked: an item that showed it in another scene of this picture (it was
      // redundant while it played everywhere) goes.
      for (const sc of scenes.filter((x) => !picked.includes(x))) {
        const items = await api.items(sc)
        for (const it of items
          .flatMap((i) => [i, ...i.children])
          .filter((i) => i.name === sound.name)) {
          await api.editItem(sc, it.id, 'remove')
        }
      }
      await api.setAudio(sound.name, { [flag]: false })
      return true
    })
    if (ok) {
      setChoosing(false)
      setPicked([])
      onChanged()
    }
  }
  const value: PlayMode = choosing ? 'some' : mode
  const option = (
    on: boolean,
    label: string,
    onPick: () => void,
    disabled = false,
    why?: string,
  ) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={off || disabled}
      title={why ?? label}
      onClick={onPick}
      className={cx(
        'flex min-w-0 flex-1 items-center justify-center rounded-[4px] px-2 text-[12px] font-semibold transition-colors outline-none focus-visible:shadow-[var(--fc-focus)] disabled:opacity-50',
        on ? 'fc-picked' : 'text-text-2 hover:bg-surface-3 hover:text-text',
      )}
    >
      <span className="truncate">{label}</span>
    </button>
  )
  return (
    <div className="flex flex-col gap-2" data-plays-in={side}>
      <span id={id} className="text-[11.5px] font-bold text-text-2">
        {title}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className="flex h-7 gap-1 rounded-[6px] border border-line bg-surface-2 p-0.5"
      >
        {option(value === 'every', 'Every scene', () => void everyScene())}
        {option(value === 'some', 'Some scenes', () => setChoosing(true))}
        {showNone &&
          option(
            value === 'none',
            side === 'vertical' ? 'Not on vertical' : 'Not on main',
            () => void notHere(),
            !otherPlays,
            otherPlays ? undefined : 'Nothing else plays it. Use Remove to delete it.',
          )}
      </div>
      {value === 'some' && (
        <>
          <SceneTiles
            scenes={scenes}
            on={(sc) => (mode === 'every' ? picked.includes(sc) : mine.includes(sc))}
            disabled={off}
            onToggle={(sc, on) =>
              mode === 'every'
                ? setPicked((p) => (on ? [...p, sc] : p.filter((x) => x !== sc)))
                : void toggle(sc, on)
            }
          />
          {mode === 'every' && (
            <Button
              size="xs"
              variant="primary"
              className="min-w-0! shrink! self-start"
              disabled={picked.length === 0}
              busy={busy === `in:${side}:some`}
              onClick={() => void playOnlyIn()}
            >
              <span className="min-w-0 truncate">
                Play only in {picked.length === 1 ? picked[0] : `${picked.length} scenes`}
              </span>
            </Button>
          )}
        </>
      )}
    </div>
  )
}

/** The scenes a sound (or any source) is in: every scene, or some, picked from tiles grouped
 * as the scenes are named. On adds it to a scene, off takes it out. */
function PlaysIn({ name }: { name: string }) {
  const { api, pictureScenes, pictureCurrent, refresh } = useDesk()
  const { run, busy } = useAction()
  const uses = useResource(() => api.sources(), [api])
  const mine = uses.data?.find((u) => u.name === name)?.scenes ?? []
  // The edited picture's scenes only: a vertical source plays in vertical scenes.
  const all = pictureScenes.map((s) => s.name)
  const current = pictureCurrent
  const everywhere = all.length > 0 && all.every((n) => mine.includes(n))
  // "Some scenes" shows the tiles; picking it from "Every scene" changes nothing until a tile.
  const [choosing, setChoosing] = useState(false)
  const showTiles = !everywhere || choosing
  const toggle = async (scene: string, on: boolean) => {
    const ok = await run(`in:${scene}`, async () => {
      if (on) return done(api.addExisting(scene, name))
      if (mine.length <= 1)
        throw new Error('A source stays in at least one scene. Remove it instead.')
      const items = await api.items(scene)
      const it = items.flatMap((i) => [i, ...i.children]).find((i) => i.name === name)
      return it ? done(api.editItem(scene, it.id, 'remove')) : true
    })
    if (ok) {
      uses.reload()
      refresh()
    }
  }
  const addEverywhere = async () => {
    const ok = await run('in:all', async () => {
      for (const s of all) if (!mine.includes(s)) await api.addExisting(s, name)
      return true
    })
    if (ok) {
      setChoosing(false)
      uses.reload()
      refresh()
    }
  }
  const off = busy !== null || !uses.data
  const option = (on: boolean, label: string, onPick: () => void, extra?: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={off}
      onClick={onPick}
      className={cx(
        'flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[4px] px-2 text-[12px] font-semibold transition-colors outline-none focus-visible:shadow-[var(--fc-focus)]',
        on ? 'fc-picked' : 'text-text-2 hover:bg-surface-3 hover:text-text',
      )}
    >
      <span className="truncate" title={label}>
        {label}
      </span>
      {extra}
    </button>
  )
  return (
    <div className="flex flex-col gap-2">
      <span id="plays-in" className="sr-only">
        Plays in
      </span>
      <div
        role="radiogroup"
        aria-labelledby="plays-in"
        className="flex h-7 gap-1 rounded-[6px] border border-line bg-surface-2 p-0.5"
      >
        {option(everywhere && !choosing, 'Every scene', () => void addEverywhere())}
        {option(
          showTiles,
          'Some scenes',
          () => setChoosing(true),
          // Only while picking: beside "Every scene" it read as a contradiction.
          showTiles ? (
            <span className="shrink-0 rounded-full bg-ok-soft px-1.5 font-mono text-[10.5px] font-bold text-ok">
              {all.filter((n) => mine.includes(n)).length} picked
            </span>
          ) : undefined,
        )}
      </div>
      {showTiles &&
        groupScenes(all).map((g) => (
          <section
            key={g.title}
            aria-label={g.title}
            className="overflow-hidden rounded-[6px] border border-line"
          >
            <h3 className="m-0 flex items-center bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold tracking-[0.06em] text-text-2 uppercase">
              {g.title}
              <span className="ml-auto font-mono text-[10.5px] text-text-3">{g.scenes.length}</span>
            </h3>
            <div className="grid grid-cols-2 gap-1.5 p-1.5">
              {g.scenes.map((s) => {
                const on = mine.includes(s.name)
                return (
                  <button
                    key={s.name}
                    type="button"
                    aria-pressed={on}
                    title={s.name}
                    disabled={off}
                    onClick={() => void toggle(s.name, !on)}
                    className={cx(
                      'flex h-7 min-w-0 items-center gap-1.5 rounded-[5px] border px-2 text-left text-[12px] transition-colors',
                      on
                        ? 'border-[var(--fc-accent)] bg-[color-mix(in_srgb,var(--fc-accent)_9%,transparent)] font-extrabold text-text'
                        : 'border-line font-semibold text-text-2 hover:bg-surface-2',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cx(
                        'grid size-[14px] shrink-0 place-items-center rounded-[3px] border-[1.5px]',
                        on
                          ? 'border-[var(--fc-btn-primary)] bg-[var(--fc-btn-primary)] text-white'
                          : 'border-line-strong',
                      )}
                    >
                      {on && <Check size={11} weight="bold" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate" title={s.label}>
                      {s.label}
                    </span>
                    {s.name === current && (
                      <span
                        aria-label="on air"
                        className="size-[7px] shrink-0 rounded-full bg-danger-fill"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
    </div>
  )
}

/**
 * Filters, in the order they run: each can be switched off, opened (its settings fold out
 * under it), dragged by its dots (or moved with the arrow keys there) or removed. Under them,
 * "Add a filter" opens a picker right there (owner's pick F1, 29 Oct): a search, picture and
 * sound filters in plain words (the ones it has say "On it" and can be added again), and
 * OBS's others behind "more". A source with a picture gets picture filters, one with sound
 * sound filters, a screen capture both.
 */
function Filters({
  name,
  picture,
  sound,
  list,
  reveal,
}: {
  name: string
  picture: boolean
  sound: boolean
  list: Resource<EngineFilter[]>
  /** Opened from a "Filters" menu item: shown in view. */
  reveal: boolean
}) {
  const { api: engine, kinds, items, refresh, scene } = useDesk()
  const api = useFilterApi(name)
  const item = useItemOf(name)
  // The result is taken again after any change: a filter's settings (each one reads the
  // scene's items again once applied), its switch, order, adding or removing.
  const [changed, setChanged] = useState(0)
  useEffect(() => setChanged((n) => n + 1), [items.data, list.data])
  const { run, busy } = useAction()
  const [open, setOpen] = useState<string | null>(null)
  // The open filter's extra settings (its header's More), and a count that redraws its form
  // after Reset.
  const [extra, setExtra] = useState(false)
  const [fresh, setFresh] = useState(0)
  const [adding, setAdding] = useState(false)
  const addId = useId()
  const [find, setFind] = useState('')
  const [only, setOnly] = useState<'all' | 'picture' | 'sound'>('all')
  const [more, setMore] = useState(false)
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (reveal) section.current?.scrollIntoView?.({ block: 'start' })
  }, [reveal])
  // A press on blank space anywhere in the drawer folds the opened filter (owner, 29 Nov). Not
  // on a control, nor in the opened filter itself; a press in what a menu or tip opened over
  // the page is outside the drawer, so it isn't one. It is the press that counts (a slider
  // dragged out past the filter must not fold it), and only a press that lifts where it began:
  // a finger starting to scroll the drawer is not a tap.
  useEffect(() => {
    const drawer = section.current?.closest('aside')
    if (!drawer || open === null) return
    let down: { id: number; x: number; y: number } | null = null
    const press = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      down =
        !t || !t.isConnected || !drawer.contains(t) || t.closest(BLANK_KEEPS)
          ? null
          : { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const lift = (e: PointerEvent) => {
      const d = down
      down = null
      if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return
      setOpen(null)
      setExtra(false)
    }
    const cancel = () => {
      down = null
    }
    drawer.addEventListener('pointerdown', press)
    drawer.addEventListener('pointerup', lift)
    drawer.addEventListener('pointercancel', cancel)
    return () => {
      drawer.removeEventListener('pointerdown', press)
      drawer.removeEventListener('pointerup', lift)
      drawer.removeEventListener('pointercancel', cancel)
    }
  }, [open])
  const have = new Set(kinds.data?.filters.map((k) => k.id))
  const curated = FILTERS.filter((f) => (f.audio ? sound : picture))
    .map((f) => ({ ...f, kind: f.kinds.find((k) => have.has(k)) }))
    .filter((f): f is typeof f & { kind: string } => !!f.kind)
  const curatedKinds = new Set(FILTERS.flatMap((f) => f.kinds))
  const others = (kinds.data?.filters ?? []).filter((k) => !curatedKinds.has(k.id))
  const filters = list.data ?? []
  const taken = new Set(filters.map((f) => f.name))
  const both = picture && sound
  const added = new Set(filters.map((f) => f.kind))
  const act = async (key: string, f: () => Promise<unknown>) => {
    const ok = await run(key, () => done(f()))
    if (ok) list.reload()
    return ok
  }
  // Picture filters of this item alone ("This picture only") or the source's, in every scene.
  const own = !!item?.own_filters
  const setScope = (to: boolean) => {
    if (!item) return
    void act('scope', () => engine.setItemFilterScope(scene, item.id, to)).then(
      (ok) => ok && refresh(),
    )
  }
  // Instant optimistic enable/disable for a filter (no full filter-list reload); a per-(source,
  // filter) counter prevents a stale failure from reverting a newer click or another source's list.
  const sourceRef = useRef(name)
  sourceRef.current = name
  const toggleSeq = useRef(new Map<string, number>())
  const toggleFilter = (filterName: string, on: boolean) => {
    const targetSource = name
    const key = `${targetSource}\0${filterName}`
    const seq = (toggleSeq.current.get(key) ?? 0) + 1
    toggleSeq.current.set(key, seq)
    list.set((prev) => (prev ?? []).map((x) => (x.name === filterName ? { ...x, enabled: on } : x)))
    void api
      .editFilter(targetSource, filterName, on ? 'enable' : 'disable')
      .catch((err: unknown) => {
        if (toggleSeq.current.get(key) !== seq) return
        if (sourceRef.current === targetSource) {
          list.set((prev) =>
            (prev ?? []).map((x) => (x.name === filterName ? { ...x, enabled: !on } : x)),
          )
        }
        const d = describeError(err)
        toast({ tone: 'error', message: d.message, ...(d.hint ? { hint: d.hint } : {}) })
      })
  }
  const add = async (kind: string, label: string) => {
    let n = label
    for (let i = 2; taken.has(n); i++) n = `${label} ${i}`
    const start = FILTER_OF[kind]?.settings
    if (
      await act('add', () =>
        api.addFilter(name, { kind, name: n, ...(start ? { settings: start } : {}) }),
      )
    ) {
      setOpen(n)
      setAdding(false)
      setFind('')
    }
  }
  // Removed at once; Undo adds it back with its settings, on or off as it was, in its place.
  // Its settings are read first: without them Undo couldn't bring it back, so it stays.
  const removing = useRef(false)
  const remove = async (f: EngineFilter, at: number) => {
    // A second click while the first is still reading its settings does nothing.
    if (removing.current) return
    removing.current = true
    try {
      await removeNow(f, at)
    } finally {
      removing.current = false
    }
  }
  const removeNow = async (f: EngineFilter, at: number) => {
    const settings = await api.filterSettings(name, f.name).catch(() => null)
    if (!settings) {
      toast({
        tone: 'error',
        message: `${f.name} wasn't removed.`,
        hint: "Its settings couldn't be read, so it couldn't be brought back. Try again.",
      })
      return
    }
    if (!(await act('rm', () => api.removeFilter(name, f.name)))) return
    if (open === f.name) setOpen(null)
    const undo = async () => {
      if (!(await act('undo', () => api.addFilter(name, { kind: f.kind, name: f.name, settings }))))
        return
      try {
        if (!f.enabled) await api.editFilter(name, f.name, 'disable')
        // Added at the bottom: back up to where it was, counted on the list as it is now
        // (others may have changed since).
        const now = await api.filters(name)
        const steps = Math.max(0, now.length - 1 - at)
        for (let k = 0; k < steps; k++) await api.editFilter(name, f.name, 'up')
      } catch {
        toast({
          tone: 'warn',
          message: `${f.name} is back, but not quite as it was.`,
          hint: 'Check its switch, and drag it to its place.',
        })
      } finally {
        list.reload()
      }
    }
    toast({
      tone: 'info',
      key: `filter-removed:${name}`,
      message: `${f.name} removed.`,
      duration: 6000,
      action: { label: 'Undo', run: () => void undo() },
    })
  }
  // Moves a filter `by` places (negative: up), one step at a time as the engine moves them.
  const move = (f: string, by: number) =>
    void act('move', async () => {
      for (let i = 0; i < Math.abs(by); i++) await api.editFilter(name, f, by < 0 ? 'up' : 'down')
    })
  // Dragging by the dots: where it would land, shown as a line.
  const rows = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const landing = (y: number) => {
    const els = [...(rows.current?.querySelectorAll<HTMLElement>('[data-filter-row]') ?? [])]
    const at = els.findIndex((el) => {
      const r = el.getBoundingClientRect()
      return y < r.top + r.height / 2
    })
    return at < 0 ? els.length : at
  }
  return (
    <section ref={section} aria-label="Filters" className="flex scroll-mt-4 flex-col">
      {picture && <SourcePreview name={name} rev={String(changed)} filters />}
      <div className="flex flex-col">
        <Band
          icon={MagicWand}
          tone="var(--fc-twitch)"
          title={
            <span className="inline-flex items-center gap-1">
              Filters on it
              <InfoTip label="About filters">They run in order, top to bottom.</InfoTip>
            </span>
          }
        >
          <Button
            size="xs"
            variant="secondary"
            className="h-[22px]! px-2! text-[11.5px]! tracking-normal normal-case"
            aria-expanded={adding}
            aria-controls={addId}
            onClick={() => setAdding(!adding)}
          >
            <Plus size={13} weight="bold" /> Add a filter
          </Button>
        </Band>
        {picture && item && !item.group && (
          <div
            data-testid="filter-scope"
            className="flex items-center gap-1.5 border-b border-line px-3 py-2"
          >
            <span
              className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-text"
              title={own ? 'This picture only' : 'Everywhere this source is used'}
            >
              {own ? 'This picture only' : 'Everywhere this source is used'}
            </span>
            <InfoTip label="About these filters">
              A picture can keep its own copy of the picture filters, so it looks different in
              Vertical or another scene. Shared filters change every scene that shows this source.
              Sound filters are always shared. Switching back drops the copy (Undo brings it back).
            </InfoTip>
            <Switch
              label="This picture only"
              hideLabel
              checked={own}
              disabled={busy !== null}
              onChange={setScope}
            />
          </div>
        )}
        {list.error && !list.data ? (
          <div className="p-3">
            <LoadError error={list.error} onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <Skeleton className="m-3 h-16" />
        ) : filters.length === 0 ? null : (
          <div ref={rows} className="flex flex-col">
            {filters.map((f, i) => {
              const entry = FILTER_OF[f.kind]
              const FIcon = entry?.icon ?? Funnel
              const lineAbove =
                drag && drag.to === i && drag.to !== drag.from && drag.to !== drag.from + 1
              const lineBelow =
                drag && i === filters.length - 1 && drag.to === filters.length && drag.from !== i
              return (
                <div
                  key={f.name}
                  data-filter-row
                  className={cx(
                    'relative border-b border-line',
                    !f.enabled && 'opacity-60',
                    drag?.from === i && 'bg-accent-soft',
                    open === f.name && 'bg-accent-soft shadow-[inset_2px_0_0_var(--fc-arc)]',
                  )}
                  data-filter-open={open === f.name ? '' : undefined}
                >
                  {lineAbove && (
                    <span
                      aria-hidden
                      className="absolute inset-x-1 -top-[2px] z-10 h-[3px] rounded-full bg-accent-text"
                    />
                  )}
                  {lineBelow && (
                    <span
                      aria-hidden
                      className="absolute inset-x-1 -bottom-[2px] z-10 h-[3px] rounded-full bg-accent-text"
                    />
                  )}
                  <div className="flex h-10 items-center gap-2 pr-2 pl-1">
                    <button
                      type="button"
                      aria-label={`Move ${f.name}: drag, or press the up and down arrows`}
                      // Not disabled while a move is sent: that would drop the keyboard's
                      // place on it after each step (CodeRabbit).
                      aria-disabled={busy !== null || undefined}
                      className="grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-[5px] text-text-3 outline-none hover:text-text focus-visible:shadow-[var(--fc-focus)] active:cursor-grabbing"
                      onKeyDown={(e) => {
                        const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
                        if (!by || i + by < 0 || i + by >= filters.length) return
                        e.preventDefault()
                        if (busy === null) move(f.name, by)
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || busy !== null) return
                        e.currentTarget.setPointerCapture(e.pointerId)
                        setDrag({ from: i, to: i })
                      }}
                      onPointerMove={(e) => {
                        if (drag?.from === i) setDrag({ from: i, to: landing(e.clientY) })
                      }}
                      onPointerUp={(e) => {
                        if (e.currentTarget.hasPointerCapture(e.pointerId))
                          e.currentTarget.releasePointerCapture(e.pointerId)
                        const d = drag
                        setDrag(null)
                        if (!d) return
                        // Landing below itself counts the gap it leaves.
                        const by = d.to > d.from ? d.to - d.from - 1 : d.to - d.from
                        if (by) move(f.name, by)
                      }}
                      onPointerCancel={() => setDrag(null)}
                    >
                      <DotsSixVertical size={14} weight="bold" />
                    </button>
                    <span
                      aria-hidden
                      className="grid size-5 shrink-0 place-items-center rounded-[5px]"
                      style={{
                        color: filterTone(entry),
                        background: `color-mix(in oklab, ${filterTone(entry)} 15%, transparent)`,
                      }}
                    >
                      <FIcon size={12} weight="bold" />
                    </span>
                    <button
                      type="button"
                      aria-expanded={NO_FORM.has(f.kind) ? undefined : open === f.name}
                      onClick={() => {
                        setOpen(open === f.name || NO_FORM.has(f.kind) ? null : f.name)
                        setExtra(false)
                      }}
                      className="flex min-w-0 flex-1 flex-col items-start text-left"
                    >
                      <span className="flex w-full min-w-0 items-center gap-1 text-[13px] leading-tight font-semibold">
                        <span className="truncate" title={f.name}>
                          {f.name}
                        </span>
                        {/* Opens its settings: says so before it's clicked. */}
                        {!NO_FORM.has(f.kind) && (
                          <CaretDown
                            size={11}
                            weight="bold"
                            aria-hidden
                            className={cx(
                              'shrink-0 text-text-3 transition-transform duration-150',
                              open === f.name ? 'rotate-180' : '',
                            )}
                          />
                        )}
                      </span>
                      <span className="w-full truncate text-[11px] leading-tight text-text-3">
                        {entry && entry.label !== f.name
                          ? entry.label
                          : (entry?.help ??
                            // Not one of ours: the engine's name for it ("Color Key"), never
                            // its id.
                            kinds.data?.filters.find((k) => k.id === f.kind)?.name ??
                            'Filter')}
                      </span>
                    </button>
                    {open === f.name && !NO_FORM.has(f.kind) && (
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={`Reset ${f.name}`}
                        disabled={busy !== null}
                        onClick={() =>
                          void act('reset', async () => {
                            const d = await readDefaults(engine, f.kind)
                            await api.updateFilter(name, f.name, d)
                            setFresh((n) => n + 1)
                          })
                        }
                      >
                        <ArrowCounterClockwise size={15} />
                      </IconButton>
                    )}
                    {open === f.name && hasMore(f.kind) && (
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={
                          extra ? `Fewer settings for ${f.name}` : `More settings for ${f.name}`
                        }
                        aria-expanded={extra}
                        className={cx(extra && 'bg-surface-3 text-text')}
                        onClick={() => setExtra(!extra)}
                      >
                        <DotsThree size={17} weight="bold" />
                      </IconButton>
                    )}
                    {/* The bin removes it at once; the toast's Undo puts it back as it was
                        (owner, 10 Nov: no red "Remove" button to click again). */}
                    <IconButton
                      size="xs"
                      variant="ghost"
                      label={`Remove ${f.name}`}
                      disabled={busy !== null}
                      className="text-text-3 hover:bg-danger-soft hover:text-danger"
                      onClick={() => void remove(f, i)}
                    >
                      <Trash size={14} aria-hidden />
                    </IconButton>
                    <Switch
                      label={`${f.name} on`}
                      hideLabel
                      checked={f.enabled}
                      onChange={(on) => toggleFilter(f.name, on)}
                    />
                  </div>
                  {open === f.name && !NO_FORM.has(f.kind) && (
                    <div className="fc-inset border-t border-line bg-surface-2 py-0.5 pr-2.5 pl-9">
                      <RowLook.Provider value="inset">
                        <FilterSettings
                          key={fresh}
                          source={name}
                          filter={f.name}
                          kind={f.kind}
                          more={extra}
                        />
                      </RowLook.Provider>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      <AddFilter
        id={addId}
        open={adding}
        find={find}
        onFind={setFind}
        only={both ? only : 'all'}
        onOnly={both ? setOnly : null}
        more={more}
        onMore={setMore}
        busy={busy !== null}
        curated={curated.map((f) => ({ ...f, on: f.kinds.some((k) => added.has(k)) }))}
        others={others.map((k) => ({ kind: k.id, label: k.name || k.id, on: added.has(k.id) }))}
        onAdd={(kind, label) => void add(kind, label)}
      />
    </section>
  )
}

interface FilterPick {
  kind: string
  label: string
  on: boolean
  help?: string
  icon?: (typeof FILTERS)[number]['icon']
  audio?: boolean
}

/** What a press on keeps the opened filter open: any control, and the opened filter's own box. */
const BLANK_KEEPS =
  'button, a, input, select, textarea, label, summary, [role="switch"], [role="slider"], [role="tab"], [role="radio"], [role="checkbox"], [role="combobox"], [role="menuitem"], [role="option"], [data-filter-open]'

/** "Add a filter" and the picker it opens under itself. */
function AddFilter({
  id,
  open,
  find,
  onFind,
  only,
  onOnly,
  more,
  onMore,
  busy,
  curated,
  others,
  onAdd,
}: {
  /** The panel's id: the band's "Add a filter" button opens it. */
  id: string
  open: boolean
  find: string
  onFind: (q: string) => void
  only: 'all' | 'picture' | 'sound'
  /** Null when the source has only a picture or only sound. */
  onOnly: ((v: 'all' | 'picture' | 'sound') => void) | null
  more: boolean
  onMore: (open: boolean) => void
  busy: boolean
  curated: FilterPick[]
  others: FilterPick[]
  onAdd: (kind: string, label: string) => void
}) {
  const q = find.trim().toLowerCase()
  const match = (p: FilterPick) => !q || `${p.label} ${p.help ?? ''}`.toLowerCase().includes(q)
  const pics = only === 'sound' ? [] : curated.filter((p) => !p.audio && match(p))
  const sounds = only === 'picture' ? [] : curated.filter((p) => p.audio && match(p))
  const rest = others.filter(match)
  // One line each (owner's pick, design A, 10 Nov): its coloured icon, name, a short word on
  // what it does, then + (or "On it").
  const row = (p: FilterPick) => {
    const Icon = p.icon ?? Funnel
    const tone = p.audio ? 'var(--fc-ok)' : filterTone(FILTER_OF[p.kind])
    return (
      <button
        key={p.kind}
        type="button"
        disabled={busy}
        aria-label={`Add ${p.label}${p.on ? ' (it has one already)' : ''}`}
        title={p.help}
        onClick={() => onAdd(p.kind, p.label)}
        className="group flex h-[34px] min-w-0 items-center gap-2.5 border-b border-line pr-2.5 pl-3 text-left outline-none hover:bg-surface-2 focus-visible:shadow-[inset_0_0_0_2px_var(--fc-accent-text)] disabled:opacity-50"
      >
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-[5px]"
          style={{ color: tone, background: `color-mix(in oklab, ${tone} 15%, transparent)` }}
        >
          <Icon size={12} weight="bold" />
        </span>
        <span className="max-w-[55%] shrink-0 truncate text-[12.5px] font-semibold" title={p.label}>
          {p.label}
        </span>
        {p.help && (
          <span className="min-w-0 flex-1 truncate text-[11px] text-text-3" title={p.help}>
            {p.help}
          </span>
        )}
        {!p.help && <span className="flex-1" />}
        {p.on ? (
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-ok">
            <Check size={12} weight="bold" aria-hidden /> On it
          </span>
        ) : (
          <Plus
            size={15}
            weight="bold"
            aria-hidden
            className="shrink-0 text-accent-text opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        )}
      </button>
    )
  }
  const group = (title: string, picks: FilterPick[]) =>
    picks.length > 0 && (
      <div className="flex flex-col">
        <h4 className="m-0 flex h-[26px] items-center border-b border-line bg-surface-2 px-3 text-[10.5px] font-bold tracking-[0.07em] text-text-3 uppercase">
          {title}
        </h4>
        {picks.map(row)}
      </div>
    )
  return (
    <div className="flex flex-col">
      {open && (
        <div
          id={id}
          role="group"
          aria-label="Add a filter"
          className="flex flex-col border-b border-line-strong"
        >
          <div className="flex flex-col gap-2 border-b border-line px-3 py-2">
            <Input
              aria-label="Find a filter"
              data-keep-placeholder
              placeholder="Find a filter"
              className="h-[30px]! rounded-[6px]! px-2.5! text-[12.5px]!"
              value={find}
              autoFocus
              onChange={(e) => onFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && find) {
                  // Clears the search first; the next Escape closes the drawer.
                  e.stopPropagation()
                  onFind('')
                }
              }}
            />
            {onOnly && (
              // Picture or Sound only; the same chip again shows both (owner, 17 Nov: no "All").
              <div role="group" aria-label="Show only" className="flex gap-1.5">
                {(
                  [
                    ['picture', 'Picture'],
                    ['sound', 'Sound'],
                  ] as const
                ).map(([v, label]) => {
                  const on = only === v
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onOnly(on ? 'all' : v)}
                      className={cx(
                        'fc-press inline-flex h-7 items-center rounded-full border px-3 text-[12.5px] font-semibold',
                        'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                        on
                          ? 'border-accent-line bg-accent-soft text-text'
                          : 'border-line bg-surface-2 text-text-2 hover:text-text',
                      )}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          {group('Picture', pics)}
          {group('Sound', sounds)}
          {rest.length > 0 && (
            <div className="flex flex-col">
              <button
                type="button"
                aria-expanded={more || !!q}
                onClick={() => onMore(!more)}
                className="flex h-[34px] items-center gap-2 border-b border-line px-3 text-left text-[12.5px] font-semibold text-text-2 outline-none hover:text-text focus-visible:shadow-[inset_0_0_0_2px_var(--fc-accent-text)]"
              >
                {more || q ? (
                  <CaretDown size={14} weight="bold" />
                ) : (
                  <CaretRight size={14} weight="bold" />
                )}
                {rest.length} more (OBS's own)
              </button>
              {(more || !!q) && rest.map(row)}
            </div>
          )}
          {pics.length + sounds.length + rest.length === 0 && (
            <p className="m-0 px-3 py-2.5 text-[12.5px] text-text-3">No filter called that.</p>
          )}
        </div>
      )}
    </div>
  )
}

/** "Follow my face" for an item of a vertical scene: hidden where the app can't do it. */
function FollowFace({ scene, item }: { scene: string; item: number }) {
  const { api } = useDesk()
  const { run, busy } = useAction()
  const [st, setSt] = useState<EngineFollow | null>(null)
  const mine = !!st?.on && st.scene === scene && st.item === item
  useEffect(() => {
    let live = true
    const read = () =>
      api.follow().then(
        (v) => live && setSt(v),
        () => live && setSt(null),
      )
    void read()
    // While this item follows, how the looking goes ("Looking for a face…").
    const t = mine ? window.setInterval(() => !document.hidden && void read(), 2000) : 0
    return () => {
      live = false
      window.clearInterval(t)
    }
  }, [api, mine])
  if (!st) return null
  const now = mine ? (st.what ?? 'face') : 'off'
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        Follow
        <InfoTip label="About following">
          In the vertical picture, this slides sideways to keep your face (or the action in a game)
          in the middle. Worked out on this computer.
        </InfoTip>
        {mine && (
          <span className="font-normal text-text-3">
            {(st.found ?? st.face)
              ? '· following'
              : st.what === 'action'
                ? '· looking…'
                : '· looking for a face…'}
          </span>
        )}
      </span>
      <Segmented
        label="Follow"
        value={now}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'face', label: 'My face' },
          { value: 'action', label: 'The action' },
        ]}
        onChange={async (to) => {
          if (busy === 'follow' || to === now) return
          const v = await run('follow', () =>
            api.setFollow(to === 'off' ? null : { scene, item, what: to }),
          )
          if (v) setSt(v)
        }}
      />
    </div>
  )
}

function CleanMic({
  name,
  level,
  list,
  footer,
}: {
  name: string
  level: EngineLevel | undefined
  list: Resource<EngineFilter[]>
  footer?: ReactNode
}) {
  const { api, undone } = useDesk()
  const isLive = useDeskStats((s) => Boolean(s?.stream?.active))
  return (
    <CleanMicControl
      api={api}
      name={name}
      level={level}
      filters={list.data}
      onReload={list.reload}
      footer={footer}
      undone={undone}
      isLive={isLive}
    />
  )
}

/** A mic's voice style: one equaliser set three ways (Natural takes it off). */
function VoiceStyleRow({ name, list }: { name: string; list: Resource<EngineFilter[]> }) {
  const { api, undone } = useDesk()
  const { run, busy } = useAction()
  const filter = list.data?.find((f) => f.name === VOICE_FILTER)
  const has = !!filter
  const eq = useResource(
    () => (has ? api.filterSettings(name, VOICE_FILTER) : Promise.resolve(null)),
    [api, name, has, undone],
  )
  // Switched off in Filters, it's as if natural.
  const style = filter?.enabled
    ? voiceStyleOf(eq.data as { low?: number; mid?: number; high?: number } | null)
    : 'natural'
  const choose = async (to: VoiceStyle) => {
    if (busy === 'voice') return
    // Natural takes the filter off even when it was tuned by hand (it reads as natural then).
    if (to === style && !(to === 'natural' && has)) return
    await run('voice', async () => {
      if (to === 'natural') return done(api.removeFilter(name, VOICE_FILTER))
      if (!has)
        return done(
          api.addFilter(name, {
            kind: 'basic_eq_filter',
            name: VOICE_FILTER,
            settings: VOICE_STYLES[to],
          }),
        )
      await api.updateFilter(name, VOICE_FILTER, VOICE_STYLES[to])
      return done(filter.enabled ? Promise.resolve() : api.editFilter(name, VOICE_FILTER, 'enable'))
    })
    list.reload()
    eq.reload()
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-text-2">
        Voice
        <InfoTip label="About voice">
          Warm radio: fuller and warmer. Clear podcast: less boom, clearer words. Natural: as the
          mic hears it.
        </InfoTip>
      </span>
      <Segmented
        label="Voice"
        size="sm"
        even
        value={style}
        className="[&>label]:px-1.5 max-sm:[&>label]:px-1 max-sm:[&>label]:text-[12px]"
        options={[
          { value: 'natural', label: 'Natural' },
          { value: 'radio', label: 'Warm radio' },
          { value: 'podcast', label: 'Clear podcast' },
        ]}
        onChange={(to) => void choose(to)}
      />
    </div>
  )
}

/** Music or a game that drops while you talk: OBS's compressor keyed to the mic. */
function Duck({ name, list }: { name: string; list: Resource<EngineFilter[]> }) {
  const { api, audio } = useDesk()
  const { run, busy } = useAction()
  const mic = duckMic(audio.data ?? [], name, MIC_KINDS)
  const filter = list.data?.find((f) => f.name === DUCK_FILTER)
  // Switched off in Filters, it's off here too; on again turns that one back on.
  const on = !!filter?.enabled
  if (!list.data || (!mic && !filter)) return null
  const toggle = async (to: boolean) => {
    if (busy === 'duck') return
    await run('duck', () =>
      done(
        !to
          ? api.removeFilter(name, DUCK_FILTER)
          : filter
            ? api.editFilter(name, DUCK_FILTER, 'enable')
            : mic
              ? api.addFilter(name, duckFilter(mic))
              : Promise.resolve(),
      ),
    )
    list.reload()
  }
  return (
    <Prop
      label="Lower when I talk"
      hint={
        mic
          ? `It drops while ${mic} hears you, and comes back when you stop.`
          : 'It drops while your mic hears you, and comes back when you stop.'
      }
    >
      {(id) => (
        <span className="ml-auto">
          <Switch
            id={id}
            label="Lower it when I talk"
            hideLabel
            checked={on}
            disabled={busy === 'duck'}
            onChange={(to) => void toggle(to)}
          />
        </span>
      )}
    </Prop>
  )
}

function FilterSettings({
  source,
  filter,
  kind,
  more,
}: {
  source: string
  filter: string
  kind: string
  more: boolean
}) {
  const { refresh, undone } = useDesk()
  const api = useFilterApi(source)
  // Read again after ⌘Z, which may have put its values back.
  const loaded = useResource(
    () => Promise.all([api.filterOptions(source, filter), api.filterSettings(source, filter)]),
    [api, source, filter, undone],
  )
  // The scene's items too: a crop changes the source's size, so its outline on the canvas.
  // Live: the picture follows a filter's slider while it moves.
  const [edits, set] = useApplied(
    (e) => api.updateFilter(source, filter, e),
    () => {
      loaded.reload()
      refresh()
    },
    loaded.data,
    true,
  )
  if (loaded.error && !loaded.data)
    return <LoadError error={loaded.error} onRetry={loaded.reload} />
  if (!loaded.data) return <Skeleton className="h-20" />
  if (kind === 'ferrocast_vst')
    return (
      <VstForm
        source={source}
        filter={filter}
        values={{ ...loaded.data[1], ...edits }}
        onChange={set}
      />
    )
  return (
    <>
      {kind === 'ferrocast_blur_area' && (
        <AreaPicker source={source} values={{ ...loaded.data[1], ...edits }} onChange={set} />
      )}
      <FilterForm
        kind={kind}
        more={more}
        source={source}
        opts={loaded.data[0]}
        values={{ ...loaded.data[1], ...edits }}
        onChange={set}
      />
    </>
  )
}

/** Every setting the source has, applied as it changes, laid out for its kind. */
function Settings({ name, kind }: { name: string; kind: string }) {
  const { api, undone } = useDesk()
  const loaded = useResource(
    () => Promise.all([api.sourceOptions(name), api.settings(name)]),
    [api, name, undone],
  )
  const [edits, set] = useApplied((e) => api.update(name, e), loaded.reload, loaded.data)
  if (loaded.error && !loaded.data)
    return (
      <Pad>
        <LoadError error={loaded.error} onRetry={loaded.reload} />
      </Pad>
    )
  if (!loaded.data) return <Skeleton className="m-3 h-32" />
  const values = { ...loaded.data[1], ...edits }
  if (kind === 'screen_capture')
    return (
      <section aria-label="What to show" className="flex flex-col">
        <Band icon={Monitor} tone="var(--fc-accent-text)" title="What to show" />
        <CaptureForm name={name} opts={loaded.data[0]} values={values} onChange={set} />
      </section>
    )
  return (
    <KindSettings name={name} kind={kind} opts={loaded.data[0]} values={values} onChange={set} />
  )
}
