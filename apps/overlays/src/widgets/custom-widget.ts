import { ackFrame } from '@ferrocast/api/overlay-protocol'
import { widgetCustomVars } from '@ferrocast/api'
import type { FerroEvent, RenderedAlert, Widget } from '@ferrocast/api/types'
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

  // Active alert playback state (when `widget.kind === 'alerts'`).
  private queue: AlertItem[] = []
  private playing: { item: AlertItem; event: FerroEvent | null; timer: ReturnType<typeof setTimeout> | null } | null = null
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
    if (!this.playing) this.nextAlert()
    return true
  }

  onAlertHide(alertId: string): void {
    if (this.widget.kind !== 'alerts') return
    if (this.playing?.item.alert.alert_id === alertId) {
      this.clearPlayingAlert(false)
      this.nextAlert()
    } else {
      this.queue = this.queue.filter((q) => q.alert.alert_id !== alertId)
    }
  }

  onVisibility(visible: boolean): void {
    this.visible = visible
    this.syncCountdownTimer()
  }

  destroy(silent = false): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer)
      this.countdownTimer = null
    }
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

  private nextAlert(): void {
    const next = this.queue.shift()
    if (!next) {
      this.push()
      return
    }
    const { alert, primary } = next
    const matched = this.ctx.state.events?.find((e) => e.id === alert.event_id) ?? null
    if (primary) this.ctx.send(ackFrame(alert.alert_id, 'started'))
    const timer =
      this.ctx.staticAlerts
        ? null
        : setTimeout(() => {
            this.clearPlayingAlert(false)
            this.nextAlert()
          }, Math.max(1000, Math.min(60_000, alert.duration_ms || 4000)))
    this.playing = { item: next, event: matched, timer }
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
    let base = widgetCustomVars(this.widget, {
      state: this.ctx.state,
      preview: Boolean(this.ctx.preview),
      countdownEndsAtMs: this.countdownEndsAtMs,
      activeEvent: this.playing?.event ?? null,
      emoteTotal: this.emoteTotal,
      overrides,
    })
    if (this.widget.kind === 'alerts' && this.playing && !this.playing.event) {
      const a = this.playing.item.alert
      base = {
        ...base,
        platform: a.platform,
        message: a.body,
        ...(a.custom?.vars ?? {}),
        ...(overrides ?? {}),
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
      case 'chat_highlight':
        return !s.chat_highlight
      case 'end_credits':
        return vars.total === '0'
      case 'label':
        return (vars.label ?? '').trim() === ''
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
    this.sandbox?.destroy()
    this.sandbox = null
    this.onFallback(this.widget.id)
  }
}
