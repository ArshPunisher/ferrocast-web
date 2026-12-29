// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { ReelDoc, ReelsApi } from '@ferrocast/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClock } from '../player/clock'
import type { Frame } from '../player/scene'
import { DemoReelPlayer } from './demo-player'

const draws: Frame[] = []

vi.mock('../player/gl', () => ({
  createGlRenderer: vi.fn(() => ({
    kind: 'webgl2' as const,
    draw: (frame: Frame) => {
      draws.push(frame)
    },
    dispose: vi.fn(),
  })),
}))

function makeDoc(lookRef: string): ReelDoc {
  return {
    v: 1,
    title: 'Look test',
    hashtags: [],
    canvas: { w: 1080, h: 1920, fps: 30 },
    style: null,
    media: { c1: { kind: 'clip', ref: 'clip_1' } },
    main: [
      {
        id: 's1',
        media: 'c1',
        cam: null,
        in: 0,
        out: 4000,
        speed: 1,
        volume: 100,
        layout: {
          kind: 'full',
          back: { kind: 'blur' },
          panes: [
            {
              from: 'main',
              crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
              dst: { x: 0, y: 0, w: 1080, h: 1920 },
              radius: 0,
            },
          ],
        },
        zooms: [],
        colour: {
          look: { kind: 'pack', ref: lookRef },
          amount: 80,
          brightness: 25,
          contrast: 0,
          saturation: 0,
          warmth: 0,
        },
        transition: null,
      },
    ],
    overlays: [],
    texts: [],
    captions: null,
    audio: [],
    loudness: true,
  }
}

describe('DemoReelPlayer LUT fallback redraw', () => {
  afterEach(() => {
    draws.length = 0
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('redraws with colour adjustments while paused after LUT fetch fails', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let rejectFetch!: () => void
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((_res, rej) => {
          rejectFetch = () => rej(new Error('404'))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const api = {
      thumbnail: vi.fn(async () => ({ image: '' })),
      packUrl: (pack: string, file: string) => `/packs/${pack}/${file}`,
      mediaUrl: (ref: string) => `/media/${ref}`,
    } as unknown as ReelsApi

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const clock = createClock()

    await act(async () => {
      root.render(
        <DemoReelPlayer
          api={api}
          reelId="r1"
          doc={makeDoc('looks_pro/missing.cube')}
          clock={clock}
        />,
      )
    })

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(draws.length).toBeGreaterThanOrEqual(1))
    const drawsBeforeFail = draws.length
    expect(draws[drawsBeforeFail - 1]!.layers[0]!.lut).toBeNull()

    await act(async () => {
      rejectFetch()
    })

    await vi.waitFor(
      () => {
        expect(draws.length).toBeGreaterThan(drawsBeforeFail)
        expect(draws[draws.length - 1]!.layers[0]!.lut).not.toBeNull()
      },
      { timeout: 1000 },
    )

    await act(async () => {
      root.unmount()
    })
  })

  it('applies colour adjustments immediately when LUT url is empty', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const api = {
      thumbnail: vi.fn(async () => ({ image: '' })),
      packUrl: () => '',
      mediaUrl: () => '',
    } as unknown as ReelsApi

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const clock = createClock()

    await act(async () => {
      root.render(
        <DemoReelPlayer api={api} reelId="r1" doc={makeDoc('looks_pro/none.cube')} clock={clock} />,
      )
    })

    await vi.waitFor(() => expect(draws.length).toBeGreaterThanOrEqual(1))
    expect(draws[draws.length - 1]!.layers[0]!.lut).not.toBeNull()

    await act(async () => {
      root.unmount()
    })
  })
})
