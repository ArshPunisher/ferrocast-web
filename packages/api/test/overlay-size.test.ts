import { describe, expect, it } from 'vitest'
import { FerroClient, checkOverlaySize, scaleWidgets, type Widget } from '../src'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

function setup() {
  const demo = new DemoEngine({ latencyMs: 0, autoplay: false })
  const client = new FerroClient({
    base: demo.base,
    token: DEMO_TOKEN,
    fetch: demo.fetch,
    sleep: async () => {},
  })
  return { demo, client }
}

const chat = (): Widget =>
  ({
    id: 'chat',
    kind: 'chat',
    x: 40,
    y: 560,
    w: 520,
    h: 480,
    config: { font_size: 20 },
  }) as unknown as Widget

describe("overlay size helpers (the engine's scale_widgets and size range)", () => {
  it('accepts 320x180 to 7680x4320 and refuses the rest', () => {
    expect(checkOverlaySize(320, 180)).toBeNull()
    expect(checkOverlaySize(7680, 4320)).toBeNull()
    for (const [w, h] of [
      [319, 180],
      [320, 179],
      [7681, 4320],
      [7680, 4321],
      [0, 0],
      [-1, 1080],
      [1920.5, 1080],
      [Number.NaN, 1080],
    ])
      expect(checkOverlaySize(w, h), `${w}x${h}`).toMatch(/between 320×180 and 7680×4320/)
    expect(checkOverlaySize('1920', 1080)).not.toBeNull()
  })

  it('scales each axis in proportion and keeps the settings', () => {
    const [half] = scaleWidgets(
      [chat()],
      { width: 1920, height: 1080 },
      { width: 960, height: 540 },
    )
    expect([half!.x, half!.y, half!.w, half!.h]).toEqual([20, 280, 260, 240])
    expect(half!.config).toEqual({ font_size: 20 })
    const [tall] = scaleWidgets(
      [chat()],
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920 },
    )
    // The same numbers the engine's test pins for this widget.
    expect([tall!.x, tall!.w, tall!.y, tall!.h]).toEqual([23, 292, 996, 853])
  })

  it('keeps every widget inside any allowed canvas and does not touch the input', () => {
    const src = [chat()]
    for (const [w, h] of [
      [320, 180],
      [320, 4320],
      [7680, 180],
      [1921, 1081],
    ]) {
      const [s] = scaleWidgets(src, { width: 1920, height: 1080 }, { width: w!, height: h! })
      expect(s!.w).toBeGreaterThanOrEqual(1)
      expect(s!.h).toBeGreaterThanOrEqual(1)
      expect(s!.x + s!.w).toBeLessThanOrEqual(w!)
      expect(s!.y + s!.h).toBeLessThanOrEqual(h!)
    }
    expect(src[0]!.x).toBe(40)
  })
})

describe('demo engine POST /overlays with a size and a copy', () => {
  it('is 1920x1080 as before without a size', async () => {
    const { demo, client } = setup()
    const o = await client.createOverlay('Plain', 'starter')
    expect([o.width, o.height]).toEqual([1920, 1080])
    expect(o.widgets.find((w) => w.kind === 'chat')?.x).toBe(40)
    demo.dispose()
  })

  it('takes a custom size and scales the preset to it', async () => {
    const { demo, client } = setup()
    const o = await client.createOverlay('Phone', 'starter', { width: 1080, height: 1920 })
    expect([o.width, o.height]).toEqual([1080, 1920])
    for (const w of o.widgets) {
      expect(w.x + w.w).toBeLessThanOrEqual(1080)
      expect(w.y + w.h).toBeLessThanOrEqual(1920)
    }
    expect(o.widgets.find((w) => w.kind === 'chat')?.w).toBe(292)
    demo.dispose()
  })

  it('refuses a size out of range or half given with a message', async () => {
    const { demo, client } = setup()
    await expect(
      client.createOverlay('Tiny', 'blank', { width: 100, height: 100 }),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('320×180 and 7680×4320'),
    })
    // The client sends a size only as a pair; the engine still refuses half of one.
    const res = await demo.fetch(`${demo.base}/api/v1/overlays`, {
      method: 'POST',
      headers: { authorization: `Bearer ${DEMO_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Half', width: 1280 }),
    })
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('go together')
    demo.dispose()
  })

  it('copies an overlay scaled to the new size, or as it is without one', async () => {
    const { demo, client } = setup()
    const src = await client.createOverlay('Source', 'starter')
    const same = await client.createOverlay('Same', undefined, { copyFromId: src.id })
    expect([same.width, same.height]).toEqual([1920, 1080])
    expect(same.widgets).toEqual(src.widgets)
    expect(same.url).not.toBe(src.url)
    const half = await client.createOverlay('Half', 'blank', {
      copyFromId: src.id,
      width: 960,
      height: 540,
    })
    expect(half.widgets).toHaveLength(src.widgets.length)
    const c = half.widgets.find((w) => w.kind === 'chat')!
    expect([c.x, c.y, c.w, c.h]).toEqual([20, 280, 260, 240])
    demo.dispose()
  })

  it('answers 404 for a copy of an overlay that is not there', async () => {
    const { demo, client } = setup()
    await expect(
      client.createOverlay('Copy', undefined, { copyFromId: 'ov-nope' }),
    ).rejects.toMatchObject({ status: 404, code: 'overlay_not_found' })
    demo.dispose()
  })
})
