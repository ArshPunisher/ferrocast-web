import { readCounter } from '@ferrocast/api/counter'
import { PLATFORM_LABEL } from '@ferrocast/api/format'
import { ackFrame } from '@ferrocast/api/overlay-protocol'
import { defaultWidgetTestVars, widgetCustomVars } from '@ferrocast/api'
import type {
  ChatHighlightConfig,
  CounterConfig,
  FerroEvent,
  LabelConfig,
  LabelTrainView,
  Platform,
  RenderedAlert,
  Widget,
} from '@ferrocast/api/types'
import { el } from '../dom'
import { place, type WidgetContext, type WidgetView } from '../widget'
import {
  mountSandboxedWidget,
  validateWidgetRenderPayload,
  type SandboxedWidgetHandle,
} from './widget-sandbox'

const MAX_ALERT_QUEUE = 12

interface AlertItem {
  alert: RenderedAlert
  primary: boolean
}

interface PlayingAlert {
  item: AlertItem
  event: FerroEvent | null
  timer: ReturnType<typeof setTimeout> | null
  holdEndsAt: number
  remainingMs: number
}

/**
 * Renders any scene widget or layer whose `config.custom.enabled` is true inside a strict
 * `sandbox="allow-scripts"` iframe, feeding live widget state tokens and falling back to the
 * built-in widget if custom code validation or sandbox rendering fails.
 */
export class CustomWidgetView implements WidgetView {
  readonly el: HTMLElement
  private widget: Widget
  private sandbox: SandboxedWidgetHandle | null = null
  private fallenBack = false
  private visible: boolean
  private emoteTotal = 0
  private countdownTimer: ReturnType<typeof setInterval> | null = null
  private countdownEndsAtMs: number | null = null
  private countKey = ''

  // Hype train timer state (when `widget.kind === 'label'` with `source === 'hype_train'`).
  private train: LabelTrainView | null = null
  private expiredTrain: LabelTrainView | null = null
  private trainDeadlineMs = 0
  private trainTimer: ReturnType<typeof setInterval> | null = null

  // Highlight timeout & moderation dismissal state (when `widget.kind === 'chat_highlight'`).
  private highlightId: string | null = null
  private dismissedHighlightId: string | null = null
  private highlightUsedMs = 0
  private highlightSince = 0
  private highlightTimer: ReturnType<typeof setTimeout> | null = null

  // Active alert playback state (when `widget.kind === 'alerts'`).
  private queue: AlertItem[] = []
  private playing: PlayingAlert | null = null
  private seen = new Set<string>()
  private seenOrder: string[] = []

  constructor(
    w: Widget,
    private readonly ctx: WidgetContext,
    private readonly onFallback: (widgetId: string) => void,
  ) {
    this.widget = w
    this.visible = ctx.visible?.() ?? true
    this.el = el('section', `fc-w fc-w-custom fc-w-custom-${w.kind}`)
    place(this.el, w)
    this.syncCountdownSetup(w)
    this.push()
  }

  update(w: Widget): void {
    this.widget = w
    place(this.el, w)
    this.syncCountdownSetup(w)
    this.push()
  }

  onSnapshot(): void {
    this.emoteTotal = 0
    this.onState()
  }

  onState(): void {
    this.push()
  }

  onMusic(): void {
    if (this.widget.kind === 'layer') this.push()
  }

  onEvent(e: FerroEvent): void {
    if (this.widget.kind === 'emote_wall' && e.kind.type === 'chat_message') {
      const cfgPlatforms = Array.isArray(this.widget.config?.platforms)
        ? this.widget.config.platforms
        : []
      if (!cfgPlatforms.length || cfgPlatforms.includes(e.platform)) {
        const fragments = e.kind.content?.fragments
        const emoteCount = Array.isArray(fragments)
          ? fragments.filter((f) => f.type === 'emote').length
          : 0
        if (emoteCount > 0) {
          this.emoteTotal += emoteCount
          this.push()
        }
      }
      return
    }
    if (this.widget.kind === 'chat' || this.widget.kind === 'events') {
      this.push()
    }
  }

  onDeleteMessage(platform: Platform, messageId: string): void {
    if (this.widget.kind === 'chat') {
      this.push()
      return
    }
    if (this.widget.kind === 'chat_highlight') {
      const h = this.ctx.state.chat_highlight
      if (h && h.platform === platform && (h.source_id === messageId || h.event_id === messageId)) {
        this.dismissHighlight(h.id)
      }
    }
  }

  onDeleteUser(platform: Platform, userId: string): void {
    if (this.widget.kind === 'chat') {
      this.push()
      return
    }
    if (this.widget.kind === 'chat_highlight') {
      const h = this.ctx.state.chat_highlight
      if (h && userId && h.platform === platform && h.actor?.id === userId) {
        this.dismissHighlight(h.id)
      }
    }
  }

  onClearChat(platform: Platform | null): void {
    if (this.widget.kind === 'chat') {
      this.push()
      return
    }
    if (this.widget.kind === 'chat_highlight') {
      const h = this.ctx.state.chat_highlight
      if (h && (platform === null || h.platform === platform)) {
        this.dismissHighlight(h.id)
      }
    }
  }

  onAlert(a: RenderedAlert, primary: boolean): boolean {
    if (this.widget.kind !== 'alerts') return false
    const ids = (this.widget.config as { rule_ids?: string[] | null }).rule_ids
    if (Array.isArray(ids) && !ids.includes(a.rule_id)) return false
    if (this.ctx.staticAlerts) {
      this.clearPlayingAlert(true)
      this.queue = []
      this.seen.clear()
      this.seenOrder = []
    }
    if (this.seen.has(a.alert_id)) return true
    this.seen.add(a.alert_id)
    this.seenOrder.push(a.alert_id)
    if (this.seenOrder.length > 500) this.seen.delete(this.seenOrder.shift() ?? '')
    if (this.queue.length >= MAX_ALERT_QUEUE) {
      const dropped = this.queue.shift()
      if (dropped?.primary) this.ctx.send(ackFrame(dropped.alert.alert_id, 'failed'))
    }
    this.queue.push({ alert: a, primary })
    if (!this.playing && this.visible) this.nextAlert()
    return true
  }

  onAlertHide(alertId: string): void {
    if (this.widget.kind !== 'alerts') return
    if (this.playing?.item.alert.alert_id === alertId) {
      this.clearPlayingAlert(false)
      if (this.visible) this.nextAlert()
      else this.push()
    } else {
      this.queue = this.queue.filter((q) => q.alert.alert_id !== alertId)
    }
  }

  onVisibility(visible: boolean): void {
    const wasVisible = this.visible
    if (wasVisible === visible) return
    this.visible = visible

    if (this.widget.kind === 'alerts') {
      if (!visible) {
        if (this.playing?.timer) {
          clearTimeout(this.playing.timer)
          this.playing.timer = null
          this.playing.remainingMs = Math.max(0, this.playing.holdEndsAt - Date.now())
        }
      } else {
        if (this.playing && !this.playing.timer && !this.ctx.staticAlerts) {
          this.startAlertHold(this.playing, this.playing.remainingMs)
        } else if (!this.playing && this.queue.length > 0) {
          this.nextAlert()
        }
      }
    }

    if (this.widget.kind === 'chat_highlight') {
      if (!visible && this.highlightId !== null) {
        this.highlightUsedMs += Date.now() - this.highlightSince
        this.clearHighlightTimer()
      } else if (visible) {
        this.highlightSince = Date.now()
        this.syncHighlightTimer()
      }
    }

    if (visible && this.widget.kind === 'layer' && this.widget.config.type === 'text') {
      const sec =
        typeof this.widget.config.countdown === 'number' ? this.widget.config.countdown : 0
      if (sec > 0 && this.widget.config.countdown_restart !== false) {
        this.countdownEndsAtMs = Date.now() + sec * 1000
      }
      if (sec > 0) this.push()
    }

    this.syncCountdownTimer()
  }

  destroy(silent = false): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer)
      this.countdownTimer = null
    }
    this.clearTrainTimer()
    this.clearHighlightTimer()
    if (!silent) {
      this.clearPlayingAlert(true)
      for (const q of this.queue) {
        if (q.primary) this.ctx.send(ackFrame(q.alert.alert_id, 'failed'))
      }
    } else if (this.playing?.timer) {
      clearTimeout(this.playing.timer)
    }
    this.playing = null
    this.queue = []
    this.sandbox?.destroy()
    this.sandbox = null
    this.el.remove()
  }

  private syncCountdownSetup(w: Widget): void {
    if (w.kind !== 'layer' || w.config.type !== 'text') {
      this.countKey = ''
      this.countdownEndsAtMs = null
      this.syncCountdownTimer()
      return
    }
    const sec = typeof w.config.countdown === 'number' ? w.config.countdown : 0
    const nextKey = sec > 0 ? `${sec}:${w.config.countdown_restart ?? ''}` : ''
    if (nextKey !== this.countKey) {
      this.countKey = nextKey
      this.countdownEndsAtMs = sec > 0 ? Date.now() + sec * 1000 : null
    }
    this.syncCountdownTimer()
  }

  private syncCountdownTimer(): void {
    const needsTick =
      this.visible &&
      this.widget.kind === 'layer' &&
      this.widget.config.type === 'text' &&
      typeof this.widget.config.countdown === 'number' &&
      this.widget.config.countdown > 0
    if (needsTick && !this.countdownTimer) {
      this.countdownTimer = setInterval(() => this.push(), 250)
    } else if (!needsTick && this.countdownTimer) {
      clearInterval(this.countdownTimer)
      this.countdownTimer = null
    }
  }

  private clearTrainTimer(): void {
    if (this.trainTimer !== null) {
      clearInterval(this.trainTimer)
      this.trainTimer = null
    }
  }

  private syncTrainState(): void {
    if (
      this.widget.kind !== 'label' ||
      (this.widget.config as LabelConfig | undefined)?.source !== 'hype_train'
    ) {
      this.clearTrainTimer()
      this.train = null
      return
    }
    const tr = this.ctx.state.label_trains?.[this.widget.id] ?? null
    if (!tr || typeof tr !== 'object' || !tr.active || tr.remaining_ms <= 0) {
      this.clearTrainTimer()
      this.train = null
      return
    }
    if (tr === this.expiredTrain) {
      this.clearTrainTimer()
      return
    }
    if (tr !== this.train) {
      this.expiredTrain = null
      this.train = tr
      this.trainDeadlineMs =
        typeof tr.ends_at === 'number' && Number.isFinite(tr.ends_at)
          ? tr.ends_at
          : Date.now() + Math.max(0, tr.remaining_ms)
    }
    const remMs = Math.max(0, this.trainDeadlineMs - Date.now())
    if (remMs <= 0) {
      this.expiredTrain = tr
      this.clearTrainTimer()
      this.train = null
      return
    }
    if (this.trainTimer === null) {
      this.trainTimer = setInterval(() => this.push(), 250)
    }
  }

  private parseHighlightDurationS(): number | null {
    if (this.widget.kind !== 'chat_highlight') return null
    const durRaw = (this.widget.config as Partial<ChatHighlightConfig> | undefined)?.duration_s
    return typeof durRaw === 'number' && Number.isInteger(durRaw) && durRaw >= 5 && durRaw <= 3600
      ? durRaw
      : null
  }

  private clearHighlightTimer(): void {
    if (this.highlightTimer !== null) {
      clearTimeout(this.highlightTimer)
      this.highlightTimer = null
    }
  }

  private dismissHighlight(id: string): void {
    this.dismissedHighlightId = id
    this.clearHighlightTimer()
    this.push()
  }

  private syncHighlightState(): void {
    if (this.widget.kind !== 'chat_highlight') {
      this.highlightId = null
      this.clearHighlightTimer()
      return
    }
    const h = this.ctx.state.chat_highlight ?? null
    if (!h) {
      this.highlightId = null
      this.clearHighlightTimer()
      return
    }
    if (h.id === this.dismissedHighlightId) {
      this.clearHighlightTimer()
      return
    }
    if (h.expires_at != null && Date.now() >= h.expires_at) {
      this.dismissedHighlightId = h.id
      this.clearHighlightTimer()
      return
    }
    if (h.id !== this.highlightId) {
      this.highlightId = h.id
      this.highlightUsedMs = 0
      this.highlightSince = Date.now()
    }
    this.syncHighlightTimer()
  }

  private syncHighlightTimer(): void {
    this.clearHighlightTimer()
    if (this.widget.kind !== 'chat_highlight' || !this.visible) return
    const h = this.ctx.state.chat_highlight ?? null
    if (!h || h.id === this.dismissedHighlightId) return
    const candidates: number[] = []
    if (h.expires_at != null) {
      candidates.push(Math.max(0, h.expires_at - Date.now()))
    }
    const durS = this.parseHighlightDurationS()
    if (durS !== null) {
      candidates.push(
        Math.max(0, durS * 1000 - this.highlightUsedMs - (Date.now() - this.highlightSince)),
      )
    }
    if (candidates.length === 0) return
    const id = h.id
    this.highlightTimer = setTimeout(() => this.dismissHighlight(id), Math.min(...candidates))
  }

  private startAlertHold(p: PlayingAlert, ms: number): void {
    p.remainingMs = ms
    p.holdEndsAt = Date.now() + ms
    p.timer = setTimeout(() => {
      p.timer = null
      this.clearPlayingAlert(false)
      if (this.visible) this.nextAlert()
      else this.push()
    }, ms)
  }

  private nextAlert(): void {
    if (!this.visible) return
    const next = this.queue.shift()
    if (!next) {
      this.push()
      return
    }
    const { alert, primary } = next
    const matched = this.ctx.state.events?.find((e) => e.id === alert.event_id) ?? null
    if (primary) this.ctx.send(ackFrame(alert.alert_id, 'started'))
    const holdMs = Math.max(1000, Math.min(60_000, alert.duration_ms || 4000))
    const p: PlayingAlert = {
      item: next,
      event: matched,
      timer: null,
      holdEndsAt: 0,
      remainingMs: holdMs,
    }
    this.playing = p
    if (!this.ctx.staticAlerts) this.startAlertHold(p, holdMs)
    this.push()
  }

  private clearPlayingAlert(failed: boolean): void {
    const p = this.playing
    if (!p) return
    this.playing = null
    if (p.timer) clearTimeout(p.timer)
    if (p.item.primary) {
      this.ctx.send(ackFrame(p.item.alert.alert_id, failed ? 'failed' : 'finished'))
    }
  }

  private buildVars(): Record<string, string> {
    const overrides = this.ctx.testVarsFor?.(this.widget.id) ?? null
    let effectiveState = this.ctx.state
    if (
      this.widget.kind === 'chat_highlight' &&
      effectiveState.chat_highlight &&
      effectiveState.chat_highlight.id === this.dismissedHighlightId
    ) {
      effectiveState = { ...effectiveState, chat_highlight: null }
    }
    if (
      this.widget.kind === 'label' &&
      (this.widget.config as LabelConfig | undefined)?.source === 'hype_train' &&
      this.expiredTrain &&
      effectiveState.label_trains?.[this.widget.id] === this.expiredTrain
    ) {
      effectiveState = {
        ...effectiveState,
        label_trains: {
          ...effectiveState.label_trains,
          [this.widget.id]: { ...this.expiredTrain, active: false, remaining_ms: 0 },
        },
      }
    }

    let base = widgetCustomVars(this.widget, {
      state: effectiveState,
      preview: Boolean(this.ctx.preview),
      countdownEndsAtMs: this.countdownEndsAtMs,
      trainDeadlineMs: this.train ? this.trainDeadlineMs : null,
      activeEvent: this.playing?.event ?? null,
      emoteTotal: this.emoteTotal,
      overrides,
    })

    if (this.widget.kind === 'alerts') {
      if (this.playing && !this.playing.event) {
        const a = this.playing.item.alert
        base = {
          ...base,
          platform: PLATFORM_LABEL[a.platform] ?? a.platform,
          name: a.title,
          message: a.body,
          ...(a.custom?.vars ?? {}),
          ...(overrides ?? {}),
        }
      } else if (!this.playing && this.ctx.preview) {
        base = {
          ...defaultWidgetTestVars('alerts'),
          ...base,
          ...(overrides ?? {}),
        }
      }
    }
    return base
  }

  private computeHidden(vars: Record<string, string>): boolean {
    if (this.ctx.preview || this.ctx.testVarsFor?.(this.widget.id)) return false
    const s = this.ctx.state
    switch (this.widget.kind) {
      case 'alerts':
        return this.playing === null
      case 'poll':
        return !s.poll
      case 'giveaway':
        return !s.giveaway
      case 'chat_highlight': {
        const h = s.chat_highlight ?? null
        return (
          !h ||
          h.id === this.dismissedHighlightId ||
          (h.expires_at != null && Date.now() >= h.expires_at)
        )
      }
      case 'end_credits':
        return vars.total === '0'
      case 'label':
        return (vars.label ?? '').trim() === ''
      case 'counter': {
        const cfg = this.widget.config as CounterConfig | undefined
        return readCounter(cfg, s.channel_totals).total === null
      }
      case 'goal': {
        const goals = Array.isArray(s.goals) ? s.goals : []
        const gid = String(this.widget.config?.goal_id ?? '')
        return gid ? !goals.some((x) => x?.id === gid) : goals.length === 0
      }
      default:
        return false
    }
  }

  private push(): void {
    if (this.fallenBack) return
    this.syncTrainState()
    this.syncHighlightState()
    const vars = this.buildVars()
    this.el.hidden = this.computeHidden(vars)
    const payload = validateWidgetRenderPayload(this.widget, vars)
    if (!payload) {
      this.tripFallback()
      return
    }
    if (!this.sandbox) {
      this.sandbox = mountSandboxedWidget(this.el, payload, () => this.tripFallback())
    } else {
      this.sandbox.update(payload)
    }
  }

  private tripFallback(): void {
    if (this.fallenBack) return
    this.fallenBack = true
    this.clearTrainTimer()
    this.clearHighlightTimer()
    this.sandbox?.destroy()
    this.sandbox = null
    this.onFallback(this.widget.id)
  }
}
