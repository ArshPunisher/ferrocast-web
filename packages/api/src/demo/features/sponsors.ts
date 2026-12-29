// Demo Sponsor Desk (`crates/engine/src/sponsors/`): PC-only sponsor overlays, timer state,
// image validation (413/415/422), show/hide lifecycle, live `sponsors` frames, and self-contained HTML reports.

import {
  SPONSOR_IMAGE_TYPES,
  SPONSOR_LIMITS,
  cleanSponsorName,
  sponsorDisclosureText,
  sponsorProblem,
  type Sponsor,
  type SponsorDue,
  type SponsorInput,
  type SponsorLabel,
  type SponsorLanguage,
  type SponsorPlace,
  type SponsorPosition,
  type SponsorReport,
  type SponsorShowing,
  type SponsorSize,
  type SponsorWaiting,
  type SponsorsView,
} from '../../sponsors'
import type { LiveFrame } from '../../types'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type Routed } from './host'

type AllowedImageMime = (typeof SPONSOR_IMAGE_TYPES)[number]

/** Valid 1x1 transparent PNG used for the seeded demo sponsor. */
const DEMO_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

interface StoredImage {
  bytes: Uint8Array
  type: AllowedImageMime
}

interface ReportDetail {
  meta: SponsorReport
  perPlatform: {
    platform: string
    seconds: number
    avgViewers: number
  }[]
}

export interface DemoSponsorDeskState {
  sponsors?: Sponsor[]
  waiting?: SponsorWaiting | null
  showing?: SponsorShowing | null
  due?: SponsorDue | null
  reports?: SponsorReport[]
  hasStudio?: boolean
}

function detectImageType(head: Uint8Array): AllowedImageMime | null {
  if (
    head.length >= 8 &&
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47 &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    head.length >= 12 &&
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatDuration(sec: number): string {
  const whole = Math.max(0, Math.round(sec))
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function parseSponsorInput(raw: unknown): SponsorInput {
  const o = requireObj(raw)
  const missing = (field: string) =>
    new HttpError(400, 'invalid', `${field} is missing or has the wrong type.`)
  if (typeof o.name !== 'string') throw missing('name')
  if (typeof o.label !== 'string') throw missing('label')
  if (typeof o.language !== 'string') throw missing('language')
  if (typeof o.position !== 'string') throw missing('position')
  if (typeof o.size !== 'string') throw missing('size')
  if (o.every_min !== null && typeof o.every_min !== 'number') throw missing('every_min')
  if (typeof o.show_s !== 'number') throw missing('show_s')
  if (typeof o.enabled !== 'boolean') throw missing('enabled')
  let place: SponsorPlace | null | undefined = undefined
  if (o.place !== undefined) {
    if (o.place === null) place = null
    else if (typeof o.place === 'object' && !Array.isArray(o.place)) {
      const p = o.place as Record<string, unknown>
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.w !== 'number') {
        throw missing('place')
      }
      place = { x: p.x, y: p.y, w: p.w }
    } else {
      throw missing('place')
    }
  }
  const input: SponsorInput = {
    name: o.name,
    label: o.label as SponsorLabel,
    language: o.language as SponsorLanguage,
    position: o.position as SponsorPosition,
    size: o.size as SponsorSize,
    ...(place !== undefined ? { place } : {}),
    every_min: o.every_min,
    show_s: o.show_s,
    enabled: o.enabled,
  }
  const prob = sponsorProblem(input)
  if (prob) throw new HttpError(400, 'invalid', prob.message)
  return {
    ...input,
    name: cleanSponsorName(input.name),
  }
}

export class DemoSponsorDesk implements DemoFeature {
  private sponsors: Sponsor[]
  private images = new Map<string, StoredImage>()
  private showing: SponsorShowing | null = null
  private waiting: SponsorWaiting | null = null
  private due: SponsorDue | null = null
  private reports: ReportDetail[] = []
  private studioAvailable = true
  private nextId = 3
  private hideTimer: ReturnType<typeof setTimeout> | null = null
  private readonly sessionId = 'sess-demo-live'
  private readonly sessionStartedAt: number

  constructor(
    private readonly host: {
      broadcastLive: (frame: LiveFrame) => void
      later?: (fn: () => void, ms: number) => void
    },
    private readonly hasStudio: () => boolean = () => true,
  ) {
    const now = Date.now()
    this.sessionStartedAt = now - 25 * 60_000
    this.sponsors = [
      {
        id: 'sp-northbeam',
        name: 'Northbeam Audio',
        label: 'sponsored',
        language: 'en',
        position: 'bottom_right',
        size: 'medium',
        place: null,
        every_min: 30,
        show_s: 15,
        enabled: true,
        has_image: true,
        image_version: 1,
      },
      {
        id: 'sp-keycap',
        name: 'Keycap Guild',
        label: 'ad',
        language: 'en',
        position: 'bottom_left',
        size: 'small',
        place: null,
        every_min: null,
        show_s: 15,
        enabled: true,
        has_image: false,
        image_version: 0,
      },
    ]
    this.images.set('sp-northbeam', { bytes: DEMO_PNG, type: 'image/png' })
    this.due = { id: 'sp-northbeam', at: now + 18 * 60_000 }
    this.reports = [
      {
        meta: {
          session_id: 'sess-demo-102',
          sponsor_id: 'sp-northbeam',
          sponsor: 'Northbeam Audio',
          started_at: now - 86_400_000 - 3 * 3_600_000,
          ended_at: now - 86_400_000,
          shown: 6,
          planned: 6,
          seconds: { twitch: 720, youtube: 660, kick: 540 },
        },
        perPlatform: [
          { platform: 'Twitch', seconds: 720, avgViewers: 418 },
          { platform: 'YouTube', seconds: 660, avgViewers: 192 },
          { platform: 'Kick', seconds: 540, avgViewers: 59 },
        ],
      },
      {
        meta: {
          session_id: 'sess-demo-101',
          sponsor_id: 'sp-northbeam',
          sponsor: 'Northbeam Audio',
          started_at: now - 3 * 86_400_000 - 2 * 3_600_000,
          ended_at: now - 3 * 86_400_000,
          shown: 3,
          planned: 4,
          seconds: { twitch: 45, youtube: 45, kick: 45 },
        },
        perPlatform: [
          { platform: 'Twitch', seconds: 45, avgViewers: 394 },
          { platform: 'YouTube', seconds: 45, avgViewers: 176 },
          { platform: 'Kick', seconds: 45, avgViewers: 51 },
        ],
      },
    ]
  }

  dispose(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
  }

  setState(s: DemoSponsorDeskState): void {
    if (s.sponsors !== undefined) {
      this.sponsors = clone(s.sponsors)
      for (const sp of this.sponsors) {
        if (sp.has_image && !this.images.has(sp.id)) {
          this.images.set(sp.id, { bytes: DEMO_PNG, type: 'image/png' })
        }
        if (!sp.has_image) this.images.delete(sp.id)
      }
    }
    if (s.waiting !== undefined) this.waiting = s.waiting
    if (s.showing !== undefined) this.showing = s.showing ? { ...s.showing } : null
    if (s.due !== undefined) this.due = s.due ? { ...s.due } : null
    if (s.hasStudio !== undefined) this.studioAvailable = s.hasStudio
    if (s.reports !== undefined) {
      this.reports = s.reports.map((r) => ({
        meta: clone(r),
        perPlatform: Object.entries(r.seconds).map(([k, v]) => ({
          platform:
            k === 'twitch'
              ? 'Twitch'
              : k === 'youtube'
                ? 'YouTube'
                : k === 'kick'
                  ? 'Kick'
                  : k === 'facebook'
                    ? 'Facebook'
                    : k,
          seconds: v,
          avgViewers: k === 'twitch' ? 410 : k === 'youtube' ? 185 : 55,
        })),
      }))
    }
  }

  view(): SponsorsView {
    return clone({
      sponsors: this.sponsors,
      showing: this.showing,
      waiting: this.waiting,
      due: this.due,
    })
  }

  private emit(): void {
    this.host.broadcastLive({ v: 1, type: 'sponsors', data: this.view() })
  }

  private recomputeDue(): void {
    const timed = this.sponsors.find((s) => s.enabled && s.has_image && s.every_min !== null)
    if (!timed || timed.every_min === null) {
      this.due = null
      return
    }
    if (!this.due || this.due.id !== timed.id) {
      this.due = { id: timed.id, at: Date.now() + timed.every_min * 60_000 }
    }
  }

  private finishShowing(now: number): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
    if (!this.showing) return
    const active = this.showing
    this.showing = null
    const elapsedSec = Math.max(1, Math.round((Math.min(now, active.until) - active.since) / 1000))
    const sp = this.sponsors.find((x) => x.id === active.id)
    if (sp) {
      const existing = this.reports.find(
        (r) => r.meta.session_id === this.sessionId && r.meta.sponsor_id === sp.id,
      )
      if (existing) {
        existing.meta.shown += 1
        existing.meta.planned += 1
        for (const p of ['twitch', 'youtube', 'kick'] as const) {
          existing.meta.seconds[p] = (existing.meta.seconds[p] ?? 0) + elapsedSec
        }
        existing.meta.ended_at = null
        for (const row of existing.perPlatform) row.seconds += elapsedSec
      } else {
        this.reports.unshift({
          meta: {
            session_id: this.sessionId,
            sponsor_id: sp.id,
            sponsor: sp.name,
            started_at: this.sessionStartedAt,
            ended_at: null,
            shown: 1,
            planned: 1,
            seconds: { twitch: elapsedSec, youtube: elapsedSec, kick: elapsedSec },
          },
          perPlatform: [
            { platform: 'Twitch', seconds: elapsedSec, avgViewers: 412 },
            { platform: 'YouTube', seconds: elapsedSec, avgViewers: 188 },
            { platform: 'Kick', seconds: elapsedSec, avgViewers: 57 },
          ],
        })
      }
      if (sp.every_min !== null && sp.enabled && sp.has_image) {
        this.due = { id: sp.id, at: now + sp.every_min * 60_000 }
      }
    }
  }

  private findSponsor(id: string): Sponsor {
    const sp = this.sponsors.find((x) => x.id === id)
    if (!sp) throw new HttpError(404, 'not_found', 'That sponsor no longer exists.')
    return sp
  }

  private buildReportHtml(detail: ReportDetail): string {
    const r = detail.meta
    const sp = this.sponsors.find((x) => x.id === r.sponsor_id)
    const labelText = sp ? sponsorDisclosureText(sp.language, sp.label) : 'Sponsored'
    const discrepancy =
      r.shown < r.planned
        ? `<p class="notice">${esc(`${r.shown} of ${r.planned} planned showings completed during this stream.`)}</p>`
        : ''
    const rows = detail.perPlatform
      .map(
        (p) => `<tr>
          <td>${esc(p.platform)}</td>
          <td>${esc(formatDuration(p.seconds))} <span class="note">Measured by Ferrocast on the streamer's computer</span></td>
          <td>${esc(String(p.avgViewers))} <span class="note">Reported by ${esc(p.platform)}</span></td>
        </tr>`,
      )
      .join('\n')
    const startStr = new Date(r.started_at).toISOString()
    const endStr = r.ended_at === null ? 'Still streaming' : new Date(r.ended_at).toISOString()
    const maxSec = Math.max(0, ...Object.values(r.seconds))

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(`Sponsor Report - ${r.sponsor}`)}</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0 auto; max-width: 760px; padding: 32px 20px; line-height: 1.5; color: #18181b; background: #fafafa; }
  h1 { font-size: 1.5rem; margin: 0 0 4px; }
  .meta { color: #52525b; font-size: 0.9rem; margin: 0 0 24px; }
  .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 24px; }
  .stat { background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px 14px; }
  .stat-label { font-size: 0.78rem; color: #52525b; text-transform: uppercase; letter-spacing: 0.04em; }
  .stat-value { font-size: 1.25rem; font-weight: 600; margin-top: 2px; }
  .notice { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 12px; font-size: 0.9rem; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; overflow: hidden; margin-bottom: 24px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e4e4e7; vertical-align: top; }
  th { font-size: 0.8rem; color: #52525b; font-weight: 600; }
  .note { display: block; font-size: 0.76rem; color: #71717a; margin-top: 2px; }
  .frame { background: #18181b; color: #fafafa; border-radius: 10px; padding: 14px; }
  .frame-cap { font-size: 0.8rem; color: #a1a1aa; margin-top: 8px; }
</style>
</head>
<body>
  <h1>${esc(r.sponsor)}</h1>
  <p class="meta">Session ${esc(r.session_id)} (${esc(startStr)} to ${esc(endStr)})</p>
  <section class="summary">
    <div class="stat">
      <div class="stat-label">Showings</div>
      <div class="stat-value">${esc(`${r.shown} / ${r.planned}`)}</div>
    </div>
    <div class="stat">
      <div class="stat-label">Time shown</div>
      <div class="stat-value">${esc(formatDuration(maxSec))}</div>
      <span class="note">Measured by Ferrocast on the streamer's computer</span>
    </div>
    <div class="stat">
      <div class="stat-label">Disclosure label</div>
      <div class="stat-value">${esc(labelText)}</div>
    </div>
  </section>
  ${discrepancy}
  <table>
    <thead>
      <tr>
        <th>Platform</th>
        <th>Time shown</th>
        <th>Average viewers during showings</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <section class="frame">
    <svg viewBox="0 0 640 360" width="100%" role="img" aria-label="Captured frame during showing">
      <rect width="640" height="360" fill="#27272a" rx="6" />
      <rect x="440" y="256" width="176" height="80" fill="#3f3f46" stroke="#f97316" stroke-width="2" rx="6" />
      <text x="454" y="282" fill="#fafafa" font-size="13" font-family="system-ui, sans-serif">${esc(labelText)}</text>
      <text x="454" y="308" fill="#e4e4e7" font-size="16" font-weight="600" font-family="system-ui, sans-serif">${esc(r.sponsor)}</text>
    </svg>
    <p class="frame-cap">Program frame captured on air. Measured by Ferrocast on the streamer's computer. Other layers covering the corner cannot be detected automatically.</p>
  </section>
</body>
</html>`
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (seg[0] !== 'sponsors') return NOT_MINE

    // GET /api/v1/sponsors
    if (method === 'GET' && seg.length === 1) {
      return this.view()
    }

    // POST /api/v1/sponsors
    if (method === 'POST' && seg.length === 1) {
      if (this.sponsors.length >= SPONSOR_LIMITS.maxSponsors) {
        throw new HttpError(
          409,
          'limit_reached',
          `You can keep up to ${SPONSOR_LIMITS.maxSponsors} sponsors.`,
        )
      }
      const input = parseSponsorInput(body)
      const created: Sponsor = {
        id: `sp-${this.nextId++}`,
        name: input.name,
        label: input.label,
        language: input.language,
        position: input.position,
        size: input.size,
        place: input.place ?? null,
        every_min: input.every_min,
        show_s: input.show_s,
        enabled: input.enabled,
        has_image: false,
        image_version: 0,
      }
      this.sponsors.push(created)
      this.recomputeDue()
      this.emit()
      return new Response(JSON.stringify(clone(created)), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // POST /api/v1/sponsors/hide
    if (method === 'POST' && seg.length === 2 && seg[1] === 'hide') {
      this.finishShowing(Date.now())
      this.emit()
      return this.view()
    }

    // GET /api/v1/sponsors/reports
    if (method === 'GET' && seg.length === 2 && seg[1] === 'reports') {
      const sorted = [...this.reports]
        .sort(
          (a, b) =>
            b.meta.started_at - a.meta.started_at ||
            (b.meta.ended_at ?? Number.MAX_SAFE_INTEGER) -
              (a.meta.ended_at ?? Number.MAX_SAFE_INTEGER),
        )
        .map((r) => clone(r.meta))
      return sorted
    }

    // GET /api/v1/sponsors/reports/{session_id}/{sponsor_id}
    if (method === 'GET' && seg.length === 4 && seg[1] === 'reports') {
      const sessionId = seg[2] ?? ''
      const sponsorId = seg[3] ?? ''
      const found = this.reports.find(
        (r) => r.meta.session_id === sessionId && r.meta.sponsor_id === sponsorId,
      )
      if (!found) {
        throw new HttpError(404, 'not_found', 'That sponsor report does not exist.')
      }
      const html = this.buildReportHtml(found)
      const safeName = `${sessionId}-${sponsorId}`.replace(/[^a-zA-Z0-9._-]/g, '-')
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="sponsor-report-${safeName}.html"`,
        },
      })
    }

    // PUT /api/v1/sponsors/{id}
    if (method === 'PUT' && seg.length === 2) {
      const sp = this.findSponsor(seg[1] ?? '')
      const input = parseSponsorInput(body)
      sp.name = input.name
      sp.label = input.label
      sp.language = input.language
      sp.position = input.position
      sp.size = input.size
      sp.place = input.place === undefined ? null : input.place
      if (sp.every_min !== input.every_min && this.due?.id === sp.id) this.due = null
      sp.every_min = input.every_min
      sp.show_s = input.show_s
      sp.enabled = input.enabled
      this.recomputeDue()
      this.emit()
      return clone(sp)
    }

    // DELETE /api/v1/sponsors/{id}
    if (method === 'DELETE' && seg.length === 2) {
      const id = seg[1] ?? ''
      this.findSponsor(id)
      if (this.showing?.id === id) this.finishShowing(Date.now())
      this.sponsors = this.sponsors.filter((x) => x.id !== id)
      this.images.delete(id)
      if (this.due?.id === id) this.due = null
      this.recomputeDue()
      this.emit()
      return undefined
    }

    // PUT /api/v1/sponsors/{id}/image
    if (method === 'PUT' && seg.length === 3 && seg[2] === 'image') {
      const sp = this.findSponsor(seg[1] ?? '')
      return (async () => {
        if (
          !(body instanceof Blob) ||
          !(SPONSOR_IMAGE_TYPES as readonly string[]).includes(body.type)
        ) {
          throw new HttpError(415, 'unsupported_type', 'Sponsor pictures can be PNG, JPEG or WebP.')
        }
        if (body.size > SPONSOR_LIMITS.imageBytes) {
          throw new HttpError(413, 'too_large', 'Sponsor pictures can be up to 10 MB.')
        }
        if (body.size === 0) {
          throw new HttpError(422, 'image_unreadable', 'That picture couldn’t be read.')
        }
        const bytes = new Uint8Array(await body.arrayBuffer())
        const detected = detectImageType(bytes.subarray(0, 12))
        if (!detected) {
          throw new HttpError(422, 'image_unreadable', 'That picture couldn’t be read.')
        }
        if (detected !== (body.type as AllowedImageMime)) {
          throw new HttpError(422, 'image_unreadable', 'That picture couldn’t be read.')
        }
        this.images.set(sp.id, { bytes, type: detected })
        sp.has_image = true
        sp.image_version += 1
        this.recomputeDue()
        this.emit()
        return clone(sp)
      })()
    }

    // GET /api/v1/sponsors/{id}/image
    if (method === 'GET' && seg.length === 3 && seg[2] === 'image') {
      const id = seg[1] ?? ''
      const sp = this.findSponsor(id)
      const img = this.images.get(id)
      if (!sp.has_image || !img) {
        throw new HttpError(404, 'not_found', 'No picture has been uploaded for this sponsor.')
      }
      return new Response(img.bytes as unknown as BodyInit, {
        status: 200,
        headers: { 'Content-Type': img.type, 'Cache-Control': 'no-store' },
      })
    }

    // POST /api/v1/sponsors/{id}/show
    if (method === 'POST' && seg.length === 3 && seg[2] === 'show') {
      const sp = this.findSponsor(seg[1] ?? '')
      if (!this.studioAvailable || !this.hasStudio()) {
        throw new HttpError(409, 'not_ready', 'Open Studio before showing a sponsor.')
      }
      if (!sp.has_image) {
        throw new HttpError(409, 'not_ready', 'Upload a sponsor picture first.')
      }
      const now = Date.now()
      if (this.showing) this.finishShowing(now)
      const durationMs = sp.show_s * 1000
      this.showing = { id: sp.id, since: now, until: now + durationMs }
      this.waiting = null
      this.hideTimer = setTimeout(() => {
        this.finishShowing(Date.now())
        this.emit()
      }, durationMs)
      this.emit()
      return this.view()
    }

    return NOT_MINE
  }
}
