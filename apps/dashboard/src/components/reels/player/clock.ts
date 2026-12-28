// The player's time, kept outside React so a frame never re-renders a component.

import type { ReelDoc, TrackId } from '@ferrocast/api'

export interface ReelClock {
  readonly ms: number
  readonly playing: boolean
  readonly speed: number
  /** Goes up on play, pause, seek and rate, so a listener can tell a jump from a tick. */
  readonly version: number
  play(): void
  pause(): void
  seek(ms: number): void
  rate(speed: number): void
  /** Called at once on play, pause, seek and rate (still inside the click), then every frame. */
  subscribe(cb: (ms: number) => void): () => void
}

interface ClockMixBridge {
  solo: ReadonlySet<TrackId>
  listeners: Set<(solo: ReadonlySet<TrackId>) => void>
  readMeters: (() => Record<string, number>) | null
  showDraft: ((doc: ReelDoc | null) => void) | null
}

const EMPTY_SOLO: ReadonlySet<TrackId> = new Set()
const mixBridges = new WeakMap<ReelClock, ClockMixBridge>()

function getBridge(clock: ReelClock): ClockMixBridge {
  let b = mixBridges.get(clock)
  if (!b) {
    b = { solo: EMPTY_SOLO, listeners: new Set(), readMeters: null, showDraft: null }
    mixBridges.set(clock, b)
  }
  return b
}

export function setClockSoloTracks(clock: ReelClock, ids: readonly TrackId[]): void {
  const b = getBridge(clock)
  b.solo = new Set(ids)
  for (const fn of [...b.listeners]) fn(b.solo)
}

export function getClockSoloTracks(clock: ReelClock): ReadonlySet<TrackId> {
  return mixBridges.get(clock)?.solo ?? EMPTY_SOLO
}

export function subscribeClockSolo(
  clock: ReelClock,
  cb: (solo: ReadonlySet<TrackId>) => void,
): () => void {
  const b = getBridge(clock)
  b.listeners.add(cb)
  return () => {
    b.listeners.delete(cb)
  }
}

export function setClockMeterReader(
  clock: ReelClock,
  reader: (() => Record<string, number>) | null,
): void {
  getBridge(clock).readMeters = reader
}

/** The player listens here for a reel that is only being tried out, as in the middle of a drag. */
export function setClockDraftViewer(
  clock: ReelClock,
  viewer: ((doc: ReelDoc | null) => void) | null,
): void {
  getBridge(clock).showDraft = viewer
}

/** Draws `doc` in the picture without saving it; `null` goes back to the saved reel. */
export function showClockDraft(clock: ReelClock, doc: ReelDoc | null): void {
  mixBridges.get(clock)?.showDraft?.(doc)
}

export function readClockMeters(clock: ReelClock): Record<string, number> {
  if (!clock.playing) return {}
  return mixBridges.get(clock)?.readMeters?.() ?? {}
}

export function createClock(): ReelClock {
  let base = 0
  let started = 0
  let playing = false
  let speed = 1
  let version = 0
  let raf = 0
  const subs = new Set<(ms: number) => void>()

  const now = () => (playing ? base + (performance.now() - started) * speed : base)
  const emit = () => {
    const ms = now()
    for (const cb of [...subs]) cb(ms)
  }
  const stopFrames = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  const frame = () => {
    raf = 0
    if (!playing) return
    emit()
    if (playing && subs.size && !raf) raf = requestAnimationFrame(frame)
  }
  const startFrames = () => {
    if (playing && subs.size && !raf) raf = requestAnimationFrame(frame)
  }
  const jump = (at: number) => {
    base = at
    started = performance.now()
    version++
  }

  return {
    get ms() {
      return now()
    },
    get playing() {
      return playing
    },
    get speed() {
      return speed
    },
    get version() {
      return version
    },
    play() {
      if (playing) return
      jump(base)
      playing = true
      emit()
      startFrames()
    },
    pause() {
      if (!playing) return
      jump(now())
      playing = false
      stopFrames()
      emit()
    },
    seek(ms) {
      jump(Math.max(0, Number.isFinite(ms) ? ms : 0))
      emit()
    },
    rate(next) {
      if (!(next > 0)) return
      jump(now())
      speed = next
      emit()
    },
    subscribe(cb) {
      subs.add(cb)
      startFrames()
      return () => {
        subs.delete(cb)
        if (!subs.size) stopFrames()
      }
    },
  }
}
