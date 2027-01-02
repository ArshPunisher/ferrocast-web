// Applies overlay frames (API.md §6) to the DOM. Knows nothing about sockets, so the
// dashboard can drive the same renderer for its previews.

import { validateWidgetCustom } from '@ferrocast/api'
import type {
  LabelTrainView,
  ChannelTotals,
  ChatHighlight,
  Credits,
  LiveSubtitle,
  Overlay,
  OverlayServerFrame,
  OverlayState,
  PollView,
  GiveawayCard,
  RenderedAlert,
  ResolvedLinks,
  MusicNow,
  Widget,
} from '@ferrocast/api/types'
import { el, mediaRef, speakText, warnOnce } from './dom'
import { emptyState, type WidgetContext, type WidgetView } from './widget'
import { AlertsWidget } from './widgets/alerts'
import { ChatWidget } from './widgets/chat'
import { EventsWidget, GoalWidget, LabelWidget, ViewersWidget } from './widgets/info'
import { PollWidget } from './widgets/poll'
import { GiveawayWidget } from './widgets/giveaway'
import { EndCreditsWidget } from './widgets/end-credits'
import { EmoteWallWidget } from './widgets/emote-wall'
import { ChatHighlightWidget } from './widgets/chat-highlight'
import { SubtitlesWidget } from './widgets/subtitles'
import { CounterWidget } from './widgets/counter'
import { LayerWidget, applyTransform } from './widgets/layer'
import { CustomWidgetView } from './widgets/custom-widget'
import { motionLayer } from './widgets/motion'
import { applyWidgetStyle } from './design/style'

export interface OverlayRuntime {
  apply(frame: OverlayServerFrame): void
  /** True after a `revoked` frame: the page stays empty and stops reconnecting. */
  readonly revoked: boolean
  setVisible(v: boolean): void
  /** Replays the widget's configured enter/exit motion on the live canvas for preview. */
  previewWidgetMotion?(id: string): void
  /** Applies preview-only token overrides from the dashboard inspector without touching live state. */
  setWidgetTestVars?(varsByWidgetId: Record<string, Record<string, string>>): void
  /** Updates the library media resolver without tearing down the runtime or playing videos. */
  setMediaUrl(fn?: ((id: string) => string | null) | null): void
  destroy(): void
}

export interface OverlayOptions {
  /** Where acks go. Omit for previews that should stay silent. */
  send?: (data: string) => void
  /** Play alert sounds (default true). */
  audio?: boolean
  /** Fades only, no movement (also on with prefers-reduced-motion). */
  lowMotion?: boolean
  /**
   * Show alert previews statically at their resting frame with zero motion and no auto-dismiss
   * timer (used by dashboard card thumbnails).
   */
  staticAlerts?: boolean
  /** `contain` scales the canvas into the root element (dashboard previews). */
  fit?: 'none' | 'contain'
  /**
   * With `fit: 'contain'`, always scale with `transform` (the scene is laid out at its real size
   * and shrunk as one picture), even where `zoom` is cheaper. `zoom` lays the text out at its
   * tiny final size, where WebKit rounds glyph widths: lines that fit in the real scene run into
   * each other. For a card that plays one scene, not for a page of dozens.
   */
  exact?: boolean
  /**
   * Turns a library media id into a URL the page can load. The overlay page itself leaves this
   * out and uses its relative `media/<id>`; the dashboard's previews pass one, because the
   * engine's media route needs the session.
   */
  mediaUrl?: (id: string) => string | null
}

const MAX_WIDGETS = 50

/**
 * Desktop WebKit (Safari and the desktop app's webview on macOS, WebKitGTK on Linux) paints a
 * preview scaled down with `transform: scale()` at the canvas's full size (1920x1080) and
 * shrinks it afterwards, so a page of a dozen scenes made the browser draw tens of times the
 * pixels it shows: on Linux, where WebKit paints in software, the Themes page drew under one
 * frame a second for tens of seconds, and on a Mac with a busy CPU a click in a dialog of
 * scenes took most of a second. `zoom` lays the canvas out at its final size and paints only
 * those pixels; on macOS WebKit the two place every widget within 0.1 px of each other and look
 * the same. Phones (iOS) and Chromium keep the exact transform, and so does OBS's browser: this
 * only ever applies to the dashboard's previews (`fit: 'contain'`).
 */
export function prefersZoomFit(ua: string, supportsZoom: boolean): boolean {
  return (
    supportsZoom &&
    /AppleWebKit/.test(ua) &&
    !/Chrom(e|ium)\//.test(ua) &&
    !/iPhone|iPad|iPod|Mobile\//.test(ua)
  )
}

const zoomFit = (): boolean =>
  typeof navigator !== 'undefined' &&
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  prefersZoomFit(navigator.userAgent, CSS.supports('zoom', '1'))

/** Start show's countdown end (ms), or null; anything else is ignored. */
const showEnds = (v: unknown): number | null => {
  if (!v || typeof v !== 'object') return null
  const n = (v as { countdown_ends_at?: unknown }).countdown_ends_at
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** The music's state from a frame, every field checked; null when it isn't one. */
export function parseMusic(v: unknown): MusicNow | null {
  if (!obj(v)) return null
  const level = typeof v.level === 'number' && Number.isFinite(v.level) ? v.level : 0
  const str = (s: unknown) => (typeof s === 'string' && s.trim() ? s.slice(0, 200) : null)
  return {
    playing: v.playing === true,
    level: Math.min(1, Math.max(0, level)),
    title: str(v.title),
    artist: str(v.artist),
  }
}

const customPayloadSig = (custom: unknown): string => {
  try {
    return JSON.stringify(custom ?? null)
  } catch {
    return ''
  }
}

/** Layers that draw or play with the music get their own view; a type change rebuilds it. */
const nativeViewKind = (w: Widget): string => {
  const t = w.kind === 'layer' ? (w.config as { type?: unknown } | undefined)?.type : null
  return t === 'fx' || t === 'music' || t === 'sound' ? `layer:${t}` : w.kind
}

/** Rotation, opacity, hidden, and a widget design's style (API.md §4 Overlays). */
function dress(node: HTMLElement, w: Widget): void {
  try {
    applyTransform(node, w)
    if (w.kind !== 'layer') applyWidgetStyle(node, w.config, w.kind)
  } catch (e) {
    warnOnce('a widget style could not be applied', e)
  }
}

interface TrackedView {
  kind: string
  view: WidgetView
  hidden: boolean
  animTimer: ReturnType<typeof setTimeout> | null
}

const LOW_MOTION_ANIM_MS = 200

function effectiveAnimMs(node: HTMLElement, isLowMotion: boolean): number {
  if (isLowMotion) return LOW_MOTION_ANIM_MS
  const raw = node.style.getPropertyValue('--w-anim-ms')
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 100 && n <= 2000 ? n : 300
}

function clearAnim(entry: TrackedView): void {
  if (entry.animTimer !== null) {
    clearTimeout(entry.animTimer)
    entry.animTimer = null
  }
  entry.view.el.classList.remove('is-anim-in', 'is-anim-out')
}

function startEnter(entry: TrackedView, isLowMotion: boolean): void {
  clearAnim(entry)
  const el = entry.view.el
  el.classList.remove('is-user-hidden')
  const enter = el.dataset.enter
  if (!enter || enter === 'none') return
  void el.offsetWidth
  el.classList.add('is-anim-in')
  const ms = effectiveAnimMs(el, isLowMotion)
  entry.animTimer = setTimeout(() => {
    el.classList.remove('is-anim-in')
    entry.animTimer = null
  }, ms)
}

function startExit(entry: TrackedView, hideOnEnd: boolean, isLowMotion: boolean): void {
  clearAnim(entry)
  const el = entry.view.el
  const exit = el.dataset.exit
  if (!exit || exit === 'none') {
    if (hideOnEnd && entry.hidden) el.classList.add('is-user-hidden')
    return
  }
  el.classList.remove('is-user-hidden')
  void el.offsetWidth
  el.classList.add('is-anim-out')
  const ms = effectiveAnimMs(el, isLowMotion)
  entry.animTimer = setTimeout(() => {
    el.classList.remove('is-anim-out')
    if (entry.hidden) el.classList.add('is-user-hidden')
    entry.animTimer = null
  }, ms)
}

function build(
  w: Widget,
  ctx: WidgetContext,
  preview: boolean,
  onAlertAudioIdle?: () => void,
): WidgetView | null {
  switch (w.kind) {
    case 'alerts':
      return new AlertsWidget(w, ctx, onAlertAudioIdle)
    case 'chat':
      return new ChatWidget(w, ctx)
    case 'events':
      return new EventsWidget(w, ctx)
    case 'goal':
      return new GoalWidget(w, ctx)
    case 'label':
      return new LabelWidget(w, ctx)
    case 'viewers':
      return new ViewersWidget(w, ctx)
    case 'poll':
      return new PollWidget(w, ctx)
    case 'giveaway':
      return new GiveawayWidget(w, ctx)
    case 'end_credits':
      return new EndCreditsWidget(w, ctx, preview)
    case 'emote_wall':
      return new EmoteWallWidget(w, ctx, preview)
    case 'chat_highlight':
      return new ChatHighlightWidget(w, ctx)
    case 'subtitles':
      return new SubtitlesWidget(w, ctx, preview)
    case 'counter':
      return new CounterWidget(w, ctx)
    case 'layer':
      return motionLayer(w, ctx, preview) ?? new LayerWidget(w, ctx)
    default:
      warnOnce(`unknown widget kind: ${String((w as { kind?: unknown }).kind)}`)
      return null
  }
}

export function createOverlay(root: HTMLElement, opts: OverlayOptions = {}): OverlayRuntime {
  const shell = el('div', 'fc-ov')
  const canvas = el('div', 'fc-ov-canvas')
  shell.appendChild(canvas)
  root.appendChild(shell)

  const mq =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  const low = () => !!opts.lowMotion || !!opts.staticAlerts || !!mq?.matches
  let state: OverlayState = emptyState()
  let overlay: Overlay | null = null
  let ready = false
  let visible = true
  let revoked = false
  const spoken = new Set<string>()
  const views = new Map<string, TrackedView>()
  const each = (fn: (v: WidgetView) => void) => {
    for (const { view } of views.values()) {
      try {
        fn(view)
      } catch (e) {
        warnOnce('a widget failed to update', e)
      }
    }
  }
  const syncMotion = () => {
    shell.classList.toggle('is-low', low())
    each((w) => w.onMotion?.())
  }
  syncMotion()
  mq?.addEventListener?.('change', syncMotion)
  let mediaUrlFn: ((id: string) => string | null) | undefined = opts.mediaUrl
  let testVarsById: Record<string, Record<string, string>> = {}
  const customFailedSig = new Map<string, string>()
  const ctx: WidgetContext = {
    send: (d) => opts.send?.(d),
    audio: opts.audio ?? true,
    preview: !opts.send,
    ...(opts.staticAlerts ? { staticAlerts: true } : {}),
    lowMotion: low,
    visible: () => visible,
    ...(mediaUrlFn ? { mediaUrl: (id: string) => mediaUrlFn?.(id) ?? null } : {}),
    testVarsFor: (widgetId: string) => testVarsById[widgetId] ?? null,
    get state() {
      return state
    },
  }

  const useCustomFor = (w: Widget): boolean => {
    // Alerts widgets own alert sound/TTS playback and per-alert custom sandboxing via AlertsWidget.
    if (w.kind === 'alerts') return false
    const custom = (w.config as { custom?: { enabled?: unknown } } | undefined)?.custom
    if (!custom || custom.enabled !== true) return false
    const sig = customPayloadSig(custom)
    if (customFailedSig.get(w.id) === sig) return false
    if (validateWidgetCustom(w.kind, custom) !== null) {
      warnOnce(`widget '${w.id}': invalid custom code, falling back to default widget`)
      return false
    }
    return true
  }

  const viewKindFor = (w: Widget): string =>
    useCustomFor(w) ? `custom:${nativeViewKind(w)}` : nativeViewKind(w)

  const buildViewFor = (w: Widget, kind: string): WidgetView | null => {
    if (kind.startsWith('custom:')) {
      return new CustomWidgetView(w, ctx, (widgetId) => {
        const failedWidget = overlay?.widgets.find((x) => x.id === widgetId)
        if (!failedWidget) return
        const custom = (failedWidget.config as { custom?: unknown } | undefined)?.custom
        customFailedSig.set(widgetId, customPayloadSig(custom))
        const cur = views.get(widgetId)
        if (!cur) return
        const nativeKind = nativeViewKind(failedWidget)
        const nextView = build(failedWidget, ctx, !opts.send, () => pumpTts())
        clearAnim(cur)
        const prevNode = cur.view.el
        const parent = prevNode.parentNode
        const after = prevNode.nextSibling
        cur.view.destroy()
        if (!nextView) {
          views.delete(widgetId)
          return
        }
        const entry: TrackedView = {
          kind: nativeKind,
          view: nextView,
          hidden: cur.hidden,
          animTimer: null,
        }
        views.set(widgetId, entry)
        dress(nextView.el, failedWidget)
        if (parent) parent.insertBefore(nextView.el, after)
        if (!visible) nextView.onVisibility?.(false)
        nextView.onSnapshot?.()
        fit()
      })
    }
    return build(w, ctx, !opts.send, () => pumpTts())
  }

  let ro: ResizeObserver | null = null
  const fit = () => {
    if (opts.fit !== 'contain' || !overlay) return
    const r = root.getBoundingClientRect()
    const k = Math.min(r.width / overlay.width, r.height / overlay.height) || 0
    const x = Math.max(0, (r.width - overlay.width * k) / 2)
    const y = Math.max(0, (r.height - overlay.height * k) / 2)
    if (k > 0 && !opts.exact && zoomFit()) {
      // `left` and `top` are zoomed with the element, so give them in unscaled pixels.
      canvas.style.transform = 'none'
      canvas.style.setProperty('zoom', String(k))
      canvas.style.left = `${x / k}px`
      canvas.style.top = `${y / k}px`
      return
    }
    canvas.style.removeProperty('zoom')
    canvas.style.transform = `scale(${k})`
    canvas.style.left = `${x}px`
    canvas.style.top = `${y}px`
  }
  if (opts.fit === 'contain' && typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(fit)
    ro.observe(root)
  }

  function layout(o: Overlay, fresh: boolean): void {
    overlay = {
      ...o,
      width: Number.isFinite(o.width) ? Math.min(Math.max(o.width, 100), 7680) : 1920,
      height: Number.isFinite(o.height) ? Math.min(Math.max(o.height, 100), 4320) : 1080,
    }
    canvas.style.width = `${overlay.width}px`
    canvas.style.height = `${overlay.height}px`
    const byId = new Map<string, Widget>()
    for (const w of overlay.widgets.slice(0, MAX_WIDGETS)) {
      if (!obj(w) || typeof w.id !== 'string') continue
      byId.delete(w.id)
      byId.set(w.id, w)
    }
    for (const [id, entry] of views) {
      if (!byId.has(id)) {
        clearAnim(entry)
        entry.view.destroy()
        views.delete(id)
        customFailedSig.delete(id)
      }
    }
    let idx = 0
    for (const w of byId.values()) {
      const custom = (w.config as { custom?: { enabled?: unknown } } | undefined)?.custom
      const prevFailed = customFailedSig.get(w.id)
      if (
        prevFailed !== undefined &&
        (!custom || custom.enabled !== true || customPayloadSig(custom) !== prevFailed)
      ) {
        customFailedSig.delete(w.id)
      }
      const cur = views.get(w.id)
      const kind = viewKindFor(w)
      const nextHidden = w.hidden === true
      let node: HTMLElement
      let builtView: WidgetView | null = null
      if (cur && cur.kind === kind) {
        const prevHidden = cur.hidden
        const wasExiting = cur.view.el.classList.contains('is-anim-out')
        cur.hidden = nextHidden
        cur.view.update(w)
        dress(cur.view.el, w)
        node = cur.view.el
        if (prevHidden && !nextHidden) {
          clearAnim(cur)
          node.classList.remove('is-user-hidden')
          if (visible) startEnter(cur, low())
        } else if (!prevHidden && nextHidden) {
          startExit(cur, true, low())
        } else if (nextHidden && wasExiting) {
          node.classList.remove('is-user-hidden')
        }
      } else {
        if (cur) clearAnim(cur)
        cur?.view.destroy()
        const v = buildViewFor(w, kind)
        if (!v) {
          views.delete(w.id)
          continue
        }
        const entry: TrackedView = { kind, view: v, hidden: nextHidden, animTimer: null }
        views.set(w.id, entry)
        dress(v.el, w)
        if (!nextHidden && visible) startEnter(entry, low())
        node = v.el
        builtView = v
      }
      const expected = canvas.children[idx] ?? null
      if (node !== expected) {
        canvas.insertBefore(node, expected)
      }
      if (builtView && !visible) builtView.onVisibility?.(false)
      if (builtView && !fresh) builtView.onSnapshot?.()
      idx += 1
    }
    fit()
  }

  const MAX_TTS_QUEUE = 8
  const TTS_SAFETY_MS = 25_000
  let ttsQueue: { id: string; text: string; audio: unknown }[] = []
  let ttsActive = false
  let ttsActiveId: string | null = null
  let ttsPlaying: HTMLAudioElement | null = null
  let ttsTimer: ReturnType<typeof setTimeout> | null = null
  let ttsGen = 0

  function isAlertAudioBusy(): boolean {
    for (const { view } of views.values()) {
      if (view instanceof AlertsWidget && view.isAudioBusy()) return true
    }
    return false
  }

  function clearTtsTimer(): void {
    if (ttsTimer) {
      clearTimeout(ttsTimer)
      ttsTimer = null
    }
  }

  function stopActiveStandaloneTts(): void {
    ttsGen += 1
    ttsActive = false
    ttsActiveId = null
    clearTtsTimer()
    if (ttsPlaying) {
      try {
        ttsPlaying.pause()
      } catch {
        /* nothing to stop */
      }
      ttsPlaying = null
    }
    try {
      globalThis.speechSynthesis?.cancel()
    } catch {
      /* nothing to stop */
    }
  }

  function stopTts(ids?: string[]): void {
    if (Array.isArray(ids) && ids.length > 0) {
      const drop = new Set(ids)
      ttsQueue = ttsQueue.filter((item) => !drop.has(item.id))
      if (!ttsActive || !ttsActiveId || !drop.has(ttsActiveId)) return
      stopActiveStandaloneTts()
      pumpTts()
      return
    }
    ttsQueue = []
    stopActiveStandaloneTts()
    each((v) => v.onTtsStop?.())
  }

  function pumpTts(): void {
    if (revoked || !visible || opts.audio === false || ttsActive || isAlertAudioBusy()) return
    const next = ttsQueue.shift()
    if (!next) return
    ttsActive = true
    ttsActiveId = next.id
    const gen = ++ttsGen
    let finished = false
    const done = () => {
      if (finished) return
      finished = true
      if (ttsGen !== gen) return
      ttsActive = false
      ttsActiveId = null
      ttsPlaying = null
      clearTtsTimer()
      pumpTts()
    }
    const url = mediaRef(next.audio)
    if (url) {
      try {
        const a = new Audio(url)
        ttsPlaying = a
        ttsTimer = setTimeout(done, TTS_SAFETY_MS)
        a.addEventListener('ended', done, { once: true })
        a.addEventListener('error', done, { once: true })
        const r = a.play() as Promise<void> | undefined
        if (r && typeof r.catch === 'function') {
          void r.catch(() => {
            if (ttsGen !== gen || finished) return
            if (ttsPlaying === a) ttsPlaying = null
            speakText(next.text, done)
          })
        }
        return
      } catch {
        ttsPlaying = null
        clearTtsTimer()
      }
    }
    ttsTimer = setTimeout(done, TTS_SAFETY_MS)
    speakText(next.text, done)
  }

  function revoke(): void {
    // The URL was regenerated or the overlay deleted: show nothing, for good.
    revoked = true
    stopTts()
    for (const { view } of views.values()) view.destroy(true)
    views.clear()
    canvas.replaceChildren()
  }

  function speak(id: string, text: string, audio: unknown): void {
    // An approved or live-chat TTS message. Never while OBS hides the source, never twice.
    if (spoken.has(id) || opts.audio === false || !visible) return
    spoken.add(id)
    if (spoken.size > 200) spoken.delete(spoken.values().next().value as string)
    if (ttsQueue.length >= MAX_TTS_QUEUE) return
    ttsQueue.push({ id, text, audio })
    pumpTts()
  }

  function apply(frame: OverlayServerFrame): void {
    if (revoked || !obj(frame) || typeof frame.type !== 'string') return
    if (frame.type === 'revoked') {
      revoke()
      return
    }
    if (frame.type === 'snapshot') {
      const s = frame.data.state as Partial<OverlayState>
      state = {
        goals: Array.isArray(s?.goals) ? s.goals : [],
        labels: obj(s?.labels) ? (s.labels as Record<string, string>) : {},
        ...(obj(s?.label_trains)
          ? { label_trains: s.label_trains as Record<string, LabelTrainView | null> }
          : {}),
        viewers: obj(s?.viewers) ? (s.viewers as OverlayState['viewers']) : {},
        events: Array.isArray(s?.events) ? s.events : [],
        chat: Array.isArray(s?.chat) ? s.chat : [],
        poll: obj(s?.poll) ? (s.poll as PollView) : null,
        giveaway: obj(s?.giveaway) ? (s.giveaway as GiveawayCard) : null,
        credits: obj(s?.credits) ? (s.credits as Credits) : null,
        chat_highlight: obj(s?.chat_highlight) ? (s.chat_highlight as ChatHighlight) : null,
        subtitle: obj(s?.subtitle) ? (s.subtitle as LiveSubtitle) : null,
        channel_totals: obj(s?.channel_totals) ? (s.channel_totals as ChannelTotals) : null,
        ...(obj(s?.sample_totals) ? { sample_totals: s.sample_totals as ChannelTotals } : {}),
        show: { countdown_ends_at: showEnds(s?.show) },
        ...(parseMusic(s?.music) ? { music: parseMusic(s?.music) as MusicNow } : {}),
        ...(obj(s?.links) ? { links: s.links as unknown as ResolvedLinks } : {}),
      }
      layout(frame.data.overlay, true)
      each((v) => {
        if (!visible) v.onVisibility?.(false)
        v.onSnapshot?.()
      })
      ready = true
      return
    }
    if (!ready) return // nothing before the first snapshot (R-38)
    switch (frame.type) {
      case 'event': {
        const e = frame.data
        if (e.kind?.type === 'chat_message') state.chat = [...state.chat.slice(-49), e]
        else state.events = [...state.events.slice(-24), e]
        each((v) => v.onEvent?.(e))
        break
      }
      case 'alert': {
        const a: RenderedAlert = frame.data
        let primary = true
        for (const { view } of views.values()) {
          try {
            if (view.onAlert?.(a, primary)) primary = false
          } catch (e) {
            warnOnce('alert widget failed', e)
          }
        }
        break
      }
      case 'alert_hide':
        each((v) => v.onAlertHide?.(frame.data.alert_id))
        break
      case 'state': {
        const d = frame.data
        if (!obj(d)) break
        if (Array.isArray(d.goals)) state.goals = d.goals
        if (obj(d.labels))
          state.labels = { ...state.labels, ...(d.labels as Record<string, string>) }
        if (obj(d.label_trains))
          state.label_trains = {
            ...state.label_trains,
            ...(d.label_trains as OverlayState['label_trains']),
          }
        if (obj(d.viewers))
          state.viewers = { ...state.viewers, ...(d.viewers as OverlayState['viewers']) }
        if ('poll' in d) state.poll = obj(d.poll) ? (d.poll as PollView) : null
        if ('giveaway' in d) state.giveaway = obj(d.giveaway) ? (d.giveaway as GiveawayCard) : null
        if ('credits' in d) state.credits = obj(d.credits) ? (d.credits as Credits) : null
        if ('chat_highlight' in d)
          state.chat_highlight = obj(d.chat_highlight) ? (d.chat_highlight as ChatHighlight) : null
        if ('subtitle' in d) state.subtitle = obj(d.subtitle) ? (d.subtitle as LiveSubtitle) : null
        if ('sample_totals' in d)
          state.sample_totals = obj(d.sample_totals) ? (d.sample_totals as ChannelTotals) : null
        if ('channel_totals' in d)
          state.channel_totals = obj(d.channel_totals) ? (d.channel_totals as ChannelTotals) : null
        if ('show' in d) state.show = { countdown_ends_at: showEnds(d.show) }
        if ('links' in d) state.links = obj(d.links) ? (d.links as unknown as ResolvedLinks) : null
        each((v) => v.onState?.())
        break
      }
      case 'config':
        layout(frame.data, false)
        break
      case 'music': {
        const m = parseMusic(frame.data)
        if (!m) break
        state.music = m
        each((v) => v.onMusic?.())
        break
      }
      case 'delete_message':
        state.chat = state.chat.filter(
          (e) =>
            !(
              e.platform === frame.data.platform && (e.source_id ?? e.id) === frame.data.message_id
            ),
        )
        each((v) => v.onDeleteMessage?.(frame.data.platform, frame.data.message_id))
        break
      case 'delete_user': {
        const { platform, user_id } = frame.data
        // Also from state, so a redraw (theme change, new chat widget) can't bring them back.
        state.chat = state.chat.filter(
          (e) =>
            !(
              e.platform === platform &&
              e.kind.type === 'chat_message' &&
              e.kind.actor?.id === user_id
            ),
        )
        each((v) => v.onDeleteUser?.(platform, user_id))
        break
      }
      case 'clear_chat': {
        const { platform } = frame.data
        state.chat = platform === null ? [] : state.chat.filter((e) => e.platform !== platform)
        each((v) => v.onClearChat?.(platform))
        break
      }
      case 'tts':
        if (typeof frame.data.id === 'string' && typeof frame.data.text === 'string')
          speak(frame.data.id, frame.data.text, (frame.data as { audio?: unknown }).audio)
        break
      case 'tts_stop':
        stopTts(Array.isArray(frame.data?.ids) ? frame.data.ids : undefined)
        break
      default:
        warnOnce(`ignored frame type ${String((frame as { type: unknown }).type)}`)
    }
  }

  return {
    get revoked() {
      return revoked
    },
    apply(frame) {
      try {
        apply(frame)
      } catch (e) {
        warnOnce('a frame could not be applied', e)
      }
    },
    setVisible(v) {
      const becameVisible = !visible && v
      visible = v
      if (!v) stopTts()
      else pumpTts()
      shell.classList.toggle('is-hidden', !v)
      each((w) => w.onVisibility?.(v))
      if (becameVisible) {
        for (const entry of views.values()) {
          if (!entry.hidden) startEnter(entry, low())
        }
      }
    },
    previewWidgetMotion(id) {
      const entry = views.get(id)
      if (!entry) return
      const el = entry.view.el
      const enter = el.dataset.enter
      const exit = el.dataset.exit
      const hasEnter = !!enter && enter !== 'none'
      const hasExit = !!exit && exit !== 'none'
      const isLowMotion = low()
      const ms = effectiveAnimMs(el, isLowMotion)
      clearAnim(entry)
      if (hasEnter) {
        el.classList.remove('is-user-hidden')
        void el.offsetWidth
        el.classList.add('is-anim-in')
        entry.animTimer = setTimeout(() => {
          el.classList.remove('is-anim-in')
          entry.animTimer = null
          if (hasExit) {
            entry.animTimer = setTimeout(() => startExit(entry, false, isLowMotion), 120)
          } else if (entry.hidden) {
            el.classList.add('is-user-hidden')
          }
        }, ms)
      } else if (hasExit) {
        startExit(entry, false, isLowMotion)
      }
    },
    setWidgetTestVars(varsByWidgetId) {
      testVarsById = varsByWidgetId
      each((w) => w.onState?.())
    },
    setMediaUrl(fn) {
      if (fn) {
        mediaUrlFn = fn
        ctx.mediaUrl = (id: string) => mediaUrlFn?.(id) ?? null
      } else {
        mediaUrlFn = undefined
        delete ctx.mediaUrl
      }
      each((w) => w.onMedia?.())
    },
    destroy() {
      stopTts()
      for (const entry of views.values()) {
        clearAnim(entry)
        entry.view.destroy()
      }
      views.clear()
      ro?.disconnect()
      mq?.removeEventListener?.('change', syncMotion)
      shell.remove()
    },
  }
}
