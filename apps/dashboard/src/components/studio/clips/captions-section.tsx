// Captions: made by the speech model already on this computer (nothing is sent anywhere), read
// back as a list to fix, saved beside the clip as .srt, exported, or burned into a copy.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ClosedCaptioning, DownloadSimple, Plus, Trash } from '@phosphor-icons/react'
import {
  cuesProblem,
  jobActive,
  renderSrt,
  type Clip,
  type ClipJob,
  type ClipsApi,
  type Cue,
} from '@ferrocast/api'
import { Button, IconButton, InfoTip, Skeleton, cx, toast } from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { useAction } from '../../../lib/hooks'
import { saveBlob } from '../common'
import { JobRow } from './jobs-panel'
import { TimeInput } from './time-input'

const same = (a: Cue[], b: Cue[]) => JSON.stringify(a) === JSON.stringify(b)

/** Captions typed and not saved: `save` → whether it worked (null: they have a mistake). */
export type UnsavedCaptions = { save: (() => Promise<boolean>) | null }

export function CaptionsSection({
  api,
  clip,
  jobs,
  playhead,
  ffmpegReady,
  onStarted,
  onChanged,
  onSeek,
  unsavedRef,
}: {
  api: ClipsApi
  clip: Clip
  jobs: ClipJob[]
  playhead: () => number | null
  ffmpegReady: boolean
  /** A job began (burning): the dialog closes to show it. */
  onStarted: () => void
  /** The captions were saved or made (the library shows its "Captions" mark). */
  onChanged: () => void
  /** Seeks the preview video when clicking or editing a caption row. */
  onSeek?: (ms: number) => void
  /** Filled while there are unsaved captions, so the window can ask before it closes. */
  unsavedRef?: RefObject<UnsavedCaptions | null>
}) {
  const { busy, run } = useAction()
  const [saved, setSaved] = useState<Cue[] | null>(null)
  const [draft, setDraft] = useState<Cue[]>([])
  const [error, setError] = useState<unknown>(null)
  const [making, setMaking] = useState<string | null>(null)
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const [timeErr, setTimeErr] = useState<{ at: number; message: string } | null>(null)
  // What the draft is now, so a read that comes back late can tell whether it was edited meanwhile.
  const draftNow = useRef<Cue[]>([])
  // Only the newest read counts: after a rename, one for the old file name may still fail.
  const readNo = useRef(0)
  const load = useCallback(() => {
    const no = ++readNo.current
    setError(null)
    const before = JSON.stringify(draftNow.current)
    api
      .captions(clip.id)
      .then((r) => {
        if (no !== readNo.current) return
        setSaved(r.cues)
        // Only over a draft that is still what it was when the read began: words typed while it
        // was on its way are kept (and still read as unsaved).
        // So are unsaved words when a rename makes it read again.
        if (!dirtyRef.current && JSON.stringify(draftNow.current) === before) setDraft(r.cues)
      })
      .catch((e: unknown) => {
        if (no === readNo.current) setError(e)
      })
  }, [api, clip.id])
  useEffect(load, [load])
  // A captions job already running for this clip (the clip was closed and opened again while it
  // worked) is picked up, so its result shows without opening the clip a third time.
  const stem = clip.id.replace(/\.[^.]+$/, '')
  const running = jobs.find(
    (j) =>
      j.kind === 'captions' &&
      jobActive(j) &&
      (j.label === `Captions for ${stem}` || j.label === `Captions for ${clip.name}`),
  )
  useEffect(() => {
    if (making === null && running) setMaking(running.id)
  }, [making, running])
  // The speech model's job: the captions appear when it is done, its trouble is said in place.
  const makingJob = making ? jobs.find((j) => j.id === making) : undefined
  const state = makingJob?.state
  useEffect(() => {
    if (state === 'done') {
      setMaking(null)
      // Not over words being typed meanwhile ("Write them myself" while the job ran).
      if (!dirtyRef.current) load()
      onChanged()
    } else if (state === 'cancelled') setMaking(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  draftNow.current = draft
  const dirty = saved !== null && !same(saved, draft)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const problem = useMemo(() => cuesProblem(draft), [draft])
  const set = (i: number, patch: Partial<Cue>) =>
    setDraft((d) => d.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const add = () => {
    const at = Math.round(playhead() ?? draft.at(-1)?.end_ms ?? 0)
    const next = [...draft, { start_ms: at, end_ms: at + 2000, text: '' }].sort(
      (a, b) => a.start_ms - b.start_ms,
    )
    setDraft(next)
  }
  const save = async () => {
    const sent = draft
    const r = await run('save', () => api.saveCaptions(clip.id, sent), {
      success: 'Captions saved.',
    })
    if (r) {
      setSaved(r.cues)
      // Typing went on while it saved: those newer words stay (and it still says unsaved).
      setDraft((now) => (same(now, sent) ? r.cues : now))
      onChanged()
    }
    // Whether everything typed is saved now, the words typed meanwhile included.
    return Boolean(r) && same(draftNow.current, sent)
  }
  if (unsavedRef) unsavedRef.current = dirty ? { save: problem === null ? save : null } : null
  const make = async () => {
    const job = await run('make', () => api.makeCaptions(clip.id))
    if (job) {
      setMaking(job.id)
      onStarted()
    }
  }
  const burn = async () => {
    const job = await run('burn', () => api.burnCaptions(clip.id))
    if (job) {
      toast({
        tone: 'info',
        message: 'Burning the captions into a new copy.',
        hint: 'Watch it under Working on.',
      })
      onStarted()
    }
  }
  if (error != null) {
    return (
      <div className="cw-pn">
        <LoadError error={error} onRetry={load} />
      </div>
    )
  }
  if (saved === null) {
    return (
      <>
        <div className="cw-pn" aria-label="Loading the captions">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        </div>
        <div className="cw-sd-act" aria-hidden="true">
          <div className="cw-act-row">
            <Skeleton className="h-10 w-28" />
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
      </>
    )
  }
  if (saved.length === 0 && draft.length === 0) {
    return (
      <>
        <div className="cw-pn">
          <div className="flex flex-col items-start gap-3">
            {makingJob && makingJob.state !== 'done' ? (
              <ul className="w-full" aria-label="Making captions">
                <JobRow
                  job={makingJob}
                  compact
                  plainKind
                  onCancel={(id) => void api.cancelJob(id).then(onStarted)}
                  {...(makingJob.state === 'failed' ? { onDismiss: () => setMaking(null) } : {})}
                />
              </ul>
            ) : (
              <>
                <ClosedCaptioning size={28} className="text-text-3" aria-hidden="true" />
                <p className="flex items-center gap-1 text-[15.5px] font-bold text-text">
                  No captions yet
                  <InfoTip label="About making captions">
                    Ferrocast writes down what was said with the speech model on this computer.
                    Nothing is uploaded. You can fix the words before you use them.
                  </InfoTip>
                </p>
              </>
            )}
          </div>
        </div>
        <div className="cw-sd-act">
          <div className="cw-act-row">
            <Button
              variant="outline"
              className="cw-btn-q"
              icon={<ClosedCaptioning size={17} aria-hidden="true" />}
              busy={
                busy === 'make' ||
                (makingJob !== undefined &&
                  (makingJob.state === 'queued' || makingJob.state === 'running'))
              }
              disabled={!ffmpegReady}
              onClick={() => void make()}
            >
              Make captions
            </Button>
            <Button
              variant="outline"
              className="cw-btn-q"
              icon={<Plus size={16} aria-hidden="true" />}
              onClick={add}
            >
              Write them myself
            </Button>
          </div>
        </div>
      </>
    )
  }
  const shownError = timeErr?.message ?? problem
  return (
    <>
      <div className="cw-pn">
        <div className="flex flex-col gap-3">
          <ol className="cw-cap" aria-label="Captions">
            {draft.map((c, i) => (
              <li
                key={i}
                className={cx('cw-cap-item', activeIdx === i && 'is-on')}
                onClick={(e) => {
                  if ((e.target as Element | null)?.closest('button, input, textarea')) return
                  setActiveIdx(i)
                  onSeek?.(c.start_ms)
                }}
              >
                <div className="cw-cap-times">
                  <TimeInput
                    compact
                    className="cw-cap-time-input"
                    label={`Caption ${i + 1} starts`}
                    value={c.start_ms}
                    onError={(m) => setTimeErr(m === null ? null : { at: i, message: m })}
                    onCommit={(ms) => {
                      setTimeErr(null)
                      set(i, { start_ms: ms })
                    }}
                  />
                  <span className="cw-to" aria-hidden="true">
                    to
                  </span>
                  <TimeInput
                    compact
                    className="cw-cap-time-input"
                    label={`Caption ${i + 1} ends`}
                    value={c.end_ms}
                    onError={(m) => setTimeErr(m === null ? null : { at: i, message: m })}
                    onCommit={(ms) => {
                      setTimeErr(null)
                      set(i, { end_ms: ms })
                    }}
                  />
                  <IconButton
                    label={`Delete caption ${i + 1}`}
                    size="sm"
                    className="cw-cap-del ml-auto"
                    onClick={() => {
                      setDraft((d) => d.filter((_, j) => j !== i))
                      setTimeErr((e) => (e && e.at >= i ? null : e))
                    }}
                  >
                    <Trash size={16} aria-hidden="true" />
                  </IconButton>
                </div>
                <textarea
                  aria-label={`Caption ${i + 1} words`}
                  value={c.text}
                  rows={2}
                  maxLength={300}
                  onFocus={() => {
                    setActiveIdx(i)
                    onSeek?.(c.start_ms)
                  }}
                  onChange={(e) => set(i, { text: e.target.value })}
                  className="cw-cap-words"
                />
              </li>
            ))}
          </ol>
          {shownError && (
            <p role="alert" className="text-[14px] font-semibold text-danger">
              {shownError}
            </p>
          )}
        </div>
      </div>
      <div className="cw-sd-act">
        <div className="cw-act-row">
          <Button
            variant="outline"
            className="cw-btn-q"
            busy={busy === 'save'}
            disabled={!dirty || problem !== null}
            onClick={() => void save()}
          >
            Save captions
          </Button>
          <Button
            variant="outline"
            className="cw-btn-q"
            busy={busy === 'burn'}
            disabled={dirty || saved.length === 0 || !ffmpegReady}
            title={dirty ? 'Save the captions first.' : undefined}
            onClick={() => void burn()}
          >
            Burn into a copy
          </Button>
          <Button
            variant="outline"
            className="cw-btn-q"
            icon={<DownloadSimple size={16} aria-hidden="true" />}
            disabled={problem !== null || draft.length === 0}
            onClick={() =>
              saveBlob(
                new Blob([renderSrt(draft)], { type: 'application/x-subrip' }),
                `${clip.name}.srt`,
              )
            }
          >
            Export .srt
          </Button>
          <Button
            variant="outline"
            className="cw-btn-q"
            icon={<Plus size={16} aria-hidden="true" />}
            onClick={add}
          >
            Add
          </Button>
          <InfoTip label="About captions" above>
            {dirty ? 'Unsaved changes. ' : 'Saved beside the clip as .srt. '}
            Burning makes a new copy with the words in the picture; the clip stays as it is.
          </InfoTip>
        </div>
      </div>
    </>
  )
}
