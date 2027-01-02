// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOverlay } from '../src/runtime'
import { _resetAlertAudioForTest } from '../src/widgets/alerts'
import { alert, frame, snapshot } from './helpers'

interface FakeNode {
  buffer: AudioBuffer | null
  onended: (() => void) | null
  started: number[]
  stopped: number
  connect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
}

function makeWebAudioMock() {
  const nodes: FakeNode[] = []
  const gainValues: number[] = []
  let resumeCalls = 0
  let state: AudioContextState = 'suspended'
  let now = 0
  class FakeAudioContext {
    destination = { kind: 'destination' }
    get state() {
      return state
    }
    get currentTime() {
      return now
    }
    resume() {
      resumeCalls += 1
      state = 'running'
      return Promise.resolve()
    }
    decodeAudioData = vi.fn(async () => ({ duration: 1.2 }) as AudioBuffer)
    createGain() {
      const g = {
        gain: {
          set value(v: number) {
            gainValues.push(v)
          },
          get value() {
            return gainValues[gainValues.length - 1] ?? 1
          },
        },
        connect: vi.fn((d: unknown) => d),
      }
      return g
    }
    createBufferSource() {
      const n: FakeNode = {
        buffer: null,
        onended: null,
        started: [],
        stopped: 0,
        connect: vi.fn((d: unknown) => d),
        start: vi.fn((_when = 0, offset = 0) => {
          n.started.push(offset)
        }),
        stop: vi.fn(() => {
          n.stopped += 1
        }),
      }
      nodes.push(n)
      return n
    }
  }
  return {
    FakeAudioContext,
    nodes,
    gainValues,
    getResumeCalls: () => resumeCalls,
    advanceTime: (s: number) => {
      now += s
    },
  }
}

async function flushMicrotasks(n = 8) {
  for (let i = 0; i < n; i++) await Promise.resolve()
}

describe('AlertsWidget Web Audio playback and overlap handling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    _resetAlertAudioForTest()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    _resetAlertAudioForTest()
  })

  it('plays short built-in alert sounds via Web Audio AudioBufferSourceNode after resuming context', async () => {
    const wa = makeWebAudioMock()
    const audioCtor = vi.fn()
    vi.stubGlobal('AudioContext', wa.FakeAudioContext)
    vi.stubGlobal('Audio', audioCtor)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) })),
    )

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    box.apply(
      frame(
        'alert',
        alert('a1', { sound: 'builtin:wink', volume: 80, tts_audio: 'tts-1', tts_text: null }),
      ),
    )
    await flushMicrotasks()

    expect(audioCtor).not.toHaveBeenCalled()
    expect(wa.getResumeCalls()).toBeGreaterThanOrEqual(1)
    expect(wa.nodes).toHaveLength(1)
    expect(wa.nodes[0]!.started).toEqual([0])
    expect(wa.gainValues[0]).toBeCloseTo(0.8)

    // Ending the alert sound triggers TTS playback via Web Audio.
    wa.nodes[0]!.onended?.()
    await flushMicrotasks()
    expect(wa.nodes).toHaveLength(2)

    box.destroy()
    expect(wa.nodes[1]!.stopped).toBe(1)
  })

  it('falls back to HTMLAudioElement when Web Audio fetch or decode fails', async () => {
    const wa = makeWebAudioMock()
    const played: string[] = []
    vi.stubGlobal('AudioContext', wa.FakeAudioContext)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 403 })),
    )
    vi.stubGlobal(
      'Audio',
      vi.fn(function (
        this: {
          volume: number
          ended: boolean
          paused: boolean
          currentTime: number
          addEventListener: () => void
          play: () => Promise<void>
          pause: () => void
        },
        url: string,
      ) {
        played.push(url)
        this.volume = 1
        this.ended = false
        this.paused = false
        this.currentTime = 0
        this.addEventListener = () => {}
        this.play = () => Promise.resolve()
        this.pause = () => {
          this.paused = true
        }
      }),
    )

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    box.apply(frame('alert', alert('a-fallback', { sound: 'custom-sfx', tts_audio: null })))
    await flushMicrotasks()

    expect(wa.nodes).toHaveLength(0)
    expect(played).toEqual(['media/custom-sfx'])
    box.destroy()
  })

  it('stops lingering audio before starting the next alert and still plays TTS when sound finishes during exit', async () => {
    const started: string[] = []
    const paused: string[] = []
    const endedByUrl = new Map<string, () => void>()
    vi.stubGlobal(
      'Audio',
      vi.fn(function (
        this: {
          volume: number
          ended: boolean
          paused: boolean
          currentTime: number
          addEventListener: (e: string, fn: () => void) => void
          play: () => Promise<void>
          pause: () => void
        },
        url: string,
      ) {
        started.push(url)
        this.volume = 1
        this.ended = false
        this.paused = false
        this.currentTime = 0
        this.addEventListener = (e, fn) => {
          if (e === 'ended') endedByUrl.set(url, fn)
        }
        this.play = () => Promise.resolve()
        this.pause = () => {
          this.paused = true
          paused.push(url)
        }
      }),
    )

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    // Alert 1 has a short 1000ms hold, a long sound, and TTS.
    box.apply(
      frame(
        'alert',
        alert('a1', { duration_ms: 1000, sound: 'long-sfx', tts_audio: 'tts-1', tts_text: null }),
      ),
    )
    box.apply(frame('alert', alert('a2', { duration_ms: 3000, sound: 'next-sfx' })))
    expect(started).toEqual(['media/long-sfx'])

    // Hold expires -> alert 1 starts exiting (p.leaving = true). Sound ends right then: TTS still starts.
    vi.advanceTimersByTime(1000)
    endedByUrl.get('media/long-sfx')?.()
    expect(started).toEqual(['media/long-sfx', 'media/tts-1'])

    // Exit + gap finishes -> Alert 2 starts and cuts Alert 1's lingering TTS so they don't overlap.
    vi.advanceTimersByTime(600)
    expect(paused).toContain('media/tts-1')
    expect(started).toEqual(['media/long-sfx', 'media/tts-1', 'media/next-sfx'])

    box.destroy()
  })

  it('pauses and resumes buffers at offset 0 and defers fallback audio while hidden', async () => {
    const wa = makeWebAudioMock()
    let resolveFetch!: (v: unknown) => void
    vi.stubGlobal('AudioContext', wa.FakeAudioContext)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((r) => {
            resolveFetch = r
          }),
      ),
    )
    const fallbackPlays: string[] = []
    vi.stubGlobal(
      'Audio',
      vi.fn(function (
        this: {
          volume: number
          ended: boolean
          paused: boolean
          currentTime: number
          addEventListener: () => void
          play: () => Promise<void>
          pause: () => void
        },
        url: string,
      ) {
        this.volume = 1
        this.ended = false
        this.paused = true
        this.currentTime = 0
        this.addEventListener = () => {}
        this.play = () => {
          this.paused = false
          fallbackPlays.push(url)
          return Promise.resolve()
        }
        this.pause = () => {
          this.paused = true
        }
      }),
    )

    // 1. Decode fails while hidden -> fallback does not play until visible again.
    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    box.apply(frame('alert', alert('a-hidden', { sound: 'fallback-sfx', tts_audio: null })))
    box.setVisible(false)
    resolveFetch({ ok: false, status: 500 })
    await flushMicrotasks()
    expect(fallbackPlays).toEqual([])
    box.setVisible(true)
    expect(fallbackPlays).toEqual(['media/fallback-sfx'])
    box.destroy()

    // 2. Web Audio buffer paused immediately at currentTime === 0 resumes at offset 0.
    _resetAlertAudioForTest()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) })),
    )
    const box2 = createOverlay(document.createElement('div'), { audio: true })
    box2.apply(snapshot())
    box2.apply(frame('alert', alert('a-zero', { sound: 'builtin:wink', tts_audio: null })))
    await flushMicrotasks()
    expect(wa.nodes).toHaveLength(1)
    expect(wa.nodes[0]!.started).toEqual([0])
    box2.setVisible(false)
    expect(wa.nodes[0]!.stopped).toBe(1)
    box2.setVisible(true)
    expect(wa.nodes).toHaveLength(2)
    expect(wa.nodes[1]!.started).toEqual([0])
    box2.destroy()
  })

  it('keeps HTMLAudioElement fallback resumable when source hiding aborts a pending play()', async () => {
    let playCount = 0
    let rejectPendingPlay: ((err: Error) => void) | null = null
    vi.stubGlobal(
      'Audio',
      vi.fn(function (this: {
        volume: number
        ended: boolean
        paused: boolean
        currentTime: number
        addEventListener: () => void
        play: () => Promise<void>
        pause: () => void
      }) {
        this.volume = 1
        this.ended = false
        this.paused = true
        this.currentTime = 0
        this.addEventListener = () => {}
        this.play = () => {
          playCount += 1
          this.paused = false
          if (playCount === 1) {
            return new Promise<void>((_resolve, reject) => {
              rejectPendingPlay = reject
            })
          }
          return Promise.resolve()
        }
        this.pause = () => {
          this.paused = true
          const reject = rejectPendingPlay
          rejectPendingPlay = null
          reject?.(
            new DOMException(
              'The play() request was interrupted by a call to pause().',
              'AbortError',
            ),
          )
        }
      }),
    )

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    box.apply(frame('alert', alert('a-abort', { sound: 'abort-sfx', tts_audio: null })))
    expect(playCount).toBe(1)

    // Hide while first play() promise is still pending: pause() rejects it with AbortError.
    box.setVisible(false)
    await flushMicrotasks()

    // Showing again must still resume playback instead of treating AbortError as completion.
    box.setVisible(true)
    expect(playCount).toBe(2)
    box.destroy()
  })
})
