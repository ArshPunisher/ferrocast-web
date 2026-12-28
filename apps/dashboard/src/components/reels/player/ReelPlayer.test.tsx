// @vitest-environment jsdom
// Mounting and unmounting must leave nothing behind: GL objects, frames, videos, listeners,
// the clock's subscription, sound. WebGL, video and audio are stand-ins that count.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReelDoc, ReelsApi } from '@ferrocast/api'
import { createClock, showClockDraft } from './clock'
import { ReelPlayer } from './ReelPlayer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)
const hasFixture = existsSync(fixturePath)
const doc = (hasFixture ? JSON.parse(readFileSync(fixturePath, 'utf8')) : null) as ReelDoc
const live = new Map<string, number>()
const count = (kind: string, by: number) => live.set(kind, (live.get(kind) ?? 0) + by)
let draws = 0
let lost = 0

function fakeGl() {
  const made: Record<string, unknown> = {}
  return new Proxy(made, {
    get(_, name: string) {
      if (name === 'isContextLost') return () => false
      if (name === 'getExtension') return () => ({ loseContext: () => lost++ })
      if (name === 'getShaderParameter' || name === 'getProgramParameter') return () => true
      if (name === 'drawArrays') return () => draws++
      const made = /^create(\w+)$/.exec(name)
      if (made) return () => (count(made[1]!, 1), {})
      const freed = /^delete(\w+)$/.exec(name)
      if (freed) return (x: unknown) => void (x && count(freed[1]!, -1))
      // Constants are upper case; everything else is a call that does nothing.
      return /^[A-Z0-9_]+$/.test(name) ? 1 : () => ({})
    },
  })
}

const frames = new Map<number, FrameRequestCallback>()
let frameId = 0
const flush = async () => {
  for (let i = 0; i < 5; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
      const run = [...frames.values()]
      frames.clear()
      for (const cb of run) cb(0)
    })
}

const api = (proxy: () => Promise<unknown>) =>
  ({
    proxy,
    proxyUrl: (_: string, m: string) => `/proxy/${m}?session=secret`,
    mediaUrl: (id: string) => `/media/${id}?session=secret`,
    packUrl: (p: string, f: string) => `/packs/${p}/${f}?session=secret`,
  }) as unknown as ReelsApi
const covered = async () => ({
  media: {
    rec: { from: 59000, to: 75000, w: 1280, h: 720 },
    cam: { from: 59000, to: 67000, w: 1280, h: 720 },
  },
})

beforeEach(() => {
  live.clear()
  draws = lost = 0
  frames.clear()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++frameId, cb)
    return frameId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal('fetch', async () => ({ ok: false }))
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
    return kind === 'webgl2' ? fakeGl() : null
  } as never
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe.skipIf(!hasFixture)('ReelPlayer', () => {
  it('draws a reel that is being dragged, and the saved one again after', async () => {
    const clock = createClock()
    const text = doc.texts[0]!
    clock.seek(text.at + Math.floor(text.dur / 2))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () =>
      root.render(
        <ReelPlayer doc={doc} clock={clock} api={api(covered)} reelId="r1" onProblem={() => {}} />,
      ),
    )
    await flush()
    const before = draws
    const place = { ...text.place, x: text.place.x + 200 }
    showClockDraft(clock, { ...doc, texts: [{ ...text, place }, ...doc.texts.slice(1)] })
    await flush()
    const drawnOnce = draws
    expect(drawnOnce).toBeGreaterThan(before)
    showClockDraft(clock, null)
    await flush()
    expect(draws).toBeGreaterThan(drawnOnce)
    await act(async () => root.unmount())
    // Nobody listens any more.
    showClockDraft(clock, doc)
  })

  it('mounts, draws, sits still, and leaves nothing behind', async () => {
    const clock = createClock()
    const subscribe = clock.subscribe
    let listening = 0
    clock.subscribe = (cb) => {
      listening++
      const off = subscribe(cb)
      return () => {
        listening--
        off()
      }
    }
    const added = vi.spyOn(document, 'addEventListener')
    const host = document.body.appendChild(document.createElement('div'))

    for (let round = 0; round < 2; round++) {
      const root = createRoot(host)
      await act(async () =>
        root.render(<ReelPlayer api={api(covered)} reelId="r" doc={doc} clock={clock} />),
      )
      await flush()
      expect(draws).toBeGreaterThan(0)
      expect(frames.size).toBe(0)
      const videos = [...host.querySelectorAll('video')]
      expect(videos.map((v) => v.getAttribute('src'))).toEqual([
        '/proxy/rec?session=secret&v=59000-75000',
        '/proxy/cam?session=secret&v=59000-67000',
      ])
      expect(listening).toBe(1)

      await act(async () => clock.play())
      expect(frames.size).toBeGreaterThan(0)
      await act(async () => clock.pause())
      await flush()
      expect(frames.size).toBe(0)

      await act(async () => root.unmount())
      expect(listening).toBe(0)
      expect(frames.size).toBe(0)
      expect([...live].filter(([, n]) => n !== 0)).toEqual([])
      expect(videos.every((v) => !v.hasAttribute('src') && !v.isConnected)).toBe(true)
      expect(host.querySelectorAll('canvas, svg, video')).toHaveLength(0)
      expect(lost).toBe(round + 1)
    }
    const signals = added.mock.calls.map((c) => (c[2] as { signal?: AbortSignal })?.signal)
    expect(signals.filter((s) => s && !s.aborted)).toEqual([])
  })

  it('shows text as text, and pauses when the page is hidden', async () => {
    vi.stubGlobal(
      'FontFace',
      class {
        load = async () => this
      },
    )
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add: () => count('Font', 1), delete: () => count('Font', -1) },
    })
    const clock = createClock()
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const problems: string[] = []
    await act(async () =>
      root.render(
        <ReelPlayer
          api={api(covered)}
          reelId="r"
          doc={doc}
          clock={clock}
          onProblem={(m) => problems.push(m)}
        />,
      ),
    )
    clock.seek(1600)
    await flush()
    // The fonts' files are not served here, so the plain font is used and said so.
    expect(host.querySelector('svg')!.textContent).toContain('{shot}')
    expect(host.querySelector('svg')!.textContent).toContain('WAIT FOR IT...')
    expect(problems.join()).toMatch(/A font in this reel/)
    expect(problems.join()).not.toContain('session')
    clock.play()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock.playing).toBe(false)
    await act(async () => root.unmount())
  })

  it('readies every video inside the click, and stays silent once sound is refused', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const clock = createClock()
    const problems: string[] = []
    await act(async () =>
      root.render(
        <ReelPlayer
          api={api(covered)}
          reelId="r"
          doc={doc}
          clock={clock}
          onProblem={(m) => problems.push(m)}
        />,
      ),
    )
    await flush()
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
    const loads = vi.mocked(HTMLMediaElement.prototype.load)
    loads.mockClear()
    const refused = Object.assign(new Error('no'), { name: 'NotAllowedError' })
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(refused)
    clock.play()
    // The two showing were played; the four spares were loaded, all before this line.
    expect(loads).toHaveBeenCalledTimes(4)
    await flush()
    const videos = [...host.querySelectorAll('video')]
    expect(videos).toHaveLength(6)
    expect(videos.every((v) => v.muted || !v.getAttribute('src'))).toBe(true)
    expect(problems.join()).toContain('Sound is blocked')
    await act(async () => root.unmount())
  })

  it('stops the videos at once on pause, and stops the clock when it goes away', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false)
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const clock = createClock()
    await act(async () =>
      root.render(<ReelPlayer api={api(covered)} reelId="r" doc={doc} clock={clock} />),
    )
    await flush()
    clock.play()
    const pause = vi.mocked(HTMLMediaElement.prototype.pause)
    pause.mockClear()
    clock.pause() // A hidden window gets no more frames after this.
    expect(pause).toHaveBeenCalledTimes(host.querySelectorAll('video').length)
    clock.play()
    await act(async () => root.unmount())
    expect(clock.playing).toBe(false)
  })

  it('keeps captions above titles and the word lit through a gap, as the export does', async () => {
    vi.stubGlobal(
      'FontFace',
      class {
        load = async () => this
      },
    )
    const clock = createClock()
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const word = (at: number, end: number, text: string) => ({ at, end, text })
    const captions = { ...doc.captions!, words: [word(100, 300, 'one'), word(900, 1200, 'two')] }
    const view = { ...doc, captions }
    await act(async () =>
      root.render(<ReelPlayer api={api(covered)} reelId="r" doc={view} clock={clock} />),
    )
    clock.seek(600)
    await flush()
    const top = [...host.querySelectorAll('svg > g')].at(-1)!
    expect(top.textContent).toContain('one')
    const lit = [...top.querySelectorAll(`text[fill="${captions.active}"]`)]
    expect(lit.map((n) => n.textContent)).toEqual(['one'])
    await act(async () => root.unmount())
  })

  it('says so when the preview copies are missing or a video fails', async () => {
    const problems: string[] = []
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const clock = createClock()
    const render = (a: ReelsApi, id: string) =>
      act(async () =>
        root.render(
          <ReelPlayer
            api={a}
            reelId={id}
            doc={doc}
            clock={clock}
            onProblem={(m) => problems.push(m)}
          />,
        ),
      )
    await render(
      api(async () => Promise.reject(new Error('down'))),
      'a',
    )
    await flush()
    expect(problems.join()).toMatch(/preview copies could not be loaded/)
    await render(
      api(async () => ({ media: {} })),
      'b',
    )
    await flush()
    expect(problems.join()).toMatch(/no preview copy yet/)
    await render(api(covered), 'c')
    await flush()
    act(() => void host.querySelector('video')!.dispatchEvent(new Event('error')))
    expect(problems.join()).toMatch(/could not be played/)
    await act(async () => root.unmount())
  })
})
