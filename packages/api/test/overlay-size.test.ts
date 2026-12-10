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

  it('scales each axis in proportion; the text size follows the smaller factor', () => {
    const [half] = scaleWidgets(
      [chat()],
      { width: 1920, height: 1080 },
      { width: 960, height: 540 },
    )
    expect([half!.x, half!.y, half!.w, half!.h]).toEqual([20, 280, 260, 240])
    expect(half!.config).toEqual({ font_size: 10 })
    const [tall] = scaleWidgets(
      [chat()],
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920 },
    )
    // The same numbers the engine's test pins for this widget.
    expect([tall!.x, tall!.w, tall!.y, tall!.h]).toEqual([23, 292, 996, 853])
  })

  const layer = (id: string, x: number, y: number, w: number, h: number, config: object): Widget =>
    ({ id, kind: 'layer', x, y, w, h, config }) as unknown as Widget
  const widget = (id: string, kind: string, config: object): Widget =>
    ({ id, kind, x: 0, y: 0, w: 400, h: 100, config }) as unknown as Widget
  const to1080x1920 = { width: 1080, height: 1920 }
  const from1080p = { width: 1920, height: 1080 }

  it('a picture keeps its shape when the canvas changes shape (as the engine does)', () => {
    const out = scaleWidgets(
      [
        layer('logo', 1700, 900, 160, 160, { type: 'image', media: 'm1' }),
        layer('cam', 40, 700, 640, 360, { type: 'webcam' }),
        layer('clip', 100, 100, 480, 270, { type: 'video', media: 'm2' }),
        layer('mark', 1800, 20, 100, 100, { type: 'brand' }),
      ],
      from1080p,
      to1080x1920,
    )
    // The numbers the engine's test pins: 90x284 scaled box, a 90x90 logo centred in it.
    expect([out[0]!.x, out[0]!.y, out[0]!.w, out[0]!.h]).toEqual([956, 1697, 90, 90])
    for (const [i, r] of [
      [1, 16 / 9],
      [2, 16 / 9],
      [3, 1],
    ] as const)
      expect(Math.abs(out[i]!.w / out[i]!.h - r), out[i]!.id).toBeLessThan(0.03)
    const [up] = scaleWidgets(
      [layer('l', 1700, 900, 160, 160, { type: 'image', media: 'm1' })],
      from1080p,
      { width: 3840, height: 2160 },
    )
    expect([up!.x, up!.y, up!.w, up!.h]).toEqual([3400, 1800, 320, 320])
  })

  it('a rotated picture still fits its scaled box (as the engine does)', () => {
    const from = { width: 1920, height: 1080 }
    const to = { width: 1080, height: 1920 }
    for (const rot of [15, 45, 90, 135, 180, 270, -30])
      for (const b of [
        [1700, 900, 160, 160],
        [40, 700, 640, 360],
        [1800, 20, 100, 100],
        [900, 400, 300, 120],
      ] as const) {
        const src = {
          ...layer('r', b[0], b[1], b[2], b[3], { type: 'image', media: 'm1' }),
          rotation: rot,
        } as Widget
        const [o] = scaleWidgets([src], from, to)
        const t = (rot * Math.PI) / 180
        const [c, sn] = [Math.abs(Math.cos(t)), Math.abs(Math.sin(t))]
        const bw = o!.w * c + o!.h * sn
        const bh = o!.w * sn + o!.h * c
        const cx = o!.x + o!.w / 2
        const cy = o!.y + o!.h / 2
        const [sx, sy] = [to.width / from.width, to.height / from.height]
        const msg = `${rot} ${b}: ${JSON.stringify(o)}`
        expect(cx - bw / 2, msg).toBeGreaterThanOrEqual(b[0] * sx - 2)
        expect(cx + bw / 2, msg).toBeLessThanOrEqual((b[0] + b[2]) * sx + 2)
        expect(cy - bh / 2, msg).toBeGreaterThanOrEqual(b[1] * sy - 2)
        expect(cy + bh / 2, msg).toBeLessThanOrEqual((b[1] + b[3]) * sy + 2)
        expect(Math.abs(o!.w / o!.h / (b[2] / b[3]) - 1), msg).toBeLessThan(0.12)
        expect(o!.x, msg).toBeGreaterThanOrEqual(0)
        expect(o!.y, msg).toBeGreaterThanOrEqual(0)
        expect(o!.x + o!.w, msg).toBeLessThanOrEqual(to.width)
        expect(o!.y + o!.h, msg).toBeLessThanOrEqual(to.height)
      }
    const at = (r: number) => {
      const w = {
        ...layer('r', 1700, 900, 160, 160, { type: 'image', media: 'm1' }),
        rotation: r,
      } as Widget
      const [o] = scaleWidgets([w], from, to)
      return [o!.x, o!.y, o!.w, o!.h]
    }
    expect(at(0)).toEqual([956, 1697, 90, 90])
    expect(at(180)).toEqual(at(0))
    expect(at(45)).not.toEqual(at(0))
  })

  it('shapes and a full-canvas picture still fill their scaled box', () => {
    const out = scaleWidgets(
      [
        layer('bg', 0, 0, 1920, 1080, { type: 'image', media: 'm1', fit: 'cover' }),
        layer('s', 0, 900, 1920, 180, { type: 'shape', shape: 'rect' }),
      ],
      from1080p,
      to1080x1920,
    )
    expect([out[0]!.x, out[0]!.y, out[0]!.w, out[0]!.h]).toEqual([0, 0, 1080, 1920])
    expect([out[1]!.x, out[1]!.y, out[1]!.w, out[1]!.h]).toEqual([0, 1600, 1080, 320])
  })

  it('scales text sizes by the smaller factor inside each size range', () => {
    const all = () => [
      layer('t', 40, 30, 700, 100, { type: 'text', text: 'Hi', size: 96 }),
      layer('m', 0, 0, 400, 200, { type: 'music', title_size: 28 }),
      widget('c', 'chat', { font_size: 20 }),
      widget('h', 'chat_highlight', { font_size: 24 }),
      widget('e', 'emote_wall', { size: 56 }),
      widget('g', 'goal', { style: { font_size: 22 } }),
      widget('n', 'chat', { theme: 'molten' }),
    ]
    const v = scaleWidgets(all(), from1080p, to1080x1920)
    expect(
      v.map(
        (w) =>
          (w.config as unknown as Record<string, unknown>).size ??
          (w.config as unknown as Record<string, unknown>).title_size ??
          (w.config as unknown as Record<string, unknown>).font_size,
      ),
    ).toEqual([54, 16, 11, 14, 32, undefined, undefined])
    expect((v[5]!.config as { style: { font_size: number } }).style.font_size).toBe(12)
    expect(v[6]!.config).toEqual({ theme: 'molten' })
    const b = scaleWidgets(all(), from1080p, { width: 2560, height: 1440 })
    expect((b[0]!.config as { size: number }).size).toBe(128)
    expect((b[2]!.config as { font_size: number }).font_size).toBe(27)
    // Same canvas: nothing changes.
    expect(scaleWidgets(all(), from1080p, from1080p)).toEqual(all())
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
    const chat = o.widgets.find((w) => w.kind === 'chat')!
    expect(chat.w).toBe(292)
    expect(chat.config.theme).toBe('daylight')
    expect((chat.config as { style?: unknown }).style).toEqual({ variant: 'clean_glass' })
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
    const before = (src.widgets.find((w) => w.kind === 'chat')!.config as { font_size: number })
      .font_size
    expect((c.config as { font_size: number }).font_size).toBe(Math.max(10, Math.round(before / 2)))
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
