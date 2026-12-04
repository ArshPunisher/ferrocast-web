// Static scene layers (API.md §4 Overlays `layer`): pictures, text, shapes, frames, webcam
// frames and the Spark mark of a built-in design. Text is set with textContent only (R-37);
// every value is checked before it reaches CSS, and media must be a library file or a file
// bundled with the app.
//
// The design library's richer options (API-REQUESTS R20) are drawn here too: silhouettes,
// tiled and particle patterns, frame variants, text effects, per-letter entrances, a
// rotator (lines shown in turn) and a countdown. Unknown values are ignored, never passed on.

import {
  hasLinkToken as isTokenizedText,
  resolveLayerItems,
  resolveLayerText,
} from '@ferrocast/api'
import {
  COUNTDOWN_LOOKS,
  FRAME_VARIANTS,
  SHAPE_CLIPS,
  SHAPE_PATTERNS,
  TEXT_ANIMS,
  TEXT_LOOPS,
  TEXT_EFFECTS,
  isColor,
  isMediaRef,
} from '@ferrocast/api/design'
import type {
  CountdownLook,
  FrameVariant,
  LayerConfig,
  ShapeClip,
  ShapePattern,
  TextAnim,
  TextLoop,
  TextEffect,
  Widget,
} from '@ferrocast/api/types'
import { CLIP_PATH, frameDecor, isParticles, particles } from '../design/decor'
import { fontStack } from '../design/fonts'
import { EASE_IN, IN, appendSplitWords } from '../design/motion'
import { playTextMotion, type TextMotionHandle } from '../design/motion-engine'
import { sparkSvg } from '../design/spark'
import { reportTimer } from '../design/timers'
import { el, mediaRef, safeText } from '../dom'
import { videoSources, type VideoEnv } from './video-sources'
import { place, type WidgetContext, type WidgetView } from '../widget'
import { rollInto } from './roll'

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : d
const color = (v: unknown, d: string | null) => (isColor(v) ? (v as string) : d)
const one = <T extends string>(v: unknown, ok: readonly T[], d: T): T =>
  ok.includes(v as T) ? (v as T) : d
const opt = <T extends string>(v: unknown, ok: readonly T[]): T | null =>
  ok.includes(v as T) ? (v as T) : null
const SHADOW: Record<string, string> = {
  none: 'none',
  soft: '0 4px 24px rgb(0 0 0 / 0.55)',
  hard: '4px 4px 0 rgb(0 0 0 / 0.85)',
  glow: '0 0 22px currentColor',
}
/** Shape shadows follow the silhouette (a filter on the layer, so clip-paths keep them). */
const SHAPE_SHADOW: Record<string, string> = {
  soft: 'drop-shadow(0 10px 22px rgb(0 0 0 / 0.5))',
  hard: 'drop-shadow(6px 6px 0 rgb(0 0 0 / 0.85))',
  glow: 'drop-shadow(0 0 14px var(--glow))',
}
const MAX_ROTATE = 8
const MAX_CHARS_SPLIT = 120
/** How long one letter takes to enter, and the gap between letters (all of them within 900 ms). */
const LETTER_ENTRANCE_MS = 560
const letterStep = (count: number): number => Math.min(45, 900 / count)

/** `{time}` for a countdown: m:ss, or h:mm:ss from an hour up. */
export function clockText(secs: number): string {
  const s = Math.max(0, Math.ceil(secs))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}

/** `{time}` for the words look: "4 minutes", "1 minute", "45 seconds". */
export function wordsText(secs: number): string {
  const s = Math.max(0, Math.ceil(secs))
  // Rounded up, as people say it: 1:30 left is "2 minutes".
  if (s > 60) return `${Math.ceil(s / 60)} minutes`
  if (s === 60) return '1 minute'
  return s === 1 ? '1 second' : `${s} seconds`
}

const resolveMediaUrl = (raw: unknown, ctx?: WidgetContext): string | null => {
  const ref = typeof raw === 'string' && isMediaRef(raw) ? raw : null
  if (!ref) return null
  if (ref.startsWith('asset:')) return `designs/assets/${ref.slice(6)}`
  // A bare library id goes through the page's resolver when it gave one.
  if (ctx?.mediaUrl && /^[A-Za-z0-9_-]{1,128}$/.test(ref)) return ctx.mediaUrl(ref)
  return mediaRef(ref)
}

/**
 * True when two URLs refer to the same engine media resource differing only in short-lived
 * auth query params (`ticket`/`session`), so rotating a phone media ticket leaves already-loaded
 * media undisturbed.
 */
function sameEngineMediaPath(a: string | null, b: string | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  if (/^(data|blob):/i.test(a) || /^(data|blob):/i.test(b)) return false
  try {
    const ua = new URL(a, 'http://127.0.0.1')
    const ub = new URL(b, 'http://127.0.0.1')
    if (ua.origin !== ub.origin || ua.pathname !== ub.pathname) return false
    const hasAuth = (u: URL) => u.searchParams.has('ticket') || u.searchParams.has('session')
    if (!hasAuth(ua) || !hasAuth(ub)) return false
    ua.searchParams.delete('ticket')
    ua.searchParams.delete('session')
    ub.searchParams.delete('ticket')
    ub.searchParams.delete('session')
    return ua.toString() === ub.toString()
  } catch {
    return false
  }
}

const videoEnv = (v: HTMLVideoElement): VideoEnv => ({
  userAgent: typeof navigator === 'object' ? navigator.userAgent : '',
  canPlayType: (t) => (typeof v.canPlayType === 'function' ? v.canPlayType(t) : 'maybe'),
})

const videoTypeFromUrl = (url: string): string | null => {
  const data = /^data:(video\/(?:webm|mp4));/i.exec(url)
  if (data?.[1]) return data[1].toLowerCase()
  const ext = /\.(webm|mp4)(?:[?#]|$)/i.exec(url)
  if (ext?.[1]) return `video/${ext[1].toLowerCase()}`
  return null
}

const SVG = 'http://www.w3.org/2000/svg'

/** Applies a widget's rotation, opacity and hidden flag (shared by every widget kind). */
export function applyTransform(node: HTMLElement, w: Widget): void {
  const rot = num(w.rotation, -360, 360, 0)
  node.style.rotate = rot ? `${rot}deg` : ''
  const op = num(w.opacity, 0, 1, 1)
  node.style.opacity = op === 1 ? '' : String(op)
  // A class, not the `hidden` attribute: goal and label widgets hide themselves when they
  // have nothing to show, and the streamer's own "hide" must not clash with that.
  node.classList.toggle('is-user-hidden', w.hidden === true)
}

type TextCfg = Extract<LayerConfig, { type: 'text' }>

export class LayerWidget implements WidgetView {
  readonly el: HTMLElement
  private key = ''
  private cfgKey = ''
  private shown = false
  private id = ''
  private box = { w: 0, h: 0 }
  private visible = true
  /** The countdown is drawn as letters because a text motion is set. */
  private clockLetters = false
  /** The rotator's and countdown's ticking. */
  private timer: ReturnType<typeof setInterval> | null = null
  private textEl: HTMLElement | null = null
  private imgEl: HTMLImageElement | null = null
  private imgUrl: string | null = null
  private videoEl: HTMLVideoElement | null = null
  private videoSrcSig = ''
  private textMotion: TextMotionHandle | null = null
  private items: string[] = []
  private at = 0
  private countFrom = 0
  private endsAt = 0
  /** The countdown's look and the parts it draws besides the text. */
  private look: CountdownLook = 'digital'
  private ring: SVGCircleElement | null = null
  private ringLen = 0
  private bar: HTMLElement | null = null
  /** The length the ring and bar measure against, and the end it was taken for. */
  private total = 0
  private totalFor = 0
  private linksSig = ''
  private renderedSig = ''
  private lastShowEnds: number | null = null

  constructor(
    w: Widget & { kind: 'layer' },
    private readonly ctx: WidgetContext,
  ) {
    this.el = el('div', 'fc-w fc-w-layer')
    this.el.setAttribute('aria-hidden', 'true')
    this.visible = ctx.visible?.() ?? true
    this.el.classList.toggle('is-paused', !this.visible)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'layer') return
    place(this.el, w)
    applyTransform(this.el, w)
    const box = { w: Math.max(1, num(w.w, 1, 10_000, 1)), h: Math.max(1, num(w.h, 1, 10_000, 1)) }
    const cfgKey = JSON.stringify(w.config)
    const key = JSON.stringify([w.config, box.w, box.h])
    if (key === this.key) return
    const prev = this.config()
    const prevCfgKey = this.cfgKey
    this.key = key
    this.cfgKey = cfgKey
    this.id = String(w.id)
    this.box = box
    // Keep existing media nodes alive across position, size, opacity and playback/style edits.
    if (
      prev &&
      prev.type === w.config?.type &&
      (w.config.type === 'image' || w.config.type === 'video')
    ) {
      if (w.config.type === 'image') this.syncImage(w.config)
      else this.syncVideo(w.config)
      if (this.shown && JSON.stringify(prev.anim) !== JSON.stringify(w.config.anim)) {
        this.applyMotion()
      }
      return
    }
    if (prev && cfgKey === prevCfgKey && !this.needsBoxRebuild(w.config)) {
      return
    }
    this.linksSig = JSON.stringify(this.ctx.state.links ?? null)
    this.lastShowEnds = this.showEnds()
    this.stopTicking()
    this.stopTextMotion()
    reportTimer(this.id, null)
    this.render(w.config)
    if (this.shown) {
      this.applyMotion()
      this.startTextMotion(w.config)
      this.startTicking()
    }
  }

  private needsBoxRebuild(c: LayerConfig): boolean {
    if (c?.type === 'text') return typeof c.countdown === 'number' && c.countdown_look === 'ring'
    if (c?.type === 'shape') return typeof c.pattern === 'string' && isParticles(c.pattern)
    if (c?.type === 'frame' || c?.type === 'webcam') return typeof c.variant === 'string'
    return false
  }

  /** The layer's loop: a pattern's own drift, or the gentle loop asked for (never in low motion). */
  private applyMotion(): void {
    for (const cls of Array.from(this.el.classList))
      if (cls === 'is-moving' || cls.startsWith('fc-loop-')) this.el.classList.remove(cls)
    const c = this.config()
    const loop = opt(c?.anim?.loop, ['float', 'pulse', 'shimmer', 'drift'] as const)
    if (!loop || this.ctx.lowMotion()) return
    const patterned = c?.type === 'shape' && typeof c.pattern === 'string'
    const framed = c?.type === 'frame' || c?.type === 'webcam'
    // `shimmer` (a brightness sweep) is retired: a saved one pulses calmly.
    const shown = loop === 'shimmer' ? 'pulse' : loop
    this.el.classList.add(patterned || framed ? 'is-moving' : `fc-loop-${shown}`)
  }

  private config(): LayerConfig | null {
    try {
      return (JSON.parse(this.key) as [LayerConfig])[0] ?? null
    } catch {
      return null
    }
  }

  private render(c: LayerConfig): void {
    const node = this.el
    node.replaceChildren()
    this.textEl = null
    this.imgEl = null
    this.imgUrl = null
    this.videoEl = null
    this.videoSrcSig = ''
    this.ring = null
    this.bar = null
    node.dataset.type = typeof c?.type === 'string' ? c.type.replace(/[^a-z]/g, '') : ''
    node.style.removeProperty('filter')
    node.style.removeProperty('--glow')
    node.style.removeProperty('border-radius')
    switch (c?.type) {
      case 'image':
        this.syncImage(c)
        break
      case 'video':
        this.syncVideo(c)
        break
      case 'text':
        this.renderText(c)
        break
      case 'shape':
        this.renderShape(c)
        break
      case 'frame':
      case 'webcam': {
        const style = one(c.style, ['line', 'double', 'corners', 'notch', 'glow'] as const, 'line')
        const variant = opt<FrameVariant>(c.variant, FRAME_VARIANTS)
        const f = el('div', `fc-frame fc-frame-${style}`)
        if (variant) f.classList.add(`fv-${variant}`)
        f.style.setProperty('--f-color', color(c.color, '#ffa424') ?? '#ffa424')
        f.style.setProperty('--f-accent', color(c.accent, '#33d4ff') ?? '#33d4ff')
        f.style.setProperty('--f-w', `${num(c.thickness, 1, 40, 3)}px`)
        f.style.setProperty('--f-r', `${num(c.radius, 0, 400, 12)}px`)
        if (style === 'corners' && variant !== 'hud')
          for (const k of ['tl', 'tr', 'bl', 'br'])
            f.appendChild(el('span', `fc-corner fc-corner-${k}`))
        if (variant) for (const d of frameDecor(variant, this.id, this.box)) f.appendChild(d)
        const label = safeText(c.label, 40)
        if (label) f.appendChild(el('span', 'fc-frame-label', label))
        node.appendChild(f)
        break
      }
      case 'brand': {
        const variant = one(c.variant, ['mark', 'badge', 'watermark'] as const, 'mark')
        const wrap = el('div', `fc-brand fc-brand-${variant}`)
        wrap.style.color = color(c.color, '#eef0f4') ?? '#eef0f4'
        wrap.appendChild(sparkSvg('fc-brand-mark'))
        node.appendChild(wrap)
        break
      }
      default:
        break
    }
  }

  private syncImage(c: Extract<LayerConfig, { type: 'image' }>): void {
    const url = resolveMediaUrl(c.media, this.ctx)
    const fit = one(c.fit, ['cover', 'contain', 'fill'] as const, 'cover')
    this.el.style.borderRadius = `${num(c.radius, 0, 2000, 0)}px`
    const alive = Boolean(this.imgEl && this.el.contains(this.imgEl))
    const healthy = Boolean(alive && this.imgEl?.complete && this.imgEl.naturalWidth > 0)
    if (
      (this.imgUrl === url && ((url === null && !this.imgEl) || alive)) ||
      (healthy && sameEngineMediaPath(this.imgUrl, url))
    ) {
      if (this.imgEl) this.imgEl.style.objectFit = fit
      return
    }
    this.el.replaceChildren()
    this.imgEl = null
    this.imgUrl = url
    if (url) {
      const i = el('img', 'fc-layer-img')
      i.alt = ''
      i.decoding = 'async'
      i.src = url
      i.style.objectFit = fit
      i.addEventListener('error', () => {
        if (this.imgEl === i) this.imgEl = null
        i.remove()
      })
      this.imgEl = i
      this.el.appendChild(i)
    }
  }

  private syncVideo(c: Extract<LayerConfig, { type: 'video' }>): void {
    const url = resolveMediaUrl(c.media, this.ctx)
    const altUrl = resolveMediaUrl(c.alt_media, this.ctx)
    const posterUrl = resolveMediaUrl(c.poster, this.ctx)
    const low = this.ctx.lowMotion()
    const fit = one(c.fit, ['contain', 'cover', 'fill'] as const, 'contain')
    const hue = num(c.hue, -180, 180, 0)
    const filter = hue ? `hue-rotate(${hue}deg)` : ''
    this.el.style.borderRadius = `${num(c.radius, 0, 400, 0)}px`

    const syncPosterImage = () => {
      if (!posterUrl) {
        if (this.imgEl || this.el.childElementCount > 0) {
          this.el.replaceChildren()
          this.imgEl = null
          this.imgUrl = null
        }
        return
      }
      if (this.imgEl && this.el.contains(this.imgEl)) {
        const healthyImg = this.imgEl.complete && this.imgEl.naturalWidth > 0
        if (
          this.imgUrl !== posterUrl &&
          !(healthyImg && sameEngineMediaPath(this.imgUrl, posterUrl))
        ) {
          this.imgEl.src = posterUrl
          this.imgUrl = posterUrl
        }
        this.imgEl.style.objectFit = fit
        this.imgEl.style.filter = filter
        return
      }
      this.el.replaceChildren()
      const i = el('img', 'fc-layer-img')
      i.alt = ''
      i.decoding = 'async'
      i.src = posterUrl
      i.style.objectFit = fit
      i.style.filter = filter
      // A poster whose media is not on this PC yet (a Store pack before install) must leave
      // nothing behind, not the browser's broken-picture icon.
      i.addEventListener('error', () => {
        if (this.imgEl === i) this.imgEl = null
        i.remove()
      })
      this.imgEl = i
      this.imgUrl = posterUrl
      this.el.appendChild(i)
    }

    const applyPosterAttr = (v: HTMLVideoElement) => {
      if (posterUrl) {
        if (v.getAttribute('poster') !== posterUrl) {
          v.poster = posterUrl
          v.setAttribute('poster', posterUrl)
        }
      } else if (v.hasAttribute('poster') || v.poster) {
        v.removeAttribute('poster')
      }
    }

    const applyVideoProps = (v: HTMLVideoElement) => {
      const wantLoop = c.loop !== false
      if (v.loop !== wantLoop) {
        v.loop = wantLoop
        if (wantLoop) v.setAttribute('loop', '')
        else v.removeAttribute('loop')
      }
      const wantMuted = !this.ctx.audio || c.muted !== false
      if (v.muted !== wantMuted) {
        v.muted = wantMuted
        if (wantMuted) v.setAttribute('muted', '')
        else v.removeAttribute('muted')
      }
      const wantVol = num(c.volume, 0, 1, 1)
      if (v.volume !== wantVol) v.volume = wantVol
      const wantRate = num(c.playback_rate, 0.25, 4, 1)
      if (v.playbackRate !== wantRate) v.playbackRate = wantRate
      v.style.objectFit = fit
      v.style.filter = filter
    }

    if (low || (!url && !altUrl)) {
      if (this.videoEl) {
        this.el.replaceChildren()
        this.videoEl = null
      }
      this.videoSrcSig = 'poster'
      syncPosterImage()
      return
    }

    const srcSig = JSON.stringify([url, altUrl])
    if (this.videoEl && this.el.contains(this.videoEl)) {
      let curUrl: string | null
      let curAlt: string | null
      try {
        ;[curUrl, curAlt] = JSON.parse(this.videoSrcSig) as [string | null, string | null]
      } catch {
        curUrl = null
        curAlt = null
      }
      const healthyVideo = !this.videoEl.error && this.videoEl.readyState >= 2
      const sameAuthRotated =
        healthyVideo &&
        sameEngineMediaPath(curUrl ?? null, url) &&
        sameEngineMediaPath(curAlt ?? null, altUrl)
      if (this.videoSrcSig === srcSig || sameAuthRotated) {
        applyPosterAttr(this.videoEl)
        applyVideoProps(this.videoEl)
        return
      }
    }

    this.el.replaceChildren()
    this.imgEl = null
    this.imgUrl = null
    this.videoEl = null
    this.videoSrcSig = srcSig

    const v = el('video', 'fc-layer-video')
    v.playsInline = true
    v.setAttribute('playsinline', '')
    v.autoplay = this.visible
    if (this.visible) v.setAttribute('autoplay', '')
    applyPosterAttr(v)
    for (const s of videoSources(url, altUrl, videoEnv(v))) {
      const source = el('source')
      source.src = s.url
      const type = s.type ?? videoTypeFromUrl(s.url)
      if (type) source.type = type
      v.appendChild(source)
    }
    applyVideoProps(v)
    this.videoEl = v
    this.el.appendChild(v)
    if (this.visible) {
      try {
        const p = v.play?.() as Promise<void> | undefined
        if (p && typeof p.catch === 'function') p.catch(() => {})
      } catch {
        /* autoplay blocked outside OBS */
      }
    }
  }

  private renderShape(c: Extract<LayerConfig, { type: 'shape' }>): void {
    const node = this.el
    const kind = one(c.shape, ['rect', 'ellipse', 'line', 'slant', 'triangle'] as const, 'rect')
    const b = el('div', `fc-shape fc-shape-${kind}`)
    const fill = color(c.fill, null)
    const fill2 = color(c.fill2, null)
    const angle = num(c.angle, 0, 360, 180)
    const pattern = opt<ShapePattern>(c.pattern, SHAPE_PATTERNS)
    if (pattern) {
      // A pattern draws in `fill` over `fill2` (the ground, see-through when unset).
      b.style.background = fill2 ?? 'transparent'
      b.classList.add('has-pattern')
      const p1 = fill ?? '#ffffff'
      const scale = num(c.pattern_scale, 0.25, 4, 1)
      if (isParticles(pattern)) {
        b.appendChild(particles(pattern, this.id, this.box, [p1, fill2 ?? p1], scale))
      } else {
        const t = el('div', `fc-pat fc-pat-${pattern}`)
        t.style.setProperty('--p1', p1)
        t.style.setProperty('--p2', fill2 ?? 'transparent')
        t.style.setProperty('--tile', `${Math.round(24 * scale)}px`)
        if (pattern === 'perspective') {
          const g = el('div', 'fc-pat-floor')
          t.appendChild(g)
        }
        b.appendChild(t)
      }
    } else
      b.style.background =
        fill && fill2 ? `linear-gradient(${angle}deg, ${fill}, ${fill2})` : (fill ?? 'transparent')
    const stroke = color(c.stroke, null)
    const sw = num(c.stroke_width, 0, 50, 0)
    if (stroke && sw && kind !== 'line') b.style.border = `${sw}px solid ${stroke}`
    if (kind === 'line') b.style.height = `${Math.max(1, sw || 2)}px`
    if (kind === 'rect') b.style.borderRadius = `${num(c.radius, 0, 2000, 0)}px`
    const clip = opt<ShapeClip>(c.clip, SHAPE_CLIPS)
    if (clip && kind !== 'line') {
      b.style.clipPath = CLIP_PATH[clip]
      b.style.borderRadius = '0'
      b.dataset.clip = clip
    }
    const shadow = c.shadow && c.shadow !== 'none' ? SHAPE_SHADOW[c.shadow] : undefined
    if (shadow) {
      node.style.setProperty('--glow', fill ?? stroke ?? '#ffffff')
      node.style.filter = shadow
    }
    node.appendChild(b)
  }

  private renderText(c: TextCfg): void {
    const node = this.el
    const t = el('div', 'fc-layer-text')
    t.dir = 'auto'
    const ts = t.style
    const ink = color(c.color, '#eef0f4') ?? '#eef0f4'
    ts.fontFamily = fontStack(c.font ?? 'Bricolage Grotesque')
    ts.fontSize = `${num(c.size, 6, 400, 48)}px`
    ts.fontWeight = String(Math.round(num(c.weight, 100, 900, 700)))
    ts.color = ink
    ts.textAlign = one(c.align, ['left', 'center', 'right'] as const, 'left')
    ts.justifyContent =
      { left: 'flex-start', center: 'center', right: 'flex-end' }[ts.textAlign] ?? 'flex-start'
    if (c.uppercase) ts.textTransform = 'uppercase'
    if (c.italic) ts.fontStyle = 'italic'
    ts.letterSpacing = `${num(c.letter_spacing, -0.2, 1, 0)}em`
    ts.textShadow =
      SHADOW[one(c.shadow, ['none', 'soft', 'hard', 'glow'] as const, 'none')] ?? 'none'
    const ol = num(c.outline, 0, 20, 0)
    const olc = color(c.outline_color, '#07080a') ?? '#07080a'
    if (ol) ts.setProperty('-webkit-text-stroke', `${ol}px ${olc}`)
    const effect = opt<TextEffect>(c.effect, TEXT_EFFECTS)
    if (effect) {
      t.classList.add(`fx-${effect}`)
      ts.setProperty('--fx1', ink)
      ts.setProperty('--fx2', color(c.color2, null) ?? olc)
      ts.setProperty('--fx-ol', olc)
    }
    // Rotator lines and the countdown: the streamer's own words, resolved against links at render time.
    const extra = Array.isArray(c.rotate)
      ? c.rotate
          .slice(0, MAX_ROTATE)
          .map((x) => safeText(x, 80))
          .filter((x) => x.trim() !== '')
      : []
    const rawBase = safeText(c.text, 500)
    const preview = Boolean(this.ctx.preview)
    const resolvedItems = resolveLayerItems(
      rawBase,
      extra.length ? extra : undefined,
      this.ctx.state.links,
      preview,
    )
      .map((x) => safeText(x, 500))
      .filter((x) => x.trim() !== '')
    this.renderedSig = JSON.stringify(resolvedItems)
    const base = resolvedItems[0] ?? ''
    this.items = resolvedItems.length > 1 ? resolvedItems : []
    this.at = 0
    const from = typeof c.countdown === 'number' ? num(c.countdown, 1, 86_400, 0) : 0
    // A new length starts the countdown again; any other edit keeps it running.
    if (from !== this.countFrom) this.endsAt = 0
    this.countFrom = from
    if (this.items.length > 1) t.classList.add('is-rotator')
    const hasToken = isTokenizedText([rawBase, ...extra].join('\n'))
    if (this.countFrom <= 0 && (this.items.length > 1 || hasToken) && !base.includes('\n')) {
      t.dataset.ellipsis = '1'
    }
    const inner = el('span', 'fc-lt')
    inner.dir = 'auto'
    t.appendChild(inner)
    this.textEl = inner
    const split = opt(c.split, ['letters', 'words'] as const)
    const textAnim = opt(c.text_anim, TEXT_ANIMS)
    const textLoop = opt(c.text_loop, TEXT_LOOPS)
    const splitLetters =
      split === 'letters' ||
      (textAnim !== null && textAnim !== 'none') ||
      (textLoop !== null && textLoop !== 'none')
    if (this.countFrom > 0) {
      t.classList.add('is-countdown')
      this.look = one(c.countdown_look, COUNTDOWN_LOOKS, 'digital')
      if (this.look !== 'digital') t.classList.add(`cd-${this.look}`)
      if (this.look === 'ring') this.makeRing(t, ink)
      if (this.look === 'bar') {
        const track = el('span', 'fc-cd-bar')
        this.bar = el('span', 'fc-cd-fill')
        track.appendChild(this.bar)
        t.appendChild(track)
      }
      this.total = this.countFrom
      this.totalFor = 0
      // A text motion needs the clock drawn as letters; flip cards and rolling digits have their own.
      this.clockLetters = this.wantsClockLetters(c)
      this.paint(this.countFrom)
    } else if (this.items.length > 1) this.setText(this.items[0] ?? '')
    else if ((split || splitLetters) && base && Array.from(base).length <= MAX_CHARS_SPLIT) {
      // Words never break inside; letters animate one by one.
      appendSplitWords(inner, base, {
        wordClass: 'w',
        letters: splitLetters,
        dataIndex: true,
      })
      inner.dataset.split = splitLetters ? 'letters' : 'words'
      inner.dataset.text = base
    } else this.setText(base)
    node.appendChild(t)
  }

  private stopTextMotion(): void {
    this.textMotion?.stop()
    this.textMotion = null
  }

  /**
   * Starts the text's own motion. `afterEntrance` is the page showing the layer: letters are then
   * also entering one by one (the layer's entrance), on the same characters, so the text motion
   * waits for the last of them to land instead of overwriting the first ones' start.
   */
  private startTextMotion(c: LayerConfig | null, afterEntrance = false): void {
    this.stopTextMotion()
    if (!c || c.type !== 'text') return
    const textAnim = opt<TextAnim>(c.text_anim, TEXT_ANIMS) ?? 'none'
    const textLoop = opt<TextLoop>(c.text_loop, TEXT_LOOPS) ?? 'none'
    if ((textAnim === 'none' && textLoop === 'none') || this.ctx.lowMotion()) return
    const inner = this.textEl
    if (!inner) return
    const delay = num(c.anim?.delay_ms, 0, 10_000, 0)
    const letters = c.split === 'letters' ? inner.querySelectorAll('.ch').length : 0
    const entering =
      afterEntrance &&
      letters > 0 &&
      !!c.anim &&
      c.anim.in !== 'none' &&
      typeof this.el.animate === 'function'
    const delayMs = entering
      ? delay + (letters - 1) * letterStep(letters) + LETTER_ENTRANCE_MS
      : delay + (c.split ? 300 : 0)
    this.textMotion = playTextMotion({
      textId: textAnim,
      loop: textLoop,
      chars: () => Array.from(inner.querySelectorAll<HTMLElement>('.ch')),
      highlights: () => [inner],
      colors: {
        accent: color(c.color2, null) ?? color(c.color, '#33d4ff') ?? '#33d4ff',
        highlight: color(c.color2, null) ?? '#ffa424',
        text: color(c.color, '#eef0f4') ?? '#eef0f4',
      },
      delayMs,
      lowMotion: this.ctx.lowMotion(),
    })
    if (!this.visible) this.textMotion.pause()
  }

  /** A circle around the timer that empties as it counts down. */
  private makeRing(t: HTMLElement, ink: string): void {
    const { w, h } = this.box
    const stroke = Math.max(2, Math.min(w, h) * 0.035)
    const r = Math.max(1, Math.min(w, h) / 2 - stroke)
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('class', 'fc-cd-ring')
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    const circle = (cls: string) => {
      const c = document.createElementNS(SVG, 'circle')
      c.setAttribute('class', cls)
      c.setAttribute('cx', String(w / 2))
      c.setAttribute('cy', String(h / 2))
      c.setAttribute('r', String(r))
      c.setAttribute('fill', 'none')
      c.setAttribute('stroke', ink)
      c.setAttribute('stroke-width', String(stroke))
      svg.appendChild(c)
      return c
    }
    circle('track')
    this.ring = circle('fill')
    this.ringLen = 2 * Math.PI * r
    this.ring.setAttribute('stroke-linecap', 'round')
    this.ring.setAttribute('stroke-dasharray', String(this.ringLen))
    this.ring.setAttribute('transform', `rotate(-90 ${w / 2} ${h / 2})`)
    t.appendChild(svg)
  }

  /** Draws the countdown at `left` seconds: its words, and the ring, bar or flip cards. */
  private paint(left: number, ends = 0): void {
    // Start show's countdown can be longer than the layer's own: measure against the longer.
    if (ends && ends !== this.totalFor) {
      this.totalFor = ends
      this.total = Math.max(this.countFrom, Math.ceil(left))
    }
    const text = this.countdownText(left)
    if (this.look === 'flip') this.flip(text)
    else if (this.look === 'roll' && this.textEl) rollInto(this.textEl, text, !this.ctx.lowMotion())
    else this.setText(text)
    const frac = this.total > 0 ? Math.min(1, Math.max(0, left / this.total)) : 0
    this.ring?.setAttribute('stroke-dashoffset', String(this.ringLen * (1 - frac)))
    if (this.bar) this.bar.style.transform = `scaleX(${frac})`
  }

  /** Flip cards: one per character; a card that changes flips (not in low motion). */
  private flip(text: string): void {
    const node = this.textEl
    if (!node) return
    const chars = Array.from(text)
    if (node.childElementCount !== chars.length || node.dataset.flip !== '1') {
      node.replaceChildren(
        ...chars.map((ch) => el('span', /\d/.test(ch) ? 'fc-flip' : 'fc-flip-sep', ch)),
      )
      node.dataset.flip = '1'
      node.dataset.text = text
      return
    }
    const low = this.ctx.lowMotion()
    chars.forEach((ch, i) => {
      const card = node.children[i] as HTMLElement | undefined
      if (!card || card.textContent === ch) return
      card.textContent = ch
      if (low || typeof card.animate !== 'function') return
      try {
        card.animate(
          [
            { transform: 'perspective(400px) rotateX(-80deg)', opacity: 0.4 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        )
      } catch {
        /* shown without the flip */
      }
    })
    node.dataset.text = text
  }

  private wantsClockLetters(c: LayerConfig | null): boolean {
    if (!c || c.type !== 'text') return false
    const anim = opt<TextAnim>(c.text_anim, TEXT_ANIMS)
    const loop = opt<TextLoop>(c.text_loop, TEXT_LOOPS)
    return (
      ((anim !== null && anim !== 'none') || (loop !== null && loop !== 'none')) &&
      this.look !== 'flip' &&
      this.look !== 'roll' &&
      !this.ctx.lowMotion()
    )
  }

  /**
   * The countdown as letters (`.ch`) so slice, flow, liquid, decode and the rest can run on it.
   * A tick that only changes digits rewrites them in place, so the letters and their motion are
   * kept; a clock that changes shape (1:00:00 to 59:59, the "done" words) is drawn again and its
   * motion starts over.
   */
  private setClockLetters(s: string): void {
    const inner = this.textEl
    if (!inner) return
    const sig = s.replace(/\d/g, '0')
    const chars = Array.from(s).filter((x) => !/\s/.test(x))
    const spans = inner.dataset.sig === sig ? inner.querySelectorAll('.ch') : []
    if (spans.length === chars.length && spans.length > 0) {
      spans.forEach((e, i) => {
        const next = chars[i] ?? ''
        if (e.textContent !== next) e.textContent = next
      })
    } else {
      inner.replaceChildren()
      appendSplitWords(inner, s, { wordClass: 'w', letters: true, dataIndex: true })
      inner.dataset.sig = sig
      if (this.shown) this.startTextMotion(this.config())
    }
    inner.dataset.text = s
  }

  private setText(s: string): void {
    if (!this.textEl) return
    if (this.clockLetters && this.countFrom > 0) {
      this.setClockLetters(s)
      return
    }
    this.textEl.textContent = s
    delete this.textEl.dataset.rolled
    // The glitch and stamp effects draw copies of the text from this attribute.
    this.textEl.dataset.text = s
  }

  private countdownText(left: number): string {
    const c = this.config()
    if (!c || c.type !== 'text') return clockText(left)
    // Late: "+01:23" counting up, when asked.
    if (left <= 0 && c.countdown_up) return `+${clockText(Math.floor(-left))}`
    if (left <= 0 && typeof c.countdown_done === 'string' && c.countdown_done.trim())
      return safeText(c.countdown_done, 80)
    const clock = this.look === 'words' ? wordsText(left) : clockText(left)
    const raw = safeText(c.text, 500)
    const src = safeText(
      resolveLayerText(raw, this.ctx.state.links, Boolean(this.ctx.preview)),
      500,
    )
    return src.includes('{time}') ? src.split('{time}').join(clock) : clock
  }

  /** Start show's countdown end, when this timer follows it and one is running. */
  private showEnds(): number | null {
    const c = this.config()
    if (!c || c.type !== 'text' || c.countdown_show === false) return null
    return this.ctx.state.show?.countdown_ends_at ?? null
  }

  private tick(): void {
    if (this.countFrom > 0) {
      const c = this.config()
      const show = this.showEnds()
      const ends = show ?? this.endsAt
      const left = (ends - Date.now()) / 1000
      reportTimer(this.id, ends)
      this.paint(left, show ?? 0)
      if (left <= 0 && !(c?.type === 'text' && c.countdown_up)) this.stopTicking()
      return
    }
    if (this.items.length < 2 || !this.textEl) return
    this.at = (this.at + 1) % this.items.length
    const next = this.items[this.at] ?? ''
    const node = this.textEl
    const low = this.ctx.lowMotion()
    if (typeof node.animate !== 'function') {
      this.setText(next)
      return
    }
    try {
      const out = node.animate(
        low
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { opacity: 1, transform: 'none' },
              { opacity: 0, transform: 'translateY(-40%)' },
            ],
        { duration: low ? 160 : 260, easing: 'cubic-bezier(0.55, 0, 0.75, 0.2)', fill: 'forwards' },
      )
      out.onfinish = () => {
        this.setText(next)
        out.cancel()
        try {
          node.animate(
            low
              ? [{ opacity: 0 }, { opacity: 1 }]
              : [
                  { opacity: 0, transform: 'translateY(45%)' },
                  { opacity: 1, transform: 'none' },
                ],
            { duration: low ? 160 : 420, easing: EASE_IN },
          )
        } catch {
          /* shown without the entrance */
        }
      }
    } catch {
      this.setText(next)
    }
  }

  private startTicking(): void {
    this.stopTicking()
    if (!this.visible) return
    const c = this.config()
    if (!c || c.type !== 'text') return
    if (this.countFrom > 0) {
      if (!this.endsAt) this.endsAt = Date.now() + this.countFrom * 1000
      this.tick()
      if (this.endsAt > Date.now() || c.countdown_up || this.showEnds())
        this.timer = setInterval(() => this.tick(), 1000)
    } else if (this.items.length > 1) {
      const every = num(c.rotate_s, 2, 60, 5) * 1000
      this.timer = setInterval(() => this.tick(), every)
    }
  }

  private stopTicking(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** The layer's entrance (once, when the page shows it), honouring low motion. */
  onSnapshot(): void {
    if (this.shown) {
      // Replacement snapshots with unchanged config/dimensions still carry fresh links/show state.
      this.onState()
      return
    }
    this.shown = true
    const c = this.config()
    this.startTicking()
    const anim = c?.anim
    const low = this.ctx.lowMotion()
    this.applyMotion()
    this.startTextMotion(c, true)
    if (!anim || anim.in === 'none' || typeof this.el.animate !== 'function') return
    const kf = low ? IN.fade.kf : (IN[anim.in]?.kf ?? IN.fade.kf)
    const delay = num(anim.delay_ms, 0, 10_000, 0)
    const parts =
      !low && c?.type === 'text' && c.split
        ? Array.from(this.el.querySelectorAll(c.split === 'letters' ? '.ch' : '.w'))
        : []
    try {
      if (parts.length) {
        const step = c?.type === 'text' && c.split === 'letters' ? letterStep(parts.length) : 90
        parts.forEach((p, i) =>
          (p as HTMLElement).animate(kf, {
            duration: LETTER_ENTRANCE_MS,
            delay: delay + i * step,
            easing: IN[anim.in]?.ease ?? EASE_IN,
            fill: 'backwards',
          }),
        )
      } else
        this.el.animate(kf, {
          duration: low ? 200 : 650,
          delay,
          easing: (!low && IN[anim.in]?.ease) || EASE_IN,
          fill: 'backwards',
        })
    } catch {
      /* the layer simply appears */
    }
  }

  onVisibility(visible: boolean): void {
    const back = visible && !this.visible
    this.visible = visible
    this.el.classList.toggle('is-paused', !visible)
    if (visible) this.textMotion?.resume()
    else this.textMotion?.pause()
    if (this.videoEl && !this.ctx.lowMotion()) {
      // Only a return to the air resumes the clip: a repeated "visible" would seek an ended
      // one-shot video back to its start. A new video starts when it is built.
      if (back) {
        this.videoEl.autoplay = true
        this.videoEl.setAttribute('autoplay', '')
        try {
          const p = this.videoEl.play?.() as Promise<void> | undefined
          if (p && typeof p.catch === 'function') p.catch(() => {})
        } catch {
          /* ignore playback errors */
        }
      } else if (!visible) {
        this.videoEl.autoplay = false
        this.videoEl.removeAttribute('autoplay')
        try {
          this.videoEl.pause()
        } catch {
          /* ignore */
        }
      }
    }
    if (!this.shown) return
    // On air again: the timer starts from the top (unless the streamer turned that off).
    const c = this.config()
    if (back && this.countFrom > 0 && !(c?.type === 'text' && c.countdown_restart === false))
      this.endsAt = 0
    if (visible) this.startTicking()
    else {
      this.stopTicking()
      reportTimer(this.id, null)
    }
  }

  onMotion(): void {
    const c = this.config()
    if (c?.type === 'video') this.syncVideo(c)
    if (!this.shown) return
    this.applyMotion()
    // Reduced motion switched on or off while the timer runs: draw the clock as letters (or plain
    // text) to match, keeping the time it has reached.
    if (
      c?.type === 'text' &&
      this.countFrom > 0 &&
      this.wantsClockLetters(c) !== this.clockLetters
    ) {
      this.clockLetters = !this.clockLetters
      if (this.textEl) delete this.textEl.dataset.sig
      if (this.visible) this.tick()
    }
    if (c?.type === 'text') this.startTextMotion(c)
  }

  onMedia(): void {
    const c = this.config()
    if (!c) return
    if (c.type === 'image') this.syncImage(c)
    else if (c.type === 'video') this.syncVideo(c)
  }

  /** Start show's countdown or resolved links/schedule updated. */
  onState(): void {
    const c = this.config()
    if (c?.type === 'text') {
      const sig = JSON.stringify(this.ctx.state.links ?? null)
      if (sig !== this.linksSig) {
        this.linksSig = sig
        const extra = Array.isArray(c.rotate)
          ? c.rotate
              .slice(0, MAX_ROTATE)
              .map((x) => safeText(x, 80))
              .filter((x) => x.trim() !== '')
          : []
        const rawBase = safeText(c.text, 500)
        if (isTokenizedText([rawBase, ...extra].join('\n'))) {
          const resolved = resolveLayerItems(
            rawBase,
            extra.length ? extra : undefined,
            this.ctx.state.links,
            Boolean(this.ctx.preview),
          )
            .map((x) => safeText(x, 500))
            .filter((x) => x.trim() !== '')
          const nextSig = JSON.stringify(resolved)
          if (nextSig !== this.renderedSig) {
            if (this.countFrom > 0) {
              // Repaint tokenized countdown text in-place so the running timer never resets or flashes.
              this.renderedSig = nextSig
              if (this.shown && this.visible) this.tick()
            } else {
              this.stopTicking()
              this.render(c)
              if (this.shown) {
                this.applyMotion()
                if (this.visible) this.startTicking()
              }
              this.lastShowEnds = this.showEnds()
              return
            }
          }
        }
      }
    }
    const showEnds = this.showEnds()
    const showChanged = showEnds !== this.lastShowEnds
    this.lastShowEnds = showEnds
    if (showChanged && this.shown && this.countFrom > 0 && this.visible) this.startTicking()
  }

  destroy(): void {
    this.stopTicking()
    this.stopTextMotion()
    reportTimer(this.id, null)
    this.el.remove()
  }
}
