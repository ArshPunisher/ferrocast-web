// Sound: the videos' own, voice tracks via pooled media elements, and music/FX through Web Audio.
// Per-track GainNode + AnalyserNode buses provide instant live mute, solo, faders and meters.

import type { AudioItem, Ms, ReelDoc, TrackId } from '@ferrocast/api'
import { layoutMain } from '@ferrocast/api'
import { LOOKAHEAD_MS, type Source } from './media'

// The export's sidechaincompress (graph.rs): threshold 0.02, ratio 6, attack 20 ms, release 300 ms,
// and ffmpeg's own soft knee. Its follower moves four times as fast as those times say.
const DUCK_THRESHOLD = Math.log(0.02)
const DUCK_RATIO = 6
const DUCK_HALF_KNEE = Math.log(2.82843) / 2
const DUCK_ATTACK_S = 0.02 / 4
const DUCK_RELEASE_S = 0.3 / 4
const MAX_VOICE_PLAYERS = 6
const VOICE_TIMEOUT_MS = 15_000

const EMPTY_SOLO: ReadonlySet<TrackId> = new Set()

interface RoutedNode {
  source: MediaElementAudioSourceNode
  itemGain: GainNode
  connectedTo: GainNode | null
}

// Per HTML/WebAudio spec, createMediaElementSource may only be called ONCE per (el, AudioContext).
const routedByElement = new WeakMap<HTMLMediaElement, WeakMap<AudioContext, RoutedNode>>()

interface TrackBus {
  gain: GainNode
  analyser: AnalyserNode | null
  buf: Float32Array<ArrayBuffer> | null
}

export function trackForAudioItem(item: AudioItem): TrackId {
  return item.voice ? 'sound' : (`audio:${item.lane}` as TrackId)
}

/** Effective multiplier for a sound track (`sound` or `audio:<lane>`), 0..2. */
export function trackMixGain(
  doc: ReelDoc,
  trackId: TrackId,
  soloTracks: ReadonlySet<TrackId> = EMPTY_SOLO,
): number {
  const tr = doc.tracks?.find((t) => t.id === trackId)
  if (tr?.mute) return 0
  if (soloTracks.size > 0 && !soloTracks.has(trackId)) return 0
  return Math.min(2, Math.max(0, (tr?.volume ?? 100) / 100))
}

/** The voice's followed power after these samples: quick to rise, slow to fall, as ffmpeg does it. */
export function followPower(power: number, samples: Float32Array, rate: number): number {
  const up = Math.min(1, 1 / (DUCK_ATTACK_S * rate))
  const down = Math.min(1, 1 / (DUCK_RELEASE_S * rate))
  let p = power
  for (const v of samples) {
    const now = v * v
    p += (now - p) * (now > p ? up : down)
  }
  return p
}

/** How much of the music is kept under a voice of this followed power. */
export function duckGain(power: number): number {
  const level = Math.log(Math.max(power, 1e-12)) / 2
  const over = level - DUCK_THRESHOLD
  if (over <= -DUCK_HALF_KNEE) return 1
  if (over >= DUCK_HALF_KNEE) return Math.exp(over / DUCK_RATIO - over)
  // Through the knee: a cubic from slope 1 to slope 1/ratio.
  const width = 2 * DUCK_HALF_KNEE
  const t = (over + DUCK_HALF_KNEE) / width
  const [t2, t3] = [t * t, t * t * t]
  const out =
    (2 * t3 - 3 * t2 + 1) * -DUCK_HALF_KNEE +
    (t3 - 2 * t2 + t) * width +
    ((3 * t2 - 2 * t3) * DUCK_HALF_KNEE) / DUCK_RATIO +
    ((t3 - t2) * width) / DUCK_RATIO
  return Math.exp(out - over)
}

export function gainAt(item: AudioItem, local: Ms): number {
  let g = item.volume / 100
  if (item.fade_in > 0) g *= Math.min(1, Math.max(0, local / item.fade_in))
  if (item.fade_out > 0) g *= Math.min(1, Math.max(0, (item.dur - local) / item.fade_out))
  return g
}

/** The stream's sound comes from the small copy, and an element keeps the pitch at another speed;
 * everything else is decoded and scheduled. */
export function playsInElement(item: AudioItem): boolean {
  return item.voice === true || (item.speed ?? 1) !== 1
}

/** Whether a changed document sounds the same, so buffer playback needn't restart. */
export function soundsSame(a: ReelDoc, b: ReelDoc): boolean {
  return (
    a.audio === b.audio &&
    a.media === b.media &&
    layoutMain(a.main).total === layoutMain(b.main).total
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

/** What AudioBuffer cues to schedule when playing from `t` at `rate` (excludes recording/voice clips). */
export function audioPlan(doc: ReelDoc, t: Ms, rate: number): Cue[] {
  const total = layoutMain(doc.main).total
  return doc.audio.flatMap((item) => {
    if (playsInElement(item)) return []
    const end = Math.min(item.dur, total - item.at)
    const local = Math.max(0, t - item.at)
    if (local >= end) return []
    const marks = new Set([local, end, item.fade_in, item.dur - item.fade_out])
    const seconds = (m: Ms) => Math.max(0, item.at + m - t) / 1000 / rate
    const points = [...marks]
      .filter((m) => m >= local && m <= end)
      .sort((a, b) => a - b)
      .map((m): [number, number] => [seconds(m), gainAt(item, m)])
    return [{ item, delay: seconds(local), local, points, stop: seconds(end) }]
  })
}

export interface VoiceNeed {
  id: string
  track: TrackId
  duck: boolean
  media: string
  time: number
  active: boolean
  speed: number
  volume: number
}

/** The stream's sound wanted at `t`, and the next one coming up. */
export function voiceNeeds(doc: ReelDoc, t: Ms): VoiceNeed[] {
  const total = layoutMain(doc.main).total
  const out: VoiceNeed[] = []
  let nearestNext: { item: AudioItem; start: Ms } | null = null

  for (const item of doc.audio) {
    if (!playsInElement(item)) continue
    const end = Math.min(item.at + item.dur, total)
    const speed = item.speed ?? 1
    if (t >= item.at && t < end) {
      const local = Math.max(0, t - item.at)
      out.push({
        id: item.id,
        track: trackForAudioItem(item),
        duck: item.duck,
        media: item.media,
        time: item.in + local * speed,
        active: true,
        speed,
        volume: gainAt(item, local),
      })
    } else if (item.at > t && item.at - t <= LOOKAHEAD_MS) {
      if (!nearestNext || item.at < nearestNext.start) {
        nearestNext = { item, start: item.at }
      }
    }
  }

  if (nearestNext) {
    const it = nearestNext.item
    out.push({
      id: it.id,
      track: trackForAudioItem(it),
      duck: it.duck,
      media: it.media,
      time: it.in,
      active: false,
      speed: it.speed ?? 1,
      volume: 0,
    })
  }
  return out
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
  const into = (local * (item.speed ?? 1)) / 1000
  return into < span ? start + into : null
}

interface VoiceSlot {
  id: number
  media: string
  key: string | null
  el: HTMLAudioElement
  url: string
  failed: boolean
  asked: number | null
  timer: ReturnType<typeof setTimeout> | null
  off: AbortController
}

export class Mixer {
  private ctx: AudioContext | null = null
  private master: TrackBus | null = null
  private readonly buses = new Map<TrackId, TrackBus>()
  private readonly activeMedia = new Set<HTMLMediaElement>()
  /** What goes quiet under the voice passes through one of these on its way to its track. */
  private readonly ducks = new Map<TrackId, GainNode>()
  private voicePower = 0
  private duckedAt = 0
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>()
  private playing: { node: AudioBufferSourceNode; gain: GainNode; trackId: TrackId }[] = []
  private voiceSlots: VoiceSlot[] = []
  private nextVoiceSlotId = 0
  private latestDoc: ReelDoc | null = null
  private latestSolo: ReadonlySet<TrackId> = EMPTY_SOLO
  private run = 0
  /** Settles once sound really comes out. */
  private awake: Promise<void> = Promise.resolve()

  constructor(private readonly onProblem: (message: string) => void) {}

  private ensureMaster(ctx: AudioContext): TrackBus {
    if (this.master) return this.master
    const gain = ctx.createGain()
    const analyser = typeof ctx.createAnalyser === 'function' ? ctx.createAnalyser() : null
    let buf: Float32Array<ArrayBuffer> | null = null
    if (analyser) {
      analyser.fftSize = 256
      buf = new Float32Array(new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT))
      gain.connect(analyser).connect(ctx.destination)
    } else {
      gain.connect(ctx.destination)
    }
    this.master = { gain, analyser, buf }
    return this.master
  }

  private ensureBus(trackId: TrackId): TrackBus | null {
    const ctx = this.ctx
    if (!ctx) return null
    let bus = this.buses.get(trackId)
    if (!bus) {
      const master = this.ensureMaster(ctx)
      const gain = ctx.createGain()
      const mix = this.latestDoc ? trackMixGain(this.latestDoc, trackId, this.latestSolo) : 1
      gain.gain.value = mix
      const analyser = typeof ctx.createAnalyser === 'function' ? ctx.createAnalyser() : null
      let buf: Float32Array<ArrayBuffer> | null = null
      if (analyser) {
        analyser.fftSize = trackId === 'sound' ? 2048 : 256
        buf = new Float32Array(new ArrayBuffer(analyser.fftSize * Float32Array.BYTES_PER_ELEMENT))
        gain.connect(analyser).connect(master.gain)
      } else {
        gain.connect(master.gain)
      }
      bus = { gain, analyser, buf }
      this.buses.set(trackId, bus)
    }
    return bus
  }

  private into(trackId: TrackId, duck: boolean): GainNode | null {
    const bus = this.ensureBus(trackId)
    if (!bus || !duck || !this.ctx) return bus?.gain ?? null
    let node = this.ducks.get(trackId)
    if (!node) {
      node = this.ctx.createGain()
      node.connect(bus.gain)
      this.ducks.set(trackId, node)
    }
    return node
  }

  /** Once a frame: how loud the stream's sound is now decides how far the music goes down. */
  private followVoice() {
    const { ctx } = this
    const bus = this.buses.get('sound')
    if (!ctx || this.ducks.size === 0) return
    // Only what was played since the last frame; after a gap, the part the analyser still holds.
    const fresh = Math.round(Math.max(0, ctx.currentTime - this.duckedAt) * ctx.sampleRate)
    this.duckedAt = ctx.currentTime
    if (bus?.analyser && bus.buf) {
      bus.analyser.getFloatTimeDomainData(bus.buf)
      const heard = bus.buf.subarray(Math.max(0, bus.buf.length - fresh))
      this.voicePower = followPower(this.voicePower, heard, ctx.sampleRate)
    }
    const g = duckGain(this.voicePower)
    for (const node of this.ducks.values()) node.gain.setTargetAtTime(g, ctx.currentTime, 0.008)
  }

  /** Call inside the click that starts playing: browsers only allow sound from there. */
  unlock() {
    if (typeof AudioContext === 'undefined') return
    this.ctx ??= new AudioContext()
    this.ensureMaster(this.ctx)
    if (this.ctx.state !== 'running') this.awake = this.ctx.resume()
    for (const slot of this.voiceSlots) {
      if (!slot.url) slot.el.load?.()
      else if (slot.el.paused && !slot.failed) Promise.resolve(slot.el.play?.()).catch(() => {})
    }
  }

  /** Updates per-track gain nodes live during playback without stopping buffers. */
  setMix(doc: ReelDoc, soloTracks: ReadonlySet<TrackId> = EMPTY_SOLO) {
    this.latestDoc = doc
    this.latestSolo = soloTracks
    const ids = new Set<TrackId>(['sound'])
    for (const a of doc.audio) ids.add(trackForAudioItem(a))
    for (const t of doc.tracks ?? []) {
      if (t.id === 'sound' || t.id.startsWith('audio:')) ids.add(t.id)
    }
    for (const id of this.buses.keys()) ids.add(id)
    for (const id of ids) {
      const bus = this.buses.get(id)
      if (bus) {
        bus.gain.gain.value = trackMixGain(doc, id, soloTracks)
      }
    }
  }

  /** Routes `el` through `trackId`'s GainNode (`createMediaElementSource` called at most once per `(el, ctx)`). */
  volume(el: HTMLMediaElement, volume: number, trackId: TrackId = 'sound', duck = false) {
    const ctx = this.ctx
    if (!ctx) {
      const trackMult = this.latestDoc ? trackMixGain(this.latestDoc, trackId, this.latestSolo) : 1
      const eff = Math.max(0, volume * trackMult)
      el.muted = eff <= 0
      el.volume = Math.min(1, eff)
      return
    }

    let ctxMap = routedByElement.get(el)
    if (!ctxMap) {
      ctxMap = new WeakMap()
      routedByElement.set(el, ctxMap)
    }
    let held = ctxMap.get(ctx)
    if (!held) {
      const source = ctx.createMediaElementSource(el)
      const itemGain = ctx.createGain()
      source.connect(itemGain)
      held = { source, itemGain, connectedTo: null }
      ctxMap.set(ctx, held)
    }
    const into = this.into(trackId, duck)
    if (into && held.connectedTo !== into) {
      try {
        held.itemGain.disconnect()
      } catch {
        // Not connected yet.
      }
      held.itemGain.connect(into)
      held.connectedTo = into
    }
    this.activeMedia.add(el)
    el.muted = volume <= 0
    el.volume = 1
    held.itemGain.gain.value = Math.max(0, volume)
  }

  /** Disconnects element output without invalidating its one-time MediaElementAudioSourceNode. */
  release(el: HTMLMediaElement) {
    this.activeMedia.delete(el)
    const ctx = this.ctx
    if (!ctx) return
    const held = routedByElement.get(el)?.get(ctx)
    if (!held) return
    held.itemGain.gain.value = 0
    try {
      held.itemGain.disconnect()
    } catch {
      // Already disconnected.
    }
    held.connectedTo = null
  }

  private createVoiceSlot(): VoiceSlot {
    const el = document.createElement('audio')
    el.preload = 'auto'
    if ('preservesPitch' in el) el.preservesPitch = true
    if ('webkitPreservesPitch' in el) {
      ;(el as HTMLAudioElement & { webkitPreservesPitch: boolean }).webkitPreservesPitch = true
    }
    el.setAttribute('aria-hidden', 'true')
    const slot: VoiceSlot = {
      id: this.nextVoiceSlotId++,
      media: '',
      key: null,
      el,
      url: '',
      failed: false,
      asked: null,
      timer: null,
      off: new AbortController(),
    }
    el.addEventListener(
      'error',
      () => {
        if (slot.timer) clearTimeout(slot.timer)
        slot.timer = null
        slot.failed = true
        this.onProblem(
          'Stream audio in this reel could not be played. Make the preview copies again.',
        )
      },
      { signal: slot.off.signal },
    )
    for (const ev of ['loadedmetadata', 'loadeddata', 'seeked', 'canplay']) {
      el.addEventListener(
        ev,
        () => {
          if (slot.timer) clearTimeout(slot.timer)
          slot.timer = null
        },
        { signal: slot.off.signal },
      )
    }
    this.voiceSlots.push(slot)
    return slot
  }

  /** Keeps the pooled media elements of the stream's sound in step. */
  syncVoices(
    doc: ReelDoc,
    t: Ms,
    source: (media: string) => Source | null,
    playing: boolean,
    rate: number,
    soloTracks: ReadonlySet<TrackId> = this.latestSolo,
  ) {
    this.setMix(doc, soloTracks)
    const needs = voiceNeeds(doc, t)
    const wanted = new Map<VoiceNeed, Source>()
    for (const need of needs) {
      const src = source(need.media)
      if (src) wanted.set(need, src)
    }

    const usedSlots = new Set<VoiceSlot>()
    const pickSlot = (need: VoiceNeed, url: string): VoiceSlot | null => {
      const byKey = this.voiceSlots.find((s) => !usedSlots.has(s) && s.key === need.id)
      if (byKey) return byKey
      const byUrl = this.voiceSlots.find((s) => !usedSlots.has(s) && s.url === url)
      if (byUrl) return byUrl
      const unused = this.voiceSlots.find((s) => !usedSlots.has(s) && s.key === null)
      if (unused) return unused
      if (this.voiceSlots.length < MAX_VOICE_PLAYERS) return this.createVoiceSlot()
      return this.voiceSlots.find((s) => !usedSlots.has(s)) ?? null
    }

    for (const [need, from] of wanted) {
      const slot = pickSlot(need, from.url)
      if (!slot) continue
      usedSlots.add(slot)
      slot.key = need.id
      slot.media = need.media
      if (slot.url !== from.url) {
        if (slot.timer) clearTimeout(slot.timer)
        slot.url = from.url
        slot.failed = false
        slot.asked = null
        const other = new URL(from.url, location.href).origin !== location.origin
        slot.el.crossOrigin = other ? 'anonymous' : null
        slot.el.src = from.url
        slot.timer = setTimeout(() => {
          slot.timer = null
          this.onProblem('Stream audio is taking a long time to load.')
        }, VOICE_TIMEOUT_MS)
      }
      const el = slot.el
      this.volume(el, need.active ? need.volume : 0, need.track, need.duck)
      if (el.readyState < 1) continue
      const want = Math.max(0, (need.time - from.from) / 1000)
      const drift = el.currentTime - want
      if (!playing || !need.active) {
        if (!el.paused) el.pause()
        if (Math.abs(drift) > 0.02 && !el.seeking && slot.asked !== want) {
          slot.asked = want
          el.currentTime = want
        }
        continue
      }
      slot.asked = null
      if (
        need.time < from.from ||
        (Number.isFinite(el.duration) && el.duration > 0 && want >= el.duration - 0.05)
      ) {
        if (!el.paused) el.pause()
        continue
      }
      if (Math.abs(drift) > 0.25 && !el.seeking) el.currentTime = want
      const nudge =
        Math.abs(drift) > 0.025
          ? Math.round(Math.max(-0.08, Math.min(0.08, -drift / 2)) / 0.02) * 0.02
          : 0
      const speed = Math.max(0.0625, Math.min(16, need.speed * rate * (1 + nudge)))
      if ('preservesPitch' in el) el.preservesPitch = true
      if (Math.abs(el.playbackRate - speed) > 0.001) el.playbackRate = speed
      if (el.paused && !slot.failed) Promise.resolve(el.play?.()).catch(() => {})
    }

    for (const slot of this.voiceSlots) {
      if (usedSlots.has(slot)) continue
      slot.key = null
      if (slot.timer) clearTimeout(slot.timer)
      slot.timer = null
      this.volume(slot.el, 0, 'sound')
      if (!slot.el.paused) slot.el.pause()
    }
    if (playing) this.followVoice()
  }

  pauseVoices() {
    for (const slot of this.voiceSlots) {
      if (!slot.el.paused) slot.el.pause()
    }
  }

  /** Reads cheap peak levels (0..1) per track and `master` only while AudioContext is running. */
  readMeters(): Record<string, number> {
    if (!this.ctx || this.ctx.state !== 'running') return {}
    const out: Record<string, number> = {}
    const sample = (bus: TrackBus | null | undefined): number => {
      if (!bus?.analyser || !bus.buf) return 0
      bus.analyser.getFloatTimeDomainData(bus.buf)
      let peak = 0
      for (let i = 0; i < bus.buf.length; i++) {
        const v = Math.abs(bus.buf[i]!)
        if (v > peak) peak = v
      }
      return Math.min(1, peak)
    }
    for (const [id, bus] of this.buses) {
      out[id] = sample(bus)
    }
    out.master = sample(this.master)
    return out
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

  /** Starts non-recording AudioBuffer cues routed into per-track gain nodes. */
  start(
    doc: ReelDoc,
    now: () => Ms,
    rate: number,
    url: (media: string) => string | null,
    soloTracks: ReadonlySet<TrackId> = this.latestSolo,
  ) {
    this.stop()
    this.setMix(doc, soloTracks)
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
        const latest = this.latestDoc ?? doc
        const [cue] = audioPlan({ ...latest, audio: [item] }, now(), rate)
        const offset = cue ? cueOffset(item, cue.local, buffer.duration) : null
        if (!cue || offset === null) return
        const trackId = trackForAudioItem(item)
        const into = this.into(trackId, item.duck)
        if (!into) return
        const from = ctx.currentTime
        const node = ctx.createBufferSource()
        node.buffer = buffer
        node.playbackRate.value = (item.speed ?? 1) * rate
        node.loop = item.loop
        node.loopStart = item.in / 1000
        node.loopEnd = buffer.duration
        const gain = ctx.createGain()
        cue.points.forEach(([s, g], i) => {
          if (i === 0) gain.gain.setValueAtTime(g, from + s)
          else gain.gain.linearRampToValueAtTime(g, from + s)
        })
        node.connect(gain).connect(into)
        node.start(from + cue.delay, offset)
        node.stop(from + cue.stop)
        this.playing.push({ node, gain, trackId })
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
    this.pauseVoices()
  }

  dispose() {
    this.stop()
    for (const slot of this.voiceSlots) {
      if (slot.timer) clearTimeout(slot.timer)
      slot.off.abort()
      slot.el.pause?.()
      slot.el.removeAttribute?.('src')
      this.release(slot.el)
    }
    this.voiceSlots = []
    for (const el of [...this.activeMedia]) this.release(el)
    for (const bus of this.buses.values()) {
      bus.gain.disconnect()
      bus.analyser?.disconnect()
    }
    for (const node of this.ducks.values()) node.disconnect()
    this.ducks.clear()
    this.buses.clear()
    this.master?.gain.disconnect()
    this.master?.analyser?.disconnect()
    this.master = null
    this.buffers.clear()
    void this.ctx?.close()
    this.ctx = null
  }
}
