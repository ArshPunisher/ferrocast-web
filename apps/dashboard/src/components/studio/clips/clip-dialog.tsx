// One clip, open (Design A): editable name + Open in editor header, centred video stage,
// 380 px right sidebar with Captions / YouTube / Details tabs (scrolling inside, pinned actions),
// and always-visible bottom trim strip with filmstrip frames, range sliders, and Save trimmed.

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { MotionConfigContext, useReducedMotion } from 'motion/react'
import { FilmStrip, FolderOpen, Pause, Play, Trash, WarningCircle, X } from '@phosphor-icons/react'
import {
  clipLength,
  clipNameProblem,
  clipSize,
  describeError,
  reelsApi,
  type Clip,
  type ClipJob,
  type ClipsApi,
} from '@ferrocast/api'
import { Button, Dialog, IconButton, InfoTip, cx, toast } from '@ferrocast/ui'
import { useAction, useClient, useResource } from '../../../lib/hooks'
import { go } from '../../../lib/router'
import { clipPath } from '../../reels/review/names'
import { CaptionsSection, type UnsavedCaptions } from './captions-section'
import { useFilmstrip } from './filmstrip'
import { KIND_LABEL } from './labels'
import { Thumb, useThumb, type ThumbState } from './thumb'
import { TrimBar, type TrimRange, type TrimStripHandle } from './trim-strip'
import { UploadSection } from './upload-section'
import './clip-dialog.css'

export type Section = 'trim' | 'captions' | 'youtube' | 'details'
type Tab = 'captions' | 'youtube' | 'details'

const TABS: { id: Tab; label: string }[] = [
  { id: 'captions', label: 'Captions' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'details', label: 'Details' },
]

function initialTab(initialSection?: Section): Tab {
  if (initialSection === 'youtube' || initialSection === 'details') return initialSection
  return 'captions'
}

/**
 * The clips API for one open clip. Its id is its file name, so a rename changes it: every action
 * waits for a rename on its way and then uses the name the file has now.
 */
function settledApi(api: ClipsApi, idNow: (id: string) => Promise<string>): ClipsApi {
  return {
    ...api,
    show: async (id) => api.show(await idNow(id)),
    remove: async (id) => api.remove(await idNow(id)),
    trim: async (id, b) => api.trim(await idNow(id), b),
    saveCaptions: async (id, cues) => api.saveCaptions(await idNow(id), cues),
    makeCaptions: async (id) => api.makeCaptions(await idNow(id)),
    burnCaptions: async (id, name) => api.burnCaptions(await idNow(id), name),
    upload: async (id, b) => api.upload(await idNow(id), b),
  }
}

export function ClipDialog({
  api: rawApi,
  clip,
  id,
  folder,
  ffmpegReady,
  youtubeConnected,
  jobs,
  onJobStarted,
  onChanged,
  onRenamed,
  onClose,
  onDeleted,
  initialSection,
}: {
  api: ClipsApi
  /** The clip as the library lists it (null: it isn't listed). */
  clip: Clip | null
  id: string
  /** The clips folder path when available (used if Show in folder fails). */
  folder?: string | undefined
  ffmpegReady: boolean
  youtubeConnected: boolean
  jobs: ClipJob[]
  onJobStarted: () => void
  onChanged: () => void
  onRenamed: (id: string) => void
  onClose: () => void
  onDeleted: () => void
  /** The part to show first ('youtube' opens YouTube; 'trim' opens Captions with the strip focused). */
  initialSection?: Section | undefined
}) {
  const client = useClient()
  const osReduce = useReducedMotion()
  const appReduce = useContext(MotionConfigContext).reducedMotion === 'always'
  const reduceMotion = Boolean(osReduce) || appReduce
  const video = useRef<HTMLVideoElement>(null)
  const trimRef = useRef<TrimStripHandle>(null)
  const rangeRef = useRef<TrimRange>({ startMs: 0, endMs: null })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const [tab, setTab] = useState<Tab>(() => initialTab(initialSection))
  const focusStripOnOpen = initialSection === 'trim'
  const [playable, setPlayable] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)
  const [videoMeta, setVideoMeta] = useState<{
    durationMs: number | null
    width: number | null
    height: number | null
  }>({ durationMs: null, width: null, height: null })

  // The rename on its way (null: none), and the ids this clip had before → the one it has now.
  const renaming = useRef<Promise<string | null> | null>(null)
  const renamed = useRef(new Map<string, string>())
  const api = useMemo(
    () =>
      settledApi(rawApi, async (was) => {
        await renaming.current
        return renamed.current.get(was) ?? was
      }),
    [rawApi],
  )

  const probe = useResource(() => api.probe(id), [api, id], { enabled: ffmpegReady })
  const asked = useThumb(api, clip ?? { id, size: 0, modified: 0 }, clip !== null && ffmpegReady)
  const thumb: ThumbState = ffmpegReady ? asked : { status: 'none' }
  // A renamed clip asks for its picture again: the one it had stays up meanwhile.
  const poster = useRef<string | undefined>(undefined)
  if (thumb.status !== 'loading') poster.current = thumb.status === 'ready' ? thumb.src : undefined
  /** Where the video stands, so a rename (it loads again) comes back to the same place. */
  const placeRef = useRef(0)

  const durationMs = probe.data?.duration_ms ?? videoMeta.durationMs
  const durationRef = useRef<number | null>(durationMs)
  durationRef.current = durationMs
  const picWidth = probe.data?.width ?? videoMeta.width
  const picHeight = probe.data?.height ?? videoMeta.height

  const fileUrl = clip ? client.clipFileUrl(clip.id) : ''
  const frames = useFilmstrip(fileUrl && playable ? fileUrl : null, clip !== null && playable)

  // Editable header name state.
  const [name, setName] = useState(clip?.name ?? '')
  const [renameErr, setRenameErr] = useState<string | null>(null)
  // While a rename is on its way the name can't be typed on: its answer would replace those words.
  const [naming, setNaming] = useState(false)
  const committedNameRef = useRef<string | null>(null)
  const suppressCancelUntilRef = useRef(0)

  useEffect(() => {
    setName(clip?.name ?? '')
    setRenameErr(null)
    committedNameRef.current = null
  }, [clip?.id, clip?.name])

  // Open in editor state.
  const [openingEditor, setOpeningEditor] = useState(false)
  const openingEditorRef = useRef(false)
  const [editorErr, setEditorErr] = useState<string | null>(null)

  const timeListeners = useRef(new Set<(ms: number) => void>())
  const subscribeTime = useCallback((fn: (ms: number) => void) => {
    timeListeners.current.add(fn)
    return () => {
      timeListeners.current.delete(fn)
    }
  }, [])
  const emitTime = (ms: number) => {
    for (const fn of timeListeners.current) fn(ms)
  }

  const playhead = () => {
    const v = video.current
    return v && playable && ready && Number.isFinite(v.currentTime) ? v.currentTime * 1000 : null
  }

  const seek = (ms: number) => {
    const v = video.current
    if (v && playable) {
      try {
        v.currentTime = Math.max(0, ms / 1000)
      } catch {
        // Ignore seek failures before media metadata is ready.
      }
    }
    placeRef.current = Math.max(0, ms / 1000)
    trimRef.current?.setPlayheadMs(ms)
    emitTime(ms)
  }

  const loopBoundsSec = () => {
    const startSec = rangeRef.current.startMs / 1000
    const endMs = rangeRef.current.endMs ?? durationRef.current
    const endSec = endMs !== null ? endMs / 1000 : 0
    return { startSec, endSec }
  }

  const togglePlay = () => {
    const v = video.current
    if (!v || !playable) return
    if (v.paused) {
      const { startSec, endSec } = loopBoundsSec()
      if (endSec > startSec && (v.currentTime < startSec || v.currentTime >= endSec - 0.02)) {
        try {
          v.currentTime = startSec
        } catch {
          // Ignore seek errors before media is ready.
        }
      }
      void v.play()?.catch(() => {})
    } else {
      v.pause()
    }
  }

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const v = video.current
      if (v && !v.paused && Number.isFinite(v.currentTime)) {
        const { startSec, endSec } = loopBoundsSec()
        if (endSec > startSec && v.currentTime >= endSec) {
          try {
            v.currentTime = startSec
          } catch {
            // Ignore seek errors.
          }
        }
        trimRef.current?.setPlayheadMs(v.currentTime * 1000)
        emitTime(v.currentTime * 1000)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  // Captions typed and not saved: leaving asks first, in the window itself.
  const unsaved = useRef<UnsavedCaptions | null>(null)
  const [leaving, setLeaving] = useState<{ then: () => void } | null>(null)
  const [savingToLeave, setSavingToLeave] = useState(false)
  // What it asks about now: a save that ends after the person backed out must not leave.
  const leavingNow = useRef(leaving)
  leavingNow.current = leaving
  const askedFrom = useRef<HTMLElement | null>(null)
  const leave = (then: () => void) => {
    if (!unsaved.current) return then()
    if (!leaving) askedFrom.current = document.activeElement as HTMLElement | null
    setLeaving({ then })
  }
  // Staying: the question goes, and the focus with it goes to `to`.
  const stay = (to: HTMLElement | null) => {
    setLeaving(null)
    requestAnimationFrame(() => to?.focus())
  }
  const saveAndLeave = async () => {
    const asked = leaving
    const save = unsaved.current?.save
    if (!asked || savingToLeave) return
    setSavingToLeave(true)
    const saved = save ? await save() : false
    if (!alive.current) return
    setSavingToLeave(false)
    if (leavingNow.current !== asked) return
    if (saved) {
      setLeaving(null)
      asked.then()
      return
    }
    // Not saved: the captions say what is wrong.
    setTab('captions')
    stay(document.getElementById('cw-tab-captions'))
  }

  const started = () => {
    onJobStarted()
    leave(onClose)
  }

  if (!clip) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="Clip"
        size="sm"
        footer={<Button onClick={onClose}>Close</Button>}
      >
        <p role="alert" className="flex items-start gap-2 text-[15px] text-text">
          <WarningCircle size={20} className="mt-px shrink-0 text-warn" aria-hidden="true" />
          That clip isn&apos;t in the folder any more. It may have been moved, renamed or deleted.
        </p>
      </Dialog>
    )
  }

  const nameProblem = name === clip.name ? null : clipNameProblem(name)
  const shownNameErr = renameErr ?? nameProblem

  /** Gives the clip the typed name → the id it has then, or null when the name wasn't taken. */
  const commitRename = (): Promise<string | null> => {
    if (renaming.current) return renaming.current
    const now = renamed.current.get(clip.id) ?? clip.id
    if (name === clip.name || committedNameRef.current === name) return Promise.resolve(now)
    const bad = clipNameProblem(name)
    if (bad) {
      setRenameErr(bad)
      return Promise.resolve(null)
    }
    setRenameErr(null)
    const work = sendRename(now)
    renaming.current = work
    setNaming(true)
    void work.finally(() => {
      renaming.current = null
      if (alive.current) setNaming(false)
    })
    return work
  }

  const sendRename = async (now: string): Promise<string | null> => {
    try {
      const r = await api.rename(now, name)
      committedNameRef.current = name
      for (const was of [...renamed.current.keys(), clip.id, now]) renamed.current.set(was, r.id)
      // Named back to what it was: that id is itself again.
      renamed.current.delete(r.id)
      onChanged()
      if (alive.current) onRenamed(r.id)
      return r.id
    } catch (e) {
      if (alive.current) {
        const d = describeError(e)
        setRenameErr(d.hint ? `${d.message} ${d.hint}` : d.message)
      }
      return null
    }
  }

  const onNameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') {
      e.preventDefault()
      void commitRename()
      return
    }
    if (e.key === 'Escape' && (name !== clip.name || renameErr !== null)) {
      e.preventDefault()
      e.stopPropagation()
      suppressCancelUntilRef.current = Date.now() + 120
      setName(clip.name)
      setRenameErr(null)
    }
  }

  const openInEditor = async () => {
    if (openingEditorRef.current || !ffmpegReady) return
    openingEditorRef.current = true
    setOpeningEditor(true)
    setEditorErr(null)
    try {
      const clipId = await commitRename()
      if (clipId === null || !alive.current) return
      const reels = reelsApi(client)
      const { reels: list } = await reels.list()
      // It may have been renamed again while the list was read.
      await renaming.current
      const nowId = renamed.current.get(clipId) ?? clipId
      const existing = list.find((r) => r.exported === clipId || r.exported === nowId)
      const targetId = existing ? existing.id : (await reels.create({ clip: nowId })).id
      if (!alive.current) return
      go({ name: 'reels', id: targetId })
      onClose()
    } catch (e) {
      if (!alive.current) return
      const d = describeError(e)
      setEditorErr(d.hint ? `${d.message} ${d.hint}` : d.message)
    } finally {
      openingEditorRef.current = false
      if (alive.current) setOpeningEditor(false)
    }
  }

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    if (next < 0) return
    e.preventDefault()
    const picked = TABS[next]!
    setTab(picked.id)
    document.getElementById(`cw-tab-${picked.id}`)?.focus()
  }

  const vertical = clip.kind === 'vertical' || (picHeight ?? 0) > (picWidth ?? 1)
  const aspectW = picWidth ?? (vertical ? 9 : 16)
  const aspectH = picHeight ?? (vertical ? 16 : 9)
  const aspectRatio = aspectW / Math.max(1, aspectH)
  const metaParts: string[] = []
  if (durationMs != null) metaParts.push(clipLength(durationMs))
  if (picWidth != null && picHeight != null) metaParts.push(`${picWidth} × ${picHeight}`)
  const metaLine = metaParts.join(', ')

  return (
    <Dialog
      bare
      open
      onClose={() => {
        if (Date.now() < suppressCancelUntilRef.current) return
        // Closing again while it asks: back to the clip.
        if (leaving) stay(askedFrom.current)
        else leave(onClose)
      }}
      title={clip.name}
      size="wide"
      panelClassName="cw-panel"
    >
      <div className="cw-win" data-reduced-motion={reduceMotion ? 'true' : undefined}>
        <header className="cw-hd">
          <div className="cw-nm">
            <input
              aria-label="Name"
              aria-invalid={shownNameErr ? true : undefined}
              value={name}
              readOnly={naming}
              maxLength={120}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setName(e.target.value)
                if (renameErr) setRenameErr(null)
              }}
              onBlur={() => void commitRename()}
              onKeyDown={onNameKeyDown}
              className="cw-nm-input"
            />
            {shownNameErr && (
              <p role="alert" className="cw-nm-err">
                {shownNameErr}
              </p>
            )}
            <small className="cw-meta">{metaLine || '\u00a0'}</small>
          </div>
          <Button
            variant="primary"
            className="cw-ed-btn"
            icon={<FilmStrip size={18} aria-hidden="true" />}
            busy={openingEditor}
            disabled={!ffmpegReady}
            title={!ffmpegReady ? "Editing needs FFmpeg, which isn't installed." : 'Open in editor'}
            onClick={() => leave(() => void openInEditor())}
          >
            <span className="cw-ed-lbl">Open in editor</span>
          </Button>
          <IconButton
            label="Close"
            variant="ghost"
            className="cw-close-btn"
            onClick={() => leave(onClose)}
          >
            <X size={18} aria-hidden="true" />
          </IconButton>
        </header>

        {editorErr && (
          <p role="alert" className="cw-hd-err">
            {editorErr}
          </p>
        )}
        {leaving && (
          <div role="alertdialog" aria-label="Unsaved captions" className="cw-leave">
            <span className="cw-leave-text">Unsaved captions</span>
            <Button
              variant="outline"
              size="sm"
              disabled={savingToLeave}
              onClick={() => {
                const { then } = leaving
                setLeaving(null)
                then()
              }}
            >
              Don&apos;t save
            </Button>
            <Button size="sm" autoFocus busy={savingToLeave} onClick={() => void saveAndLeave()}>
              Save
            </Button>
          </div>
        )}

        <div className="cw-main">
          <div className="cw-stg">
            <div className="cw-stg-inner">
              {playable ? (
                <div
                  className={cx('cw-vid', playing && 'is-playing')}
                  style={{ '--cw-ar': String(aspectRatio) } as CSSProperties}
                >
                  <video
                    ref={video}
                    onLoadedMetadata={() => {
                      const v = video.current
                      setReady(true)
                      if (v) {
                        if (placeRef.current > 0) v.currentTime = placeRef.current
                        emitTime(v.currentTime * 1000)
                        setVideoMeta({
                          durationMs:
                            Number.isFinite(v.duration) && v.duration > 0
                              ? Math.round(v.duration * 1000)
                              : null,
                          width: v.videoWidth > 0 ? v.videoWidth : null,
                          height: v.videoHeight > 0 ? v.videoHeight : null,
                        })
                      }
                    }}
                    // Renamed: the same video loads again under its new address.
                    onEmptied={() => setPlaying(false)}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onTimeUpdate={() => {
                      const v = video.current
                      if (!v || !Number.isFinite(v.currentTime)) return
                      if (v.currentTime > 0) placeRef.current = v.currentTime
                      const { startSec, endSec } = loopBoundsSec()
                      if (!v.paused && endSec > startSec && v.currentTime >= endSec) {
                        try {
                          v.currentTime = startSec
                        } catch {
                          // Ignore seek errors before media is ready.
                        }
                      }
                      trimRef.current?.setPlayheadMs(v.currentTime * 1000)
                      emitTime(v.currentTime * 1000)
                    }}
                    onEnded={() => {
                      const v = video.current
                      if (!v) return
                      const { startSec, endSec } = loopBoundsSec()
                      if (endSec > startSec) {
                        try {
                          v.currentTime = startSec
                          void v.play()?.catch(() => {})
                        } catch {
                          // Ignore seek errors.
                        }
                      } else {
                        setPlaying(false)
                      }
                    }}
                    src={fileUrl || undefined}
                    poster={poster.current}
                    playsInline
                    preload="metadata"
                    aria-label={`Preview of ${clip.name}`}
                    onError={() => {
                      setPlaying(false)
                      setPlayable(false)
                    }}
                  />
                  <button
                    type="button"
                    className="cw-play-btn"
                    aria-label={playing ? 'Pause' : 'Play'}
                    onClick={togglePlay}
                  >
                    <span className="cw-play-glyph" aria-hidden="true">
                      {playing ? (
                        <Pause size={22} weight="fill" />
                      ) : (
                        <Play size={22} weight="fill" />
                      )}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="cw-unplayable">
                  <Thumb state={thumb} vertical={vertical} />
                  <p role="status" className="text-center text-[13.5px] text-text-3">
                    This clip can&apos;t be played here. You can still trim it by typing times.
                  </p>
                </div>
              )}
            </div>
          </div>

          <TrimBar
            ref={trimRef}
            api={api}
            clip={clip}
            totalMs={durationMs}
            probeError={probe.error}
            probeLoading={probe.loading}
            onRetryProbe={probe.reload}
            ffmpegReady={ffmpegReady}
            frames={frames}
            rangeRef={rangeRef}
            seek={seek}
            onStarted={started}
            focusStripOnOpen={focusStripOnOpen}
          />

          <aside className="cw-sd">
            <div className="cw-tabs" role="tablist" aria-label="Clip tools">
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  id={`cw-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls={`cw-panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={(e) => onTabKeyDown(e, i)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* All three panels stay mounted (hidden when inactive) so typed drafts persist. */}
            <div
              id="cw-panel-captions"
              role="tabpanel"
              aria-labelledby="cw-tab-captions"
              hidden={tab !== 'captions'}
              data-section="captions"
              className="cw-tab-panel"
            >
              <CaptionsSection
                unsavedRef={unsaved}
                api={api}
                clip={clip}
                jobs={jobs}
                playhead={playhead}
                subscribeTime={subscribeTime}
                ffmpegReady={ffmpegReady}
                onStarted={onJobStarted}
                onChanged={onChanged}
                onSeek={seek}
              />
            </div>

            <div
              id="cw-panel-youtube"
              role="tabpanel"
              aria-labelledby="cw-tab-youtube"
              hidden={tab !== 'youtube'}
              data-section="youtube"
              className="cw-tab-panel"
            >
              <UploadSection
                api={api}
                clip={clip}
                probe={probe.data}
                jobs={jobs}
                connected={youtubeConnected}
                onStarted={onJobStarted}
                pinnedLayout
              />
            </div>

            <div
              id="cw-panel-details"
              role="tabpanel"
              aria-labelledby="cw-tab-details"
              hidden={tab !== 'details'}
              data-section="details"
              className="cw-tab-panel"
            >
              <DetailsSection
                api={api}
                clip={clip}
                folder={folder}
                durationMs={durationMs}
                onDeleted={onDeleted}
              />
            </div>
          </aside>
        </div>
      </div>
    </Dialog>
  )
}

function DetailsSection({
  api,
  clip,
  folder,
  durationMs,
  onDeleted,
}: {
  api: ClipsApi
  clip: Clip
  folder?: string | undefined
  durationMs: number | null
  onDeleted: () => void
}) {
  const { busy, run } = useAction()
  const [confirm, setConfirm] = useState(false)
  const [showErr, setShowErr] = useState<{ message: string; hint: string | null } | null>(null)
  const trashBtn = useRef<HTMLButtonElement>(null)
  const keepBtn = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<'trash' | 'keep' | null>(null)
  useEffect(() => {
    if (focusNext.current === 'keep') keepBtn.current?.focus()
    else if (focusNext.current === 'trash') trashBtn.current?.focus()
    focusNext.current = null
  }, [confirm])

  const showInFolder = async () => {
    if (typeof api.show !== 'function') return
    setShowErr(null)
    try {
      await api.show(clip.id)
    } catch (e) {
      setShowErr(describeError(e))
    }
  }

  const trash = async () => {
    setConfirm(false)
    const ok = await run('trash', () => api.remove(clip.id).then(() => true as const))
    if (!ok) {
      trashBtn.current?.focus()
      return
    }
    toast({
      tone: 'ok',
      message: `${clip.name} is in the Trash.`,
      hint: 'Take it out of the Trash to get it back.',
    })
    onDeleted()
  }

  return (
    <>
      <div className="cw-pn">
        <div className="flex flex-col gap-4">
          <dl className="cw-dl">
            <dt>File</dt>
            <dd>{clip.id}</dd>
            <dt>Kind</dt>
            <dd>{KIND_LABEL[clip.kind]}</dd>
            <dt>Size</dt>
            <dd>{clipSize(clip.size)}</dd>
            <dt>Length</dt>
            <dd>{durationMs != null ? clipLength(durationMs) : 'Unknown'}</dd>
          </dl>
          {showErr && (
            <div role="alert" className="text-[13.5px] font-semibold text-danger">
              <p>
                {showErr.message}
                {showErr.hint ? ` ${showErr.hint}` : ''}
              </p>
              {folder && (
                <p className="mt-1 font-mono text-[12.5px] font-normal break-all text-text-2">
                  {clipPath(folder, clip.id)}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="cw-sd-act">
        {confirm ? (
          // Asked here, never a second popup.
          <div
            role="group"
            aria-label={`Move ${clip.name} to the Trash?`}
            className="flex w-full flex-col gap-2"
          >
            <p className="flex items-center gap-1 text-[14.5px] font-semibold text-text">
              <span className="min-w-0 break-words">Move {clip.name} to the Trash?</span>
              <InfoTip label="What happens" above>
                Its captions go with it. You can take it back out of the Trash.
              </InfoTip>
            </p>
            <div className="cw-act-row">
              <Button
                variant="danger"
                icon={<Trash size={17} aria-hidden="true" />}
                busy={busy === 'trash'}
                onClick={() => void trash()}
              >
                Move to Trash
              </Button>
              <Button
                ref={keepBtn}
                variant="outline"
                className="cw-btn-q"
                data-cancel
                onClick={() => {
                  focusNext.current = 'trash'
                  setConfirm(false)
                }}
              >
                Keep
              </Button>
            </div>
          </div>
        ) : (
          <div className="cw-act-row">
            {typeof api.show === 'function' && (
              <Button
                variant="outline"
                className="cw-btn-q"
                icon={<FolderOpen size={17} aria-hidden="true" />}
                onClick={() => void showInFolder()}
              >
                Show in folder
              </Button>
            )}
            <Button
              ref={trashBtn}
              variant="outline"
              className="cw-btn-dg"
              icon={<Trash size={17} aria-hidden="true" />}
              busy={busy === 'trash'}
              onClick={() => {
                focusNext.current = 'keep'
                setConfirm(true)
              }}
            >
              Move to Trash
            </Button>
          </div>
        )}
      </div>
    </>
  )
}
