import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { FerroClient } from '../src/client'
import { DemoEngine, DEMO_TOKEN } from '../src/demo'
import { layoutMain, reelsApi, segmentLen, type ReelDoc } from '../src/reels'

// The engine's Rust types read the same files (crates/engine/src/reels/doc.rs). These are copies,
// so the tests also run where the engine repo isn't beside this one; where it is, they must match.
const path = fileURLToPath(new URL('./reels-fixtures/full.json', import.meta.url))

describe.skipIf(!existsSync(path))('the shared reel fixture', () => {
  it('lays the main track out as the engine does', () => {
    const doc = JSON.parse(readFileSync(path, 'utf8')) as ReelDoc
    expect(doc.main.map(segmentLen)).toEqual([6000, 2000])
    expect(layoutMain(doc.main)).toEqual({ starts: [0, 5600], total: 7600 })
  })
})

describe('Reels in the demo', () => {
  const engines: DemoEngine[] = []
  afterEach(() => engines.splice(0).forEach((e) => e.dispose()))
  const start = async () => {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    engines.push(engine)
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const api = reelsApi(client)
    const clip = (await client.request<{ clips: { id: string }[] }>('GET', '/api/v1/clips'))
      .clips[0]!.id
    return { api, engine, clip }
  }

  it('makes a reel by hand and answers its picture, sound and preview', async () => {
    const { api, clip } = await start()
    const r = await api.create({ clip })
    expect(r).toMatchObject({ dur: 60_000, keep: true, source: { clip, at: 0 } })
    expect((await api.frame(r.id, 500)).image).toMatch(/^data:image/)
    const p = await api.peaks(r.id, 'rec')
    expect(p.peaks).toHaveLength(3000)
    expect(p.peaks.every((x) => x >= 0 && x <= 100)).toBe(true)
    await expect(api.peaks(r.id, 'nope')).rejects.toMatchObject({ status: 404 })
  })

  it('previews every source the reel uses, a camera file too', async () => {
    const { api, clip } = await start()
    const { doc } = await api.create({ clip })
    const s = doc.main[0]!
    doc.media.cam = { kind: 'clip', ref: clip }
    doc.main = [
      { ...s, in: 5_000, out: 9_000, cam: { media: 'cam', offset: 1_000 } },
      { ...s, id: 's2', in: 20_000, out: 24_000 },
    ]
    const made = await api.create({ doc })
    expect((await api.proxy(made.id)).media).toMatchObject({
      rec: { from: 5_000, to: 24_000 },
      cam: { from: 4_000, to: 8_000 },
    })
  })

  it('exports at the size asked for, and not without FFmpeg', async () => {
    const { api, engine, clip } = await start()
    const r = await api.create({ clip })
    engine.reels.ffmpegReady = false
    await expect(api.export(r.id)).rejects.toMatchObject({ status: 422 })
    engine.reels.ffmpegReady = true
    await expect(api.export(r.id, { height: 1280 })).resolves.toMatchObject({ kind: 'export' })
  })

  it('isolates voice non-destructively and rejects muted reels with 422', async () => {
    const { api, clip } = await start()
    const r = await api.create({ clip })
    const res = await api.isolateVoice(r.id, { doc: r.doc })
    expect(res.mode).toBe('vocal_filter')
    expect(res.tracks_isolated).toBe(1)
    expect(res.doc.main[0]!.detached).toBe(true)
    expect(res.doc.audio).toHaveLength(1)
    expect(res.doc.audio[0]).toMatchObject({ voice: true, link: r.doc.main[0]!.id })

    await expect(api.isolateVoice(r.id, { doc: res.doc })).rejects.toMatchObject({
      status: 422,
      code: 'no_audio_to_isolate',
    })
  })
})

const engine = fileURLToPath(
  new URL('../../../../ferrocast/docs/plan/reels-fixtures/', import.meta.url),
)
it.skipIf(!existsSync(engine)).each(['full.json', 'layouts.json', 'tracks.json'])(
  "%s is the engine's own fixture",
  (name) => {
    const here = fileURLToPath(new URL(`./reels-fixtures/${name}`, import.meta.url))
    expect(JSON.parse(readFileSync(here, 'utf8'))).toEqual(
      JSON.parse(readFileSync(engine + name, 'utf8')),
    )
  },
)
