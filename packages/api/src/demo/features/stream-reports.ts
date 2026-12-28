// Demo Stream Reports (`/api/v1/stream-reports*`, PC only): tracks opt-in choice, one-time
// ask state, pretty-printed report preview, forgetting status, and `stream_reports` live frames.

import {
  isStreamReportsChoice,
  isStreamReportsDecision,
  type StreamReportPreview,
  type StreamReportsChoice,
  type StreamReportsDecision,
  type StreamReportsState,
} from '../../stream-reports'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type Routed } from './host'

const SAMPLE_BODY = {
  schema: 1,
  report_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  reporter: '0123456789abcdef0123456789abcdef',
  version: '4.5.0',
  os: 'macos',
  os_version: '15.2',
  arch: 'aarch64',
  cpu_cores: 10,
  memory_gb: 16,
  gpu: 'Apple M4',
  gpu_vendor: 'apple',
  via: 'ferrocast',
  age_days: 0,
  minutes: 95,
  end: 'normal',
  width: 1920,
  height: 1080,
  fps: 60,
  vertical: false,
  encoder: 'hardware',
  codec: 'h264',
  frames: 334800,
  late: 12,
  skipped: 0,
  engine_restarts: 0,
  source_restarts: 1,
  cpu_avg: 21,
  cpu_peak: 48,
  gpu_avg: 30,
  gpu_peak: 71,
  memory_peak_mb: 900,
  destinations: [
    {
      platform: 'twitch',
      reached: true,
      sent: 334000,
      dropped: 40,
      reconnects: 2,
      kbps_avg: 5900,
      result: 'ok',
      errors: ['network_lost'],
    },
  ],
}

export const DEMO_STREAM_REPORT: StreamReportPreview = {
  id: SAMPLE_BODY.report_id,
  text: JSON.stringify(SAMPLE_BODY, null, 2),
}

export interface DemoStreamReportsState {
  choice?: StreamReportsChoice
  asked?: boolean
  /** Pass `true` for the built-in sample report, `null` to clear, or a custom preview. */
  report?: StreamReportPreview | boolean | null
  forgetting?: boolean
  /** Simulates switching off while the relay deletion still has to finish (`forgetting: true`). */
  forgetPending?: boolean
  /** When true, `ask` is held false (never ask while streaming). */
  streaming?: boolean
  /** Broadcast a `stream_reports` live frame (`{ ask }`). */
  notify?: boolean
}

export class DemoStreamReports implements DemoFeature {
  private choice: StreamReportsChoice = 'unset'
  private asked = false
  private report: StreamReportPreview | null = null
  private forgetting = false
  private forgetPending = false
  private streaming = false

  /** Test inspection counters. */
  askedCalls = 0
  choiceCalls = 0
  lastChoice: StreamReportsDecision | null = null
  lastReportId: string | null = null
  sentReportIds: string[] = []

  constructor(private readonly broadcastLive: (frame: unknown) => void = () => {}) {}

  private isAskDue(): boolean {
    return this.choice === 'unset' && !this.asked && this.report !== null && !this.streaming
  }

  view(): StreamReportsState {
    return clone({
      choice: this.choice,
      ask: this.isAskDue(),
      report: this.report,
      forgetting: this.forgetting,
    })
  }

  setState(s: DemoStreamReportsState): void {
    if (s.choice !== undefined && isStreamReportsChoice(s.choice)) {
      this.choice = s.choice
    }
    if (s.asked !== undefined) this.asked = s.asked
    if (s.report !== undefined) {
      if (s.report === true) this.report = clone(DEMO_STREAM_REPORT)
      else if (s.report === false || s.report === null) this.report = null
      else this.report = clone(s.report)
    }
    if (s.forgetting !== undefined) this.forgetting = s.forgetting
    if (s.forgetPending !== undefined) this.forgetPending = s.forgetPending
    if (s.streaming !== undefined) this.streaming = s.streaming
    if (s.notify) {
      this.broadcastLive({
        v: 1,
        type: 'stream_reports',
        data: { ask: this.isAskDue() },
      })
    }
  }

  route(method: string, seg: string[], body?: unknown): Routed {
    if (seg[0] !== 'stream-reports') return NOT_MINE

    // GET /api/v1/stream-reports
    if (method === 'GET' && seg.length === 1) {
      return this.view()
    }

    // POST /api/v1/stream-reports/asked
    if (method === 'POST' && seg.length === 2 && seg[1] === 'asked') {
      this.asked = true
      this.askedCalls += 1
      return undefined
    }

    // PUT /api/v1/stream-reports/choice
    if (method === 'PUT' && seg.length === 2 && seg[1] === 'choice') {
      const o = requireObj(body)
      if (!isStreamReportsDecision(o.choice)) {
        throw new HttpError(400, 'invalid', 'choice: use "on" or "off".')
      }
      if (o.report_id !== undefined && o.report_id !== null && typeof o.report_id !== 'string') {
        throw new HttpError(400, 'invalid', 'report_id: use a string or null.')
      }
      const reportId = typeof o.report_id === 'string' ? o.report_id : null
      this.choiceCalls += 1
      this.lastChoice = o.choice
      this.lastReportId = reportId
      this.choice = o.choice

      if (o.choice === 'on') {
        this.forgetting = false
        if (reportId && this.report && reportId === this.report.id) {
          this.sentReportIds.push(reportId)
        }
      } else {
        this.asked = true
        this.report = null
        this.forgetting = this.forgetPending
        this.sentReportIds = []
      }
      return this.view()
    }

    return NOT_MINE
  }
}
