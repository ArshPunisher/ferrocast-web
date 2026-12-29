import { afterEach, describe, expect, it } from 'vitest'
import {
  FerroClient,
  OWNER_HIDDEN_SETTINGS,
  isStreamReportsChoice,
  isStreamReportsDecision,
  isStreamReportsFrameData,
  parseLiveFrame,
  remoteAllowed,
  streamReportsApi,
} from '../src'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

describe('stream report helpers and scope rules', () => {
  it('validates choices, decisions, and live frame payloads', () => {
    for (const v of ['unset', 'on', 'off']) expect(isStreamReportsChoice(v)).toBe(true)
    for (const v of ['', 'always', 'never', null, undefined, true])
      expect(isStreamReportsChoice(v)).toBe(false)

    expect(isStreamReportsDecision('on')).toBe(true)
    expect(isStreamReportsDecision('off')).toBe(true)
    expect(isStreamReportsDecision('unset')).toBe(false)

    expect(isStreamReportsFrameData({ ask: true })).toBe(true)
    expect(isStreamReportsFrameData({ ask: false })).toBe(true)
    expect(isStreamReportsFrameData({})).toBe(false)
    expect(isStreamReportsFrameData({ ask: 'true' })).toBe(false)
    expect(isStreamReportsFrameData(null)).toBe(false)
  })

  it('parses valid stream_reports live frames and rejects malformed ones', () => {
    const valid = parseLiveFrame(
      JSON.stringify({ v: 1, type: 'stream_reports', data: { ask: true } }),
    )
    expect(valid).toEqual({ v: 1, type: 'stream_reports', data: { ask: true } })

    const hidden = parseLiveFrame(
      JSON.stringify({ v: 1, type: 'stream_reports', data: { ask: false } }),
    )
    expect(hidden).toEqual({ v: 1, type: 'stream_reports', data: { ask: false } })

    expect(
      parseLiveFrame(JSON.stringify({ v: 1, type: 'stream_reports', data: { ask: 'yes' } })),
    ).toBeNull()
    expect(parseLiveFrame(JSON.stringify({ v: 1, type: 'stream_reports', data: {} }))).toBeNull()
    expect(parseLiveFrame(JSON.stringify({ v: 1, type: 'stream_reports', data: null }))).toBeNull()
  })

  it('denies all stream-report routes to phones (both owner and mod) and hides Privacy', () => {
    for (const role of ['owner', 'mod'] as const) {
      expect(remoteAllowed(role, 'GET', '/stream-reports')).toBe(false)
      expect(remoteAllowed(role, 'POST', '/stream-reports/asked')).toBe(false)
      expect(remoteAllowed(role, 'PUT', '/stream-reports/choice')).toBe(false)
      expect(remoteAllowed(role, 'GET', '/stream-reports/anything')).toBe(false)
    }
    expect(OWNER_HIDDEN_SETTINGS).toContain('privacy')
  })
})

describe('stream reports in the demo engine', () => {
  const engines: DemoEngine[] = []

  afterEach(() => {
    while (engines.length > 0) engines.pop()?.dispose()
  })

  function setup(opts: ConstructorParameters<typeof DemoEngine>[0] = {}) {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0, ...opts })
    engines.push(engine)
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    return { engine, client, api: streamReportsApi(client) }
  }

  it('starts unset with no report and ask=false', async () => {
    const { api } = setup()
    expect(await api.get()).toEqual({
      choice: 'unset',
      ask: false,
      report: null,
      forgetting: false,
    })
  })

  it('emits stream_reports live frame when ask becomes due and marks asked on POST /asked', async () => {
    const { engine, api } = setup()
    const got: unknown[] = []
    const sock = engine.socket(
      `${engine.base.replace(/^http/, 'ws')}/api/v1/live?session=${DEMO_TOKEN}`,
    )
    sock.onmessage = (ev) => {
      const f = parseLiveFrame(ev.data)
      if ((f as { type?: string } | null)?.type === 'stream_reports') got.push(f)
    }
    await new Promise((r) => setTimeout(r, 10))

    engine.setStreamReports({ report: true, notify: true })
    expect(got).toEqual([{ v: 1, type: 'stream_reports', data: { ask: true } }])

    const initial = await api.get()
    expect(initial.ask).toBe(true)
    expect(initial.choice).toBe('unset')
    expect(initial.report?.id).toMatch(/^[0-9a-f]{32}$/)
    expect(() => JSON.parse(initial.report!.text)).not.toThrow()

    await api.asked()
    expect(engine.streamReports.askedCalls).toBe(1)
    expect((await api.get()).ask).toBe(false)
    expect((await api.get()).choice).toBe('unset')
    sock.close()
  })

  it('holds ask false while streaming is true', async () => {
    const { engine, api } = setup()
    engine.setStreamReports({ report: true, streaming: true })
    expect((await api.get()).ask).toBe(false)
    engine.setStreamReports({ streaming: false })
    expect((await api.get()).ask).toBe(true)
  })

  it('accepts on (with or without report_id) and off (clearing report and optionally forgetting)', async () => {
    const { engine, api } = setup()
    engine.setStreamReports({ report: true, forgetPending: true })
    const initial = await api.get()
    const shownId = initial.report!.id

    const turnedOn = await api.setChoice('on', shownId)
    expect(turnedOn.choice).toBe('on')
    expect(turnedOn.ask).toBe(false)
    expect(turnedOn.forgetting).toBe(false)
    expect(engine.streamReports.lastReportId).toBe(shownId)
    expect(engine.streamReports.sentReportIds).toEqual([shownId])

    const turnedOff = await api.setChoice('off')
    expect(turnedOff).toEqual({
      choice: 'off',
      ask: false,
      report: null,
      forgetting: true,
    })
    expect(engine.streamReports.lastReportId).toBeNull()

    // Turning on from Settings without a report_id clears forgetting and does not queue old report
    const backOn = await api.setChoice('on')
    expect(backOn).toEqual({
      choice: 'on',
      ask: false,
      report: null,
      forgetting: false,
    })
    expect(engine.streamReports.sentReportIds).toEqual([])
  })

  it('rejects invalid choice values or malformed bodies with 400', async () => {
    const { client } = setup()
    await expect(
      client.request('PUT', '/api/v1/stream-reports/choice', { choice: 'unset' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid' })
    await expect(
      client.request('PUT', '/api/v1/stream-reports/choice', { choice: 'always' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid' })
    await expect(
      client.request('PUT', '/api/v1/stream-reports/choice', { choice: 'on', report_id: 123 }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid' })
  })

  it('never allows a remote phone session to read or change stream reports', async () => {
    const { engine } = setup({ remote: { role: 'owner' } })
    const rawOwnerClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
    })
    await expect(streamReportsApi(rawOwnerClient).get()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
    await expect(streamReportsApi(rawOwnerClient).setChoice('on')).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })

    const guardedClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      allow: (m, p) => remoteAllowed('owner', m, p),
    })
    await expect(streamReportsApi(guardedClient).get()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
    await expect(streamReportsApi(guardedClient).setChoice('on')).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
    expect(engine.streamReports.choiceCalls).toBe(0)
  })
})
