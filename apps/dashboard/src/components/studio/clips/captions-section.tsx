// Captions: made by the speech model already on this computer (nothing is sent anywhere), read
// back as a list to fix, saved beside the clip as .srt, exported, or burned into a copy.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import {
  ArrowCounterClockwise,
  ClosedCaptioning,
  DownloadSimple,
  MagnifyingGlass,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react'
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
const MAX_UNDO = 50

function findSpeakingIndex(cues: readonly Cue[], ms: number | null): number | null {
  if (ms === null || !Number.isFinite(ms)) return null
  const idx = cues.findIndex((c) => ms >= c.start_ms && ms < c.end_ms)
  return idx >= 0 ? idx : null
}

/** Captions typed and not saved: `save` → whether it worked (null: they have a mistake). */
export type UnsavedCaptions = { save: (() => Promise<boolean>) | null }

export function CaptionsSection({
  api,
  clip,
  jobs,
  playhead,
  subscribeTime,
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
  subscribeTime?: (fn: (ms: number) => void) => () => void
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
  const [undoStack, setUndoStack] = useState<Cue[][]>([])
  const [find, setFind] = useState('')
  const [width, setWidth] = useState(0)
  const [error, setError] = useState<unknown>(null)
  const [making, setMaking] = useState<string | null>(null)
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null)
  const [timeErr, setTimeErr] = useState<{ at: number; message: string } | null>(null)
  const [pendingFocus, setPendingFocus] = useState<{ index: number; pos?: number } | null>(null)

  const draftNow = useRef<Cue[]>([])
  const dirtyUndoPushedRef = useRef(false)
  const listScrollRef = useRef<HTMLDivElement>(null)
  const taRefs = useRef(new Map<number, HTMLTextAreaElement>())
  const sizedFor = useRef(new WeakMap<HTMLTextAreaElement, string>())
  const scrollTriggerRef = useRef(false)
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
        if (!dirtyRef.current && JSON.stringify(draftNow.current) === before) {
          setDraft(r.cues)
          setUndoStack([])
        }
      })
      .catch((e: unknown) => {
        if (no === readNo.current) setError(e)
      })
  }, [api, clip.id])
  useEffect(load, [load])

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

  const makingJob = making ? jobs.find((j) => j.id === making) : undefined
  const state = makingJob?.state
  useEffect(() => {
    if (state === 'done') {
      setMaking(null)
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

  // Track live playback position and highlight + keep speaking line in view without causing
  // extra renders in ClipDialog.
  useEffect(() => {
    const syncAt = (ms: number | null) => {
      const next = findSpeakingIndex(draftNow.current, ms)
      setSpeakingIdx((prev) => {
        if (prev !== next && next !== null) scrollTriggerRef.current = true
        return prev === next ? prev : next
      })
    }
    syncAt(playhead())
    if (!subscribeTime) return
    return subscribeTime((ms) => syncAt(ms))
  }, [playhead, subscribeTime, draft])

  useEffect(() => {
    if (speakingIdx === null || !scrollTriggerRef.current) return
    scrollTriggerRef.current = false
    const row = listScrollRef.current?.querySelector<HTMLElement>(`[data-cue="${speakingIdx}"]`)
    if (!row) return
    // Set by the clip window from the app's own setting and the computer's.
    const reduced = row.closest('[data-reduced-motion]') !== null
    row.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }, [speakingIdx])

  const pushUndo = useCallback((snapshot: Cue[]) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), snapshot.map((c) => ({ ...c }))])
  }, [])

  const applyDraft = useCallback(
    (next: Cue[], recordUndo = true) => {
      if (recordUndo) pushUndo(draftNow.current)
      setDraft(next)
    },
    [pushUndo],
  )

  const undo = () => {
    setUndoStack((prev) => {
      const last = prev.at(-1)
      if (!last) return prev
      dirtyUndoPushedRef.current = false
      setTimeErr(null)
      setDraft(last)
      return prev.slice(0, -1)
    })
  }

  const setCue = (i: number, patch: Partial<Cue>, recordUndo = false) => {
    if (recordUndo) pushUndo(draftNow.current)
    setDraft((d) => d.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  }

  const add = () => {
    const at = Math.round(playhead() ?? draft.at(-1)?.end_ms ?? 0)
    const next = [...draft, { start_ms: at, end_ms: at + 2000, text: '' }].sort(
      (a, b) => a.start_ms - b.start_ms,
    )
    const insertedAt = next.findIndex((c) => c.start_ms === at && c.text === '')
    dirtyUndoPushedRef.current = false
    applyDraft(next)
    setFind('')
    if (insertedAt >= 0) {
      setActiveIdx(insertedAt)
      setPendingFocus({ index: insertedAt, pos: 0 })
    }
  }

  const handleCueKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, idx: number) => {
    const ta = e.currentTarget
    const c = draft[idx]
    if (!c) return
    // Enter and Backspace belong to the keyboard while it puts a word together (Hindi, Japanese).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      dirtyUndoPushedRef.current = false
      const pos = ta.selectionStart ?? c.text.length
      const selEnd = ta.selectionEnd ?? pos
      const next = [...draft]
      let targetIdx: number
      let seekMs: number

      // A new line takes the free time beside this one, or a part of this one's.
      const half = Math.min(1000, Math.floor((c.end_ms - c.start_ms) / 2))
      if (pos === 0 && selEnd === 0 && c.text.length > 0) {
        const free = c.start_ms - (draft[idx - 1]?.end_ms ?? 0)
        const ps = free >= 300 ? c.start_ms - Math.min(2000, free) : c.start_ms
        const pe = free >= 300 ? c.start_ms : c.start_ms + half
        next[idx] = { ...c, start_ms: pe }
        next.splice(idx, 0, { start_ms: ps, end_ms: pe, text: '' })
        targetIdx = idx
        seekMs = ps
      } else if (pos >= c.text.length && selEnd >= c.text.length) {
        const free = (draft[idx + 1]?.start_ms ?? Infinity) - c.end_ms
        const ns = free >= 300 ? c.end_ms : c.end_ms - half
        const ne = free >= 300 ? ns + Math.min(2500, free) : c.end_ms
        next[idx] = { ...c, end_ms: ns }
        next.splice(idx + 1, 0, { start_ms: ns, end_ms: ne, text: '' })
        targetIdx = idx + 1
        seekMs = ns
      } else {
        const before = c.text.slice(0, pos).trimEnd()
        const after = c.text.slice(selEnd).trimStart()
        const dur = c.end_ms - c.start_ms
        const least = Math.min(200, Math.floor(dur / 2))
        const ratio = c.text.length ? pos / c.text.length : 0.5
        const mid = c.start_ms + Math.max(least, Math.min(dur - least, Math.round(dur * ratio)))
        next[idx] = { ...c, text: before, end_ms: mid }
        next.splice(idx + 1, 0, {
          start_ms: mid,
          end_ms: c.end_ms,
          text: after,
        })
        targetIdx = idx + 1
        seekMs = mid
      }
      setTimeErr(null)
      setFind('')
      applyDraft(next)
      setActiveIdx(targetIdx)
      setPendingFocus({ index: targetIdx, pos: 0 })
      onSeek?.(seekMs)
      return
    }

    if (e.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0 && idx > 0) {
      e.preventDefault()
      dirtyUndoPushedRef.current = false
      const prev = draft[idx - 1]!
      const sep =
        prev.text && c.text && !prev.text.endsWith(' ') && !c.text.startsWith(' ') ? ' ' : ''
      const joinPos = prev.text.length + sep.length
      const next = [...draft]
      next[idx - 1] = {
        ...prev,
        text: prev.text + sep + c.text,
        end_ms: Math.max(prev.end_ms, c.end_ms),
      }
      next.splice(idx, 1)
      setTimeErr(null)
      applyDraft(next)
      setActiveIdx(idx - 1)
      setPendingFocus({ index: idx - 1, pos: joinPos })
      onSeek?.(prev.start_ms)
    }
  }

  // The window became wider or narrower, or was hidden: the words wrap differently.
  const listShown = saved !== null && (saved.length > 0 || draft.length > 0)
  useEffect(() => {
    const list = listScrollRef.current
    if (!list || typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(() => setWidth(list.clientWidth))
    ro.observe(list)
    return () => ro.disconnect()
  }, [listShown])

  useLayoutEffect(() => {
    // Only the lines whose words changed, all read together: a long clip has hundreds.
    const changed = [...taRefs.current.values()].filter(
      (ta) => sizedFor.current.get(ta) !== `${width} ${ta.value}`,
    )
    for (const ta of changed) ta.style.height = 'auto'
    const heights = changed.map((ta) => ta.scrollHeight)
    changed.forEach((ta, i) => {
      ta.style.height = `${Math.max(24, heights[i]!)}px`
      sizedFor.current.set(ta, `${width} ${ta.value}`)
    })
    if (!pendingFocus) return
    const target = taRefs.current.get(pendingFocus.index)
    if (target) {
      target.focus()
      if (pendingFocus.pos !== undefined) {
        const p = Math.min(pendingFocus.pos, target.value.length)
        target.setSelectionRange(p, p)
      }
    }
    setPendingFocus(null)
  }, [draft, find, pendingFocus, width])

  const save = async () => {
    const sent = draft
    const r = await run('save', () => api.saveCaptions(clip.id, sent), {
      success: 'Captions saved.',
    })
    if (r) {
      setSaved(r.cues)
      setDraft((now) => (same(now, sent) ? r.cues : now))
      onChanged()
    }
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
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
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

  const needle = find.trim().toLowerCase()
  const indexedRows = draft.map((cue, index) => ({ cue, index }))
  const filteredRows = needle
    ? indexedRows.filter((r) => r.cue.text.toLowerCase().includes(needle))
    : indexedRows
  const shownError = timeErr?.message ?? problem

  return (
    <>
      <div className="cw-cap-tools">
        <div className="cw-find-box">
          <MagnifyingGlass size={14} className="cw-find-ic" aria-hidden="true" />
          <input
            type="search"
            data-keep-placeholder
            aria-label="Find captions"
            placeholder="Find"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            className="cw-find-input"
          />
          {find && (
            <button
              type="button"
              aria-label="Clear find"
              onClick={() => setFind('')}
              className="cw-find-clr"
            >
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </div>
        {needle && (
          <span
            data-testid="captions-match-count"
            className="cw-cap-match"
            aria-live="polite"
            title={`${filteredRows.length} matches`}
          >
            {filteredRows.length}
          </span>
        )}
        <Button
          variant="outline"
          size="sm"
          className="cw-btn-q cw-cap-add-btn"
          icon={<Plus size={14} aria-hidden="true" />}
          onClick={add}
        >
          Add
        </Button>
        <IconButton
          label="Undo captions"
          size="sm"
          className="cw-btn-q cw-cap-undo-btn"
          disabled={undoStack.length === 0}
          onClick={undo}
        >
          <ArrowCounterClockwise size={15} aria-hidden="true" />
        </IconButton>
      </div>

      <div ref={listScrollRef} className="cw-pn cw-cap-pn">
        {filteredRows.length === 0 ? (
          <div className="cw-cap-no-match">
            <p className="text-[14px] font-semibold text-text-2">No matching lines</p>
            <Button variant="outline" size="sm" className="cw-btn-q" onClick={() => setFind('')}>
              Clear find
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ol className="cw-cap" aria-label="Captions">
              {filteredRows.map(({ cue: c, index: i }) => {
                const isSpeaking = speakingIdx === i
                return (
                  <li
                    key={i}
                    data-cue={i}
                    aria-current={isSpeaking ? 'time' : undefined}
                    className={cx(
                      'cw-cap-item',
                      isSpeaking && 'is-speaking',
                      activeIdx === i && 'is-on',
                    )}
                    onClick={(e) => {
                      if ((e.target as Element | null)?.closest('button, input')) return
                      setActiveIdx(i)
                      onSeek?.(c.start_ms)
                    }}
                  >
                    <div className="cw-cap-times">
                      <TimeInput
                        compact
                        className="cw-cap-time-input cw-cap-time-start"
                        label={`Caption ${i + 1} starts`}
                        value={c.start_ms}
                        onError={(m) => setTimeErr(m === null ? null : { at: i, message: m })}
                        onCommit={(ms) => {
                          setTimeErr(null)
                          dirtyUndoPushedRef.current = false
                          setCue(i, { start_ms: ms }, true)
                        }}
                      />
                      <TimeInput
                        compact
                        className="cw-cap-time-input cw-cap-time-end"
                        label={`Caption ${i + 1} ends`}
                        value={c.end_ms}
                        onError={(m) => setTimeErr(m === null ? null : { at: i, message: m })}
                        onCommit={(ms) => {
                          setTimeErr(null)
                          dirtyUndoPushedRef.current = false
                          setCue(i, { end_ms: ms }, true)
                        }}
                      />
                    </div>
                    <div className="cw-cap-words-col">
                      <textarea
                        ref={(el) => {
                          if (el) taRefs.current.set(i, el)
                          else taRefs.current.delete(i)
                        }}
                        aria-label={`Caption ${i + 1} words`}
                        value={c.text}
                        rows={1}
                        maxLength={300}
                        onFocus={() => {
                          dirtyUndoPushedRef.current = false
                          setActiveIdx(i)
                          onSeek?.(c.start_ms)
                        }}
                        onBlur={() => {
                          dirtyUndoPushedRef.current = false
                        }}
                        onKeyDown={(e) => handleCueKeyDown(e, i)}
                        onChange={(e) => {
                          const record = !dirtyUndoPushedRef.current
                          dirtyUndoPushedRef.current = true
                          setCue(i, { text: e.target.value }, record)
                        }}
                        className="cw-cap-words"
                      />
                    </div>
                    <IconButton
                      label={`Delete caption ${i + 1}`}
                      size="sm"
                      className="cw-cap-del"
                      onClick={() => {
                        dirtyUndoPushedRef.current = false
                        applyDraft(draft.filter((_, j) => j !== i))
                        setTimeErr((e) => (e && e.at >= i ? null : e))
                      }}
                    >
                      <Trash size={14} aria-hidden="true" />
                    </IconButton>
                  </li>
                )
              })}
            </ol>
            {shownError && (
              <p role="alert" className="text-[13.5px] font-semibold text-danger">
                {shownError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="cw-sd-act">
        <div className="cw-act-row">
          <Button
            variant="primary"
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
          <InfoTip label="About captions" above>
            {dirty ? 'Unsaved changes. ' : 'Saved beside the clip as .srt. '}
            Burning makes a new copy with the words in the picture; the clip stays as it is.
          </InfoTip>
        </div>
      </div>
    </>
  )
}
