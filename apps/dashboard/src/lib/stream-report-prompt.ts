// Rules for the "Share how your streams run?" prompt (opt-in stream reports).
// Shown once after the first stream ends, only on the PC's own window, never while live,
// never over another dialog, and always after the crash report question if both wait.

import {
  ApiError,
  crashReportsApi,
  type FerroClient,
  type Status,
  type StreamReportPreview,
  type StreamReportsState,
} from '@ferrocast/api'
import type { Connection } from './boot'
import { shouldAsk as shouldAskCrash } from './crash-prompt'

/** Sent on `window` after the prompt saves a choice so an open Settings page reloads. */
export const STREAM_REPORTS_EVENT = 'fc-stream-reports-change'

export const STREAM_PROMPT_TITLE = 'Share how your streams run?'
export const STREAM_PROMPT_BODY =
  'It helps us fix dropped frames and crashes. Never your name, channel or chat.'

/** How often a waiting prompt rechecks when blocked by another dialog or the crash prompt. */
export const STREAM_PROMPT_RETRY_MS = 1000

/** What a stream report holds, how long it is kept and how to take the yes back. */
export const STREAM_REPORTS_POLICY = 'https://ferrocast.clearcraftlabs.com/privacy/#stream-reports'

/**
 * Only the PC's own window is asked: the desktop app (and the demo, its stand-in).
 * Linked browsers, phones, and cloud mode never are (same rule as `crashPromptAllowed`).
 */
export function streamPromptAllowed(conn: Connection | null | undefined): boolean {
  if (!conn || conn.remote || conn.cloud) return false
  return conn.mode === 'desktop' || conn.mode === 'demo'
}

/** An engine without the routes (404), or one that won't let this window use them (403). */
export function reportsUnavailable(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 403)
}

/** True when any platform or Go live stream is currently live on air. */
export function isStreamingLive(s: {
  status: Pick<Status, 'live'> | null
  studio?: { golive?: { live: boolean; vertical_live?: boolean } | undefined }
  goliveView?: { live: boolean; vertical_live?: boolean } | null
}): boolean {
  if (Object.values(s.status?.live ?? {}).some(Boolean)) return true
  const g = s.studio?.golive ?? s.goliveView
  return g?.live === true || g?.vertical_live === true
}

/** Whether the returned stream-reports state wants the prompt shown now. */
export function shouldOpenStreamPrompt(
  state: StreamReportsState | null | undefined,
): state is StreamReportsState & { ask: true; report: StreamReportPreview } {
  return Boolean(state && state.ask === true && state.choice === 'unset' && state.report !== null)
}

/** Whether another modal dialog is currently open. */
export function otherDialogOpen(): boolean {
  return document.querySelector('dialog[open]') !== null
}

/**
 * Whether the crash report question still waits to ask on this start, so the stream report
 * question always opens after it if both wait.
 */
export async function crashPromptWaiting(client: FerroClient): Promise<boolean> {
  if (typeof client.request !== 'function' || typeof client.settings !== 'function') return false
  try {
    const pending = await crashReportsApi(client).pending()
    if (!pending || pending.pending !== true) return false
    const setting = (await client.settings()).crash_reports
    return shouldAskCrash(pending, setting)
  } catch {
    return false
  }
}
