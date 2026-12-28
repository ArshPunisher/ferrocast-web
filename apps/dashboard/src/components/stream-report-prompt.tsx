// "Share how your streams run?": the one calm question after the first stream ends.
// Shown once on the PC's own window when `ask` is true (at start and on the live
// `stream_reports` frame), never while live, never over another dialog, and always after
// the crash report question if both wait.

import { useEffect, useRef, useState } from 'react'
import {
  describeError,
  streamReportsApi,
  type StreamReportPreview,
  type StreamReportsDecision,
} from '@ferrocast/api'
import { Button, Dialog } from '@ferrocast/ui'
import { externalLink } from '../lib/external'
import { useLive } from '../lib/store'
import {
  STREAM_PROMPT_BODY,
  STREAM_REPORTS_POLICY,
  STREAM_PROMPT_RETRY_MS,
  STREAM_PROMPT_TITLE,
  STREAM_REPORTS_EVENT,
  crashPromptWaiting,
  isStreamingLive,
  otherDialogOpen,
  reportsUnavailable,
  shouldOpenStreamPrompt,
  streamPromptAllowed,
} from '../lib/stream-report-prompt'

interface SaveError {
  choice: StreamReportsDecision
  message: string
  hint: string | null
}

export function StreamReportPrompt() {
  const conn = useLive((s) => s.conn)
  const live = useLive(isStreamingLive)
  const streamReportsFrames = useLive((s) => s.streamReportsFrames)
  const socket = useLive((s) => s.socket)

  const allowed = streamPromptAllowed(conn)
  const client = conn?.client

  const [queued, setQueued] = useState<StreamReportPreview | null>(null)
  const [active, setActive] = useState<StreamReportPreview | null>(null)
  const [busy, setBusy] = useState<StreamReportsDecision | null>(null)
  const [saveError, setSaveError] = useState<SaveError | null>(null)

  const activeRef = useRef<StreamReportPreview | null>(null)
  activeRef.current = active
  const unavailableRef = useRef(false)
  // Asked once: an answer that was still on its way then must not bring the question back.
  const askedRef = useRef(false)

  // Reset per-connection state if the client changes.
  useEffect(() => {
    unavailableRef.current = false
    askedRef.current = false
    setQueued(null)
    setActive(null)
    setBusy(null)
    setSaveError(null)
  }, [client, allowed])

  // Check on start, when a `stream_reports` live frame arrives, and when the live connection
  // opens (a frame sent while it was down is never repeated).
  useEffect(() => {
    if (!allowed || !client || unavailableRef.current) return
    if (activeRef.current !== null) return

    let alive = true
    void streamReportsApi(client)
      .get()
      .then((res) => {
        if (!alive || activeRef.current !== null || askedRef.current) return
        if (shouldOpenStreamPrompt(res)) setQueued(res.report)
        else setQueued(null)
      })
      .catch((e: unknown) => {
        if (reportsUnavailable(e)) unavailableRef.current = true
        else console.warn('Stream report check failed', describeError(e).message)
      })

    return () => {
      alive = false
    }
  }, [allowed, client, streamReportsFrames, socket])

  // A stream started while the question was open: it steps aside and waits for the end.
  useEffect(() => {
    if (!live || active === null || busy !== null) return
    setQueued(active)
    setActive(null)
    setSaveError(null)
  }, [live, active, busy])

  // Open only when not live, no other dialog is open, and no crash report question is waiting.
  useEffect(() => {
    if (!allowed || !client || !queued || active !== null || live) return
    let alive = true
    let checking = false
    let timer: number | undefined

    const schedule = () => {
      if (!alive || timer !== undefined) return
      timer = window.setTimeout(() => {
        timer = undefined
        void tryOpen()
      }, STREAM_PROMPT_RETRY_MS)
    }

    const tryOpen = async () => {
      if (!alive || checking) return
      if (otherDialogOpen()) {
        schedule()
        return
      }
      checking = true
      try {
        const crashWaiting = await crashPromptWaiting(client)
        if (
          !alive ||
          activeRef.current !== null ||
          crashWaiting ||
          otherDialogOpen() ||
          isStreamingLive(useLive.getState())
        ) {
          if (alive && activeRef.current === null) schedule()
          return
        }
        setActive(queued)
        setQueued(null)
        setSaveError(null)
        if (askedRef.current) return
        askedRef.current = true
        void streamReportsApi(client)
          .asked()
          .catch((e: unknown) => {
            // It may ask once more after a restart; nothing is sent either way.
            console.warn('Stream report question not noted', describeError(e).message)
          })
      } finally {
        checking = false
      }
    }

    void tryOpen()
    return () => {
      alive = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [allowed, client, queued, active, live])

  if (!active || !client) return null

  const dismiss = () => {
    if (busy !== null) return
    setActive(null)
    setBusy(null)
    setSaveError(null)
  }

  const choose = async (decision: StreamReportsDecision) => {
    if (busy !== null) return
    setBusy(decision)
    setSaveError(null)
    try {
      const reportId = decision === 'on' ? active.id : null
      await streamReportsApi(client).setChoice(decision, reportId)
      window.dispatchEvent(new Event(STREAM_REPORTS_EVENT))
      setActive(null)
      setBusy(null)
      setSaveError(null)
    } catch (e) {
      const d = describeError(e)
      setBusy(null)
      setSaveError({ choice: decision, message: d.message, hint: d.hint })
    }
  }

  return (
    <Dialog
      open
      onClose={dismiss}
      size="sm"
      title={STREAM_PROMPT_TITLE}
      description={STREAM_PROMPT_BODY}
      footer={
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[200px]">
          <Button
            variant="outline"
            size="md"
            className="w-full"
            busy={busy === 'off'}
            disabled={busy !== null}
            onClick={() => void choose('off')}
          >
            No
          </Button>
          <Button
            variant="outline"
            size="md"
            className="w-full"
            busy={busy === 'on'}
            disabled={busy !== null}
            onClick={() => void choose('on')}
          >
            Yes
          </Button>
        </div>
      }
    >
      <div data-testid="stream-report-prompt" className="flex flex-col gap-3 pt-1">
        <details className="rounded-control border border-line bg-inset">
          <summary className="fc-press cursor-pointer rounded-control px-3 py-2 text-[14.5px] font-semibold text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none">
            See what’s sent
          </summary>
          {/* Plain text only: React escapes it, nothing in it is ever treated as HTML. */}
          <pre
            tabIndex={0}
            aria-label="The report, as plain text"
            data-testid="stream-report-text"
            className="m-0 max-h-[40dvh] overflow-auto border-t border-line px-3 py-2.5 font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-text-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            {active.text}
          </pre>
        </details>
        <a
          {...externalLink(STREAM_REPORTS_POLICY)}
          className="self-start text-[14px] font-semibold text-accent-text hover:underline"
        >
          Privacy policy
        </a>
        {saveError && (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-control border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <p className="m-0 font-semibold text-text">
                Couldn’t save your choice. {saveError.message}
              </p>
              {saveError.hint && <p className="m-0 mt-0.5 text-text-2">{saveError.hint}</p>}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void choose(saveError.choice)}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
