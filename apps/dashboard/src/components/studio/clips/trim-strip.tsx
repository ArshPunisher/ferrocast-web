// Always-visible bottom trim bar: filmstrip frames, two range slider handles with pointer
// capture + zero-rerender DOM updates while dragging, playhead, Start/End fields, new length,
// Exact cut checkbox with keyframe InfoTip, and Save trimmed.

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Scissors } from '@phosphor-icons/react'
import {
  MIN_TRIM_MS,
  clipLength,
  clock,
  trimProblem,
  type Clip,
  type ClipsApi,
} from '@ferrocast/api'
import { Button, InfoTip } from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { useAction } from '../../../lib/hooks'
import { TimeInput } from './time-input'

export interface TrimStripHandle {
  setPlayheadMs: (ms: number) => void
}

export interface TrimRange {
  startMs: number
  endMs: number | null
}

/** At least 1 s apart for normal clips; smaller for clips shorter than 1 s. */
export function minTrimGap(totalMs: number): number {
  if (!Number.isFinite(totalMs) || totalMs <= 0) return 0
  return totalMs >= 1000 ? 1000 : Math.min(totalMs, MIN_TRIM_MS)
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

export const TrimBar = forwardRef<
  TrimStripHandle,
  {
    api: ClipsApi
    clip: Clip
    totalMs: number | null
    probeError: unknown
    probeLoading: boolean
    onRetryProbe: () => void
    ffmpegReady: boolean
    frames: readonly (string | null)[]
    rangeRef: { current: TrimRange }
    seek: (ms: number) => void
    onStarted: () => void
    focusStripOnOpen?: boolean
  }
>(function TrimBar(
  {
    api,
    clip,
    totalMs,
    probeError,
    probeLoading,
    onRetryProbe,
    ffmpegReady,
    frames,
    rangeRef,
    seek,
    onStarted,
    focusStripOnOpen = false,
  },
  ref,
) {
  const { busy, run } = useAction()
  const [startMs, setStartMs] = useState(0)
  const [endMs, setEndMs] = useState<number | null>(null)
  const [precise, setPrecise] = useState(false)
  const [timeErrState, setTimeErrState] = useState<{
    which: 'start' | 'end'
    message: string
  } | null>(null)
  const timeErr = timeErrState?.message ?? null
  const setFieldError = (which: 'start' | 'end', message: string | null) => {
    setTimeErrState((prev) => {
      if (message) return { which, message }
      return prev?.which === which ? null : prev
    })
  }

  const outMs = endMs ?? totalMs ?? 0
  const canScrub = totalMs !== null && totalMs > 0
  const gap = totalMs !== null ? minTrimGap(totalMs) : 1000

  const stripRef = useRef<HTMLDivElement>(null)
  const startHandleRef = useRef<HTMLDivElement>(null)
  const endHandleRef = useRef<HTMLDivElement>(null)
  const cutLeftRef = useRef<HTMLDivElement>(null)
  const cutRightRef = useRef<HTMLDivElement>(null)
  const selRef = useRef<HTMLDivElement>(null)
  const playheadRef = useRef<HTMLDivElement>(null)
  const lenTextRef = useRef<HTMLSpanElement>(null)
  const startInputRef = useRef<HTMLInputElement>(null)
  const endInputRef = useRef<HTMLInputElement>(null)

  const dragRef = useRef<{
    which: 'in' | 'out'
    pointerId: number
    left: number
    width: number
    startMs: number
    outMs: number
    currentMs: number
  } | null>(null)

  // Keep shared range ref synced for video looping without forcing parent re-renders. While a
  // handle is held, the drag's own range is the newer one.
  if (!dragRef.current) rangeRef.current = { startMs, endMs }

  const totalRef = useRef(totalMs)
  totalRef.current = totalMs

  const paintPlayhead = (ms: number) => {
    const el = playheadRef.current
    const tot = totalRef.current
    if (!el || !tot || tot <= 0) return
    const pct = clamp((ms / tot) * 100, 0, 100)
    el.style.left = `${pct}%`
  }

  useImperativeHandle(ref, () => ({
    setPlayheadMs: paintPlayhead,
  }))

  const paintRangeDom = (nextStart: number, nextOut: number) => {
    const tot = totalRef.current
    if (!tot || tot <= 0) return
    const a = clamp((nextStart / tot) * 100, 0, 100)
    const b = clamp((nextOut / tot) * 100, 0, 100)

    if (cutLeftRef.current) cutLeftRef.current.style.width = `${a}%`
    if (cutRightRef.current) cutRightRef.current.style.width = `${100 - b}%`
    if (selRef.current) {
      selRef.current.style.left = `${a}%`
      selRef.current.style.right = `${100 - b}%`
    }
    if (startHandleRef.current) {
      startHandleRef.current.style.left = `${a}%`
      startHandleRef.current.setAttribute('aria-valuenow', String(Math.round(nextStart)))
      startHandleRef.current.setAttribute('aria-valuetext', clock(nextStart))
    }
    if (endHandleRef.current) {
      endHandleRef.current.style.left = `${b}%`
      endHandleRef.current.setAttribute('aria-valuenow', String(Math.round(nextOut)))
      endHandleRef.current.setAttribute('aria-valuetext', clock(nextOut))
    }
    if (lenTextRef.current) {
      lenTextRef.current.textContent = clipLength(Math.max(0, nextOut - nextStart))
    }
    if (startInputRef.current && document.activeElement !== startInputRef.current) {
      startInputRef.current.value = clock(nextStart)
    }
    if (endInputRef.current && document.activeElement !== endInputRef.current) {
      endInputRef.current.value = clock(nextOut)
    }
  }

  const commitRange = (nextStart: number, nextOut: number) => {
    setStartMs(nextStart)
    setEndMs(nextOut)
    rangeRef.current = { startMs: nextStart, endMs: nextOut }
  }

  const moveHandleTo = (
    which: 'in' | 'out',
    candidateMs: number,
    curStart: number,
    curOut: number,
  ) => {
    if (!canScrub || totalMs === null) return { nextStart: curStart, nextOut: curOut }
    if (which === 'in') {
      const nextStart = Math.round(clamp(candidateMs, 0, Math.max(0, curOut - gap)))
      return { nextStart, nextOut: curOut }
    }
    const nextOut = Math.round(clamp(candidateMs, Math.min(totalMs, curStart + gap), totalMs))
    return { nextStart: curStart, nextOut }
  }

  const onStripPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!canScrub || totalMs === null) return
    if ((e.target as Element | null)?.closest('[role="slider"]')) return
    const rect = stripRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    const targetMs = Math.round(ratio * totalMs)
    paintPlayhead(targetMs)
    seek(targetMs)
  }

  const onHandlePointerDown = (which: 'in' | 'out', e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!canScrub || totalMs === null) return
    e.stopPropagation()
    // One finger at a time: a second one would throw away what the first has moved.
    if (dragRef.current) return
    const rect = stripRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      which,
      pointerId: e.pointerId,
      left: rect.left,
      width: rect.width,
      startMs,
      outMs,
      currentMs: which === 'in' ? startMs : outMs,
    }
  }

  const onHandlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId || totalMs === null) return
    const ratio = clamp((e.clientX - drag.left) / drag.width, 0, 1)
    const rawMs = ratio * totalMs
    const { nextStart, nextOut } = moveHandleTo(drag.which, rawMs, drag.startMs, drag.outMs)
    const movedMs = drag.which === 'in' ? nextStart : nextOut
    drag.currentMs = movedMs
    rangeRef.current = { startMs: nextStart, endMs: nextOut }
    paintRangeDom(nextStart, nextOut)
    paintPlayhead(movedMs)
    seek(movedMs)
  }

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return
    dragRef.current = null
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore if pointer capture already released.
    }
    const nextStart = drag.which === 'in' ? drag.currentMs : drag.startMs
    const nextOut = drag.which === 'out' ? drag.currentMs : drag.outMs
    setTimeErrState(null)
    commitRange(nextStart, nextOut)
  }

  const onHandleKeyDown = (which: 'in' | 'out', e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!canScrub || totalMs === null) return
    const step = e.shiftKey ? 1000 : 100
    let candidate: number | null = null
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      candidate = (which === 'in' ? startMs : outMs) - step
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      candidate = (which === 'in' ? startMs : outMs) + step
    } else if (e.key === 'Home') {
      candidate = which === 'in' ? 0 : Math.min(totalMs, startMs + gap)
    } else if (e.key === 'End') {
      candidate = which === 'in' ? Math.max(0, outMs - gap) : totalMs
    }
    if (candidate === null) return
    e.preventDefault()
    const { nextStart, nextOut } = moveHandleTo(which, candidate, startMs, outMs)
    const movedMs = which === 'in' ? nextStart : nextOut
    setTimeErrState(null)
    commitRange(nextStart, nextOut)
    paintPlayhead(movedMs)
    seek(movedMs)
  }

  const keep = totalMs !== null ? Math.max(0, Math.min(outMs, totalMs) - startMs) : 0
  const startPct = canScrub && totalMs ? clamp((startMs / totalMs) * 100, 0, 100) : 0
  const endPct = canScrub && totalMs ? clamp((outMs / totalMs) * 100, 0, 100) : 100
  const problem =
    totalMs === null
      ? probeLoading && ffmpegReady
        ? null
        : "The length of this clip isn't known yet."
      : trimProblem(startMs, outMs, totalMs)

  const saveTrim = async () => {
    if (problem !== null || !ffmpegReady) return
    // A time that couldn't be read: back to that field, instead of cutting at the old time.
    if (timeErrState) {
      ;(timeErrState.which === 'start' ? startInputRef : endInputRef).current?.focus()
      return
    }
    const job = await run(
      'trim',
      () =>
        api.trim(clip.id, {
          start_ms: startMs,
          end_ms: outMs,
          precise,
        }),
      { once: true },
    )
    if (job) onStarted()
  }

  if (probeError != null && ffmpegReady && totalMs === null) {
    return (
      <div className="cw-ft" data-trim-footer>
        <LoadError error={probeError} onRetry={onRetryProbe} />
      </div>
    )
  }

  return (
    <div className="cw-ft" data-trim-footer>
      <div ref={stripRef} data-trim-strip className="cw-strip" onPointerDown={onStripPointerDown}>
        <div className="cw-strip-frames" aria-hidden="true">
          {frames.map((src, i) => (
            <div key={i} className="cw-strip-cell">
              {src && <img src={src} alt="" draggable={false} />}
            </div>
          ))}
        </div>
        <div ref={cutLeftRef} className="cw-cut cw-cut-l" style={{ width: `${startPct}%` }} />
        <div ref={cutRightRef} className="cw-cut cw-cut-r" style={{ width: `${100 - endPct}%` }} />
        <div
          ref={selRef}
          className="cw-sel"
          style={{ left: `${startPct}%`, right: `${100 - endPct}%` }}
        />
        <div ref={playheadRef} className="cw-ph" style={{ left: '0%' }} />
        <div
          ref={startHandleRef}
          className="cw-handle"
          data-handle="in"
          data-autofocus={focusStripOnOpen ? 'true' : undefined}
          role="slider"
          tabIndex={0}
          aria-label="Start"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={canScrub ? Math.max(0, outMs - gap) : 0}
          aria-valuenow={Math.round(startMs)}
          aria-valuetext={clock(startMs)}
          aria-disabled={!canScrub || undefined}
          style={{ left: `${startPct}%` }}
          onPointerDown={(e) => onHandlePointerDown('in', e)}
          onPointerMove={onHandlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={(e) => onHandleKeyDown('in', e)}
        />
        <div
          ref={endHandleRef}
          className="cw-handle"
          data-handle="out"
          role="slider"
          tabIndex={0}
          aria-label="End"
          aria-orientation="horizontal"
          aria-valuemin={canScrub && totalMs !== null ? Math.min(totalMs, startMs + gap) : 0}
          aria-valuemax={canScrub && totalMs !== null ? totalMs : 0}
          aria-valuenow={Math.round(outMs)}
          aria-valuetext={clock(outMs)}
          aria-disabled={!canScrub || undefined}
          style={{ left: `${endPct}%` }}
          onPointerDown={(e) => onHandlePointerDown('out', e)}
          onPointerMove={onHandlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={(e) => onHandleKeyDown('out', e)}
        />
      </div>

      <div className="cw-tr">
        <div className="cw-times">
          <TimeInput
            compact
            inputRef={startInputRef}
            label="Start"
            value={startMs}
            max={totalMs}
            onError={(err) => setFieldError('start', err)}
            onCommit={(ms) => {
              setFieldError('start', null)
              setStartMs(ms)
              rangeRef.current = { startMs: ms, endMs: outMs }
              seek(ms)
            }}
          />
          <span className="cw-to" aria-hidden="true">
            to
          </span>
          <TimeInput
            compact
            inputRef={endInputRef}
            label="End"
            value={outMs}
            max={totalMs}
            onError={(err) => setFieldError('end', err)}
            onCommit={(ms) => {
              setFieldError('end', null)
              setEndMs(ms)
              rangeRef.current = { startMs, endMs: ms }
              seek(ms)
            }}
          />
        </div>
        <span ref={lenTextRef} data-trim-length className="cw-len">
          {totalMs !== null ? clipLength(keep) : ''}
        </span>
        <span className="cw-sp" />
        <div className="cw-exact-wrap">
          <label className="cw-ck">
            <input
              type="checkbox"
              data-exact-cut
              checked={precise}
              onChange={(e) => setPrecise(e.target.checked)}
            />
            <span>Exact cut</span>
          </label>
          <InfoTip label="About exact cut" above>
            Off: a quick cut with no loss, starting at the nearest keyframe (up to a few seconds
            early). On: the picture is made again, so it starts exactly where you say, and takes
            longer.
          </InfoTip>
        </div>
        <Button
          variant="outline"
          className="cw-btn-q cw-save-trim"
          icon={<Scissors size={17} aria-hidden="true" />}
          busy={busy === 'trim'}
          disabled={problem !== null || !ffmpegReady || totalMs === null}
          title={!ffmpegReady ? "Trimming needs FFmpeg, which isn't installed." : undefined}
          onClick={() => void saveTrim()}
        >
          Save trimmed
        </Button>
      </div>

      {!ffmpegReady ? (
        <p role="status" className="cw-trim-msg cw-trim-err">
          FFmpeg isn&apos;t installed.
        </p>
      ) : timeErr || problem ? (
        <p role="alert" className="cw-trim-msg cw-trim-err">
          {timeErr ?? problem}
        </p>
      ) : null}
    </div>
  )
})
