import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FerroClient, storeApi } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import {
  clearLocalPerfCache,
  estimateItemPerf,
  measureItemLocally,
  perfException,
  scoreFromMetrics,
} from './store-perf'

describe('store-perf local benchmarking', () => {
  beforeEach(() => {
    clearLocalPerfCache()
  })

  it('measures catalog items locally, stays within 0..100, and cleans hidden benchmark DOM', async () => {
    const demo = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: demo.base, token: DEMO_TOKEN, fetch: demo.fetch })
    const cat = await storeApi(client).catalog()

    for (const item of cat.items) {
      const report = measureItemLocally(item, true)
      expect(report.score).toBeGreaterThanOrEqual(15)
      expect(report.score).toBeLessThanOrEqual(100)
      expect(report.mountMs).toBeGreaterThanOrEqual(0)
      expect(report.nodeCount).toBeGreaterThanOrEqual(1)
      expect(['light', 'balanced', 'heavy']).toContain(report.tier)
      expect(document.querySelectorAll('[data-store-perf-host]').length).toBe(0)
    }
    demo.dispose()
  })

  it("never puts a custom alert's HTML or CSS into the dashboard document", async () => {
    const item = {
      id: 'evil',
      version: '1.0.0',
      kind: 'alert',
      package: { size: 1000 },
      preview: {
        layers_hint: 2,
        custom_alert: {
          html: '<div><svg><style><img src="https://attacker.example/beacon"></style></svg><p>hi</p></div>',
          css: '.a{filter:blur(2px)} @keyframes x{from{opacity:0}to{opacity:1}}',
        },
      },
    } as never
    const touched: string[] = []
    const real = Node.prototype.appendChild
    const realAppend = Element.prototype.append
    Node.prototype.appendChild = function <T extends Node>(this: Node, n: T): T {
      if (this === document.body || this === document.head)
        touched.push((n as unknown as Element).outerHTML ?? '')
      return real.call(this, n) as T
    }
    Element.prototype.append = function (this: Element, ...n: (Node | string)[]) {
      touched.push(...n.map((x) => (typeof x === 'string' ? x : ((x as Element).outerHTML ?? ''))))
      return realAppend.apply(this, n)
    }
    try {
      const report = measureItemLocally(item, true)
      expect(report.nodeCount).toBeGreaterThanOrEqual(3)
    } finally {
      Node.prototype.appendChild = real
      Element.prototype.append = realAppend
    }
    // Nothing of the alert (its img, its style, its text) was handed to the live document.
    expect(touched.join('')).not.toContain('attacker.example')
    expect(touched.join('')).not.toContain('@keyframes')
    expect(document.querySelector('img[src*="attacker"]')).toBeNull()
  })

  // A Flow video theme: five scenes, each with one looping clip (a webm, a Mac copy and a poster
  // of the same clip) and a few shapes. Only one scene is on air at a time.
  const videoTheme = (sizeBytes: number) => {
    const layer = (id: string, config: Record<string, unknown>) => ({
      id,
      kind: 'layer',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      config,
    })
    const scene = (key: string) => ({
      key,
      name: key,
      width: 1920,
      height: 1080,
      layers: [
        layer('bg', {
          type: 'video',
          media: '01hx2k3m4n5p6q7r8s9t0webm1',
          alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
          poster: '01hx2k3m4n5p6q7r8s9t0post1',
        }),
        ...[1, 2, 3, 4, 5].map((n) => layer(`s${n}`, { type: 'shape', shape: 'rect' })),
      ],
    })
    return {
      id: 'video-pack',
      version: '1.0.0',
      kind: 'theme',
      package: { size: sizeBytes },
      preview: {
        layers_hint: 4,
        design: {
          id: 'd1',
          kind: 'theme',
          name: 'Video',
          content: { scenes: ['a', 'b', 'c', 'd', 'e'].map(scene) },
        },
      },
    } as never
  }

  it('scores a video theme by the scene on air: one clip, six layers, not five scenes added up', () => {
    const r = measureItemLocally(videoTheme(13 * 1024 * 1024), true)
    expect(r.layerCount).toBe(6)
    // The Mac copy and the poster are the same clip: one decoder.
    expect(r.videoCount).toBe(1)
  })

  it('does not score the download size: a clip costs the same to play whatever its file weighs', () => {
    // A fixed clock: the mount time is the same for both, so only the file size differs.
    let t = 0
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 3))
    const small = measureItemLocally(videoTheme(1000), true)
    const big = measureItemLocally(videoTheme(40 * 1024 * 1024), true)
    clock.mockRestore()
    expect(big.score).toBe(small.score)
    expect([big.layerCount, big.videoCount, big.nodeCount]).toEqual([
      small.layerCount,
      small.videoCount,
      small.nodeCount,
    ])
    // With a steady mount time, a lone looping clip over a handful of layers is not "Demanding".
    const steady = scoreFromMetrics(2, 30, 6, 1, false)
    expect(steady.tier).not.toBe('heavy')
    expect(steady.score).toBeGreaterThanOrEqual(75)
  })

  it('charges for each clip decoding at once', () => {
    const one = scoreFromMetrics(2, 30, 6, 1, false).score
    const four = scoreFromMetrics(2, 30, 6, 4, false).score
    expect(four).toBeLessThan(one)
  })

  it("takes a themed pack's size from its design, not from the catalog's all-scenes layers_hint", () => {
    const item = videoTheme(13 * 1024 * 1024) as unknown as {
      preview: { layers_hint: number }
    }
    item.preview.layers_hint = 35
    const est = estimateItemPerf(item as never)
    expect(est.layerCount).toBe(6)
    expect(est.videoCount).toBe(1)
    expect(est.tier).not.toBe('heavy')
    // The measured DOM is the six layers' own, not 35 x 4 nodes.
    expect(measureItemLocally(item as never, true).nodeCount).toBeLessThan(100)
  })

  it("scores a theme by its single costliest scene, not by mixing scenes' maxima", () => {
    const layer = (id: string, config: Record<string, unknown>) => ({
      id,
      kind: 'layer',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      config,
    })
    const scene = (key: string, layers: unknown[]) => ({
      key,
      name: key,
      width: 1920,
      height: 1080,
      layers,
    })
    // One scene of 12 static shapes, another of 4 clips over 3 layers: never on air together.
    const shapes = Array.from({ length: 12 }, (_, n) => layer(`s${n}`, { type: 'shape' }))
    const clips = Array.from({ length: 4 }, (_, n) => layer(`v${n}`, { type: 'video' }))
    const item = {
      id: 'mixed',
      version: '1',
      kind: 'theme',
      package: { size: 1 },
      preview: {
        design: {
          id: 'd',
          kind: 'theme',
          name: 'Mixed',
          content: { scenes: [scene('a', shapes), scene('b', clips)] },
        },
      },
    } as never
    const est = estimateItemPerf(item)
    // Whole scene b (4 layers, 4 clips) or whole scene a (12 layers, 0 clips), never 12 + 4.
    expect(est.layerCount === 12 ? est.videoCount : est.layerCount - est.videoCount).toBe(0)
    expect(est.layerCount === 12 || est.layerCount === 4).toBe(true)
  })

  it('estimates per-scene layers for slim community themes without preview.design', () => {
    const slimTheme = {
      id: 'slim-theme',
      version: '1.0.0',
      kind: 'theme',
      package: { size: 1024 },
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        layers_hint: 35,
        scenes_hint: 5,
        design: null,
      },
    } as never
    const est = estimateItemPerf(slimTheme)
    expect(est.layerCount).toBe(7)
    expect(est.nodeCount).toBe(28)
    expect(est.score).toBeGreaterThan(80)
    expect(est.tier).toBe('light')

    const measured = measureItemLocally(slimTheme, true)
    expect(measured.layerCount).toBe(7)
    expect(measured.nodeCount).toBe(28)
  })

  it('exposes only the Heavy exception for store cards', () => {
    expect(perfException('light')).toBeNull()
    expect(perfException('balanced')).toBeNull()
    expect(perfException('heavy')).toBe('Heavy')
  })
})
