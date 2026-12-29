// Resources: the packs to install (fonts, sounds, stickers, looks) and the user's own files.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  File as FileIcon,
  FilmStrip,
  Image,
  MusicNote,
  Plus,
  TextAa,
} from '@phosphor-icons/react'
import {
  ApiError,
  clipSize,
  clipsApi,
  describeError,
  jobActive,
  reelsApi,
  type ClipJob,
  type ImportedMedia,
  type PackKind,
  type PackView,
  type ReelsApi,
} from '@ferrocast/api'
import { Button, InfoTip, Skeleton, toast } from '@ferrocast/ui'
import { useAction, useClient, useResource } from '../../../lib/hooks'
import { go } from '../../../lib/router'
import { LoadError } from '../../Panel'
import { useJobs } from '../review/use-jobs'
import './resources.css'

const KINDS: PackKind[] = ['font', 'sound', 'sticker', 'overlay', 'look']

export function countText(counts: PackView['counts']): string {
  return KINDS.filter((k) => counts[`${k}s`])
    .map((k) => `${counts[`${k}s`]} ${counts[`${k}s`] === 1 ? k : `${k}s`}`)
    .join(', ')
}

const KIND_ICON: Record<ImportedMedia['kind'], typeof FileIcon> = {
  video: FilmStrip,
  image: Image,
  sound: MusicNote,
  font: TextAa,
}

const ACCEPT = 'video/*,image/png,image/jpeg,image/webp,image/gif,audio/*,.ttf,.otf'

export function Resources() {
  const client = useClient()
  const api = useMemo(() => reelsApi(client), [client])
  const clips = useMemo(() => clipsApi(client), [client])
  const packs = useResource(() => api.packs(), [api])
  const media = useResource(() => api.media(), [api])
  const { jobs, add, cancel, offline } = useJobs(clips)
  const { run } = useAction()
  /** By pack id: the install we started. */
  const [mine, setMine] = useState<Record<string, string>>({})
  const [starting, setStarting] = useState<ReadonlySet<string>>(new Set())
  const [addError, setAddError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [over, setOver] = useState(false)
  /** By file id: why it couldn't be removed. */
  const [kept, setKept] = useState<Record<string, string>>({})
  const file = useRef<HTMLInputElement>(null)

  const dragDepth = useRef(0)
  const queue = useRef<File[]>([])
  const busyUpload = useRef(false)
  const seenActivePacks = useRef(new Set<string>())
  const reloadedPacks = useRef(new Set<string>())
  const attemptedPacks = useRef(new Set<string>())
  const doneAtReloadStart = useRef<string[]>([])
  const prevLoading = useRef(false)
  const prevOffline = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const jobFor = (p: PackView): ClipJob | undefined =>
    jobs.find((j) => j.id === mine[p.id]) ??
    jobs.find(
      (j) =>
        j.kind === 'pack' &&
        jobActive(j) &&
        (j.label === `Install ${p.name}` || j.label === p.name),
    )

  const reloadPacks = packs.reload
  useEffect(() => {
    for (const j of jobs) {
      if (j.kind === 'pack' && jobActive(j)) seenActivePacks.current.add(j.id)
    }
    const tracked = new Set([...Object.values(mine), ...seenActivePacks.current])
    const doneIds = [...tracked].filter((id) => jobs.find((j) => j.id === id)?.state === 'done')

    if (packs.loading && !prevLoading.current) {
      doneAtReloadStart.current = doneIds
    }
    prevLoading.current = packs.loading

    if (!packs.loading && packs.error == null && doneAtReloadStart.current.length > 0) {
      for (const id of doneAtReloadStart.current) reloadedPacks.current.add(id)
      doneAtReloadStart.current = []
    }

    const needsAttempt = doneIds.some(
      (id) => !reloadedPacks.current.has(id) && !attemptedPacks.current.has(id),
    )
    if (needsAttempt && !packs.loading) {
      for (const id of doneIds) attemptedPacks.current.add(id)
      reloadPacks()
    }
  }, [jobs, mine, packs.loading, packs.error, reloadPacks])

  useEffect(() => {
    const retryIfNeeded = () => {
      if (packs.loading) return
      const tracked = new Set([...Object.values(mine), ...seenActivePacks.current])
      const hasPendingDone = [...tracked].some(
        (id) => !reloadedPacks.current.has(id) && jobs.find((j) => j.id === id)?.state === 'done',
      )
      if (packs.error != null || hasPendingDone) {
        attemptedPacks.current.clear()
        reloadPacks()
      }
    }
    if (prevOffline.current && !offline) {
      retryIfNeeded()
    }
    prevOffline.current = offline
    window.addEventListener('online', retryIfNeeded)
    return () => window.removeEventListener('online', retryIfNeeded)
  }, [offline, jobs, mine, packs.loading, packs.error, reloadPacks])

  const install = useCallback(
    async (id: string) => {
      setStarting((s) => new Set(s).add(id))
      try {
        const j = await api.installPack(id)
        if (!alive.current) return
        add(j)
        setMine((m) => ({ ...m, [id]: j.id }))
      } catch (e) {
        if (!alive.current) return
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
      } finally {
        if (alive.current) {
          setStarting((s) => {
            const next = new Set(s)
            next.delete(id)
            return next
          })
        }
      }
    },
    [api, add],
  )

  const list = packs.data?.packs ?? []
  const busy = (p: PackView) => {
    const j = jobFor(p)
    return starting.has(p.id) || (!!j && jobActive(j))
  }
  const todo = list.filter((p) => p.state !== 'installed' && !busy(p))

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    queue.current.push(...Array.from(files))
    if (busyUpload.current) return
    busyUpload.current = true
    setAdding(true)
    setAddError(null)
    const errors: string[] = []
    try {
      while (queue.current.length > 0 && alive.current) {
        const next = queue.current.shift()!
        try {
          await api.addMedia(next, next.name)
        } catch (e) {
          const d = describeError(e)
          errors.push([d.message, d.hint].filter(Boolean).join(' '))
        }
      }
      if (!alive.current) return
      if (errors.length > 0) setAddError(errors.join(' '))
      media.reload()
    } finally {
      queue.current = []
      busyUpload.current = false
      if (alive.current) setAdding(false)
    }
  }

  const removeFile = async (id: string) => {
    setKept(({ [id]: _old, ...rest }) => rest)
    try {
      await api.removeMedia(id)
      media.reload()
    } catch (e) {
      const d = describeError(e)
      setKept((k) => ({ ...k, [id]: [d.message, d.hint].filter(Boolean).join(' ') }))
    }
  }

  const offlineNow =
    offline || (packs.error instanceof ApiError && packs.error.offline && packs.data !== null)

  return (
    <div className="rs-shell">
      <header className="rs-top">
        <button
          type="button"
          className="rs-ib"
          aria-label="Back to reels"
          title="Back to reels"
          onClick={() => go({ name: 'reels' })}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <h1>Resources</h1>
        <span className="rs-sp" />
        {packs.data && <span className="rs-used">{clipSize(packs.data.used_bytes)} used</span>}
        {todo.length > 0 && (
          <Button variant="primary" onClick={() => todo.forEach((p) => void install(p.id))}>
            Install all
          </Button>
        )}
      </header>
      {offlineNow && (
        <p role="alert" className="rs-note">
          Can’t reach Ferrocast. Make sure the app is running.
        </p>
      )}
      <section aria-labelledby="rs-packs">
        <h2 id="rs-packs">Packs</h2>
        {packs.error != null && !packs.data ? (
          <LoadError error={packs.error} onRetry={packs.reload} />
        ) : !packs.data ? (
          <Rows label="Loading packs" n={4} />
        ) : !list.length ? (
          <div className="rs-empty">
            <p>No packs to show.</p>
            <Button variant="outline" onClick={packs.reload}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            {packs.error != null && <LoadError error={packs.error} onRetry={packs.reload} />}
            <ul aria-label="Packs">
              {list.map((p) => {
                const job = jobFor(p)
                const active = !!job && jobActive(job)
                const pct = Math.round((job?.progress ?? 0) * 100)
                const failed = job?.state === 'failed' ? job.error : null
                return (
                  <li key={p.id} className="rs-row" data-pack={p.id}>
                    <div className="rs-what">
                      <div className="rs-title">
                        <strong>{p.name}</strong>
                        <InfoTip label={`Licences of ${p.name}`}>
                          Licences: {p.licences.join(', ')}
                        </InfoTip>
                      </div>
                      <small>
                        {[countText(p.counts), clipSize(p.bytes)].filter(Boolean).join(', ')}
                      </small>
                    </div>
                    <div className="rs-do">
                      {active ? (
                        <>
                          <span className="rs-pct">{pct}%</span>
                          <Button
                            variant="outline"
                            aria-label={`Cancel ${p.name}`}
                            onClick={() => cancel(job.id)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          {p.state !== 'installed' && (
                            <Button
                              variant="secondary"
                              busy={starting.has(p.id)}
                              aria-label={`${failed ? 'Try again' : p.state === 'update' ? 'Update' : 'Install'} ${p.name}`}
                              onClick={() => void install(p.id)}
                            >
                              {failed ? 'Try again' : p.state === 'update' ? 'Update' : 'Install'}
                            </Button>
                          )}
                          {p.state !== 'none' && (
                            <Button
                              variant="ghost"
                              aria-label={`Remove ${p.name}`}
                              onClick={() =>
                                void run(`remove-${p.id}`, async () => {
                                  await api.removePack(p.id)
                                  setMine(({ [p.id]: _gone, ...rest }) => rest)
                                  packs.reload()
                                })
                              }
                            >
                              Remove
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                    {active && (
                      <div
                        role="progressbar"
                        aria-label={`Installing ${p.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        className="rs-bar"
                      >
                        <i style={{ transform: `scaleX(${pct / 100})` }} />
                      </div>
                    )}
                    <Strip api={api} pack={p} />
                    {failed && (
                      <p role="alert" className="rs-fail">
                        <strong>{failed.message}</strong> {failed.hint}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>
      <section
        aria-labelledby="rs-mine"
        className="rs-mine"
        data-over={over || undefined}
        onDragEnter={(e) => {
          e.preventDefault()
          dragDepth.current += 1
          setOver(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setOver(false)
        }}
        onDragEnd={() => {
          dragDepth.current = 0
          setOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          dragDepth.current = 0
          setOver(false)
          void addFiles(e.dataTransfer.files)
        }}
      >
        <div className="rs-head">
          <h2 id="rs-mine">Your files</h2>
          <Button
            variant="secondary"
            busy={adding}
            icon={<Plus size={18} aria-hidden="true" />}
            onClick={() => file.current?.click()}
          >
            Add files
          </Button>
          <input
            ref={file}
            type="file"
            multiple
            accept={ACCEPT}
            aria-label="Add files"
            aria-hidden="true"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              void addFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
        {addError && (
          <p role="alert" className="rs-fail">
            {addError}
          </p>
        )}
        {media.error != null && !media.data ? (
          <LoadError error={media.error} onRetry={media.reload} />
        ) : !media.data ? (
          <Rows label="Loading your files" n={2} />
        ) : !media.data.media.length ? (
          <p className="rs-empty">Drop files here</p>
        ) : (
          <ul aria-label="Your files">
            {media.data.media.map((m) => {
              const I = KIND_ICON[m.kind] ?? FileIcon
              return (
                <li key={m.id} className="rs-file">
                  <I size={20} aria-hidden="true" />
                  <span>{m.name}</span>
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${m.name}`}
                    onClick={() => void removeFile(m.id)}
                  >
                    Remove
                  </Button>
                  {kept[m.id] && (
                    <p role="alert" className="rs-fail">
                      {kept[m.id]}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

const STRIP = 6

/** A few of an installed pack's pictures, when it has any. */
function Strip({ api, pack }: { api: ReelsApi; pack: PackView }) {
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  const shown = pack.assets
    .filter((a) => (a.kind === 'sticker' || a.kind === 'overlay') && !a.sprite)
    .filter((a) => /\.(png|jpe?g|webp|gif|svg)$/i.test(a.path) && !broken.has(a.path))
    .slice(0, STRIP)
    .map((a) => ({ ...a, url: api.packUrl(pack.id, a.path) }))
    .filter((a) => a.url)
  if (!shown.length) return null
  return (
    <ul className="rs-strip" aria-label={`In ${pack.name}`}>
      {shown.map((a) => (
        <li key={a.path} data-kind={a.kind}>
          <img
            src={a.url!}
            alt={a.title}
            width={40}
            height={40}
            loading="lazy"
            onError={() => setBroken((b) => new Set(b).add(a.path))}
          />
        </li>
      ))}
    </ul>
  )
}

function Rows({ label, n }: { label: string; n: number }) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rs-row">
          <div className="rs-what">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-2 h-3 w-56" />
          </div>
          <Skeleton className="h-10 w-24" />
        </div>
      ))}
    </div>
  )
}
