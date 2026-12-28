// The player's time, kept outside React so a frame never re-renders a component.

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
