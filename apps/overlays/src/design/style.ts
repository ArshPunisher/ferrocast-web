// Applies a widget design's style (`config.style`, API.md §4 Overlays) to a live widget: its
// colours, font, corner radius, typography, box styling, and motion as CSS variables, resolved
// through `@ferrocast/designs` so OBS output always matches the dashboard Style panel.

import { BRAND_SPOTS, isColor } from '@ferrocast/api/design'
import type { Widget, WidgetShadow, WidgetStyle } from '@ferrocast/api/types'
import {
  isMainSceneStyledKind,
  normalizeWidgetThemeId,
  resolveWidgetStyle,
  sanitizeWidgetStyle,
  type WidgetThemeId,
} from '@ferrocast/designs'
import { fontStack } from './fonts'
import { sparkSvg } from './spark'

const VARS = [
  '--t-text',
  '--t-accent',
  '--t-fill',
  '--t-track',
  '--t-surface',
  '--t-flat',
  '--t-radius',
  '--t-display',
  '--t-case',
  '--t-text-2',
  '--w-size',
  '--w-size-sub',
  '--w-radius',
  '--w-muted',
  '--w-bar-h',
  '--w-border-w',
  '--w-border',
  '--w-shadow',
  '--w-outline-w',
  '--w-outline',
  '--w-title-font',
  '--w-title-color',
  '--w-title-size',
  '--w-value-font',
  '--w-value-color',
  '--w-value-size',
  '--w-anim-ms',
]

const BUILTIN_VARIANTS = new Set(['clean_glass', 'solid_minimal', 'bold_streamer'])
const NO_OVERRIDE_RADIUS_GALLERY = new Set(['chevron', 'hp', 'bracket', 'ribbon', 'hud'])

function resolveCustomShadowCss(
  shadow: WidgetShadow,
  shadowColor: string,
  look: WidgetThemeId,
  preserveRetroOffset: boolean,
): string {
  if (shadow === 'none') return 'none'
  if (preserveRetroOffset && look === 'arcade') return `5px 5px 0 ${shadowColor}`
  if (preserveRetroOffset && look === 'sticker') return `4px 4px 0 ${shadowColor}`
  if (shadow === 'strong') {
    return `0 16px 36px -4px ${shadowColor}, 0 6px 14px -2px ${shadowColor}`
  }
  return `0 12px 28px -10px ${shadowColor}`
}

export function applyWidgetStyle(
  el: HTMLElement,
  config: unknown,
  kind?: Widget['kind'],
): void {
  const cfg = (typeof config === 'object' && config !== null ? config : {}) as {
    theme?: unknown
    font_size?: unknown
    style?: unknown
    branded?: unknown
  }
  const rawStyle =
    typeof cfg.style === 'object' && cfg.style !== null ? (cfg.style as WidgetStyle) : null

  for (const v of VARS) el.style.removeProperty(v)
  for (const n of Array.from(el.children)) if (n.classList.contains('fc-w-brand')) n.remove()
  delete el.dataset.variant
  delete el.dataset.customBorder
  delete el.dataset.customShadow
  delete el.dataset.enter
  delete el.dataset.exit

  const sanitized = sanitizeWidgetStyle(rawStyle)
  if (!sanitized) {
    el.classList.remove('is-styled')
    return
  }

  el.classList.add('is-styled')
  const set = (name: string, v: string | null) => {
    if (v !== null) el.style.setProperty(name, v)
  }

  if (sanitized.variant) el.dataset.variant = sanitized.variant

  if (kind && isMainSceneStyledKind(kind)) {
    const look = normalizeWidgetThemeId(cfg.theme)
    const resolved = resolveWidgetStyle(kind, look, sanitized, {
      chatFontSize: typeof cfg.font_size === 'number' ? cfg.font_size : undefined,
    })
    const isPreset = Boolean(sanitized.variant && BUILTIN_VARIANTS.has(sanitized.variant))

    if (sanitized.text !== undefined || isPreset) set('--t-text', resolved.text)
    if (sanitized.muted !== undefined || isPreset) {
      set('--t-text-2', resolved.muted)
      set('--w-muted', resolved.muted)
    }
    if (sanitized.accent !== undefined || isPreset) {
      set('--t-accent', resolved.accent)
      set('--t-fill', resolved.accent)
    }
    if (sanitized.track !== undefined || isPreset) set('--t-track', resolved.track)
    if (sanitized.background !== undefined || isPreset) {
      set('--t-surface', resolved.background)
      set('--t-flat', resolved.background)
    }

    if (
      sanitized.radius !== undefined ||
      isPreset ||
      (sanitized.variant && !NO_OVERRIDE_RADIUS_GALLERY.has(sanitized.variant))
    ) {
      const r = `${resolved.radius}px`
      set('--t-radius', r)
      set('--w-radius', r)
    }

    set('--t-display', fontStack(resolved.font))
    set('--t-case', resolved.uppercase ? 'uppercase' : 'none')
    set('--w-size', `${resolved.font_size}px`)
    set('--w-size-sub', `${resolved.value_size}px`)

    if (sanitized.title_font !== undefined || sanitized.font !== undefined) {
      set('--w-title-font', fontStack(resolved.title_font))
    }
    if (sanitized.title_color !== undefined || sanitized.text !== undefined || isPreset) {
      set('--w-title-color', resolved.title_color)
    }
    set('--w-title-size', `${resolved.title_size}px`)

    set('--w-value-font', fontStack(resolved.value_font))
    if (sanitized.value_color !== undefined || sanitized.muted !== undefined || isPreset) {
      set('--w-value-color', resolved.value_color)
    }
    set('--w-value-size', `${resolved.value_size}px`)

    if (sanitized.bar_height !== undefined) {
      set('--w-bar-h', `${resolved.bar_height}px`)
    }
    if (sanitized.border_width !== undefined || sanitized.border !== undefined) {
      el.dataset.customBorder = '1'
      set('--w-border-w', `${resolved.border_width}px`)
      set('--w-border', resolved.border)
    }
    if (sanitized.shadow !== undefined || sanitized.shadow_color !== undefined) {
      el.dataset.customShadow = '1'
      set(
        '--w-shadow',
        resolveCustomShadowCss(
          resolved.shadow,
          resolved.shadow_color,
          look,
          sanitized.shadow === undefined,
        ),
      )
    }
    if (sanitized.outline_width !== undefined || sanitized.outline !== undefined) {
      set('--w-outline-w', `${resolved.outline_width}px`)
      set('--w-outline', resolved.outline)
    }
    if (resolved.enter !== 'none') el.dataset.enter = resolved.enter
    if (resolved.exit !== 'none') el.dataset.exit = resolved.exit
    if (
      sanitized.anim_ms !== undefined ||
      resolved.enter !== 'none' ||
      resolved.exit !== 'none'
    ) {
      set('--w-anim-ms', `${resolved.anim_ms}ms`)
    }
  } else {
    const c = (v: unknown) => (isColor(v) ? (v as string) : null)
    const muted = c(sanitized.muted)
    set('--t-text', c(sanitized.text))
    if (muted) {
      set('--t-text-2', muted)
      set('--w-muted', muted)
    }
    set('--t-accent', c(sanitized.accent))
    set('--t-fill', c(sanitized.accent))
    set('--t-track', c(sanitized.track))
    set('--t-surface', c(sanitized.background))
    set('--t-flat', c(sanitized.background))
    if (typeof sanitized.radius === 'number') {
      const r = `${sanitized.radius}px`
      set('--t-radius', r)
      set('--w-radius', r)
    }
    if (typeof sanitized.font === 'string') set('--t-display', fontStack(sanitized.font))
    if (sanitized.uppercase === true) set('--t-case', 'uppercase')
    else if (sanitized.uppercase === false) set('--t-case', 'none')
    if (typeof sanitized.font_size === 'number') {
      set('--w-size', `${sanitized.font_size}px`)
      set('--w-size-sub', `${Math.max(8, Math.round(sanitized.font_size * 0.85))}px`)
    }
    if (sanitized.enter && sanitized.enter !== 'none') el.dataset.enter = sanitized.enter
    if (sanitized.exit && sanitized.exit !== 'none') el.dataset.exit = sanitized.exit
    if (sanitized.anim_ms !== undefined) set('--w-anim-ms', `${sanitized.anim_ms}ms`)
  }

  if (
    cfg.branded === true &&
    typeof sanitized.brand === 'string' &&
    (BRAND_SPOTS as readonly string[]).includes(sanitized.brand)
  ) {
    const mark = sparkSvg(`fc-w-brand spot-${sanitized.brand}`)
    el.appendChild(mark)
  }
}
