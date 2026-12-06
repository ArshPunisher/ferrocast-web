// Item 39 (6 Dec): picking Cascade in the editor played nothing in the Mac app. The preview's
// audio context is made by the first play, which is not a click (the stage plays when it
// opens): WebKit makes such a context "suspended", and a sound started on it never comes out
// (or comes out seconds late). The page now wakes every audio context on the first click,
// key press or tap, and a sound waits for its context to run instead of starting on a dead one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Ctx = FakeContext
const made: Ctx[] = []
let startedWhile: string[] = []
/** What a context does when resume() is called: a click-made one runs, a blocked one stays. */
let resumeWorks = true

class FakeContext {
  state: 'suspended' | 'running' = 'suspended'
  destination = {}
  currentTime = 0
  constructor() {
    made.push(this)
  }
  resume(): Promise<void> {
    // Waking takes a moment (the audio device starting), and may never happen.
    if (!resumeWorks) return Promise.resolve()
    return new Promise((r) =>
      setTimeout(() => {
        this.state = 'running'
        r()
      }, 5),
    )
  }
  decodeAudioData(): Promise<unknown> {
    return Promise.resolve({ duration: 1 })
  }
  createGain() {
    const param = {
      value: 1,
      setValueAtTime: () => param,
      linearRampToValueAtTime: () => param,
      exponentialRampToValueAtTime: () => param,
      setTargetAtTime: () => param,
    }
    return { gain: param, connect: (n: unknown) => n, disconnect() {} }
  }
  createOscillator() {
    const startedOn = () => this.state
    const freq = {
      setValueAtTime: () => freq,
      exponentialRampToValueAtTime: () => freq,
      value: 0,
    }
    return {
      type: 'sine',
      frequency: freq,
      connect: (n: unknown) => n,
      start() {
        startedWhile.push('osc:' + startedOn())
      },
      stop() {},
    }
  }
  createBufferSource() {
    const startedOn = () => this.state
    return {
      buffer: null,
      onended: null,
      connect: (n: unknown) => n,
      start() {
        startedWhile.push(startedOn())
      },
      stop() {},
    }
  }
}

beforeEach(() => {
  made.length = 0
  startedWhile = []
  resumeWorks = true
  vi.resetModules()
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    ),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const flush = () => new Promise((r) => setTimeout(r, 20))

describe('the preview sound and the audio context', () => {
  it('never starts a sound on a context that is not running yet', async () => {
    const { playBuiltin } = await import('../src/design/sounds')
    playBuiltin('cascade', 70)
    await flush()
    expect(startedWhile).toEqual(['running'])
  })

  it('drops the sound, rather than playing it late, when the context stays blocked', async () => {
    resumeWorks = false
    const { playBuiltin } = await import('../src/design/sounds')
    playBuiltin('cascade', 70)
    await new Promise((r) => setTimeout(r, 900))
    expect(startedWhile).toEqual([])
  })

  it('holds an impact hit until its context runs, and drops it if it never does', async () => {
    const { playImpact } = await import('../src/design/impact-sound')
    playImpact('blip', 1, 70)
    await flush()
    expect(startedWhile).toEqual(['osc:running'])
    startedWhile = []
    made.length = 0
    vi.resetModules()
    resumeWorks = false
    const again = await import('../src/design/impact-sound')
    again.playImpact('blip', 1, 70)
    await new Promise((r) => setTimeout(r, 500))
    expect(startedWhile).toEqual([])
  })

  it('holds a screen sound until its context runs, and drops it if it never does', async () => {
    const { playUrl } = await import('../src/design/screen-sounds')
    playUrl('/a.mp3', 0.7)
    await flush()
    expect(startedWhile).toEqual(['running'])
    startedWhile = []
    vi.resetModules()
    resumeWorks = false
    const again = await import('../src/design/screen-sounds')
    again.playUrl('/b.mp3', 0.7)
    await new Promise((r) => setTimeout(r, 900))
    expect(startedWhile).toEqual([])
  })

  it('wakes the contexts on the first click, key press or tap anywhere', async () => {
    const { installAudioUnlock } = await import('../src/design/audio-unlock')
    const off = installAudioUnlock(document)
    expect(made).toHaveLength(0)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    // sounds, impact hits and the screen's sounds each have one
    expect(made.length).toBeGreaterThanOrEqual(3)
    await flush()
    expect(made.every((c) => c.state === 'running')).toBe(true)
    off()
    const n = made.length
    document.body.dispatchEvent(new Event('keydown', { bubbles: true }))
    expect(made).toHaveLength(n)
  })
})
