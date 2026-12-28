// Sound: the videos' own, and the audio items through Web Audio. Volumes, fades and ducking are
// close to the export, not exact (REELS.md D15).

import type { AudioItem, Ms, ReelDoc } from '@ferrocast/api'
import { layoutMain } from '@ferrocast/api'

const DUCK_GAIN = 0.3
const DUCK_RAMP = 150

/** When someone is talking, on the reel's time: the caption words, close ones joined. */
export function speech(doc: ReelDoc): [Ms, Ms][] {
  const out: [Ms, Ms][] = []
  for (const w of doc.captions?.words ?? []) {
    const last = out[out.length - 1]
    if (last && w.at - last[1] <= DUCK_RAMP * 2) last[1] = Math.max(last[1], w.end)
    else out.push([w.at, w.end])
  }
  return out
}

export function gainAt(item: AudioItem, local: Ms, talking: [Ms, Ms][]): number {
  let g = item.volume / 100
  if (item.fade_in > 0) g *= Math.min(1, Math.max(0, local / item.fade_in))
  if (item.fade_out > 0) g *= Math.min(1, Math.max(0, (item.dur - local) / item.fade_out))
  if (item.duck) {
    const t = item.at + local
    let near = 0
    for (const [a, b] of talking) {
      const away = t < a ? a - t : t > b ? t - b : 0
      near = Math.max(near, 1 - away / DUCK_RAMP)
    }
    g *= 1 - (1 - DUCK_GAIN) * near
  }
  return g
}

/** Whether a changed document sounds the same, so playing needn't start its sounds again. */
export function soundsSame(a: ReelDoc, b: ReelDoc): boolean {
  return (
    a.audio === b.audio &&
    a.media === b.media &&
    layoutMain(a.main).total === layoutMain(b.main).total &&
    (a.captions?.words === b.captions?.words || !b.audio.some((x) => x.duck))
  )
}

export interface Cue {
  item: AudioItem
  /** Seconds of real time from now until it starts. */
  delay: number
  /** How far into the item it starts, ms. */
  local: Ms
  /** [seconds from now, gain], straight lines between. */
  points: [number, number][]
  /** Seconds of real time from now until it stops. */
  stop: number
}

/** What to schedule when playing from `t` at `rate`. */
export function audioPlan(doc: ReelDoc, t: Ms, rate: number): Cue[] {
  const total = layoutMain(doc.main).total
  const talking = speech(doc)
  return doc.audio.flatMap((item) => {
    const end = Math.min(item.dur, total - item.at)
    const local = Math.max(0, t - item.at)
    if (local >= end) return []
    const marks = new Set([local, end, item.fade_in, item.dur - item.fade_out])
    if (item.duck)
      for (const [a, b] of talking)
        for (const m of [a - DUCK_RAMP, a, b, b + DUCK_RAMP]) marks.add(m - item.at)
    const seconds = (m: Ms) => Math.max(0, item.at + m - t) / 1000 / rate
    const points = [...marks]
      .filter((m) => m >= local && m <= end)
      .sort((a, b) => a - b)
      .map((m): [number, number] => [seconds(m), gainAt(item, m, talking)])
    return [{ item, delay: seconds(local), local, points, stop: seconds(end) }]
  })
}

/** Where in the file to start: a looping sound goes back to `in`. Seconds; `null` past the end. */
export function cueOffset(item: AudioItem, local: Ms, length: number): number | null {
  const start = item.in / 1000
  const span = length - start
  if (span <= 0) return null
  if (item.loop) {
    const into = (((item.loop_offset ?? 0) + local) / 1000) % span
    return start + (into < 0 ? into + span : into)
  }
  const into = local / 1000
  return into < span ? start + into : null
}

export class Mixer {
  private ctx: AudioContext | null = null
  private readonly routed = new Map<
    HTMLMediaElement,
    { source: MediaElementAudioSourceNode; gain: GainNode }
  >()
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>()
  private playing: { node: AudioBufferSourceNode; gain: GainNode }[] = []
  private run = 0
  /** Settles once sound really comes out. */
  private awake: Promise<void> = Promise.resolve()

  constructor(private readonly onProblem: (message: string) => void) {}

  /** Call inside the click that starts playing: browsers only allow sound from there. */
  unlock() {
    if (typeof AudioContext === 'undefined') return
    this.ctx ??= new AudioContext()
    // Safari also has "interrupted", after a call or another app took the sound.
    if (this.ctx.state !== 'running') this.awake = this.ctx.resume()
  }

  /** Louder than 100% needs a gain node; everything else uses the element's own volume. */
  volume(el: HTMLMediaElement, volume: number) {
    let held = this.routed.get(el)
    if (!held && volume > 1 && this.ctx) {
      const source = this.ctx.createMediaElementSource(el)
      const gain = this.ctx.createGain()
      source.connect(gain).connect(this.ctx.destination)
      held = { source, gain }
      this.routed.set(el, held)
    }
    el.muted = volume <= 0
    el.volume = held ? 1 : Math.min(1, Math.max(0, volume))
    if (held) held.gain.gain.value = volume
  }

  release(el: HTMLMediaElement) {
    const held = this.routed.get(el)
    held?.source.disconnect()
    held?.gain.disconnect()
    this.routed.delete(el)
  }

  private buffer(url: string): Promise<AudioBuffer | null> {
    let held = this.buffers.get(url)
    if (!held) {
      held = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('not found'))))
        .then((bytes) => this.ctx?.decodeAudioData(bytes) ?? null)
        .catch(() => {
          this.buffers.delete(url) // Tried again on the next play.
          if (this.ctx) this.onProblem('A sound in this reel could not be played. Add it again.')
          return null
        })
      this.buffers.set(url, held)
    }
    return held
  }

  /** Starts the audio items; whatever was playing stops. `now` is the reel's time: the sound
   * output takes a moment to wake and files to load, and each item joins in where the reel is. */
  start(doc: ReelDoc, now: () => Ms, rate: number, url: (media: string) => string | null) {
    this.stop()
    const ctx = this.ctx
    if (!ctx) return
    const run = this.run
    const wanted = new Set<string>()
    for (const { item } of audioPlan(doc, now(), rate)) {
      const at = url(item.media)
      if (!at) continue
      wanted.add(at)
      void Promise.all([this.buffer(at), this.awake]).then(([buffer]) => {
        if (!buffer || run !== this.run) return
        const [cue] = audioPlan({ ...doc, audio: [item] }, now(), rate)
        const offset = cue ? cueOffset(item, cue.local, buffer.duration) : null
        if (!cue || offset === null) return
        const from = ctx.currentTime
        const node = ctx.createBufferSource()
        node.buffer = buffer
        node.playbackRate.value = rate
        node.loop = item.loop
        node.loopStart = item.in / 1000
        node.loopEnd = buffer.duration
        const gain = ctx.createGain()
        cue.points.forEach(([s, g], i) => {
          if (i === 0) gain.gain.setValueAtTime(g, from + s)
          else gain.gain.linearRampToValueAtTime(g, from + s)
        })
        node.connect(gain).connect(ctx.destination)
        node.start(from + cue.delay, offset)
        node.stop(from + cue.stop)
        this.playing.push({ node, gain })
      })
    }
    // Decoded music is big: only what this reel can still play is kept.
    for (const held of this.buffers.keys()) if (!wanted.has(held)) this.buffers.delete(held)
  }

  stop() {
    this.run++
    for (const { node, gain } of this.playing) {
      try {
        node.stop()
      } catch {
        // Already over.
      }
      node.disconnect()
      gain.disconnect()
    }
    this.playing = []
  }

  dispose() {
    this.stop()
    for (const el of [...this.routed.keys()]) this.release(el)
    this.buffers.clear()
    void this.ctx?.close()
    this.ctx = null
  }
}
