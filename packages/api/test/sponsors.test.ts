import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  FerroClient,
  SPONSOR_LABELS,
  SPONSOR_LANGUAGES,
  SPONSOR_LIMITS,
  formatSponsorReportSeconds,
  parseLiveFrame,
  remoteAllowed,
  sponsorDisclosureText,
  sponsorImageProblem,
  sponsorProblem,
  sponsorsApi,
  type SponsorInput,
} from '../src'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

const VALID_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const VALID_WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
])

function makeInput(over: Partial<SponsorInput> = {}): SponsorInput {
  return {
    name: 'Acme Gear',
    label: 'sponsored',
    language: 'en',
    position: 'bottom_right',
    size: 'medium',
    every_min: 20,
    show_s: 15,
    enabled: true,
    ...over,
  }
}

describe('Sponsor Desk API & DemoEngine', () => {
  const engines: DemoEngine[] = []

  afterEach(() => {
    vi.useRealTimers()
    while (engines.length > 0) engines.pop()?.dispose()
  })

  function setup(opts: ConstructorParameters<typeof DemoEngine>[0] = {}) {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0, ...opts })
    engines.push(engine)
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    return { engine, client, api: sponsorsApi(client) }
  }

  it('S6 table provides fixed non-empty words for every language and label', () => {
    for (const lang of SPONSOR_LANGUAGES) {
      for (const label of SPONSOR_LABELS) {
        expect(sponsorDisclosureText(lang, label).trim().length).toBeGreaterThan(0)
      }
    }
    expect(sponsorDisclosureText('de', 'ad')).toBe('Werbung')
    expect(sponsorDisclosureText('fr', 'paid_partnership')).toBe('Collaboration commerciale')
  })

  it('Sponsor Desk is free even without Pro active', async () => {
    const { api } = setup({ pro: { active: false, features: false } })
    const view = await api.list()
    expect(view.sponsors.length).toBeGreaterThan(0)
  })

  it('validates SponsorInput limits cleanly', () => {
    expect(sponsorProblem(makeInput())).toBeNull()
    expect(sponsorProblem(makeInput({ name: '   ' }))?.field).toBe('name')
    expect(sponsorProblem(makeInput({ name: 'a'.repeat(SPONSOR_LIMITS.nameMax + 1) }))?.field).toBe(
      'name',
    )
    expect(sponsorProblem(makeInput({ every_min: 4 }))?.field).toBe('every_min')
    expect(sponsorProblem(makeInput({ every_min: 181 }))?.field).toBe('every_min')
    expect(sponsorProblem(makeInput({ every_min: null }))).toBeNull()
    expect(sponsorProblem(makeInput({ show_s: 4 }))?.field).toBe('show_s')
    expect(sponsorProblem(makeInput({ show_s: 121 }))?.field).toBe('show_s')

    expect(sponsorImageProblem({ type: 'image/gif', size: 100 })).toMatch(/PNG, JPEG or WebP/i)
    expect(sponsorImageProblem({ type: 'image/png', size: SPONSOR_LIMITS.imageBytes + 1 })).toMatch(
      /10 MB/i,
    )
    expect(sponsorImageProblem({ type: 'image/png', size: 0 })).toMatch(/read/i)
    expect(sponsorImageProblem({ type: 'image/png', size: 1024 })).toBeNull()
  })

  it('supports create, update, delete, 20-sponsor limit, and 404 on missing id', async () => {
    const { api } = setup()
    const created = await api.create(makeInput({ name: '  Clean\u0000Sponsor  ' }))
    expect(created.name).toBe('CleanSponsor')
    expect(created.has_image).toBe(false)

    const updated = await api.update(created.id, makeInput({ name: 'Updated Brand', show_s: 30 }))
    expect(updated.name).toBe('Updated Brand')
    expect(updated.show_s).toBe(30)

    await api.remove(created.id)
    await expect(api.remove(created.id)).rejects.toMatchObject({ status: 404, code: 'not_found' })

    const current = await api.list()
    for (let i = current.sponsors.length; i < SPONSOR_LIMITS.maxSponsors; i++) {
      await api.create(makeInput({ name: `Brand ${i}` }))
    }
    await expect(api.create(makeInput({ name: 'Overflow Brand' }))).rejects.toMatchObject({
      status: 409,
      code: 'limit_reached',
    })
  })

  it('validates image uploads (413, 415, 422 corrupt) and serves valid PNG, JPEG, WebP bytes', async () => {
    const { api } = setup()
    const sp = await api.create(makeInput())

    await expect(
      api.uploadImage(sp.id, new Blob(['hello'], { type: 'text/plain' })),
    ).rejects.toMatchObject({ status: 415, code: 'unsupported_type' })

    const big = new Blob([new Uint8Array(SPONSOR_LIMITS.imageBytes + 1)], { type: 'image/png' })
    await expect(api.uploadImage(sp.id, big)).rejects.toMatchObject({
      status: 413,
      code: 'too_large',
    })

    await expect(
      api.uploadImage(sp.id, new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' })),
    ).rejects.toMatchObject({ status: 422, code: 'image_unreadable' })

    await expect(api.uploadImage(sp.id, new Blob([], { type: 'image/png' }))).rejects.toMatchObject(
      { status: 422, code: 'image_unreadable' },
    )

    const uploadedPng = await api.uploadImage(sp.id, new Blob([VALID_PNG], { type: 'image/png' }))
    expect(uploadedPng.has_image).toBe(true)
    expect(uploadedPng.image_version).toBe(1)

    const fetched = await api.getImage(sp.id, uploadedPng.image_version)
    expect(fetched.type).toBe('image/png')

    const uploadedJpg = await api.uploadImage(sp.id, new Blob([VALID_JPEG], { type: 'image/jpeg' }))
    expect(uploadedJpg.image_version).toBe(2)

    const uploadedWebp = await api.uploadImage(
      sp.id,
      new Blob([VALID_WEBP], { type: 'image/webp' }),
    )
    expect(uploadedWebp.image_version).toBe(3)
  })

  it('requires Studio and picture for Show now (409 not_ready) and auto-hides with fake clock', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))

    const { engine, api } = setup()
    const frames: unknown[] = []
    const sock = engine.socket(
      `${engine.base.replace(/^http/, 'ws')}/api/v1/live?session=${DEMO_TOKEN}`,
    )
    sock.onmessage = (ev) => {
      const parsed = parseLiveFrame(ev.data)
      if (parsed?.type === 'sponsors') frames.push(parsed.data)
    }
    await vi.advanceTimersByTimeAsync(0)

    const noPic = await api.create(makeInput({ name: 'No Pic Co', show_s: 10 }))
    await expect(api.showNow(noPic.id)).rejects.toMatchObject({ status: 409, code: 'not_ready' })

    await api.uploadImage(noPic.id, new Blob([VALID_PNG], { type: 'image/png' }))
    engine.setSponsorsState({ hasStudio: false })
    await expect(api.showNow(noPic.id)).rejects.toMatchObject({ status: 409, code: 'not_ready' })

    engine.setSponsorsState({ hasStudio: true })
    const shownView = await api.showNow(noPic.id)
    expect(shownView.showing).toEqual({
      id: noPic.id,
      since: Date.now(),
      until: Date.now() + 10_000,
    })

    // Advance paused fake clock past show_s (10s) and flush socket microtasks
    await vi.advanceTimersByTimeAsync(10_000)

    const afterTimer = await api.list()
    expect(afterTimer.showing).toBeNull()
    expect(frames.length).toBeGreaterThanOrEqual(2)

    const reports = await api.reports()
    expect(reports[0]?.sponsor_id).toBe(noPic.id)
    expect(reports[0]?.shown).toBe(1)
    expect(reports[0]?.ended_at).toBeNull()
    expect(reports[0]?.seconds).toEqual({ twitch: 10, youtube: 10, kick: 10 })

    // Manual hide works too
    await api.showNow(noPic.id)
    const hidden = await api.hide()
    expect(hidden.showing).toBeNull()

    // Deleting while actively showing records the elapsed showing before removing the sponsor
    await api.showNow(noPic.id)
    await vi.advanceTimersByTimeAsync(4_000)
    await api.remove(noPic.id)
    const afterDeleteReports = await api.reports()
    const noPicReport = afterDeleteReports.find((r) => r.sponsor_id === noPic.id)
    expect(noPicReport?.seconds).toEqual({ twitch: 15, youtube: 15, kick: 15 })
  })

  it('orders reports newest-first and downloads compliant self-contained HTML without verified/guaranteed', async () => {
    const { api } = setup()
    const reports = await api.reports()
    expect(reports.length).toBeGreaterThanOrEqual(2)
    expect(reports[0]!.started_at).toBeGreaterThanOrEqual(reports[1]!.started_at)
    expect(typeof reports[0]!.seconds).toBe('object')
    expect(formatSponsorReportSeconds({ twitch: 720, youtube: 660 })).toBe(
      'Twitch 12 min, YouTube 11 min',
    )

    const first = reports[0]!
    const blob = await api.downloadReport(first.session_id, first.sponsor_id)
    const html = await blob.text()
    expect(html).toContain("Measured by Ferrocast on the streamer's computer")
    expect(html).toContain('Reported by Twitch')
    expect(html).toContain('Reported by YouTube')
    expect(html).toContain('Reported by Kick')
    expect(html.toLowerCase()).not.toContain('verified')
    expect(html.toLowerCase()).not.toContain('guaranteed')
    expect(html).toContain('<svg')

    const partial = reports.find((r) => r.shown < r.planned)
    expect(partial).toBeTruthy()
    const partialHtml = await (
      await api.downloadReport(partial!.session_id, partial!.sponsor_id)
    ).text()
    expect(partialHtml).toContain(`${partial!.shown} of ${partial!.planned} planned showings`)

    await expect(api.downloadReport('missing', 'missing')).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    })
  })

  it('validates live frames and rejects malformed sponsor frames', () => {
    const valid = parseLiveFrame(
      JSON.stringify({
        v: 1,
        type: 'sponsors',
        data: { sponsors: [], showing: null, waiting: 'brb', due: null },
      }),
    )
    expect(valid?.type).toBe('sponsors')

    const badWaiting = parseLiveFrame(
      JSON.stringify({
        v: 1,
        type: 'sponsors',
        data: { sponsors: [], showing: null, waiting: 'magic', due: null },
      }),
    )
    expect(badWaiting).toBeNull()

    const badSponsor = parseLiveFrame(
      JSON.stringify({
        v: 1,
        type: 'sponsors',
        data: { sponsors: [{ id: 'x' }], showing: null, waiting: null, due: null },
      }),
    )
    expect(badSponsor).toBeNull()
  })

  it('never opens Sponsor Desk to phone, mod, or remote session', async () => {
    expect(remoteAllowed('owner', 'GET', '/sponsors')).toBe(false)
    expect(remoteAllowed('owner', 'POST', '/sponsors/sp-1/show')).toBe(false)
    expect(remoteAllowed('owner', 'GET', '/sponsors/reports')).toBe(false)
    expect(remoteAllowed('mod', 'GET', '/sponsors')).toBe(false)
    expect(remoteAllowed('mod', 'POST', '/sponsors/hide')).toBe(false)

    const { engine } = setup({ remote: { role: 'owner' } })
    const rawOwnerClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
    })
    await expect(sponsorsApi(rawOwnerClient).list()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
    const guardedClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      allow: (m, p) => remoteAllowed('owner', m, p),
    })
    await expect(sponsorsApi(guardedClient).list()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
  })

  it('validates and persists Sponsor.place and stays compatible when omitted', async () => {
    expect(sponsorProblem(makeInput({ place: null }))).toBeNull()
    expect(sponsorProblem(makeInput({ place: { x: 0.1, y: 0.2, w: 0.25 } }))).toBeNull()
    expect(sponsorProblem(makeInput({ place: { x: 0.1, y: 0.2, w: 0.65 } }))?.field).toBe('place')
    expect(sponsorProblem(makeInput({ place: { x: -0.05, y: 0.2, w: 0.2 } }))?.field).toBe('place')
    expect(sponsorProblem(makeInput({ place: { x: 0.85, y: 0.2, w: 0.25 } }))?.field).toBe('place')

    const { api } = setup()
    const created = await api.create(makeInput({ place: { x: 0.2, y: 0.3, w: 0.3 } }))
    expect(created.place).toEqual({ x: 0.2, y: 0.3, w: 0.3 })
    const cleared = await api.update(created.id, makeInput({ place: null }))
    expect(cleared.place).toBeNull()

    const legacyFrame = parseLiveFrame(
      JSON.stringify({
        v: 1,
        type: 'sponsors',
        data: {
          sponsors: [
            {
              id: 'sp-legacy',
              name: 'Legacy',
              label: 'ad',
              language: 'en',
              position: 'bottom_right',
              size: 'medium',
              every_min: 30,
              show_s: 15,
              enabled: true,
              has_image: false,
              image_version: 0,
            },
          ],
          showing: null,
          waiting: null,
          due: null,
        },
      }),
    )
    expect(legacyFrame?.type).toBe('sponsors')

    const badPlaceFrame = parseLiveFrame(
      JSON.stringify({
        v: 1,
        type: 'sponsors',
        data: {
          sponsors: [
            {
              id: 'sp-bad',
              name: 'Bad',
              label: 'ad',
              language: 'en',
              position: 'bottom_right',
              size: 'medium',
              place: { x: 0, y: 0, w: 0.9 },
              every_min: 30,
              show_s: 15,
              enabled: true,
              has_image: false,
              image_version: 0,
            },
          ],
          showing: null,
          waiting: null,
          due: null,
        },
      }),
    )
    expect(badPlaceFrame).toBeNull()
  })
})
