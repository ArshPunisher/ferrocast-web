// Pure widget style resolution, color parsing/formatting, capability checks, and style sanitization.

import {
  DEFAULT_THEME,
  isColor,
  isFontFamily,
  type BrandSpot,
  type Widget,
  type WidgetAnim,
  type WidgetShadow,
  type WidgetStyle,
} from '@ferrocast/api'
import {
  ACCENT_EVENTS_VARIANTS,
  ACCENT_LABEL_VARIANTS,
  ACCENT_VIEWERS_VARIANTS,
  ANIM_SET,
  BASE_THEME_DEFAULTS,
  BRAND_SPOT_SET,
  COLOR_KEYS,
  DEFAULT_KIND_FONT_SIZE,
  FONT_KEYS,
  GALLERY_VARIANT_DEFAULTS,
  HEX_3_RE,
  HEX_4_RE,
  HEX_6_RE,
  HEX_8_RE,
  MAIN_SCENE_STYLED_KINDS,
  SHADOW_SET,
  VALID_VARIANT_RE,
  VARIANT_BOX_DEFAULTS,
  WIDGET_STYLE_ANIM_MS_MAX,
  WIDGET_STYLE_ANIM_MS_MIN,
  WIDGET_STYLE_BAR_HEIGHT_MAX,
  WIDGET_STYLE_BAR_HEIGHT_MIN,
  WIDGET_STYLE_BORDER_WIDTH_MAX,
  WIDGET_STYLE_BORDER_WIDTH_MIN,
  WIDGET_STYLE_FONT_SIZE_MAX,
  WIDGET_STYLE_FONT_SIZE_MIN,
  WIDGET_STYLE_OUTLINE_WIDTH_MAX,
  WIDGET_STYLE_OUTLINE_WIDTH_MIN,
  WIDGET_STYLE_RADIUS_MAX,
  WIDGET_STYLE_RADIUS_MIN,
  WIDGET_THEME_STYLE_OPTIONS,
  hasOwn,
  type MainSceneStyledKind,
  type MainSceneStyledWidget,
  type ParsedWidgetColor,
  type ResolvedWidgetStyle,
  type WidgetStyleOverrideKey,
  type WidgetThemeId,
  type WidgetThemeStyleOption,
} from './widget-theme-types'

export function isMainSceneStyledKind(kind: Widget['kind']): kind is MainSceneStyledKind {
  return MAIN_SCENE_STYLED_KINDS.has(kind)
}

export function isMainSceneStyledWidget(w: Widget): w is MainSceneStyledWidget {
  return isMainSceneStyledKind(w.kind)
}

export function normalizeWidgetThemeId(look: unknown): WidgetThemeId {
  return typeof look === 'string' && hasOwn(BASE_THEME_DEFAULTS, look)
    ? (look as WidgetThemeId)
    : DEFAULT_THEME
}

/** Whether `track` and `bar_height` affect this widget kind (`goal` only). */
export function widgetStyleSupportsGoalBar(kind: Widget['kind']): boolean {
  return kind === 'goal'
}

/** Whether separate Title and Numbers typography controls affect this widget kind (`goal` only). */
export function widgetStyleSupportsTitleValue(kind: Widget['kind']): boolean {
  return kind === 'goal'
}

/** Whether `uppercase` (ALL CAPS) affects this widget kind (`viewers` renders digits only). */
export function widgetStyleSupportsUppercase(kind: Widget['kind']): boolean {
  return isMainSceneStyledKind(kind) && kind !== 'viewers'
}

/** Whether `muted` colour is rendered for this kind/variant. */
export function widgetStyleUsesMuted(kind: Widget['kind'], variant?: string): boolean {
  if (kind === 'goal' || kind === 'events') return true
  if (kind === 'chat') return variant === 'terminal'
  return false
}

/** Whether `accent` colour is rendered for this kind/variant. */
export function widgetStyleUsesAccent(kind: Widget['kind'], variant?: string): boolean {
  if (kind === 'goal' || kind === 'chat') return true
  if (kind === 'label') return !!variant && ACCENT_LABEL_VARIANTS.has(variant)
  if (kind === 'events') return !!variant && ACCENT_EVENTS_VARIANTS.has(variant)
  if (kind === 'viewers') return !!variant && ACCENT_VIEWERS_VARIANTS.has(variant)
  return false
}

/** Whether a style override key visibly affects `kind` (given optional `variant`). */
export function widgetStyleSupportsKey(
  kind: Widget['kind'],
  key: WidgetStyleOverrideKey,
  variant?: string,
): boolean {
  if (!isMainSceneStyledKind(kind)) return false
  if (key === 'track' || key === 'bar_height') return widgetStyleSupportsGoalBar(kind)
  if (
    key === 'title_font' ||
    key === 'title_color' ||
    key === 'title_size' ||
    key === 'value_font' ||
    key === 'value_color' ||
    key === 'value_size'
  ) {
    return widgetStyleSupportsTitleValue(kind)
  }
  if (key === 'uppercase') return widgetStyleSupportsUppercase(kind)
  if (key === 'muted') return widgetStyleUsesMuted(kind, variant)
  if (key === 'accent') return widgetStyleUsesAccent(kind, variant)
  return true
}

/** Identifies which built-in theme style (`builtin.*`) matches a widget's current `config.style.variant`. */
export function widgetThemeStyleId(w: Widget): WidgetThemeStyleOption['id'] | '' {
  if (!isMainSceneStyledWidget(w)) return ''
  const variant = w.config.style?.variant
  const match = WIDGET_THEME_STYLE_OPTIONS.find((opt) => opt.variant === variant)
  return match ? match.id : ''
}

export type SceneWidgetThemeStyle = WidgetThemeStyleOption['id'] | '' | 'mixed'

/** Identifies the shared style across styleable main-scene widgets, or `'mixed'` when they disagree. */
export function sceneWidgetThemeStyleId(widgets: readonly Widget[]): SceneWidgetThemeStyle {
  const styled = widgets.filter(isMainSceneStyledWidget)
  if (styled.length === 0) return ''
  const first = widgetThemeStyleId(styled[0]!)
  return styled.every((w) => widgetThemeStyleId(w) === first) ? first : 'mixed'
}

function expandHex(digits: string): string {
  return digits
    .split('')
    .map((c) => c + c)
    .join('')
}

/** Normalizes any engine-valid colour string to canonical lowercase hex (or `'transparent'`). */
export function normalizeWidgetStyleColor(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined
  const s = value.trim()
  if (s === 'transparent') return 'transparent'
  const m3 = HEX_3_RE.exec(s)
  if (m3) return `#${expandHex(m3[1]!).toLowerCase()}`
  const m4 = HEX_4_RE.exec(s)
  if (m4) {
    const exp = expandHex(m4[1]!).toLowerCase()
    return exp.endsWith('ff') ? `#${exp.slice(0, 6)}` : `#${exp}`
  }
  const m6 = HEX_6_RE.exec(s)
  if (m6) return `#${m6[1]!.toLowerCase()}`
  const m8 = HEX_8_RE.exec(s)
  if (m8) {
    const hex8 = m8[1]!.toLowerCase()
    return hex8.endsWith('ff') ? `#${hex8.slice(0, 6)}` : `#${hex8}`
  }
  return undefined
}

/** Parses any engine colour string into `{ hex: '#rrggbb', opacity: 0..100, isTransparent }`. */
export function parseWidgetStyleColor(
  value: string | undefined,
  fallbackHex = '#ffffff',
): ParsedWidgetColor {
  const normFallback = normalizeWidgetStyleColor(fallbackHex)
  const safeFallbackHex =
    normFallback && normFallback !== 'transparent' ? normFallback.slice(0, 7) : '#ffffff'
  const norm = normalizeWidgetStyleColor(value)
  if (!norm) {
    return { hex: safeFallbackHex, opacity: 100, isTransparent: false }
  }
  if (norm === 'transparent') {
    return { hex: '#000000', opacity: 0, isTransparent: true }
  }
  const hex6 = norm.slice(0, 7)
  if (norm.length === 9) {
    const alpha = parseInt(norm.slice(7, 9), 16)
    return { hex: hex6, opacity: Math.round((alpha / 255) * 100), isTransparent: false }
  }
  return { hex: hex6, opacity: 100, isTransparent: false }
}

/** Formats `#rrggbb` + `0..100` opacity into `#rrggbb` (100%) or `#rrggbbaa` (<100%). */
export function formatWidgetStyleColor(hexInput: string, opacityInput = 100): string | null {
  const trimmed = hexInput.trim()
  if (trimmed.toLowerCase() === 'transparent') return 'transparent'
  const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  const norm = normalizeWidgetStyleColor(candidate)
  if (!norm || norm === 'transparent') return null
  const hex6 = norm.slice(0, 7)
  const clampedOpacity = Math.round(
    Math.min(100, Math.max(0, Number.isFinite(opacityInput) ? opacityInput : 100)),
  )
  if (clampedOpacity >= 100) return hex6
  const alphaByte = Math.round((clampedOpacity / 100) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex6}${alphaByte}`
}

export function clampStyleInt(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)))
}

export function clampStyleNumber(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value))
  return Math.round(clamped * 100) / 100
}

/** Filters and clamps a `WidgetStyle` object to values accepted by `validate_widget_style`. */
export function sanitizeWidgetStyle(
  input: WidgetStyle | null | undefined,
): WidgetStyle | undefined {
  if (!input || typeof input !== 'object') return undefined
  const out: Record<string, unknown> = {}
  if (typeof input.variant === 'string' && VALID_VARIANT_RE.test(input.variant)) {
    out.variant = input.variant
  }
  for (const key of FONT_KEYS) {
    const f = input[key]
    if (typeof f === 'string') {
      const trimmed = f.trim()
      if (isFontFamily(trimmed)) out[key] = trimmed
    }
  }
  for (const key of COLOR_KEYS) {
    const c = input[key]
    if (typeof c === 'string') {
      const trimmed = c.trim()
      if (trimmed === 'transparent' || isColor(trimmed)) {
        out[key] = trimmed === 'transparent' ? 'transparent' : trimmed.toLowerCase()
      }
    }
  }
  if (typeof input.radius === 'number' && Number.isFinite(input.radius)) {
    out.radius = clampStyleInt(input.radius, WIDGET_STYLE_RADIUS_MIN, WIDGET_STYLE_RADIUS_MAX)
  }
  for (const key of ['font_size', 'title_size', 'value_size'] as const) {
    const v = input[key]
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[key] = clampStyleInt(v, WIDGET_STYLE_FONT_SIZE_MIN, WIDGET_STYLE_FONT_SIZE_MAX)
    }
  }
  if (typeof input.bar_height === 'number' && Number.isFinite(input.bar_height)) {
    out.bar_height = clampStyleNumber(
      input.bar_height,
      WIDGET_STYLE_BAR_HEIGHT_MIN,
      WIDGET_STYLE_BAR_HEIGHT_MAX,
    )
  }
  if (typeof input.border_width === 'number' && Number.isFinite(input.border_width)) {
    out.border_width = clampStyleNumber(
      input.border_width,
      WIDGET_STYLE_BORDER_WIDTH_MIN,
      WIDGET_STYLE_BORDER_WIDTH_MAX,
    )
  }
  if (typeof input.outline_width === 'number' && Number.isFinite(input.outline_width)) {
    out.outline_width = clampStyleNumber(
      input.outline_width,
      WIDGET_STYLE_OUTLINE_WIDTH_MIN,
      WIDGET_STYLE_OUTLINE_WIDTH_MAX,
    )
  }
  if (typeof input.anim_ms === 'number' && Number.isFinite(input.anim_ms)) {
    out.anim_ms = clampStyleInt(input.anim_ms, WIDGET_STYLE_ANIM_MS_MIN, WIDGET_STYLE_ANIM_MS_MAX)
  }
  if (typeof input.uppercase === 'boolean') {
    out.uppercase = input.uppercase
  }
  if (typeof input.shadow === 'string' && SHADOW_SET.has(input.shadow)) {
    out.shadow = input.shadow as WidgetShadow
  }
  if (typeof input.enter === 'string' && ANIM_SET.has(input.enter)) {
    out.enter = input.enter as WidgetAnim
  }
  if (typeof input.exit === 'string' && ANIM_SET.has(input.exit)) {
    out.exit = input.exit as WidgetAnim
  }
  if (typeof input.brand === 'string' && BRAND_SPOT_SET.has(input.brand)) {
    out.brand = input.brand as BrandSpot
  }
  return Object.keys(out).length > 0 ? (out as WidgetStyle) : undefined
}

export function baseThemeForWidget(w: Widget): WidgetThemeId {
  const cfg = w.config as { theme?: string }
  return normalizeWidgetThemeId(cfg.theme)
}

export function optionForVariant(variant: string | undefined): WidgetThemeStyleOption | undefined {
  return variant ? WIDGET_THEME_STYLE_OPTIONS.find((opt) => opt.variant === variant) : undefined
}

/** Finds the built-in theme style option whose `variant` matches `w.config.style?.variant`. */
export function widgetBaseThemeOption(w: Widget): WidgetThemeStyleOption | undefined {
  if (!isMainSceneStyledWidget(w)) return undefined
  return optionForVariant(w.config.style?.variant)
}

/**
 * Pure single source of truth returning the effective visual style values rendered in OBS and
 * shown by the Style panel for every Look (`config.theme`) x variant x kind (`goal`, `label`,
 * `chat`, `events`, `viewers`).
 */
export function resolveWidgetStyle(
  kind: Widget['kind'],
  look?: string | null,
  style?: WidgetStyle | null,
  opts?: { readonly chatFontSize?: number | undefined },
): ResolvedWidgetStyle {
  const k: MainSceneStyledKind = isMainSceneStyledKind(kind) ? kind : 'goal'
  const baseTheme = normalizeWidgetThemeId(look)
  const themeDefaults = BASE_THEME_DEFAULTS[baseTheme]
  const s = sanitizeWidgetStyle(style) ?? {}
  const baseOpt = optionForVariant(s.variant)
  const preset = baseOpt ? baseOpt.styles[k] : undefined
  const presetBox = baseOpt ? VARIANT_BOX_DEFAULTS[baseOpt.variant] : undefined
  const gallery = !baseOpt && s.variant ? GALLERY_VARIANT_DEFAULTS[s.variant] : undefined

  const lookKindDefaultFont =
    k === 'chat' || k === 'events' ? 'Hanken Grotesk' : 'Bricolage Grotesque'
  const baseFont = s.font ?? preset?.font ?? gallery?.font ?? lookKindDefaultFont

  const chatDefaultSize =
    k === 'chat' && typeof opts?.chatFontSize === 'number' && Number.isFinite(opts.chatFontSize)
      ? clampStyleInt(opts.chatFontSize, 10, 72)
      : DEFAULT_KIND_FONT_SIZE[k]

  const baseSizeFallback = gallery?.font_size ?? preset?.font_size ?? chatDefaultSize
  const fontSize = s.font_size ?? baseSizeFallback

  const defaultUppercase = baseOpt ? false : (gallery?.uppercase ?? themeDefaults.uppercase)
  const uppercase =
    typeof s.uppercase === 'boolean' ? s.uppercase : (preset?.uppercase ?? defaultUppercase)

  const baseText = preset?.text ?? themeDefaults.text
  const text = s.text ?? baseText

  const baseMuted = preset?.muted ?? themeDefaults.muted
  const muted = s.muted ?? baseMuted

  const baseAccent =
    preset?.accent ?? (k === 'goal' ? themeDefaults.goalFill : themeDefaults.accent)
  const accent = s.accent ?? baseAccent

  const baseBackground = preset?.background ?? themeDefaults.background
  const background = s.background ?? baseBackground

  const baseTrack = preset?.track ?? presetBox?.track ?? themeDefaults.track
  const track = s.track ?? baseTrack

  const viewersDefaultRadius = baseTheme === 'arcade' ? 6 : baseTheme === 'minimal' ? 0 : 32
  const radiusFallback =
    preset?.radius ??
    gallery?.radius ??
    (k === 'viewers' ? viewersDefaultRadius : themeDefaults.radius)
  const radius = s.radius ?? radiusFallback

  const barHeight =
    s.bar_height ?? gallery?.bar_height ?? presetBox?.bar_height ?? themeDefaults.bar_height

  const defaultBorderWidth =
    presetBox?.border_width ??
    (k === 'chat' ? themeDefaults.chat_border_width : themeDefaults.border_width)
  const borderWidth = s.border_width ?? defaultBorderWidth
  const border = s.border ?? presetBox?.border ?? themeDefaults.border

  const shadow = s.shadow ?? presetBox?.shadow ?? themeDefaults.shadow
  const shadowColor = s.shadow_color ?? presetBox?.shadow_color ?? themeDefaults.shadow_color

  const outlineWidth = s.outline_width ?? 0
  const outline = s.outline ?? presetBox?.outline ?? themeDefaults.outline

  const titleFont = s.title_font ?? baseFont
  const titleColor = s.title_color ?? text
  const titleSize =
    s.title_size ?? s.font_size ?? gallery?.title_size ?? preset?.font_size ?? chatDefaultSize

  const defaultGoalValueFont = baseOpt ? (preset?.font ?? 'Hanken Grotesk') : 'Hanken Grotesk'
  const valueFont = s.value_font ?? s.font ?? gallery?.font ?? defaultGoalValueFont
  const valueColor = s.value_color ?? muted
  const defaultGoalValueSize = gallery?.value_size ?? (k === 'goal' ? 18 : chatDefaultSize)
  const valueSize =
    s.value_size ??
    (typeof s.font_size === 'number' && s.font_size !== baseSizeFallback
      ? Math.max(WIDGET_STYLE_FONT_SIZE_MIN, Math.round(s.font_size * 0.85))
      : defaultGoalValueSize)

  const enter = s.enter ?? 'none'
  const exit = s.exit ?? 'none'
  const animMs = s.anim_ms ?? 300

  return {
    font: baseFont,
    font_size: fontSize,
    uppercase,
    text,
    muted,
    accent,
    background,
    track,
    radius,
    bar_height: barHeight,
    border_width: borderWidth,
    border,
    shadow,
    shadow_color: shadowColor,
    outline_width: outlineWidth,
    outline,
    title_font: titleFont,
    title_color: titleColor,
    title_size: titleSize,
    value_font: valueFont,
    value_color: valueColor,
    value_size: valueSize,
    enter,
    exit,
    anim_ms: animMs,
  }
}

/** Returns the effective visual style values currently rendered for a `Widget`. */
export function resolveWidgetStyleValues(w: Widget): ResolvedWidgetStyle {
  const style = isMainSceneStyledWidget(w) ? w.config.style : undefined
  const chatFontSize = w.kind === 'chat' ? w.config.font_size : undefined
  return resolveWidgetStyle(w.kind, baseThemeForWidget(w), style, { chatFontSize })
}

export function styleValuesEqual(key: WidgetStyleOverrideKey, a: unknown, b: unknown): boolean {
  if (key === 'uppercase') return Boolean(a) === Boolean(b)
  if (key === 'shadow' || key === 'enter' || key === 'exit') return a === b
  if (key === 'bar_height' || key === 'border_width' || key === 'outline_width') {
    const na = typeof a === 'number' && Number.isFinite(a) ? clampStyleNumber(a, 0, 120) : undefined
    const nb = typeof b === 'number' && Number.isFinite(b) ? clampStyleNumber(b, 0, 120) : undefined
    return na === nb
  }
  if (
    key === 'radius' ||
    key === 'font_size' ||
    key === 'title_size' ||
    key === 'value_size' ||
    key === 'anim_ms'
  ) {
    const na = typeof a === 'number' && Number.isFinite(a) ? Math.round(a) : undefined
    const nb = typeof b === 'number' && Number.isFinite(b) ? Math.round(b) : undefined
    return na === nb
  }
  if (key === 'font' || key === 'title_font' || key === 'value_font') {
    return (typeof a === 'string' ? a.trim() : '') === (typeof b === 'string' ? b.trim() : '')
  }
  return (
    normalizeWidgetStyleColor(typeof a === 'string' ? a : undefined) ===
    normalizeWidgetStyleColor(typeof b === 'string' ? b : undefined)
  )
}

export function resolvedStylesEqual(
  kind: MainSceneStyledKind,
  a: ResolvedWidgetStyle,
  b: ResolvedWidgetStyle,
): boolean {
  if (
    a.font !== b.font ||
    a.font_size !== b.font_size ||
    (kind !== 'viewers' && a.uppercase !== b.uppercase) ||
    !styleValuesEqual('text', a.text, b.text) ||
    !styleValuesEqual('muted', a.muted, b.muted) ||
    !styleValuesEqual('accent', a.accent, b.accent) ||
    !styleValuesEqual('background', a.background, b.background) ||
    a.radius !== b.radius ||
    a.border_width !== b.border_width ||
    !styleValuesEqual('border', a.border, b.border) ||
    a.shadow !== b.shadow ||
    !styleValuesEqual('shadow_color', a.shadow_color, b.shadow_color) ||
    a.outline_width !== b.outline_width ||
    !styleValuesEqual('outline', a.outline, b.outline) ||
    a.enter !== b.enter ||
    a.exit !== b.exit ||
    a.anim_ms !== b.anim_ms
  ) {
    return false
  }
  if (kind === 'goal') {
    if (
      !styleValuesEqual('track', a.track, b.track) ||
      a.bar_height !== b.bar_height ||
      a.title_font !== b.title_font ||
      !styleValuesEqual('title_color', a.title_color, b.title_color) ||
      a.title_size !== b.title_size ||
      a.value_font !== b.value_font ||
      !styleValuesEqual('value_color', a.value_color, b.value_color) ||
      a.value_size !== b.value_size
    ) {
      return false
    }
  }
  return true
}
