// The videos behind the picture: which are wanted at a time, which element serves each, and
// keeping them in step with the clock. A segment about to start is loaded and sought early, so a
// cut has no gap.

import type { Ms, ReelDoc, Segment } from '@ferrocast/api'
import { layoutMain } from '@ferrocast/api'
import { activeSegmentsAt } from '../core/time'

export const LOOKAHEAD_MS = 1500
export const MAX_VIDEOS = 6
const LOAD_TIMEOUT_MS = 15_000

export interface Need {
  key: string
  media: string
  /** Source time. */
  time: number
  /** On screen now; otherwise only got ready. */
  active: boolean
  speed: number
  /** 0 to 2. */
  volume: number
}

export const needKey = (segment: Segment, from: 'main' | 'cam') => `${segment.id}:${from}`

export function videoNeeds(doc: ReelDoc, t: Ms): Need[] {
  const needs: Need[] = []
  const add = (s: Segment, source: number, active: boolean, gain: number) => {
    const shows = (from: 'main' | 'cam') =>
      s.layout.panes.some((p) => p.from === from) ||
      (from === 'main' && s.layout.back.kind === 'blur')
    // The main file is wanted even when unseen: its sound is the segment's.
    needs.push({
      key: needKey(s, 'main'),
      media: s.media,
      time: source,
      active,
      speed: s.speed,
      volume: s.detached ? 0 : active ? (s.volume / 100) * gain : 0,
    })
    if (s.cam && shows('cam') && source - s.cam.offset >= 0)
      needs.push({
        key: needKey(s, 'cam'),
        media: s.cam.media,
        time: source - s.cam.offset,
        active,
        speed: s.speed,
        volume: 0,
      })
  }
  const active = activeSegmentsAt(doc.main, t)
  for (const a of active) {
    const tr = a.transition
    const gain = !tr ? 1 : tr.role === 'incoming' ? tr.progress : 1 - tr.progress
    add(a.segment, a.sourceMs, true, gain)
  }
  const { starts } = layoutMain(doc.main)
  const next = starts.findIndex((start) => start > t)
  if (next >= 0 && starts[next]! - t <= LOOKAHEAD_MS) {
    const s = doc.main[next]!
    add(s, s.in, false, 0)
  }
  return needs
}

export interface Slot {
  id: number
  media: string
  key: string | null
  time: number
}

/** Which element serves each need: its own from before, else the closest free one, else a new
 * one (`null`). Needs beyond `max` elements get nothing. */
export function assignSlots(needs: Need[], slots: Slot[], max = MAX_VIDEOS) {
  const out = new Map<string, number | null>()
  const taken = new Set<number>()
  const give = (need: Need, id: number) => {
    out.set(need.key, id)
    taken.add(id)
  }
  for (const need of needs) {
    const own = slots.find((s) => s.key === need.key && s.media === need.media)
    if (own) give(need, own.id)
  }
  let total = slots.length
  for (const need of needs) {
    if (out.has(need.key)) continue
    const free = slots.filter((s) => !taken.has(s.id))
    const same = free
      .filter((s) => s.media === need.media)
      .sort((a, b) => Math.abs(a.time - need.time) - Math.abs(b.time - need.time))[0]
    const blank = free.find((s) => s.media === '')
    if (same) give(need, same.id)
    else if (blank) give(need, blank.id)
    else if (total < max) {
      total++
      out.set(need.key, null)
    } else if (free[0]) give(need, free[0].id)
  }
  return out
}

export interface Source {
  url: string
  /** The part of the source the file at `url` holds. */
  from: number
  to: number
}

export interface VideoHandle {
  el: HTMLVideoElement
  /** Changes when the element gets another file. */
  id: string
  /** It has a frame to show right now. */
  ready: boolean
  /** It has had one, so the renderer may hold on to the last. */
  seen: boolean
  failed: boolean
}

interface Held extends Slot {
  el: HTMLVideoElement
  url: string
  gen: number
  seen: boolean
  failed: boolean
  /** The browser refused its sound: silent until the next press of play. */
  blocked: boolean
  /** The last seek asked for while still: a time past the file's end must not be asked forever. */
  asked: number | null
  timer: ReturnType<typeof setTimeout> | null
  off: AbortController
}

export interface PoolEvents {
  changed(): void
  problem(message: string): void
  volume(el: HTMLVideoElement, volume: number): void
  released(el: HTMLVideoElement): void
}

export class VideoPool {
  private slots: Held[] = []
  private nextId = 0

  constructor(
    private readonly host: HTMLElement,
    private readonly events: PoolEvents,
  ) {}

  sync(
    needs: Need[],
    source: (media: string) => Source | null,
    playing: boolean,
    rate: number,
  ): Map<string, VideoHandle> {
    const found = needs.flatMap((need) => {
      const from = source(need.media)
      return from ? [{ need, from }] : []
    })
    const assigned = assignSlots(
      found.map((f) => f.need),
      this.slots,
    )
    const out = new Map<string, VideoHandle>()
    const used = new Set<Held>()
    for (const { need, from } of found) {
      if (!assigned.has(need.key)) continue
      const id = assigned.get(need.key)
      const slot = this.slots.find((s) => s.id === id) ?? this.create()
      used.add(slot)
      slot.key = need.key
      slot.media = need.media
      slot.time = need.time
      if (slot.url !== from.url) this.load(slot, from.url)
      this.follow(slot, need, from, playing, rate)
      // Asked after `follow`: a frame from before a seek is not the one wanted.
      const ready = slot.el.readyState >= 2 && !slot.el.seeking
      slot.seen ||= ready
      out.set(need.key, {
        el: slot.el,
        id: `video:${slot.id}:${slot.gen}`,
        ready,
        seen: slot.seen,
        failed: slot.failed,
      })
    }
    for (const slot of this.slots)
      if (!used.has(slot)) {
        slot.key = null
        this.settle(slot)
        if (!slot.el.paused) slot.el.pause()
      }
    return out
  }

  /** Now, not at the next frame: a hidden window gets no frames, and the sound would go on. */
  pause() {
    for (const { el } of this.slots) if (!el.paused) el.pause()
  }

  /** Call inside the click that starts playing. Safari lets a video play with sound later on
   * only if that very element was started or loaded in a click, so all of them are here. */
  unlock() {
    while (this.slots.length < MAX_VIDEOS) this.create()
    for (const slot of this.slots) {
      slot.blocked = false
      if (!slot.url) slot.el.load()
      else if (slot.el.paused && !slot.failed) slot.el.play()?.catch(() => {})
    }
  }

  private create(): Held {
    const el = document.createElement('video')
    el.playsInline = true
    el.preload = 'auto'
    if ('preservesPitch' in el) el.preservesPitch = true
    if ('webkitPreservesPitch' in el) {
      ;(el as HTMLVideoElement & { webkitPreservesPitch: boolean }).webkitPreservesPitch = true
    }
    el.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none'
    el.setAttribute('aria-hidden', 'true')
    el.tabIndex = -1
    const slot: Held = {
      id: this.nextId++,
      media: '',
      key: null,
      time: 0,
      el,
      url: '',
      gen: 0,
      seen: false,
      failed: false,
      blocked: false,
      asked: null,
      timer: null,
      off: new AbortController(),
    }
    const on = (name: string, run: () => void) =>
      el.addEventListener(name, run, { signal: slot.off.signal })
    for (const name of ['loadedmetadata', 'loadeddata', 'seeked', 'canplay'])
      on(name, () => {
        this.settle(slot)
        this.events.changed()
      })
    on('error', () => {
      this.settle(slot)
      slot.failed = true
      this.events.problem(
        'A video in this reel could not be played. Make the preview copies again, or check the recording is still there.',
      )
      this.events.changed()
    })
    this.host.appendChild(el)
    this.slots.push(slot)
    return slot
  }

  private settle(slot: Held) {
    if (slot.timer) clearTimeout(slot.timer)
    slot.timer = null
  }

  private load(slot: Held, url: string) {
    this.settle(slot)
    slot.url = url
    slot.gen++
    slot.seen = false
    slot.failed = false
    slot.asked = null
    // Another origin (a dev server) would taint the canvas without this.
    const other = new URL(url, location.href).origin !== location.origin
    slot.el.crossOrigin = other ? 'anonymous' : null
    slot.el.src = url
    slot.timer = setTimeout(() => {
      slot.timer = null
      this.events.problem(
        'A video is taking a long time to load. Check Ferrocast is running, then open the reel again.',
      )
    }, LOAD_TIMEOUT_MS)
  }

  private follow(slot: Held, need: Need, from: Source, playing: boolean, rate: number) {
    const { el } = slot
    this.events.volume(el, slot.blocked ? 0 : need.volume)
    // A seek before the length is known is lost in Safari; `loadedmetadata` brings us back here.
    if (el.readyState < 1) return
    const want = Math.max(0, (need.time - from.from) / 1000)
    const drift = el.currentTime - want
    if (!playing || !need.active) {
      if (!el.paused) el.pause()
      if (Math.abs(drift) > 0.02 && !el.seeking && slot.asked !== want) {
        slot.asked = want
        el.currentTime = want
      }
      return
    }
    slot.asked = null
    // Outside the file there is nothing to play, and `play()` at its end would start it over.
    if (need.time < from.from || want >= el.duration - 0.05) {
      if (!el.paused) el.pause()
      return
    }
    // Small drift is caught up by running a touch faster or slower; a big one is a seek.
    if (Math.abs(drift) > 0.25 && !el.seeking) el.currentTime = want
    // In steps: some players stutter each time the rate is set.
    const nudge =
      Math.abs(drift) > 0.025
        ? Math.round(Math.max(-0.08, Math.min(0.08, -drift / 2)) / 0.02) * 0.02
        : 0
    const speed = Math.max(0.0625, Math.min(16, need.speed * rate * (1 + nudge)))
    if (Math.abs(el.playbackRate - speed) > 0.001) el.playbackRate = speed
    if (el.paused && !slot.failed)
      el.play()?.catch((e: unknown) => {
        if ((e as Error)?.name !== 'NotAllowedError') return
        slot.blocked = true
        el.muted = true
        this.events.problem('Sound is blocked. Press play again to hear it.')
        el.play()?.catch(() => {})
      })
  }

  dispose() {
    for (const slot of this.slots) {
      this.settle(slot)
      slot.off.abort()
      slot.el.pause()
      this.events.released(slot.el)
      slot.el.removeAttribute('src')
      slot.el.load()
      slot.el.remove()
    }
    this.slots = []
  }
}
