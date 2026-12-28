// The kept reels being made into files, then each one's way out: its folder, or YouTube.

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CheckCircle, Copy, FolderOpen, WarningCircle, YoutubeLogo } from '@phosphor-icons/react'
import {
  clipLength,
  describeError,
  jobActive,
  type Clip,
  type ClipJob,
  type ClipProbe,
  type ClipsApi,
  type ClipsOverview,
  type ReelsApi,
} from '@ferrocast/api'
import { Button, toast } from '@ferrocast/ui'
import { UploadSection } from '../../studio/clips/upload-section'
import { clipPath } from './names'
import { ReelThumb } from './queue'
import type { Jobs } from './use-jobs'
// The editor shows this list too, so it brings its own styles.
import './review.css'

export interface Export {
  reel: string
  title: string
  dur?: number
  /** The export job; null when it couldn't be started. */
  job: string | null
  /** The finished file of an export made before. */
  clip?: string | undefined
  error: { message: string; hint: string | null } | null
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast({ tone: 'ok', message: 'Path copied.' })
  } catch {
    toast({ tone: 'info', message: 'The file is at', hint: text })
  }
}

function Upload({
  api,
  clip,
  jobs,
  connected,
  onSent,
}: {
  api: ClipsApi
  clip: Clip
  jobs: Jobs
  connected: boolean
  onSent: (job: string) => void
}) {
  const [probe, setProbe] = useState<ClipProbe | null>(null)
  useEffect(() => {
    let alive = true
    api
      .probe(clip.id)
      .then((p) => alive && setProbe(p))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [api, clip.id])
  const { add, reload, jobs: all } = jobs
  // The form's own calls, noting which job is ours so the row can say how it went.
  const watched = useMemo<ClipsApi>(
    () => ({
      ...api,
      upload: async (id, input) => {
        const j = await api.upload(id, input)
        onSent(j.id)
        add(j)
        return j
      },
    }),
    [api, add, onSent],
  )
  return (
    <div className="rv-upload">
      <UploadSection
        api={watched}
        clip={clip}
        probe={probe}
        jobs={all}
        connected={connected}
        onStarted={reload}
        defaultShort
      />
    </div>
  )
}

function Row({
  item,
  job,
  library,
  api,
  reels,
  jobs,
  open,
  retrying,
  onOpen,
  onClose,
  onRetry,
}: {
  item: Export
  job: ClipJob | undefined
  library: ClipsOverview | null
  api: ClipsApi
  reels: ReelsApi
  jobs: Jobs
  open: boolean
  retrying?: boolean | undefined
  onOpen: () => void
  onClose: () => void
  onRetry: () => void
}) {
  const reduce = useReducedMotion()
  const problem =
    item.error ??
    (job?.state === 'failed'
      ? (job.error ?? { message: "Export didn't finish.", hint: null })
      : null)
  const stopped = job?.state === 'cancelled'
  const done = item.clip ?? (job?.state === 'done' ? job.output : null)
  const clip = done ? library?.clips.find((c) => c.id === done) : undefined
  const running = !!job && jobActive(job)
  const pct = Math.round((job?.progress ?? 0) * 100)

  const [sent, setSent] = useState<string | null>(null)
  const upload = jobs.jobs.find((j) => j.id === sent)
  const refused = upload?.state === 'failed' ? upload.error : null
  // Close the form once when an upload fails so the row alert isn't shown twice; allow reopening after.
  const refusedNow = !!refused
  const closedForSentRef = useRef<string | null>(null)
  useEffect(() => {
    if (!refusedNow) {
      closedForSentRef.current = null
      return
    }
    if (open && sent && closedForSentRef.current !== sent) {
      closedForSentRef.current = sent
      onClose()
    }
  }, [refusedNow, open, sent, onClose])

  const [unshown, setUnshown] = useState<{ message: string; hint: string | null } | null>(null)
  const show = () => {
    setUnshown(null)
    api.show(done!).catch((e: unknown) => setUnshown(describeError(e)))
  }
  const path = unshown && done && library ? clipPath(library.folder, done) : null
  const arrive = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 },
    animate: { opacity: 1, scale: 1 },
    transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
  }
  const said = [problem, refused, unshown].filter((m) => !!m)

  return (
    <li
      className="rv-out"
      data-export={item.reel}
      data-state={item.clip ? 'done' : (job?.state ?? 'failed')}
    >
      <div className="rv-reelrow">
        <div className="rv-poster">
          <ReelThumb api={reels} id={item.reel} />
          {running && (
            <div
              role="progressbar"
              aria-label={`Exporting ${item.title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="rv-veil"
            >
              <span>{job.state === 'queued' ? 'Waiting' : `${pct}%`}</span>
              <span className="rv-bar">
                <i style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
            </div>
          )}
        </div>
        <div className="rv-name">
          <strong>
            {done && (
              <motion.span {...arrive}>
                <CheckCircle size={20} weight="fill" className="rv-kept" aria-hidden="true" />
              </motion.span>
            )}
            {problem && <WarningCircle size={20} className="rv-bad" aria-hidden="true" />}
            {item.title}
          </strong>
          {item.dur !== undefined && <small>{clipLength(item.dur)}</small>}
        </div>
        <div className="rv-outacts">
          {running && (
            <Button variant="outline" onClick={() => jobs.cancel(job.id)}>
              Cancel
            </Button>
          )}
          {(problem || stopped) && (
            <Button variant="outline" busy={!!retrying} onClick={onRetry}>
              Try again
            </Button>
          )}
          {clip && (
            <motion.div className="rv-two" {...arrive}>
              <Button
                variant={refused ? 'primary' : 'outline'}
                icon={<FolderOpen size={18} aria-hidden="true" />}
                onClick={show}
              >
                Show in folder
              </Button>
              <Button
                variant="outline"
                aria-expanded={open}
                icon={<YoutubeLogo size={18} aria-hidden="true" />}
                onClick={onOpen}
              >
                Upload to YouTube
              </Button>
            </motion.div>
          )}
        </div>
      </div>
      {said.map((m) => (
        <p key={m.message} role="alert" className="rv-note">
          <strong>{m.message}</strong> {m.hint}
        </p>
      ))}
      {path && (
        <div className="rv-path">
          <span>{path}</span>
          <button
            type="button"
            aria-label={`Copy the path of ${item.title}`}
            onClick={() => void copy(path)}
          >
            <Copy size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      {open && clip && (
        <Upload
          api={api}
          clip={clip}
          jobs={jobs}
          connected={library?.youtube_connected ?? false}
          onSent={setSent}
        />
      )}
    </li>
  )
}

export function ExportView({
  api,
  reels,
  items,
  jobs,
  library,
  retrying,
  onRetry,
  onBack,
}: {
  api: ClipsApi
  reels: ReelsApi
  items: Export[]
  jobs: Jobs
  library: ClipsOverview | null
  retrying?: ReadonlySet<string> | undefined
  onRetry: (reel: string) => void
  onBack: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const reduce = useReducedMotion()
  return (
    <motion.section
      className="rv-exports"
      aria-labelledby="rv-exports-title"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="rv-outhead">
        <h2 id="rv-exports-title">Export</h2>
        <Button variant="outline" onClick={onBack}>
          Back to moments
        </Button>
      </div>
      {jobs.offline && (
        <p role="alert" className="rv-note">
          Can’t reach Ferrocast. Make sure the app is running.
        </p>
      )}
      <ul aria-label="Exported reels">
        {items.map((it) => (
          <Row
            key={it.reel}
            item={it}
            job={jobs.jobs.find((j) => j.id === it.job)}
            library={library}
            api={api}
            reels={reels}
            jobs={jobs}
            open={open === it.reel}
            retrying={retrying?.has(it.reel)}
            onOpen={() => setOpen((o) => (o === it.reel ? null : it.reel))}
            onClose={() => setOpen((o) => (o === it.reel ? null : o))}
            onRetry={() => onRetry(it.reel)}
          />
        ))}
      </ul>
    </motion.section>
  )
}
