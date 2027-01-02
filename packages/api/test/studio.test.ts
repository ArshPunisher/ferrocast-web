import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DemoEngine, DEMO_TOKEN } from '../src/demo'
import { FerroClient } from '../src/client'
import { ApiError } from '../src/errors'
import { parseLiveFrame } from '../src/live'
import { checkStreamInfo, streamInfoFor, studioApi, timecode, type Marker } from '../src/studio'
import { studioEngineApi } from '../src/studio-engine'
import { markersCsv, markersTxt, youtubeChapters } from '../src/demo/features/studio'

let engine: DemoEngine
let studio: ReturnType<typeof studioApi>
let client: FerroClient

beforeEach(() => {
  engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
  client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  studio = studioApi(client)
})
afterEach(() => engine.dispose())

const fail = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => e as ApiError,
  )

describe('studio helpers (mirror core::stream_info)', () => {
  it('checks stream info like the engine', () => {
    expect(checkStreamInfo({})).toMatch(/at least one/)
    expect(checkStreamInfo({ title: '  ' })).toMatch(/^title:/)
    expect(checkStreamInfo({ title: 'é'.repeat(140) })).toBeNull()
    expect(checkStreamInfo({ title: 'x'.repeat(141) })).toMatch(/^title:/)
    expect(checkStreamInfo({ tags: ['no spaces'] })).toMatch(/^tags:/)
    expect(checkStreamInfo({ tags: ['हिंदी', '#FPS'] })).toBeNull()
    expect(checkStreamInfo({ tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })).toMatch(
      /10 tags/,
    )
    expect(checkStreamInfo({ language: 'eng' })).toMatch(/^language:/)
    expect(checkStreamInfo({ tags: [] })).toBeNull()
  })

  it('per-platform fields: checked with their place, merged on top of everywhere', () => {
    expect(checkStreamInfo({ per: { twitch: { title: 'Twitch only' } } })).toBeNull()
    expect(checkStreamInfo({ title: 'x', per: { youtube: { title: ' ' } } })).toMatch(
      /^per\.youtube\.title:/,
    )
    expect(checkStreamInfo({ per: { kick: {} } })).toMatch(/at least one/)
    expect(checkStreamInfo({ title: 'x', per: { tiktok: { title: 'y' } } as never })).toMatch(
      /^per:/,
    )
    expect(
      checkStreamInfo({
        title: 'x',
        per: { twitch: { title: 'y', per: { kick: { title: 'z' } } } },
      }),
    ).toMatch(/^per\.twitch:/)
    const info = { title: 'Day 41', tags: ['valorant'], per: { twitch: { title: 'Ranked grind' } } }
    expect(streamInfoFor(info, 'twitch')).toEqual({ title: 'Ranked grind', tags: ['valorant'] })
    expect(streamInfoFor(info, 'youtube')).toEqual({ title: 'Day 41', tags: ['valorant'] })
  })

  it('timecodes and exports match the engine', () => {
    expect(timecode(3_723_000)).toBe('01:02:03')
    expect(timecode(-5)).toBe('00:00:00')
    const m = [
      {
        id: 1,
        at: 1000,
        offset_ms: 3_723_000,
        kind: 'raid' as const,
        label: 'Bo raided, "30"',
        platform: 'twitch' as const,
        clip: true,
      },
      {
        id: 2,
        at: 2000,
        offset_ms: null,
        kind: 'manual' as const,
        label: '=HYPERLINK("x")\nhi',
        platform: null,
        clip: false,
      },
    ]
    const csv = markersCsv(m).split('\n')
    expect(csv[1]).toBe('01:02:03,3723,raid,"Bo raided, ""30""",Twitch,yes,1000')
    expect(csv[2]).toBe(',,manual,"\'=HYPERLINK(""x"") hi",,no,2000')
    expect(markersTxt(m)).toBe(
      '01:02:03  Bo raided, "30" [clip saved]\n--:--:--  =HYPERLINK("x") hi\n',
    )
  })

  it('makes YouTube chapters as the engine does', () => {
    const mk = (s: number, kind: Marker['kind'], label: string): Marker => ({
      id: s,
      at: 0,
      offset_ms: s * 1000,
      kind,
      label,
      platform: null,
      clip: false,
    })
    // The same markers as core::moments' test.
    expect(
      youtubeChapters([
        mk(3, 'scene', 'Starting soon'),
        mk(185, 'scene', 'Just chatting'),
        mk(190, 'scene', 'Gameplay'),
        mk(400, 'chat_spike', 'Chat spike: 40 messages in 30 seconds'),
        mk(3725, 'raid', 'Bo raided\nwith 30'),
      ]),
    ).toEqual({ ok: true, text: '0:00 Starting soon\n3:05 Gameplay\n1:02:05 Bo raided with 30\n' })
    expect(youtubeChapters([mk(60, 'scene', 'Gameplay'), mk(600, 'scene', 'Chat')])).toEqual({
      ok: true,
      text: '0:00 Start\n1:00 Gameplay\n10:00 Chat\n',
    })
    const few = youtubeChapters([mk(60, 'scene', 'Gameplay')])
    expect(few.ok).toBe(false)
  })

  it('parses Studio frames and refuses malformed ones', () => {
    const f = (type: string, data: unknown) => JSON.stringify({ v: 1, type, data })
    expect(
      parseLiveFrame(f('lane', { items: [], added: null, sound: 'chime', volume: 70 }))?.type,
    ).toBe('lane')
    expect(parseLiveFrame(f('lane', { items: 'x' }))).toBeNull()
    expect(parseLiveFrame(f('obs_health', { warnings: [] }))?.type).toBe('obs_health')
    expect(parseLiveFrame(f('obs_health', {}))).toBeNull()
    expect(parseLiveFrame(f('show', { show: null }))?.type).toBe('show')
    expect(parseLiveFrame(f('counter', { name: 'deaths', value: 'x' }))).toBeNull()
    expect(parseLiveFrame(f('counter', { name: 'deaths', value: 3 }))?.type).toBe('counter')
  })
})

describe('demo studio (same contract as API.md §4 Studio)', () => {
  it('counters: create, change, clash, 404', async () => {
    const c = await studio.createCounter({ name: 'Boss Wins' })
    expect(c).toMatchObject({ name: 'boss_wins', command: '!boss_wins', value: 0 })
    expect((await studio.changeCounter('boss_wins', 'add', 3)).value).toBe(3)
    expect((await studio.changeCounter('boss_wins', 'reset')).value).toBe(0)
    expect((await fail(studio.createCounter({ name: 'boss wins' })))?.status).toBe(409)
    expect((await fail(studio.createCounter({ name: 'x', command: '!quote' })))?.status).toBe(409)
    expect((await fail(studio.changeCounter('ghost', 'add')))?.code).toBe('counter_not_found')
    expect((await fail(studio.changeCounter('boss_wins', 'set')))?.status).toBe(400)
  })

  it('stream info: partial success, then nobody', async () => {
    const r = await studio.applyStreamInfo({ title: 'Ranked' })
    expect(r.ok).toBe(2)
    expect(r.results.find((x) => x.platform === 'kick')?.error?.code).toBe('reconnect_needed')
    const e = await fail(studio.applyStreamInfo({ title: 'x' }, ['kick']))
    expect(e?.status).toBe(422)
    expect(e?.code).toBe('stream_info_failed')
    expect((await studio.streamInfo()).history[0]?.results[0]?.platform).toBe('kick')
    expect((await fail(studio.applyStreamInfo({})))?.status).toBe(400)
  })

  it('stream info per platform: each platform reports its own fields, history keeps per', async () => {
    const r = await studio.applyStreamInfo(
      { tags: ['valorant'], per: { twitch: { title: 'Ranked grind' }, youtube: {} } },
      ['twitch', 'youtube'],
    )
    expect(r.results.find((x) => x.platform === 'twitch')?.applied).toEqual(['title', 'tags'])
    expect(r.results.find((x) => x.platform === 'youtube')?.applied).toEqual(['tags'])
    const last = (await studio.streamInfo()).history[0]
    expect(last?.info.per).toEqual({ twitch: { title: 'Ranked grind' } })
  })

  it('show: preflight, start, countdown, end', async () => {
    const pf = await studio.preflight()
    expect(pf.ready).toBe(true)
    const run = await studio.startShow()
    expect(run.show.phase).toBe('countdown')
    expect((await fail(studio.startShow(true)))?.status).toBe(409)
    expect((await studio.skipCountdown()).show.phase).toBe('live')
    expect((await fail(studio.skipCountdown()))?.code).toBe('no_countdown')
    expect((await studio.endShow()).show.phase).toBe('ended')
  })

  it('show: ending with a stop delay waits, and endShow(true) stops at once', async () => {
    await studio.saveShowConfig({ stop_stream: true, stop_delay_s: 30 })
    await studio.startShow(true)
    const ending = await studio.endShow()
    expect(ending.show.steps.find((x) => x.id === 'stop_stream')?.status).toBe('waiting')
    const stopped = await studio.endShow(true)
    expect(stopped.show.id).toBe(ending.show.id)
    expect(stopped.show.steps.find((x) => x.id === 'stop_stream')?.status).toBe('done')
    // On a show still running: the ending and the stop in one go.
    await studio.startShow(true)
    const now = await studio.endShow(true)
    expect(now.show.steps.find((x) => x.id === 'stop_stream')?.status).toBe('done')
  })

  it('show: startShow(true, true) streams per-run without mutating ShowConfig and captures on-air scene when live_scene is null', async () => {
    await studio.switchScene('Gameplay')
    await studio.saveShowConfig({
      starting_scene: 'Starting Soon',
      countdown_s: 60,
      live_scene: null,
      start_stream: false,
      stop_stream: false,
    })
    const run = await studio.startShow(true, true)
    expect(run.show.phase).toBe('countdown')
    expect(run.show.live_scene).toBe('Gameplay')
    expect(run.show.steps.find((x) => x.id === 'stream')?.status).toBe('done')
    // Saved ShowConfig must NOT have been mutated to start_stream: true.
    const saved = await studio.showConfig()
    expect(saved.start_stream).toBe(false)
    expect(saved.live_scene).toBeNull()
    await studio.endShow(true)
  })

  it('obs: replay not running, then a clip with a marker; BRB needs a scene', async () => {
    expect((await fail(studio.clip()))?.status).toBe(422)
    await studio.preflightFix('action:start_replay_buffer')
    const c = await studio.clip('Ace')
    expect(c.marker).toMatchObject({ kind: 'clip', clip: true, label: 'Ace' })
    await studio.saveSwitcher({ brb_scene: null, brb_on_ads: false })
    expect((await fail(studio.brb(true)))?.code).toBe('no_brb_scene')
  })

  it('moments: lane dismissals and a CSV download', async () => {
    const lane = await studio.lane()
    expect(lane.length).toBeGreaterThan(0)
    await studio.dismiss(lane[0]!.id)
    expect((await fail(studio.dismiss(lane[0]!.id)))?.code).toBe('lane_item_not_found')
    const blob = await client.downloadFile(studio.exportPath('csv', 0))
    expect((await blob.text()).startsWith('timecode,offset_seconds,kind,label')).toBe(true)
    expect(
      (await fail(client.downloadFile('/api/v1/moments/markers/export?format=pdf')))?.status,
    ).toBe(400)
  })

  it('uses Studio copy and drives Studio stream when Studio Engine is running (Problem 3)', async () => {
    const se = new DemoEngine({ autoplay: false, latencyMs: 0, studioEngine: true })
    try {
      se.studio.obs.streaming = false
      const c = new FerroClient({ base: se.base, token: DEMO_TOKEN, fetch: se.fetch })
      const st = studioApi(c)
      const eng = studioEngineApi(c)
      await eng.start()

      const pf = await st.preflight()
      expect(pf.checks.find((x) => x.id === 'obs')).toMatchObject({
        label: 'Studio',
        status: 'ok',
        detail: 'Running.',
      })
      for (const chk of pf.checks) expect(chk.detail).not.toMatch(/\bOBS\b/)

      const started = await st.startShow(true, true)
      expect(started.show.phase).toBe('countdown')
      expect(started.show.steps.find((s) => s.id === 'stream')).toMatchObject({
        status: 'done',
        detail: 'The Studio is streaming.',
      })
      for (const step of started.show.steps) expect(step.detail).not.toMatch(/\bOBS\b/)
      expect((await eng.streamStats())?.active).toBe(true)
      expect((await st.obsStream()).streaming).toBe(false)

      const ended = await st.endShow(true)
      expect(ended.show.steps.find((s) => s.id === 'stop_stream')).toMatchObject({
        status: 'done',
        detail: 'The Studio stopped streaming.',
      })
      for (const step of ended.show.steps) expect(step.detail).not.toMatch(/\bOBS\b/)
      expect(await eng.streamStats()).toBeNull()
    } finally {
      se.dispose()
    }
  })

  it('validates oops_words on PUT /api/v1/obs/switcher matching engine rules', async () => {
    const saved = await studio.saveSwitcher({
      oops_words: ['whoops', 'my bad'],
    })
    expect(saved.oops_words).toEqual(['whoops', 'my bad'])

    expect((await fail(studio.saveSwitcher({ oops_words: Array(31).fill('x') })))?.status).toBe(400)
    expect((await fail(studio.saveSwitcher({ oops_words: ['   '] })))?.status).toBe(400)
    expect((await fail(studio.saveSwitcher({ oops_words: ['a'.repeat(61)] })))?.status).toBe(400)
    expect((await fail(studio.saveSwitcher({ oops_words: ['bad\nword'] })))?.status).toBe(400)
  })
})
