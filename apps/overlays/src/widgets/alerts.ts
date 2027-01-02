// The alert box. One alert at a time; the engine owns the real queue (core::queue), this
// is only a local buffer so two frames arriving together never overlap on screen.
//
// Each alert renders inside its own Shadow DOM, so the streamer's custom CSS (R-39) styles
// only that alert and can't reach chat or the rest of the page. Classes they can target:
//   .al  .al-inner  .al-media  .al-text  .al-title  .al-body  .al-spikes

import { ruleBuiltinSound } from '@ferrocast/api/alert'
import { checkAndCanonicalizeCss } from '@ferrocast/api/design'
import { motionPlan } from '@ferrocast/api/motion'
import { ackFrame } from '@ferrocast/api/overlay-protocol'
import type {
  AlertsConfig,
  AnimIn,
  AnimOut,
  RenderedAlert,
  TextAnim,
  Widget,
} from '@ferrocast/api/types'
import alertCss from '../styles/alert.css?inline'
import { buildDesignAlert, type DesignAlert } from '../design/alert'
import { playTextMotion, type TextMotionHandle } from '../design/motion-engine'
import { QUICK_TEXT, isTextLoop, simpleTextMs } from '../design/text-motion'
import { EASE_IN, EASE_OUT, IN, OUT, textAnimation, type Animate } from '../design/motion'
import { whenRunning } from '../design/audio-ready'
import { builtinSoundUrl } from '../design/sounds'
import { sparkSvg } from '../design/spark'
import { el, mediaRef, safeText, speakText, themeOf, warnOnce } from '../dom'
import { place, type WidgetContext, type WidgetView } from '../widget'
import { mountSandboxedAlert } from './alert-sandbox'

const EXIT_MS = 300
const EXIT_LOW_MS = 200
const GAP_MS = 250
const MAX_LOCAL_QUEUE = 50
const LAYOUTS = new Set(['stack', 'side', 'banner'])

function hasCustomAlertCode(a: RenderedAlert): boolean {
  if (a.custom && typeof a.custom === 'object') return true
  if (typeof a.css === 'string' && a.css.trim() !== '') return true
  const lookCss = a.design?.look?.css
  if (typeof lookCss === 'string' && lookCss.trim() !== '') return true
  return false
}

interface HostLifecycle {
  cleanup: () => void
  exit: (lowMotion: boolean) => number
  /** OBS hid the source / showed it again: the text motion and the loops freeze and carry on. */
  pause: () => void
  resume: () => void
}

const HOST_LIFECYCLE = new WeakMap<HTMLElement, HostLifecycle>()

const safeAnimate: Animate = (node, kf, opts) => {
  if (typeof (node as Element & { animate?: Element['animate'] }).animate !== 'function')
    return null
  try {
    const a = node.animate(kf, opts)
    // Cancelling (an alert skipped or replaced) rejects `finished`; nobody waits on it.
    a.finished?.catch(() => {})
    return a
  } catch {
    return null
  }
}

function runExtendedTextEffect(
  kind: TextAnim,
  chars: Element[],
  titleEl: HTMLElement,
  t0: number,
  tracks: Animation[],
  budgetMs = Infinity,
): void {
  const push = (a: Animation | null) => {
    if (a) tracks.push(a)
  }
  const trackAnimate: Animate = (node, kf, opts) => {
    const a = safeAnimate(node, kf, opts)
    push(a)
    return a
  }
  if (kind === 'cascade') {
    chars.forEach((c, i) =>
      trackAnimate(
        c,
        [
          { opacity: 0, transform: 'translateY(18px) scale(0.88)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 420,
          delay: t0 + i * staggerStep(34, chars.length, 420, budgetMs),
          fill: 'backwards',
          easing: EASE_IN,
        },
      ),
    )
    return
  }
  if (kind === 'pop_wave') {
    chars.forEach((c, i) =>
      trackAnimate(
        c,
        [
          { transform: 'none' },
          { transform: 'translateY(-10px) scale(1.16)', offset: 0.35 },
          { transform: 'none', offset: 0.7 },
          { transform: 'none' },
        ],
        {
          duration: 1200,
          delay: t0 + i * staggerStep(50, chars.length, 1200, budgetMs),
          iterations: 3,
          easing: 'ease-in-out',
        },
      ),
    )
    return
  }
  if (kind === 'stretch') {
    chars.forEach((c, i) =>
      trackAnimate(
        c,
        [
          { transform: 'scaleX(0.4) scaleY(1.4)', opacity: 0 },
          { transform: 'scaleX(1.12) scaleY(0.92)', opacity: 1, offset: 0.65 },
          { transform: 'none', opacity: 1 },
        ],
        {
          duration: 480,
          delay: t0 + i * staggerStep(24, chars.length, 480, budgetMs),
          fill: 'backwards',
          easing: EASE_IN,
        },
      ),
    )
    return
  }
  if (kind === 'spin') {
    chars.forEach((c, i) =>
      trackAnimate(
        c,
        [
          { opacity: 0, transform: 'rotate(-180deg) scale(0.5)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 500,
          delay: t0 + i * staggerStep(30, chars.length, 500, budgetMs),
          fill: 'backwards',
          easing: EASE_IN,
        },
      ),
    )
    return
  }
  if (kind === 'shine' || kind === 'neon' || kind === 'rgb' || kind === 'decode') {
    trackAnimate(
      titleEl,
      kind === 'rgb'
        ? [{ filter: 'hue-rotate(0deg)' }, { filter: 'hue-rotate(360deg)' }]
        : [
            { textShadow: '0 0 0 transparent' },
            { textShadow: '0 0 20px currentColor, 0 0 6px currentColor' },
            { textShadow: '0 0 0 transparent' },
          ],
      { duration: 1400, delay: t0, iterations: 3, easing: 'ease-in-out' },
    )
    return
  }
  textAnimation(kind, chars, [titleEl], t0, trackAnimate)
}

/** Whole characters as people see them: a flag or a letter with an accent is one. */
function graphemes(text: string): string[] {
  const Seg = (
    Intl as unknown as {
      Segmenter?: new (
        l?: string,
        o?: object,
      ) => { segment(t: string): Iterable<{ segment: string }> }
    }
  ).Segmenter
  if (Seg)
    return Array.from(
      new Seg(undefined, { granularity: 'grapheme' }).segment(text),
      (x) => x.segment,
    )
  return Array.from(text)
}

/** Delay between characters so the last one has finished before the exit starts. */
function staggerStep(base: number, count: number, perCharMs: number, budgetMs: number): number {
  if (count <= 1) return 0
  return Math.min(base, Math.max(0, budgetMs - perCharMs) / (count - 1))
}

/**
 * How long the older headline effects above take on `n` letters (real ms), so a loop can start
 * once they are over. The simple ones are `simpleTextMs`'s.
 */
function legacyTextMs(kind: TextAnim, n: number, budgetMs: number): number {
  const k = Math.max(0, n - 1)
  switch (kind) {
    case 'cascade':
      return 420 + k * staggerStep(34, n, 420, budgetMs)
    case 'pop_wave':
      return 3 * 1200 + k * staggerStep(50, n, 1200, budgetMs)
    case 'stretch':
      return 480 + k * staggerStep(24, n, 480, budgetMs)
    case 'spin':
      return 500 + k * staggerStep(30, n, 500, budgetMs)
    case 'shine':
    case 'neon':
    case 'rgb':
    case 'decode':
      return 3 * 1400
    default:
      return simpleTextMs(kind, n)
  }
}

function appendTitleChars(titleEl: HTMLElement, text: string): Element[] {
  const chars: Element[] = []
  // Group non-space runs inside `.al-word` so line wrapping happens only between words.
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue
    if (/^\s+$/.test(part)) {
      titleEl.appendChild(document.createTextNode(part))
      continue
    }
    const word = document.createElement('span')
    word.className = 'al-word'
    for (const ch of graphemes(part)) {
      const s = document.createElement('span')
      s.className = 'al-char'
      s.textContent = ch
      word.appendChild(s)
      chars.push(s)
    }
    titleEl.appendChild(word)
  }
  return chars
}

interface AlertSoundHandle {
  pause(): void
  resume(): void
  stop(): void
}

let alertCtx: AudioContext | null = null
const alertBufferCache = new Map<string, Promise<AudioBuffer | null>>()
const MAX_ALERT_BUFFER_CACHE = 32

function getAlertAudioContext(): AudioContext | null {
  try {
    const C =
      globalThis.AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    if (!alertCtx || alertCtx.state === 'closed') alertCtx = new C()
    return alertCtx
  } catch {
    return null
  }
}

/** Wakes the alert Web Audio context inside a user gesture so preview/browser playback starts immediately. */
export function unlockAlertAudio(): void {
  const ctx = getAlertAudioContext()
  if (ctx?.state === 'suspended') {
    void ctx.resume().catch(() => undefined)
  }
}

function decodeAlertBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  // Cache inline data: URLs (built-in sounds) so repeat alerts start in < 1 ms; never cache
  // per-alert media/TTS URLs so one-shot clips don't grow memory unboundedly.
  const cacheable = url.startsWith('data:')
  if (cacheable) {
    const cached = alertBufferCache.get(url)
    if (cached) return cached
  }
  const job = fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((data) => ctx.decodeAudioData(data))
    .catch(() => {
      if (cacheable) alertBufferCache.delete(url)
      return null
    })
  if (cacheable) {
    if (alertBufferCache.size >= MAX_ALERT_BUFFER_CACHE) {
      const oldest = alertBufferCache.keys().next().value
      if (oldest !== undefined) alertBufferCache.delete(oldest)
    }
    alertBufferCache.set(url, job)
  }
  return job
}

/** Tests: clears cached Web Audio context/buffers between runs. */
export function _resetAlertAudioForTest(): void {
  alertCtx = null
  alertBufferCache.clear()
}

interface Playing {
  alert: RenderedAlert
  primary: boolean
  host: HTMLElement
  timers: ReturnType<typeof setTimeout>[]
  audio: AlertSoundHandle[]
  activeAudio: number
  /** Active TTS audio element stop callback, invoked on global `tts_stop`. */
  ttsStop: (() => void) | null
  ttsSpoken: boolean
  leaving: boolean
  stopped: boolean
  /** The hold timer, frozen while OBS hides the source. */
  hold: ReturnType<typeof setTimeout> | null
  holdEndsAt: number
  /** Time left on the hold when it was frozen. */
  remaining: number
  /** Set when an alert design renders it (API.md §4 Designs). */
  design: DesignAlert | null
}

function isVideo(url: string): boolean {
  return /^data:video\//i.test(url) || /\.(webm|mp4)(\?|#|$)/i.test(url)
}

/**
 * The Spark mark as the flourish on the card's top edge: the f rises out of the card and
 * the split shard (molten over arc) drops in beside it. The class stays `al-spikes` (and
 * the shard keeps `al-magnet`) because streamers' custom CSS targets those names.
 */
function spikes(): SVGSVGElement {
  return sparkSvg('al-spark', true)
}

/**
 * Builds one alert in a classic theme. Throws only on a truly broken alert (the caller acks
 * `failed`). `branded`: the built-in themes carry the small Spark flourish; pass false for an
 * unbranded alert (the streamer's own look).
 */
/**
 * How long the exit plays. With timing metadata a zero stays zero (also in low motion, which
 * only shortens a positive time); without it, the fixed defaults.
 */
export function exitMsFor(a: RenderedAlert, low: boolean): number {
  if (!a.anim) return low ? EXIT_LOW_MS : EXIT_MS
  const out = Math.max(0, Math.min(3000, a.anim.out_ms ?? EXIT_MS))
  return low ? Math.min(EXIT_LOW_MS, out) : out
}

export function buildAlert(
  a: RenderedAlert,
  theme: string,
  lowMotion: boolean,
  branded = true,
  staticMotion = false,
): HTMLElement {
  if (typeof a.title !== 'string' || typeof a.body !== 'string') throw new Error('bad alert')
  const host = el('div', 'fc-alert-host')
  const root: ShadowRoot | HTMLElement =
    typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host
  const base = document.createElement('style')
  base.textContent = alertCss
  root.appendChild(base)

  const layout = LAYOUTS.has(a.layout) ? a.layout : 'stack'
  const card = el('div', 'al')
  card.dataset.layout = layout
  card.dataset.theme = themeOf(theme)
  card.dataset.motion = staticMotion ? 'static' : lowMotion ? 'low' : 'full'
  card.dataset.kind = typeof a.kind === 'string' ? a.kind.replace(/[^a-z_]/g, '') : ''
  const staticOrLow = staticMotion || lowMotion
  if (a.anim) {
    card.dataset.animIn = String(a.anim.in)
    card.dataset.animOut = String(a.anim.out)
    // What actually plays: low/static motion skips the text effect, so its styles stay off too.
    // A loop alone also needs the letter styles (solid colour: the gradient can't follow letters).
    const loopOnly =
      a.anim.text === 'none' && isTextLoop(a.anim.text_loop) && a.anim.text_loop !== 'none'
    card.dataset.textAnim = staticOrLow ? 'none' : loopOnly ? 'loop' : String(a.anim.text)
    card.dataset.customAnim = '1'
  }
  card.setAttribute('role', 'status')

  const anims: Animation[] = []
  // The headline's own motion for the 4.1 entrances and loops (a clock and animations of its own).
  let textMotion: TextMotionHandle | null = null
  let customCleanup = () => {}
  let animTarget: HTMLElement

  if (a.custom && typeof a.custom === 'object') {
    const stageWrap = el('div', 'al-inner')
    stageWrap.style.cssText =
      'padding:0;background:transparent;border:0;box-shadow:none;width:100%;height:100%;max-width:100%;max-height:100%'
    customCleanup = mountSandboxedAlert(stageWrap, a.alert_id, a.custom)
    card.appendChild(stageWrap)
    root.appendChild(card)
    animTarget = stageWrap
  } else {
    const inner = el('div', 'al-inner')
    if (branded) inner.appendChild(spikes())

    const img = mediaRef(a.image)
    if (a.image && img) {
      const media = el('div', 'al-media')
      if (isVideo(img)) {
        const v = el('video')
        v.muted = true
        v.loop = !staticMotion
        v.autoplay = !staticMotion
        v.playsInline = true
        v.setAttribute('playsinline', '')
        v.src = img
        v.addEventListener('error', () => media.remove())
        media.appendChild(v)
      } else {
        const i = el('img')
        i.alt = ''
        i.decoding = 'async'
        i.src = img
        i.addEventListener('error', () => media.remove())
        media.appendChild(i)
      }
      inner.appendChild(media)
    }
    const text = el('div', 'al-text')
    const rawTitle = safeText(a.title, 300)
    const textEffect = !staticOrLow && a.anim?.text && a.anim.text !== 'none' ? a.anim.text : 'none'
    const title = el('div', 'al-title')
    title.dir = 'auto'
    // 4.1: letters that keep moving while the alert shows (none in low/static motion).
    const loop = !staticOrLow && isTextLoop(a.anim?.text_loop) ? a.anim?.text_loop : undefined
    const hasLoop = loop !== undefined && loop !== 'none'
    const chars = textEffect !== 'none' || hasLoop ? appendTitleChars(title, rawTitle) : []
    if (chars.length === 0) title.textContent = rawTitle
    text.appendChild(title)
    const body = safeText(a.body, 500)
    if (body.trim() !== '') {
      const b = el('div', 'al-body', body)
      b.dir = 'auto'
      text.appendChild(b)
    }
    inner.appendChild(text)
    card.appendChild(inner)
    root.appendChild(card)
    animTarget = inner

    if (typeof a.css === 'string' && a.css.trim() !== '' && root !== host) {
      const checked = checkAndCanonicalizeCss('css', a.css)
      if (checked.error !== null) warnOnce('skipped unsafe custom CSS', checked.error)
      else if (checked.css.trim() !== '') {
        // Inside the shadow root the streamer's CSS can only style this alert (R-39).
        const custom = document.createElement('style')
        custom.textContent = checked.css
        root.appendChild(custom)
      }
    }

    if (textEffect !== 'none' || hasLoop) {
      const delay = a.anim?.text_delay_ms ?? 150
      const visibleMs =
        (Number.isFinite(a.duration_ms) ? a.duration_ms : 7000) - exitMsFor(a, false)
      const budget = Math.max(0, visibleMs - delay)
      const letters = () => chars as HTMLElement[]
      if (QUICK_TEXT.has(textEffect)) {
        // The 4.1 entrances (and the loop after them) run in the motion engine.
        textMotion = playTextMotion({
          textId: textEffect,
          loop,
          chars: letters,
          highlights: () => [title],
          delayMs: delay,
        })
      } else {
        if (textEffect !== 'none')
          runExtendedTextEffect(textEffect, chars, title, delay, anims, budget)
        if (hasLoop)
          textMotion = playTextMotion({
            textId: 'none',
            loop,
            chars: letters,
            delayMs: delay + legacyTextMs(textEffect, chars.length, budget),
          })
      }
    }
  }

  if (a.anim && !staticMotion) {
    const inMs = Math.max(0, Math.min(3000, a.anim.in_ms ?? 400))
    if (lowMotion) {
      // Low motion only shortens an entrance; a zero stays no entrance.
      if (inMs > 0) {
        const aIn = safeAnimate(animTarget, IN.fade.kf, {
          duration: Math.min(200, inMs),
          easing: 'ease-out',
          fill: 'both',
        })
        if (aIn) anims.push(aIn)
      }
    } else if (inMs > 0) {
      const spec = IN[a.anim.in as AnimIn] ?? IN.fade
      if (spec.kf.length) {
        const aIn = safeAnimate(animTarget, spec.kf, {
          duration: inMs,
          easing: spec.ease ?? EASE_IN,
          fill: 'both',
        })
        if (aIn) anims.push(aIn)
      }
    }
  }

  HOST_LIFECYCLE.set(host, {
    pause: () => textMotion?.pause(),
    resume: () => textMotion?.resume(),
    cleanup: () => {
      textMotion?.stop()
      for (const anim of anims) {
        try {
          anim.cancel()
        } catch {
          // ignore
        }
      }
      customCleanup()
    },
    exit: (low) => {
      // The loop stops with the exit (the letters settle where they are).
      textMotion?.stop()
      for (const anim of anims) {
        try {
          anim.cancel()
        } catch {
          // ignore
        }
      }
      if (!a.anim) return low ? EXIT_LOW_MS : EXIT_MS
      const outMs = exitMsFor(a, low)
      if (outMs <= 0) return 0
      const kf = low ? OUT.fade : (OUT[a.anim.out as AnimOut] ?? OUT.fade)
      if (kf.length) {
        const aOut = safeAnimate(animTarget, kf, {
          duration: outMs,
          easing: EASE_OUT,
          fill: 'both',
        })
        if (aOut) anims.push(aOut)
      }
      return outMs
    },
  })

  return host
}

export class AlertsWidget implements WidgetView {
  readonly el: HTMLElement
  private cfg: AlertsConfig
  private queue: { alert: RenderedAlert; primary: boolean }[] = []
  private seen = new Set<string>()
  private seenOrder: string[] = []
  private playing: Playing | null = null
  private lingeringAudio: AlertSoundHandle[] = []
  private lingeringTtsStop: (() => void) | null = null
  private gapTimer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false
  private paused = false

  constructor(
    w: Widget & { kind: 'alerts' },
    private readonly ctx: WidgetContext,
    private readonly onAudioIdle?: () => void,
  ) {
    this.paused = !(ctx.visible?.() ?? true)
    this.el = el('section', 'fc-w fc-w-alerts')
    this.el.setAttribute('aria-live', 'polite')
    this.cfg = w.config
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'alerts') return
    this.cfg = w.config ?? { theme: 'molten', rule_ids: null }
    this.el.dataset.theme = themeOf(this.cfg.theme)
    place(this.el, w)
  }

  accepts(a: RenderedAlert): boolean {
    const ids = this.cfg.rule_ids
    return !Array.isArray(ids) || ids.includes(a.rule_id)
  }

  onAlert(a: RenderedAlert, primary: boolean): boolean {
    if (!this.accepts(a)) return false
    if (this.ctx.staticAlerts) {
      if (this.gapTimer) {
        clearTimeout(this.gapTimer)
        this.gapTimer = null
      }
      this.queue = []
      this.clearPlaying(true)
      this.seen.clear()
      this.seenOrder = []
    }
    if (this.seen.has(a.alert_id)) return true // a duplicate frame: already playing or played
    this.seen.add(a.alert_id)
    this.seenOrder.push(a.alert_id)
    if (this.seenOrder.length > 500) this.seen.delete(this.seenOrder.shift() ?? '')
    if (this.queue.length >= MAX_LOCAL_QUEUE) {
      warnOnce('local alert buffer full, dropping the oldest')
      const dropped = this.queue.shift()
      if (dropped?.primary) this.ctx.send(ackFrame(dropped.alert.alert_id, 'failed'))
    }
    this.queue.push({ alert: a, primary })
    if (!this.playing && !this.gapTimer) this.next()
    return true
  }

  onAlertHide(alertId: string): void {
    if (this.playing?.alert.alert_id === alertId) {
      if (this.ctx.staticAlerts) this.clearPlaying(true)
      else this.leave(true)
    } else this.queue = this.queue.filter((q) => q.alert.alert_id !== alertId)
  }

  onTtsStop(): void {
    const p = this.playing
    p?.ttsStop?.()
    this.lingeringTtsStop?.()
    this.lingeringTtsStop = null
    if (p?.ttsSpoken) {
      p.ttsSpoken = false
      try {
        globalThis.speechSynthesis?.cancel()
      } catch {
        /* nothing to stop */
      }
    }
  }

  /**
   * OBS hid the source: freeze the alert (animation, sound, remaining time) and stop
   * dequeuing, so nobody "sees" an alert that played off screen. Shown again: carry on.
   */
  onVisibility(visible: boolean): void {
    if (this.paused === !visible) return
    this.paused = !visible
    const p = this.playing
    const card = p?.host.shadowRoot?.querySelector('.al') ?? p?.host.querySelector('.al')
    card?.classList.toggle('is-paused', !visible)
    if (p?.design) {
      if (visible) p.design.resume()
      else p.design.pause()
    } else if (p) {
      const lifecycle = HOST_LIFECYCLE.get(p.host)
      if (visible) lifecycle?.resume()
      else lifecycle?.pause()
    }
    if (!visible) {
      if (this.gapTimer) {
        clearTimeout(this.gapTimer)
        this.gapTimer = null
      }
      if (p && !p.leaving && p.hold) {
        clearTimeout(p.hold)
        p.hold = null
        p.remaining = Math.max(0, p.holdEndsAt - Date.now())
      }
      if (p) for (const a of p.audio) a.pause()
      for (const a of this.lingeringAudio) a.pause()
      return
    }
    for (const a of this.lingeringAudio) a.resume()
    if (p) {
      for (const a of p.audio) a.resume()
      if (!p.leaving && !p.hold && !this.ctx.staticAlerts) this.startHold(p, p.remaining)
    } else if (this.queue.length && !this.gapTimer) this.next()
  }

  private startHold(p: Playing, ms: number): void {
    p.holdEndsAt = Date.now() + ms
    p.hold = setTimeout(() => {
      p.hold = null
      this.leave()
    }, ms)
  }

  private tryPlay(a: HTMLAudioElement, onFail?: () => void): void {
    try {
      const r = a.play() as Promise<void> | undefined
      // Autoplay can be blocked outside OBS; the alert still shows and still acks.
      if (r && typeof r.catch === 'function')
        r.catch(() => {
          warnOnce('the browser blocked alert sound (OBS allows it)')
          onFail?.()
        })
    } catch {
      onFail?.()
    }
  }

  /** True while an alert is on screen (tests and previews). */
  get busy(): boolean {
    return this.playing !== null
  }

  private stopLingeringAudio(): void {
    for (const a of this.lingeringAudio) a.stop()
    this.lingeringAudio = []
    this.lingeringTtsStop = null
  }

  private next(): void {
    this.gapTimer = null
    if (this.destroyed || this.paused) return
    const item = this.queue.shift()
    if (!item) return
    // Cut any sound still ringing out from the previous alert so two alerts never bleed together.
    this.stopLingeringAudio()
    const { alert, primary } = item
    let host: HTMLElement
    let design: DesignAlert | null = null
    try {
      if (alert.design) {
        try {
          design = buildDesignAlert(alert, {
            lowMotion: this.ctx.lowMotion(),
            // Impact hits ride with the alert's own sound: only where it may play.
            impactSound: this.ctx.audio,
          })
        } catch (e) {
          // A design this page can't draw still shows, in the classic look.
          warnOnce('could not draw an alert design, showing the classic look', e)
        }
      }
      // Classic themes are built-ins and keep their Spark; an alert that came with a design
      // (even one this page couldn't draw) shows the mark only when that design is branded.
      const branded = alert.design ? (alert.design as { branded?: unknown }).branded === true : true
      host = design
        ? design.host
        : buildAlert(
            alert,
            this.cfg.theme,
            this.ctx.lowMotion(),
            branded,
            this.ctx.staticAlerts === true,
          )
    } catch (e) {
      warnOnce('could not render an alert', e)
      if (primary) this.ctx.send(ackFrame(alert.alert_id, 'failed'))
      this.gapTimer = setTimeout(() => this.next(), 0)
      return
    }
    if (this.paused)
      (host.shadowRoot?.querySelector('.al') ?? host.querySelector('.al'))?.classList.add(
        'is-paused',
      )
    this.el.classList.toggle('fc-alerts-unclipped', !hasCustomAlertCode(alert))
    this.el.appendChild(host)
    if (this.ctx.staticAlerts) design?.still()
    else design?.start()
    if (this.paused) design?.pause()
    if (this.paused && !design) HOST_LIFECYCLE.get(host)?.pause()
    const ms = Number.isFinite(alert.duration_ms)
      ? Math.min(Math.max(alert.duration_ms, 1000), 60_000)
      : 7000
    const low = this.ctx.lowMotion()
    const designExitMs =
      design && alert.design?.look?.anim
        ? alert.design.look.anim.out === 'none'
          ? 0
          : Math.min(
              3000,
              Math.max(0, Math.round(motionPlan(alert.design.look, { reduced: low }).exit)),
            )
        : 0
    // A look with its own timing counts the exit inside the total; older alerts keep
    // hold plus the fixed exit.
    const hold = design
      ? Math.max(200, ms - designExitMs)
      : alert.anim
        ? Math.max(0, ms - exitMsFor(alert, low))
        : ms
    const p: Playing = {
      alert,
      primary,
      host,
      timers: [],
      audio: [],
      activeAudio: 0,
      ttsStop: null,
      ttsSpoken: false,
      leaving: false,
      stopped: false,
      hold: null,
      holdEndsAt: 0,
      remaining: hold,
      design,
    }
    this.playing = p
    if (primary) this.ctx.send(ackFrame(alert.alert_id, 'started'))
    this.playSound(p)
    if (!this.ctx.staticAlerts) this.startHold(p, hold)
  }

  /** Whether an alert sound or alert TTS audio element is actively playing right now. */
  isAudioBusy(): boolean {
    return (this.playing?.activeAudio ?? 0) > 0
  }

  private playSound(p: Playing): void {
    if (!this.ctx.audio) return
    // A rule's sound is a library file, or a built-in one (`builtin:glint`, new installs).
    const ruleBuiltin = ruleBuiltinSound(p.alert.sound)
    const sound = ruleBuiltin ? builtinSoundUrl(ruleBuiltin) : mediaRef(p.alert.sound)
    // tts_audio is a WAV the engine rendered with the computer's voices; while it isn't
    // ready (or can't be made) the overlay speaks tts_text itself (API.md §3).
    const tts = mediaRef(p.alert.tts_audio)
    const ttsText =
      !tts && typeof p.alert.tts_text === 'string' && p.alert.tts_text.trim()
        ? p.alert.tts_text
        : null
    const vol = Number.isFinite(p.alert.volume)
      ? Math.min(Math.max(p.alert.volume, 0), 100) / 100
      : 0.7
    const play = (url: string, next?: () => void, volume = vol, isTts = false) => {
      // 'ended', 'error' and a rejected play() can all fire: run the follow-up once.
      let done = false
      let stopped = false
      let pauseImpl: () => void = () => {}
      let resumeImpl: () => void = () => {}
      let stopImpl: () => void = () => {}
      const finishActive = () => {
        p.activeAudio = Math.max(0, p.activeAudio - 1)
        if (p.activeAudio === 0) this.onAudioIdle?.()
      }
      const after = () => {
        if (done) return
        done = true
        if (isTts && p.ttsStop === stopTts) p.ttsStop = null
        if (isTts && this.lingeringTtsStop === stopTts) this.lingeringTtsStop = null
        if (next && !stopped) next()
        finishActive()
      }
      const stopTts = () => {
        if (done) return
        done = true
        stopped = true
        if (p.ttsStop === stopTts) p.ttsStop = null
        if (this.lingeringTtsStop === stopTts) this.lingeringTtsStop = null
        stopImpl()
        finishActive()
      }
      const handle: AlertSoundHandle = {
        pause: () => pauseImpl(),
        resume: () => resumeImpl(),
        stop: () => {
          stopped = true
          if (isTts && p.ttsStop === stopTts) p.ttsStop = null
          if (isTts && this.lingeringTtsStop === stopTts) this.lingeringTtsStop = null
          stopImpl()
          if (!done) {
            done = true
            finishActive()
          }
        },
      }
      const playElement = () => {
        if (done || stopped || this.destroyed) return
        let a: HTMLAudioElement
        try {
          a = new Audio(url)
        } catch {
          after()
          return
        }
        a.volume = volume
        let pendingStart = false
        let pausedByHide = false
        let playAttempt = 0
        const startPlay = () => {
          const attempt = ++playAttempt
          this.tryPlay(a, () => {
            // Hiding the source calls a.pause() which rejects an in-flight play()
            // promise with AbortError: keep the clip resumable instead of finishing it.
            if (attempt !== playAttempt || pausedByHide || pendingStart) return
            after()
          })
        }
        pauseImpl = () => {
          if (!done && !stopped && !a.ended) {
            playAttempt += 1
            if (!pendingStart) pausedByHide = true
            a.pause()
          }
        }
        resumeImpl = () => {
          if (done || stopped || a.ended) return
          if (pendingStart) {
            pendingStart = false
            pausedByHide = false
            startPlay()
          } else if (pausedByHide || (a.paused && a.currentTime > 0)) {
            pausedByHide = false
            startPlay()
          }
        }
        stopImpl = () => {
          playAttempt += 1
          pendingStart = false
          pausedByHide = false
          try {
            a.pause()
          } catch {
            /* nothing to stop */
          }
        }
        a.addEventListener('ended', after, { once: true })
        a.addEventListener('error', after, { once: true })
        if (this.paused) {
          pendingStart = true
          return
        }
        startPlay()
      }
      if (isTts) p.ttsStop = stopTts
      p.activeAudio += 1
      p.audio.push(handle)

      const ctx = typeof fetch === 'function' ? getAlertAudioContext() : null
      if (!ctx) {
        playElement()
        return
      }
      // Web Audio AudioBufferSourceNode avoids WKWebView's ~0.5-1 s MediaElementAudioSourceNode
      // warm-up latency that swallows short (~1 s) alert sounds. Falls back to <audio> if
      // fetch/decode fails (e.g. CORS-less third-party URLs).
      void Promise.all([decodeAlertBuffer(ctx, url), whenRunning(ctx)]).then(([buf, ok]) => {
        if (done || stopped || this.destroyed) return
        if (!buf || !ok) {
          playElement()
          return
        }
        let src: AudioBufferSourceNode | null = null
        let offset = 0
        let startedAt = 0
        let running = false
        let needsResume = false
        const startAt = (from: number) => {
          if (done || stopped || this.destroyed) return
          try {
            const node = ctx.createBufferSource()
            const gain = ctx.createGain()
            node.buffer = buf
            gain.gain.value = volume
            node.connect(gain).connect(ctx.destination)
            src = node
            startedAt = ctx.currentTime
            running = true
            needsResume = false
            node.onended = () => {
              if (src === node) src = null
              running = false
              after()
            }
            node.start(0, from)
          } catch {
            playElement()
          }
        }
        pauseImpl = () => {
          if (!running || !src) return
          const node = src
          src = null
          running = false
          offset = Math.min(buf.duration, offset + Math.max(0, ctx.currentTime - startedAt))
          needsResume = offset < buf.duration
          node.onended = null
          try {
            node.stop()
          } catch {
            /* already ended */
          }
        }
        resumeImpl = () => {
          if (done || stopped || running || !needsResume || offset >= buf.duration) return
          startAt(offset)
        }
        stopImpl = () => {
          needsResume = false
          const node = src
          src = null
          running = false
          if (!node) return
          node.onended = null
          try {
            node.stop()
          } catch {
            /* already ended */
          }
        }
        if (this.paused) {
          needsResume = true
          return
        }
        startAt(0)
      })
    }
    const playTts = () => {
      if (p.stopped || this.destroyed || (this.playing !== null && this.playing !== p)) return
      if (tts) play(tts, undefined, vol, true)
      else if (ttsText) {
        p.ttsSpoken = true
        speakText(ttsText)
      }
    }
    const look = p.alert.design?.look
    if (sound) play(sound, tts || ttsText ? playTts : undefined)
    else if (look?.sound?.builtin && builtinSoundUrl(look.sound.builtin)) {
      // A built-in sound from the design (a file, like an uploaded one: it pauses with the
      // alert when OBS hides the source), then the message read aloud after it.
      const v = Number.isFinite(look.sound.volume) ? look.sound.volume : 70
      play(
        builtinSoundUrl(look.sound.builtin) as string,
        tts || ttsText ? playTts : undefined,
        Math.min(Math.max(v, 0), 100) / 100,
      )
    } else playTts()
  }

  /** `stop` = the streamer skipped it: cut the sound too. A normal end lets it ring out. */
  private leave(stop = false): void {
    const p = this.playing
    if (!p) return
    // Skipped or replaced: the sound and the browser's voice stop now, even if the alert's own
    // end had already begun (its voice would otherwise talk over the next alert).
    if (stop) {
      p.stopped = true
      p.ttsStop = null
      for (const a of p.audio) a.stop()
      p.audio = []
      p.activeAudio = 0
      this.onAudioIdle?.()
      globalThis.speechSynthesis?.cancel()
    }
    if (p.leaving) return
    p.leaving = true
    for (const t of p.timers) clearTimeout(t)
    p.timers = []
    if (p.hold) clearTimeout(p.hold)
    p.hold = null
    p.host.classList.add('is-out')
    const card = p.host.shadowRoot?.querySelector('.al') ?? p.host.querySelector('.al')
    card?.classList.add('is-out')
    const lifecycle = HOST_LIFECYCLE.get(p.host)
    const ms = p.design
      ? p.design.exit()
      : lifecycle
        ? lifecycle.exit(this.ctx.lowMotion())
        : this.ctx.lowMotion()
          ? EXIT_LOW_MS
          : EXIT_MS
    p.timers.push(
      setTimeout(() => {
        if (p.design) p.design.destroy()
        HOST_LIFECYCLE.get(p.host)?.cleanup()
        p.host.remove()
        if (this.playing === p) {
          this.playing = null
          this.el.classList.remove('fc-alerts-unclipped')
          if (!p.stopped && p.audio.length) {
            this.lingeringAudio.push(...p.audio)
            if (p.ttsStop) this.lingeringTtsStop = p.ttsStop
            p.audio = []
          }
        }
        if (p.primary) this.ctx.send(ackFrame(p.alert.alert_id, 'finished'))
        if (!this.destroyed && !this.paused && this.queue.length)
          this.gapTimer = setTimeout(() => this.next(), GAP_MS)
      }, ms),
    )
  }

  private clearPlaying(silent = false): void {
    const p = this.playing
    if (!p) return
    this.playing = null
    this.el.classList.remove('fc-alerts-unclipped')
    for (const t of p.timers) clearTimeout(t)
    p.timers = []
    if (p.hold) clearTimeout(p.hold)
    p.hold = null
    p.stopped = true
    p.ttsStop = null
    for (const a of p.audio) a.stop()
    p.audio = []
    const hadAudio = p.activeAudio > 0
    p.activeAudio = 0
    if (hadAudio) this.onAudioIdle?.()
    if (p.ttsSpoken) {
      p.ttsSpoken = false
      try {
        globalThis.speechSynthesis?.cancel()
      } catch {
        /* nothing to stop */
      }
    }
    p.design?.destroy()
    HOST_LIFECYCLE.get(p.host)?.cleanup()
    p.host.remove()
    if (p.primary && !silent) this.ctx.send(ackFrame(p.alert.alert_id, 'finished'))
  }

  /** `silent` (the URL was revoked): no acks, the engine no longer counts this page. */
  destroy(silent = false): void {
    this.destroyed = true
    if (this.gapTimer) clearTimeout(this.gapTimer)
    this.gapTimer = null
    this.stopLingeringAudio()
    this.clearPlaying(silent)
    if (!silent)
      for (const q of this.queue) if (q.primary) this.ctx.send(ackFrame(q.alert.alert_id, 'failed'))
    this.queue = []
    this.el.remove()
  }
}
