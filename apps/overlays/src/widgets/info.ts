// The small widgets: recent events, goal bar, text label and the combined viewer count.

import {
  describeEvent,
  actorOf,
  exponent,
  formatCount,
  formatMoney,
  isAlertable,
} from '@ferrocast/api/format'
import { TEXT_ANIMS, TEXT_LOOPS } from '@ferrocast/api/design'
import { renderSafeTemplate } from '@ferrocast/api/template'
import type {
  EventsConfig,
  FerroEvent,
  GoalConfig,
  LabelConfig,
  LabelSource,
  LabelTrainView,
  Platform,
  TextAnim,
  TextLoop,
  ViewersConfig,
  Widget,
} from '@ferrocast/api/types'
import { appendSplitWords } from '../design/motion'
import { playTextMotion, type TextMotionHandle } from '../design/motion-engine'
import { el, platformGlyph, safeText, textSpan, themeOf } from '../dom'
import { place, type WidgetContext, type WidgetView } from '../widget'
import { rollInto } from './roll'

const CHAT: Platform[] = ['twitch', 'youtube', 'kick']

export class EventsWidget implements WidgetView {
  readonly el: HTMLElement
  private readonly list: HTMLElement
  private cfg: EventsConfig = { kinds: [], max_items: 6, theme: 'molten' }
  private ids = new Set<string>()

  constructor(
    w: Widget & { kind: 'events' },
    private readonly ctx: WidgetContext,
  ) {
    this.el = el('section', 'fc-w fc-w-events')
    this.list = el('ol', 'fc-events')
    this.el.appendChild(this.list)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'events') return
    const c = w.config ?? this.cfg
    this.cfg = {
      kinds: Array.isArray(c.kinds) ? c.kinds : [],
      max_items:
        typeof c.max_items === 'number' && c.max_items > 0
          ? Math.min(Math.round(c.max_items), 50)
          : 6,
      theme: themeOf(c.theme),
    }
    this.el.dataset.theme = this.cfg.theme
    place(this.el, w)
    this.trim()
  }

  private wants(e: FerroEvent): boolean {
    if (!e?.kind || !isAlertable(e) || this.ids.has(e.id)) return false
    return this.cfg.kinds.length === 0 || this.cfg.kinds.includes(e.kind.type)
  }

  onSnapshot(): void {
    this.ids.clear()
    this.list.replaceChildren()
    const recent = this.ctx.state.events.filter((e) => this.wants(e)).slice(-this.cfg.max_items)
    for (const e of recent) this.add(e, false)
  }

  onEvent(e: FerroEvent): void {
    if (this.wants(e)) this.add(e, !this.ctx.lowMotion())
  }

  private add(e: FerroEvent, animate: boolean): void {
    let d: { title: string; detail: string | null } | undefined
    try {
      d = describeEvent(e)
    } catch {
      d = undefined
    }
    if (!d) return // a kind we don't know: skip it
    this.ids.add(e.id)
    // Remember enough ids to drop replays, not a whole session's worth.
    if (this.ids.size > 300) this.ids.delete(this.ids.values().next().value as string)
    const li = el('li', animate ? 'fc-ev is-new' : 'fc-ev')
    li.dataset.kind = e.kind.type
    const g = platformGlyph(e.platform, 18)
    if (g) li.appendChild(g)
    const who = actorOf(e)
    li.appendChild(textSpan('fc-ev-name', who?.display_name ?? '', 40))
    li.appendChild(textSpan('fc-ev-what', ` ${d.title}`, 80))
    this.list.prepend(li)
    this.trim()
  }

  private trim(): void {
    while (this.list.childElementCount > this.cfg.max_items) this.list.lastElementChild?.remove()
  }

  destroy(): void {
    this.el.remove()
  }
}

function buildGoalCompleteBadge(): HTMLSpanElement {
  const badge = el('span', 'fc-goal-complete')
  badge.hidden = true
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 12 12')
  svg.setAttribute('width', '11')
  svg.setAttribute('height', '11')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', 'M2.2 6.3 4.8 8.9 9.8 3.2')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.8')
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  svg.appendChild(path)
  const text = document.createElement('span')
  text.textContent = 'Complete'
  badge.append(svg, text)
  return badge
}

export class GoalWidget implements WidgetView {
  readonly el: HTMLElement
  private cfg: GoalConfig = { goal_id: '', theme: 'molten' }
  private readonly title = textSpan('fc-goal-title', '')
  private readonly complete = buildGoalCompleteBadge()
  private readonly nums = el('span', 'fc-goal-nums')
  private readonly fill = el('div', 'fc-goal-fill')

  constructor(
    w: Widget & { kind: 'goal' },
    private readonly ctx: WidgetContext,
  ) {
    this.el = el('section', 'fc-w fc-w-goal')
    const head = el('div', 'fc-goal-head')
    const meta = el('span', 'fc-goal-meta')
    meta.append(this.complete, this.nums)
    head.append(this.title, meta)
    const bar = el('div', 'fc-goal-bar')
    bar.appendChild(this.fill)
    this.el.append(head, bar)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'goal') return
    this.cfg = { goal_id: String(w.config?.goal_id ?? ''), theme: themeOf(w.config?.theme) }
    this.el.dataset.theme = this.cfg.theme
    place(this.el, w)
    this.onState()
  }

  onSnapshot(): void {
    this.onState()
  }

  onState(): void {
    // A goal widget from a gallery scene starts without a goal: it shows the first one.
    const goals = Array.isArray(this.ctx.state.goals) ? this.ctx.state.goals : []
    const g = this.cfg.goal_id ? goals.find((x) => x?.id === this.cfg.goal_id) : goals[0]
    this.el.hidden = !g
    if (!g) return
    const target = Number.isFinite(g.target) && g.target > 0 ? g.target : 1
    const current = Number.isFinite(g.current) ? Math.max(0, g.current) : 0
    const pct = Math.min(1, current / target)
    const done = current >= target
    this.title.textContent = safeText(g.title, 80)
    const fmt = (n: number) =>
      g.currency && /^[A-Za-z]{3}$/.test(g.currency)
        ? formatMoney({
            minor: Math.round(n * 10 ** exponent(g.currency.toUpperCase())),
            currency: g.currency,
          })
        : formatCount(n)
    // Digits that changed slide up into place (still in reduced motion, and the first time).
    rollInto(this.nums, `${fmt(current)} / ${fmt(target)}`, !this.ctx.lowMotion())
    this.fill.style.transform = `scaleX(${pct})`
    // Round goal looks draw from this (a conic fill can't use the bar's transform).
    this.el.style.setProperty('--pct', String(Math.round(pct * 1000) / 1000))
    this.el.classList.toggle('is-done', done)
    this.complete.hidden = !done
  }

  destroy(): void {
    this.el.remove()
  }
}

function formatCountdown(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export class LabelWidget implements WidgetView {
  readonly el: HTMLElement
  private id = ''
  private source: LabelSource = 'latest_follower'
  private template = '{value}'
  private textAnim: TextAnim = 'none'
  private textLoop: TextLoop = 'none'
  private lastText = ''
  /** What the entrance animation last played for; `null` while hidden. */
  private lastAnimKey: string | null = null
  private textMotion: TextMotionHandle | null = null
  private visible = true
  private readonly text = textSpan('fc-label-text', '')
  private train: LabelTrainView | null = null
  /** The train whose countdown ran out; it stays hidden until a different one arrives. */
  private expiredTrain: LabelTrainView | null = null
  private trainDeadlineMs = 0
  private tickId: ReturnType<typeof setInterval> | null = null

  constructor(
    w: Widget & { kind: 'label' },
    private readonly ctx: WidgetContext,
  ) {
    this.visible = ctx.visible?.() ?? true
    this.el = el('section', 'fc-w fc-w-label')
    this.el.appendChild(this.text)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'label') return
    this.id = w.id
    const cfg = w.config as LabelConfig | undefined
    this.source = cfg?.source ?? 'latest_follower'
    this.template = typeof cfg?.template === 'string' && cfg.template ? cfg.template : '{value}'
    const nextAnim: TextAnim =
      typeof cfg?.text_anim === 'string' && TEXT_ANIMS.includes(cfg.text_anim)
        ? cfg.text_anim
        : 'none'
    const nextLoop: TextLoop =
      typeof cfg?.text_loop === 'string' && TEXT_LOOPS.includes(cfg.text_loop as TextLoop)
        ? (cfg.text_loop as TextLoop)
        : 'none'
    const animChanged = nextAnim !== this.textAnim || nextLoop !== this.textLoop
    this.textAnim = nextAnim
    this.textLoop = nextLoop
    this.el.dataset.theme = themeOf(cfg?.theme)
    place(this.el, w)
    this.onState(animChanged)
  }

  onSnapshot(): void {
    this.onState()
  }

  onState(forceAnim = false): void {
    const tr = this.ctx.state.label_trains?.[this.id]
    if (this.source === 'hype_train' && tr && typeof tr === 'object') {
      if (!tr.active || tr.remaining_ms <= 0) {
        this.clearTrain()
        this.setText('', forceAnim)
        return
      }
      if (tr === this.expiredTrain) {
        // The countdown already ran out: the state still holds that same train until a new one
        // arrives, and an unrelated frame must not start it again.
        this.setText('', forceAnim)
        return
      }
      if (tr !== this.train) {
        this.expiredTrain = null
        this.train = tr
        this.trainDeadlineMs = Date.now() + Math.max(0, tr.remaining_ms)
      }
      this.ensureClock()
      this.renderTrain(forceAnim)
      return
    }

    this.clearTrain()
    const v = this.ctx.state.labels?.[this.id]
    this.setText(typeof v === 'string' ? v : '', forceAnim)
  }

  /**
   * `animKey` says when the text "really changed" for the entrance animation. It defaults to the
   * text itself; the hype train passes the text without its countdown so a tick does not replay it.
   */
  private setText(raw: string, forceAnim = false, animKey?: string): void {
    const t = safeText(raw, 200)
    const key = animKey ?? t
    const changed = this.lastAnimKey !== key
    this.lastText = t
    const hidden = t.trim() === ''
    this.el.hidden = hidden
    if (hidden) {
      this.lastAnimKey = null
      this.stopTextMotion()
      if (this.text.textContent !== '') this.text.textContent = ''
      return
    }
    if ((this.textAnim === 'none' && this.textLoop === 'none') || this.ctx.lowMotion()) {
      this.lastAnimKey = key
      this.stopTextMotion()
      if (this.text.textContent !== t || this.text.childElementCount > 0) this.text.textContent = t
      return
    }
    if (!changed && !forceAnim && this.text.childElementCount > 0) {
      // Same meaning, new digits (a countdown tick): keep the playing animation and its nodes
      // when word lengths match; when width changes, rebuild the letters without replaying.
      if (!this.patchLetters(t)) {
        this.stopTextMotion()
        this.text.replaceChildren()
        appendSplitWords(this.text, t, { wordClass: 'w', letters: true })
      }
      return
    }
    this.lastAnimKey = key
    this.stopTextMotion()
    this.text.replaceChildren()
    appendSplitWords(this.text, t, { wordClass: 'w', letters: true })
    this.textMotion = playTextMotion({
      textId: this.textAnim,
      loop: this.textLoop,
      chars: () => Array.from(this.text.querySelectorAll<HTMLElement>('.ch')),
      highlights: () => [this.text],
      lowMotion: this.ctx.lowMotion(),
    })
    if (!this.visible) this.textMotion.pause()
  }

  /** Rewrites the letters in place; false when the word layout differs and a rebuild is needed. */
  private patchLetters(t: string): boolean {
    const words = t.split(/\s+/).filter((w) => w !== '')
    const spans = Array.from(this.text.querySelectorAll<HTMLElement>(':scope > .w'))
    if (words.length !== spans.length) return false
    const next = words.map((w) => Array.from(w))
    for (const [i, span] of spans.entries()) {
      if (span.querySelectorAll('.ch').length !== (next[i]?.length ?? -1)) return false
    }
    for (const [i, span] of spans.entries()) {
      const chars = span.querySelectorAll<HTMLElement>('.ch')
      for (const [j, ch] of chars.entries()) {
        const c = next[i]?.[j] ?? ''
        if (ch.textContent !== c) ch.textContent = c
      }
    }
    return true
  }

  private stopTextMotion(): void {
    this.textMotion?.stop()
    this.textMotion = null
  }

  onVisibility(visible: boolean): void {
    this.visible = visible
    if (visible) this.textMotion?.resume()
    else this.textMotion?.pause()
  }

  onMotion(): void {
    if (this.lastText.trim() !== '')
      this.setText(this.lastText, true, this.lastAnimKey ?? undefined)
  }

  private ensureClock(): void {
    if (this.tickId !== null) return
    this.tickId = setInterval(() => this.renderTrain(), 250)
  }

  private clearTrain(): void {
    if (this.tickId !== null) {
      clearInterval(this.tickId)
      this.tickId = null
    }
    this.train = null
    delete this.el.dataset.train
  }

  private renderTrain(forceAnim = false): void {
    const tr = this.train
    if (!tr || !tr.active) {
      this.clearTrain()
      this.setText('', forceAnim)
      return
    }
    const remMs = Math.max(0, this.trainDeadlineMs - Date.now())
    if (remMs <= 0) {
      this.expiredTrain = tr
      this.clearTrain()
      this.setText('', forceAnim)
      return
    }
    const timer = formatCountdown(remMs)
    const latest = tr.latest_actor ?? ''
    const vars = (clock: string) => {
      const summary = `Lv.${tr.level} · ${tr.events} events${clock ? ` · ${clock}` : ''}`
      return {
        value: summary,
        name: summary,
        level: String(tr.level),
        count: String(tr.events),
        events: String(tr.events),
        contributors: String(tr.contributors),
        timer: clock,
        latest,
      }
    }
    const rendered = renderSafeTemplate(this.template, vars(timer))
    // The entrance animation replays when the train changes (level, events, who), never on a
    // countdown tick, so include those train fields alongside the clockless rendered text.
    const animKey = JSON.stringify([
      renderSafeTemplate(this.template, vars('')),
      tr.level,
      tr.events,
      latest,
    ])
    this.el.dataset.train = 'active'
    this.setText(rendered, forceAnim, animKey)
  }

  destroy(): void {
    this.stopTextMotion()
    this.clearTrain()
    this.el.remove()
  }
}

export class ViewersWidget implements WidgetView {
  readonly el: HTMLElement
  private cfg: ViewersConfig = { platforms: [], theme: 'molten' }
  private readonly marks = el('span', 'fc-viewers-marks')
  private readonly count = el('span', 'fc-viewers-count')
  private last = -1

  constructor(
    w: Widget & { kind: 'viewers' },
    private readonly ctx: WidgetContext,
  ) {
    this.el = el('section', 'fc-w fc-w-viewers')
    const dot = el('span', 'fc-live-dot')
    this.el.append(dot, this.count, this.marks)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'viewers') return
    const c = w.config ?? this.cfg
    this.cfg = { platforms: Array.isArray(c.platforms) ? c.platforms : [], theme: themeOf(c.theme) }
    this.el.dataset.theme = this.cfg.theme
    place(this.el, w)
    this.last = -1
    this.onState()
  }

  onSnapshot(): void {
    this.onState()
  }

  onState(): void {
    const ps = (this.cfg.platforms.length ? this.cfg.platforms : CHAT).filter((p) =>
      CHAT.includes(p),
    )
    const v = this.ctx.state.viewers ?? {}
    let total = 0
    const live: Platform[] = []
    for (const p of ps) {
      const n = v[p]
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0) {
        total += n
        if (n > 0) live.push(p)
      }
    }
    if (total === this.last) return
    this.last = total
    this.count.textContent = formatCount(total)
    this.marks.replaceChildren(
      ...live.map((p) => platformGlyph(p, 18)).filter((g): g is SVGSVGElement => g !== null),
    )
    this.el.setAttribute('aria-label', `${formatCount(total)} watching`)
  }

  destroy(): void {
    this.el.remove()
  }
}
