// Ties the clock to the videos, the canvas, the text and the sound. No React: a frame never
// re-renders a component, and nothing runs while paused with nothing changed.

import type { Colour, ProxyView, ReelDoc, ReelsApi, Segment } from '@ferrocast/api'
import { layoutMain } from '@ferrocast/api'
import { visibleItemsAt } from '../core/time'
import { create2dRenderer } from './canvas2d'
import {
  getClockSoloTracks,
  setClockDraftViewer,
  setClockMeterReader,
  subscribeClockSolo,
  type ReelClock,
} from './clock'
import { Fonts, packFile } from './fonts'
import { createGlRenderer, type Renderer } from './gl'
import { bakeLut, isNeutral, parseCube, type Cube } from './lut'
import { needKey, VideoPool, videoNeeds, type Source, type VideoHandle } from './media'
import { buildFrame, type Lut, type Picture, type Pictures } from './scene'
import { Mixer, soundsSame } from './sound'
import { TextLayer } from './text'

export interface EngineOptions {
  api: () => ReelsApi
  reelId: string
  clock: ReelClock
  onProblem(message: string): void
}

const HOLD_MS = 500
const LOST_MS = 4000
const RETRY_MS = 3000

/** Copies made again keep their address, so the part they hold tells the browser them apart. */
const versioned = (url: string, copy: { from: number; to: number }) =>
  url && `${url}${url.includes('?') ? '&' : '?'}v=${copy.from}-${copy.to}`

export class PlayerEngine {
  private canvas = document.createElement('canvas')
  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private readonly videos = document.createElement('div')
  private renderer: Renderer | null
  private readonly pool: VideoPool
  private readonly mixer: Mixer
  private readonly fonts: Fonts
  private readonly text: TextLayer
  private readonly images = new Map<
    string,
    { el: HTMLImageElement; ok: boolean; failed: boolean }
  >()
  private readonly looks = new Map<string, Cube | 'loading' | 'failed'>()
  private readonly luts = new Map<string, Lut>()
  private readonly told = new Set<string>()
  private readonly off = new AbortController()
  private readonly unsubscribe: () => void
  private readonly unsubscribeSolo: () => void
  private doc: ReelDoc | null = null
  /** A reel in the middle of a drag: drawn, but neither played nor asked files for. */
  private draft: ReelDoc | null = null
  private proxy: ProxyView | null = null
  private proxyAsked: string | null = null
  private proxyRun = 0
  private failedAt = 0
  private version = -1
  private raf = 0
  private heldSince = 0
  private lostTimer: ReturnType<typeof setTimeout> | undefined
  private gone = false

  constructor(
    private readonly host: HTMLElement,
    private readonly options: EngineOptions,
  ) {
    const problem = (message: string) => this.problem(message)
    const cover = 'position:absolute;inset:0;width:100%;height:100%'
    this.canvas.style.cssText = `${cover};object-fit:contain`
    this.svg.style.cssText = `${cover};pointer-events:none`
    this.videos.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
    host.append(this.videos, this.canvas, this.svg)
    // One picture to a screen reader; the words are in the editor's own lists.
    host.setAttribute('role', 'img')
    host.setAttribute('aria-label', 'Reel preview')
    this.renderer = createGlRenderer(this.canvas)
    if (!this.renderer) {
      // A canvas that was ever asked for WebGL can't be drawn on any other way.
      const plain = this.canvas.cloneNode() as HTMLCanvasElement
      this.canvas.replaceWith(plain)
      this.canvas = plain
      this.renderer = create2dRenderer(plain)
    }

    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault()
        this.renderer = null
        clearTimeout(this.lostTimer)
        this.lostTimer = setTimeout(
          () => problem('The preview stopped drawing. Close the reel and open it again.'),
          LOST_MS,
        )
      },
      { signal: this.off.signal },
    )
    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        clearTimeout(this.lostTimer)
        this.renderer = createGlRenderer(this.canvas)
        if (!this.renderer)
          problem('The preview stopped drawing. Close the reel and open it again.')
        this.draw()
      },
      { signal: this.off.signal },
    )
    if (!this.renderer) problem('The preview cannot be drawn on this computer. Export still works.')

    this.mixer = new Mixer(problem)
    this.pool = new VideoPool(this.videos, {
      changed: () => this.draw(),
      problem,
      volume: (el, volume) => this.mixer.volume(el, volume, 'sound'),
      released: (el) => this.mixer.release(el),
    })
    setClockMeterReader(options.clock, () => this.mixer.readMeters())
    setClockDraftViewer(options.clock, (doc) => {
      if (doc === this.draft) return
      this.draft = doc
      this.draw()
    })
    this.unsubscribeSolo = subscribeClockSolo(options.clock, (solo) => {
      if (this.doc) this.mixer.setMix(this.doc, solo)
    })
    this.fonts = new Fonts(options.api, () => this.draw(), problem)
    this.text = new TextLayer(this.svg, this.fonts)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) options.clock.pause()
      },
      { signal: this.off.signal },
    )
    this.unsubscribe = options.clock.subscribe(() => this.tick())
  }

  setDoc(doc: ReelDoc) {
    if (doc === this.doc) return
    const same = !!this.doc && soundsSame(this.doc, doc)
    this.doc = doc
    this.mixer.setMix(doc, getClockSoloTracks(this.options.clock))
    this.host.style.aspectRatio = `${doc.canvas.w} / ${doc.canvas.h}`
    this.askProxy(doc)
    this.retryFailed()
    if (!same) this.version = -1
    if (this.options.clock.playing) this.tick()
    else this.draw()
  }

  /** A pack may be installed by now, or a file added again. Not on every step of a drag. */
  private retryFailed() {
    if (performance.now() - this.failedAt < RETRY_MS) return
    this.failedAt = performance.now()
    for (const [url, held] of this.images) if (held.failed) this.images.delete(url)
    for (const [ref, look] of this.looks) if (look === 'failed') this.looks.delete(ref)
    this.fonts.retry()
  }

  private problem(message: string) {
    if (this.gone || this.told.has(message)) return
    this.told.add(message)
    this.options.onProblem(message)
  }

  /** The segment and voice parts no preview copy holds yet. */
  private missing(doc: ReelDoc): string {
    const held = this.proxy?.media ?? {}
    const parts: { media: string; from: number; to: number }[] = doc.main.flatMap((s) => {
      const list = [{ media: s.media, from: s.in, to: s.out }]
      if (s.cam)
        list.push({
          media: s.cam.media,
          from: Math.max(0, s.in - s.cam.offset),
          to: s.out - s.cam.offset,
        })
      return list
    })
    for (const a of doc.audio) {
      if (!a.voice) continue
      parts.push({
        media: a.media,
        from: a.in,
        to: a.in + Math.round(a.dur * (a.speed ?? 1)),
      })
    }
    return parts
      .filter((p) => {
        if (doc.media[p.media]?.kind !== 'clip' || p.to <= 0) return false
        const copy = held[p.media]
        // A keyframe's worth of slack at each end.
        return !copy || p.from < copy.from - 500 || p.to > copy.to + 500
      })
      .map((p) => `${p.media}:${p.from}-${p.to}`)
      .join()
  }

  private askProxy(doc: ReelDoc) {
    const missing = this.missing(doc)
    if (this.proxyAsked !== null && (!missing || missing === this.proxyAsked)) return
    this.proxyAsked = missing
    const run = ++this.proxyRun
    this.options
      .api()
      .proxy(this.options.reelId)
      .then(
        (view) => {
          if (this.gone || run !== this.proxyRun) return
          this.proxy = view
          if (this.doc && this.missing(this.doc))
            this.problem(
              'Part of this reel has no preview copy yet. Make the preview copies again to see it.',
            )
          this.draw()
        },
        () => {
          if (run !== this.proxyRun) return
          this.proxyAsked = null
          this.problem(
            'The preview copies could not be loaded. Check Ferrocast is running, then open the reel again.',
          )
        },
      )
  }

  /** Where a media's file is, and which part of the source it holds. */
  private source = (media: string): Source | null => {
    const ref = this.doc?.media[media]
    if (!ref) return null
    const api = this.options.api()
    const copy = this.proxy?.media[media]
    // The user's and the packs' files are read as they are; recordings through their copy.
    if (!copy && ref.kind === 'clip') {
      if (this.proxy)
        this.problem(
          'Part of this reel has no preview copy yet. Make the preview copies again to see it.',
        )
      return null
    }
    const url = copy
      ? versioned(api.proxyUrl(this.options.reelId, media), copy)
      : ref.kind === 'import'
        ? api.mediaUrl(ref.ref)
        : packFile(api, ref.ref)
    if (!url) {
      this.problem('The preview only plays on the computer running Ferrocast.')
      return null
    }
    return { url, from: copy?.from ?? 0, to: copy?.to ?? Infinity }
  }

  private fileUrl = (media: string): string | null => this.source(media)?.url ?? null

  private image(media: string): Picture | null {
    const url = this.fileUrl(media)
    if (!url) return null
    let held = this.images.get(url)
    if (!held) {
      const el = new Image()
      held = { el, ok: false, failed: false }
      this.images.set(url, held)
      const entry = held
      el.onload = () => {
        entry.ok = true
        this.draw()
      }
      el.onerror = () => {
        entry.failed = true
        this.problem('A picture in this reel could not be loaded. Add it again or remove it.')
      }
      if (new URL(url, location.href).origin !== location.origin) el.crossOrigin = 'anonymous'
      el.src = url
    }
    if (!held.ok) return null
    const { el } = held
    return { key: `image:${media}`, el, w: el.naturalWidth, h: el.naturalHeight, live: false }
  }

  private lut(colour: Colour | null): Lut | null {
    if (!colour || isNeutral(colour)) return null
    if (this.renderer?.kind === '2d') {
      this.problem('Colour looks are not shown in this simple preview. Export still has them.')
      return null
    }
    let key = JSON.stringify(colour)
    let look: Cube | null = null
    if (colour.look && colour.amount > 0) {
      const found = this.looks.get(colour.look.ref)
      if (!found) {
        void this.loadLook(colour.look.kind, colour.look.ref)
        return null
      }
      if (found === 'loading') return null
      if (found === 'failed') key += ':plain'
      else look = found
    }
    const held = this.luts.get(key)
    if (held) return held
    // Dragging a slider makes many; keep the last few.
    if (this.luts.size >= 16) this.luts.delete(this.luts.keys().next().value!)
    const lut = { key: `lut:${key}`, data: bakeLut(colour, look) }
    this.luts.set(key, lut)
    return lut
  }

  private async loadLook(kind: string, ref: string) {
    this.looks.set(ref, 'loading')
    try {
      const api = this.options.api()
      const url = kind === 'pack' ? packFile(api, ref) : api.mediaUrl(ref)
      if (!url) throw new Error('no address')
      const response = await fetch(url)
      if (!response.ok) throw new Error('not found')
      this.looks.set(ref, parseCube(await response.text()))
    } catch {
      this.looks.set(ref, 'failed')
      this.problem('A colour look could not be loaded. Install its pack or pick another look.')
    }
    if (!this.gone) this.draw()
  }

  private tick() {
    const { clock } = this.options
    const doc = this.doc
    if (!doc) return
    const total = layoutMain(doc.main).total
    if (clock.playing && clock.ms >= total) {
      clock.pause()
      clock.seek(total)
      return
    }
    const jumped = this.version !== clock.version
    this.version = clock.version
    if (jumped) {
      if (clock.playing) {
        this.mixer.unlock()
        this.pool.unlock()
        this.mixer.start(doc, () => clock.ms, clock.speed, this.fileUrl, getClockSoloTracks(clock))
      } else {
        this.mixer.stop()
        this.pool.pause()
      }
    }
    // Playing, this already is a frame (or the click that may start sound).
    if (clock.playing) this.render()
    else this.draw()
  }

  /** Asks for one redraw. */
  private draw() {
    if (this.gone || this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.render()
    })
  }

  private render() {
    const doc = this.draft ?? this.doc
    if (!doc || this.gone) return
    const { clock } = this.options
    const total = layoutMain(doc.main).total
    const t = Math.max(0, Math.min(clock.ms, total - 1))
    const visible = visibleItemsAt(doc, t)
    const solo = getClockSoloTracks(clock)
    const videos = this.pool.sync(videoNeeds(doc, t), this.source, clock.playing, clock.speed)
    this.mixer.syncVoices(doc, t, this.source, clock.playing, clock.speed, solo)
    const picture = (handle: VideoHandle | undefined): Picture | null => {
      if (!handle || handle.failed || !(handle.ready || handle.seen)) return null
      const { el, id, ready } = handle
      return { key: id, el, w: el.videoWidth || 1, h: el.videoHeight || 1, live: ready }
    }
    const pictures: Pictures = {
      segment: (segment: Segment, from) => {
        const media = from === 'main' ? segment.media : segment.cam?.media
        if (!media) return null
        return picture(videos.get(needKey(segment, from)))
      },
      overlay: (media) => this.image(media),
      lut: (segment) => this.lut(segment.colour),
    }
    // Just after a cut, keep the old picture for a moment rather than flash an empty one.
    const waiting = visible.main.some((a) => {
      const handle = videos.get(needKey(a.segment, 'main'))
      return handle && !handle.failed && !handle.ready && !handle.seen
    })
    if (waiting && clock.playing) {
      this.heldSince ||= performance.now()
      if (performance.now() - this.heldSince < HOLD_MS) return
    } else this.heldSince = 0
    this.renderer?.draw(buildFrame(doc, visible, pictures))
    this.text.update(doc, visible, t)
  }

  destroy() {
    this.gone = true
    this.unsubscribe()
    this.unsubscribeSolo()
    setClockMeterReader(this.options.clock, null)
    setClockDraftViewer(this.options.clock, null)
    // Nothing else stops the clock at the reel's end.
    this.options.clock.pause()
    this.off.abort()
    clearTimeout(this.lostTimer)
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.pool.dispose()
    this.mixer.dispose()
    this.fonts.dispose()
    this.text.dispose()
    for (const { el } of this.images.values()) {
      el.onload = el.onerror = null
      el.removeAttribute('src')
    }
    this.images.clear()
    this.luts.clear()
    this.looks.clear()
    this.renderer?.dispose()
    this.renderer = null
    // Browsers allow only a few WebGL contexts: give this one back now.
    this.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    this.host.replaceChildren()
  }
}
