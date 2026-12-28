// Opt-in stream reports (docs/plan/STREAM-REPORTS.md): PC-only client types, guards, and API.
// Off until a yes; never controlled by general settings, phones, or API keys.

import type { FerroClient } from './client'

export type StreamReportsChoice = 'unset' | 'on' | 'off'
export type StreamReportsDecision = 'on' | 'off'

export interface StreamReportPreview {
  /** 32-hex `report_id` of the newest stream report waiting on this PC. */
  id: string
  /** Exact pretty-printed JSON that would be sent. Plain text only: never render as HTML. */
  text: string
}

/** `GET /api/v1/stream-reports` and `PUT /api/v1/stream-reports/choice`. */
export interface StreamReportsState {
  choice: StreamReportsChoice
  ask: boolean
  report: StreamReportPreview | null
  forgetting: boolean
}

/** Live WebSocket frame `{ v: 1, type: 'stream_reports', data: { ask } }` when due. */
export interface StreamReportsFrame {
  v: 1
  type: 'stream_reports'
  data: { ask: boolean }
}

/** Whether `v` is one of the documented `choice` values. */
export function isStreamReportsChoice(v: unknown): v is StreamReportsChoice {
  return v === 'unset' || v === 'on' || v === 'off'
}

/** Whether `v` is a valid answer for `PUT /api/v1/stream-reports/choice`. */
export function isStreamReportsDecision(v: unknown): v is StreamReportsDecision {
  return v === 'on' || v === 'off'
}

/** Runtime shape check for `stream_reports` live WebSocket frame payloads. */
export function isStreamReportsFrameData(v: unknown): v is { ask: boolean } {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  return typeof (v as { ask?: unknown }).ask === 'boolean'
}

export function streamReportsApi(c: FerroClient) {
  return {
    get: () => c.request<StreamReportsState>('GET', '/api/v1/stream-reports'),
    asked: () => c.request<void>('POST', '/api/v1/stream-reports/asked'),
    setChoice: (choice: StreamReportsDecision, reportId: string | null = null) =>
      c.request<StreamReportsState>('PUT', '/api/v1/stream-reports/choice', {
        choice,
        report_id: reportId,
      }),
  }
}
