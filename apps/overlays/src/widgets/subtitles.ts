// Live Subtitles overlay widget: renders spoken Studio microphone captions broadcast via
// `state.subtitle`. Uses textContent only (XSS-safe), honours line limits, alignment, background
// opacity, auto-hide after silence, and shows a calm preview line in the Stage editor.

import type { Widget } from '@ferrocast/api/types'
import { el, themeOf } from '../dom'
import { place, type WidgetContext, type WidgetView } from '../widget'

interface ParsedSubtitlesConfig {
  theme: string
  fontSize: number
  maxLines: number
  hideAfterS: number
  bgOpacity: number
  align: 'left' | 'center' | 'right'
  color: string | null
  bgColor: string | null
  font: string | null
}

function parseConfig(raw: Record<string, unknown>): ParsedSubtitlesConfig {
  const num = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
  const color = (v: unknown) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : null
  const align =
    raw.align === 'left' || raw.align === 'right' || raw.align === 'center' ? raw.align : 'center'
  const font =
    typeof raw.font === 'string' &&
    raw.font.trim() &&
    /^[\p{L}\p{N} -]+$/u.test(raw.font.trim()) &&
    raw.font.trim().length <= 60
      ? raw.font.trim()
      : null
  return {
    theme: themeOf(raw.theme),
    fontSize: Math.round(num(raw.font_size, 16, 72, 32)),
    maxLines: Math.round(num(raw.max_lines, 1, 4, 2)),
    hideAfterS: Math.round(num(raw.hide_after_s, 2, 30, 6)),
    bgOpacity: num(raw.bg_opacity, 0, 1, 0.72),
    align,
    color: color(raw.color),
    bgColor: color(raw.bg_color),
    font,
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.slice(1)
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6)
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(14, 15, 20, ${alpha})`
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export class SubtitlesWidget implements WidgetView {
  readonly el: HTMLElement
  private readonly line = el('p', 'fc-sub-line')
  private cfg: ParsedSubtitlesConfig
  private timer: ReturnType<typeof setTimeout> | null = null
  private expiredId: string | null = null
  private readonly preview: boolean

  constructor(
    w: Widget & { kind: 'subtitles' },
    private readonly ctx: WidgetContext,
    preview = false,
  ) {
    this.preview = preview
    this.cfg = parseConfig((w.config ?? {}) as unknown as Record<string, unknown>)
    this.el = el('section', 'fc-w fc-w-subtitles')
    this.el.setAttribute('role', 'region')
    this.el.setAttribute('aria-label', 'Live subtitles')
    this.el.style.display = 'flex'
    this.el.style.flexDirection = 'column'
    this.el.style.justifyContent = 'flex-end'
    this.el.style.pointerEvents = 'none'
    this.line.setAttribute('aria-live', 'polite')
    this.line.style.margin = '0'
    this.line.style.padding = '0.32em 0.6em'
    this.line.style.borderRadius = '0.3em'
    this.line.style.fontWeight = '700'
    this.line.style.lineHeight = '1.25'
    this.line.style.overflow = 'hidden'
    this.line.style.display = '-webkit-box'
    this.line.style.webkitBoxOrient = 'vertical'
    this.line.style.wordBreak = 'break-word'
    this.el.append(this.line)
    this.applyConfig(w)
    this.syncFromState()
  }

  update(w: Widget): void {
    this.applyConfig(w)
    this.syncFromState()
  }

  applyConfig(w: Widget): void {
    place(this.el, w)
    this.cfg = parseConfig((w.config ?? {}) as unknown as Record<string, unknown>)
    this.el.dataset.theme = this.cfg.theme
    this.el.style.alignItems =
      this.cfg.align === 'left' ? 'flex-start' : this.cfg.align === 'right' ? 'flex-end' : 'center'
    this.line.style.textAlign = this.cfg.align
    this.line.style.fontSize = `${this.cfg.fontSize}px`
    this.line.style.webkitLineClamp = String(this.cfg.maxLines)
    this.line.style.color = this.cfg.color ?? '#f5f6fa'
    this.line.style.backgroundColor = hexToRgba(this.cfg.bgColor ?? '#0e0f14', this.cfg.bgOpacity)
    this.line.style.fontFamily = this.cfg.font ? `"${this.cfg.font}", sans-serif` : ''
  }

  onSnapshot(): void {
    this.syncFromState()
  }

  onState(): void {
    this.syncFromState()
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private syncFromState(): void {
    this.clearTimer()
    const sub = this.ctx.state.subtitle ?? null
    const text = sub?.text?.trim() ?? ''
    const id = sub ? `${sub.id ?? ''}:${sub.at ?? ''}` : null
    if (!text || (sub?.final && id !== null && id === this.expiredId)) {
      if (this.preview && !text) {
        this.line.textContent = 'Live captions appear here as you speak.'
        this.line.style.visibility = 'visible'
      } else {
        this.line.textContent = ''
        this.line.style.visibility = 'hidden'
      }
      return
    }
    this.line.textContent = text
    this.line.style.visibility = 'visible'
    if (sub?.final && !this.preview) {
      this.timer = setTimeout(() => {
        this.expiredId = id
        this.line.textContent = ''
        this.line.style.visibility = 'hidden'
        this.timer = null
      }, this.cfg.hideAfterS * 1000)
    }
  }

  destroy(): void {
    this.clearTimer()
    this.expiredId = null
  }
}
