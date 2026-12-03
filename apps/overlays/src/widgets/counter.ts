// Counter widget: how many followers or paid subscribers the connected channels have, as one
// number or one per platform. The numbers come from the engine (`state.channel_totals`); this only
// draws them. A new number rolls or pops in (never in low motion, never the first time it shows);
// the notes that explain a number ("YouTube rounds big numbers") appear in the editor's preview
// only, never on stream. DOM is built with textContent only.

import {
  counterLabel,
  counterLook,
  counterMotion,
  counterNotes,
  readCounter,
} from '@ferrocast/api/counter'
import { PLATFORM_LABEL, formatCount } from '@ferrocast/api/format'
import type { CounterConfig, Widget } from '@ferrocast/api/types'
import { el, platformGlyph, safeText, themeOf } from '../dom'
import { place, type WidgetContext, type WidgetView } from '../widget'

const ROLL_MS = 420
const POP_MS = 360

export class CounterWidget implements WidgetView {
  readonly el: HTMLElement
  private cfg: Partial<CounterConfig> = {}
  private readonly label = el('span', 'fc-counter-label')
  private readonly value = el('span', 'fc-counter-value')
  private readonly goal = el('span', 'fc-counter-goal')
  private readonly bar = el('i', 'fc-counter-fill')
  private readonly barTrack = el('span', 'fc-counter-bar')
  private readonly parts = el('ul', 'fc-counter-parts')
  private readonly notes = el('ul', 'fc-counter-notes')
  /** The text on screen, so a frame with the same numbers changes nothing. */
  private text: string | null = null
  private shownTotal: number | null = null
  private partsKey = ''
  private notesKey = ''
  private shown = false

  constructor(
    w: Widget & { kind: 'counter' },
    private readonly ctx: WidgetContext,
  ) {
    this.el = el('section', 'fc-w fc-w-counter')
    this.el.setAttribute('role', 'group')
    this.barTrack.appendChild(this.bar)
    this.barTrack.setAttribute('aria-hidden', 'true')
    const row = el('div', 'fc-counter-row')
    row.append(this.value, this.goal)
    // The box is the size container; its content sits one level in so the padding can be
    // measured against that box (container units on the container itself would not be).
    const inner = el('div', 'fc-counter-inner')
    inner.append(this.label, row, this.barTrack, this.parts)
    this.el.append(inner, this.notes)
    this.update(w)
  }

  update(w: Widget): void {
    if (w.kind !== 'counter') return
    const c = (w.config ?? {}) as Partial<CounterConfig>
    this.cfg = c
    this.el.dataset.theme = themeOf(c.theme)
    this.el.dataset.look = counterLook(c)
    place(this.el, w)
    // A new look or label draws again from scratch, without a roll.
    this.text = null
    this.partsKey = ''
    this.notesKey = ''
    this.render(false)
  }

  onSnapshot(): void {
    this.text = null
    this.render(false)
  }

  onState(): void {
    this.render(true)
  }

  private render(animate: boolean): void {
    let reading = readCounter(this.cfg, this.ctx.state.channel_totals)
    // The editor's preview with nothing connected: draw sample numbers (the notes still say so).
    if (reading.total === null && this.ctx.preview && this.ctx.state.sample_totals)
      reading = readCounter(this.cfg, this.ctx.state.sample_totals)
    const label = safeText(counterLabel(this.cfg), 40)
    if (this.label.textContent !== label) this.label.textContent = label
    this.label.hidden = label === ''

    const total = reading.total
    const text = total === null ? '—' : formatCount(total)
    if (text !== this.text) {
      const old = this.text
      this.text = text
      this.setValue(text, old, animate && this.shown && total !== null, total)
    }
    this.shownTotal = total
    this.shown = true

    // Goal: "of 5,000" and a thin bar.
    const goal = typeof this.cfg.goal === 'number' && this.cfg.goal > 0 ? this.cfg.goal : null
    this.goal.hidden = goal === null
    this.barTrack.hidden = goal === null
    if (goal !== null) {
      this.goal.textContent = `of ${formatCount(goal)}`
      const frac = total === null ? 0 : Math.min(1, total / goal)
      this.bar.style.transform = `scaleX(${frac})`
    }

    // One chip per platform for the per-platform look.
    const perPlatform = counterLook(this.cfg) === 'per_platform'
    const key = perPlatform ? reading.parts.map((p) => `${p.platform}:${p.value}`).join('|') : ''
    if (key !== this.partsKey) {
      this.partsKey = key
      this.parts.replaceChildren(
        ...(perPlatform
          ? reading.parts.map((p) => {
              const li = el('li', 'fc-counter-part')
              li.dataset.platform = p.platform
              const glyph = platformGlyph(p.platform, 22)
              if (glyph) li.appendChild(glyph)
              li.appendChild(el('span', 'fc-counter-part-name', PLATFORM_LABEL[p.platform]))
              li.appendChild(
                el('span', 'fc-counter-part-n', p.value === null ? '—' : formatCount(p.value)),
              )
              return li
            })
          : []),
      )
    }
    this.parts.hidden = !perPlatform

    // Nothing to show on stream: the widget stays out of the way. The editor still shows it.
    this.el.hidden = !this.ctx.preview && total === null

    this.renderNotes()
    this.el.setAttribute(
      'aria-label',
      `${label ? `${label} ` : ''}${total === null ? 'no number yet' : formatCount(total)}`.trim(),
    )
  }

  /** The notes that explain a number: the editor's preview only, never on stream. */
  private renderNotes(): void {
    const list = this.ctx.preview ? counterNotes(this.cfg, this.ctx.state.channel_totals) : []
    const key = list.map((n) => `${n.platform}:${n.level}:${n.text}`).join('|')
    if (key === this.notesKey) return
    this.notesKey = key
    this.notes.replaceChildren(
      ...list.map((n) => {
        const li = el('li', `fc-counter-note is-${n.level}`, safeText(n.text, 90))
        li.dataset.platform = n.platform
        li.title = li.textContent ?? ''
        return li
      }),
    )
    this.notes.hidden = list.length === 0
  }

  /** Puts the digits on screen; changed ones roll in (or the whole number pops). */
  private setValue(text: string, old: string | null, animate: boolean, total: number | null): void {
    const motion = this.ctx.lowMotion() ? 'none' : counterMotion(this.cfg)
    const chars = Array.from(text)
    const prev = old === null ? [] : Array.from(old)
    const spans = chars.map((ch, i) => {
      const s = el('span', /\d/.test(ch) ? 'fc-counter-digit' : 'fc-counter-sep', ch)
      // Same character at the same place from the right: it stays put.
      const before = prev[prev.length - (chars.length - i)]
      s.dataset.changed = before !== ch ? '1' : '0'
      return s
    })
    this.value.replaceChildren(...spans)
    this.value.dataset.n = text
    if (!animate || motion === 'none') return
    const up = total !== null && this.shownTotal !== null ? total >= this.shownTotal : true
    if (motion === 'roll') {
      for (const s of spans) {
        if (s.dataset.changed !== '1' || typeof s.animate !== 'function') continue
        s.animate(
          [
            { transform: `translateY(${up ? 70 : -70}%)`, opacity: 0 },
            { transform: 'translateY(0)', opacity: 1 },
          ],
          { duration: ROLL_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
        )
      }
    } else if (typeof this.value.animate === 'function') {
      this.value.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.14)', offset: 0.35 },
          { transform: 'scale(1)' },
        ],
        { duration: POP_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    }
  }

  destroy(): void {
    this.el.remove()
  }
}
