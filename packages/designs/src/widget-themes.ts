// Widget theme style presets derived from the three built-in main-scene themes
// (`builtin.clean-glass`, `builtin.solid-minimal`, `builtin.bold-streamer`).

import {
  BRAND_SPOTS,
  DEFAULT_THEME,
  isColor,
  isFontFamily,
  type BrandSpot,
  type Widget,
  type WidgetDesign,
  type WidgetStyle,
} from '@ferrocast/api'
import { CLEAN_GLASS_WIDGET_STYLES } from './themes/clean-glass'
import { SOLID_MINIMAL_WIDGET_STYLES } from './themes/solid-minimal'
import { BOLD_STREAMER_WIDGET_STYLES } from './themes/bold-streamer'

export type MainSceneStyledKind = 'viewers' | 'goal' | 'label' | 'chat' | 'events'
export type MainSceneStyledWidget = Extract<Widget, { kind: MainSceneStyledKind }>
export type WidgetThemeId = 'molten' | 'daylight' | 'arcade' | 'minimal' | 'sticker'

export const MAIN_SCENE_STYLED_KINDS: ReadonlySet<Widget['kind']> = new Set<MainSceneStyledKind>([
  'viewers',
  'goal',
  'label',
  'chat',
  'events',
])

export const WIDGET_STYLE_PALETTE: readonly string[] = [
  '#ffffff',
  '#e6edf5',
  '#8b98a9',
  '#0f172a',
  '#141920',
  '#f26b1d',
  '#ffa424',
  '#33d4ff',
  '#0369a1',
  '#10b981',
]

export const WIDGET_STYLE_RADIUS_MIN = 0
export const WIDGET_STYLE_RADIUS_MAX = 64
export const WIDGET_STYLE_FONT_SIZE_MIN = 8
export const WIDGET_STYLE_FONT_SIZE_MAX = 120

export type WidgetStyleColorKey = 'text' | 'muted' | 'accent' | 'background' | 'track'

export interface ParsedWidgetColor {
  readonly hex: string
  readonly opacity: number
  readonly isTransparent: boolean
}

export interface ResolvedWidgetStyle {
  readonly font: string
  readonly font_size: number
  readonly uppercase: boolean
  readonly text: string
  readonly muted: string
  readonly accent: string
  readonly background: string
  readonly track: string
  readonly radius: number
}

export type WidgetStyleSelection =
  | ''
  | WidgetThemeStyleOption['id']
  | `design:${string}`
  | 'custom'

export interface WidgetStyleInspection {
  readonly selection: WidgetStyleSelection
  readonly customized: boolean
  readonly baseOption: WidgetThemeStyleOption | undefined
  readonly matchedDesign: WidgetDesign | undefined
}

const VALID_VARIANT_RE = /^[a-z_]{1,24}$/
const HEX_3_RE = /^#([0-9a-fA-F]{3})$/
const HEX_4_RE = /^#([0-9a-fA-F]{4})$/
const HEX_6_RE = /^#([0-9a-fA-F]{6})$/
const HEX_8_RE = /^#([0-9a-fA-F]{8})$/
const BRAND_SPOT_SET = new Set<string>(BRAND_SPOTS)

const STYLE_COMPARE_KEYS = [
  'font',
  'text',
  'muted',
  'accent',
  'background',
  'track',
  'radius',
  'font_size',
  'uppercase',
] as const

const BASE_THEME_DEFAULTS: Readonly<Record<WidgetThemeId, Omit<ResolvedWidgetStyle, 'font_size'>>> = {
  molten: {
    font: 'Bricolage Grotesque',
    uppercase: false,
    text: '#eef0f4',
    muted: '#b8bec9',
    accent: '#33d4ff',
    background: '#0e1014db',
    track: '#ffffff1a',
    radius: 14,
  },
  daylight: {
    font: 'Bricolage Grotesque',
    uppercase: false,
    text: '#0e1014',
    muted: '#454b56',
    accent: '#05678c',
    background: '#fffffff7',
    track: '#0e101417',
    radius: 14,
  },
  arcade: {
    font: 'Bricolage Grotesque',
    uppercase: true,
    text: '#f4f6fa',
    muted: '#c3c9d4',
    accent: '#33d4ff',
    background: '#101216',
    track: '#262b33',
    radius: 6,
  },
  minimal: {
    font: 'Bricolage Grotesque',
    uppercase: false,
    text: '#ffffff',
    muted: '#e9ecf2',
    accent: '#9ae6ff',
    background: '#00000000',
    track: '#ffffff47',
    radius: 0,
  },
  sticker: {
    font: 'Bricolage Grotesque',
    uppercase: false,
    text: '#0e1014',
    muted: '#31363f',
    accent: '#05678c',
    background: '#ffffff',
    track: '#e4e7ec',
    radius: 16,
  },
}

const DEFAULT_KIND_FONT_SIZE: Readonly<Record<MainSceneStyledKind, number>> = {
  goal: 19,
  label: 24,
  chat: 22,
  events: 19,
  viewers: 26,
}

const VARIANT_DEFAULT_TRACK: Readonly<Record<WidgetThemeStyleOption['variant'], string>> = {
  clean_glass: CLEAN_GLASS_WIDGET_STYLES.goal.track ?? '#0f172a1a',
  solid_minimal: SOLID_MINIMAL_WIDGET_STYLES.goal.track ?? '#ffffff1a',
  bold_streamer: BOLD_STREAMER_WIDGET_STYLES.goal.track ?? '#ffffff1f',
}

export interface WidgetThemeStyleOption {
  readonly id: 'builtin.clean-glass' | 'builtin.solid-minimal' | 'builtin.bold-streamer'
  readonly name: string
  readonly variant: 'clean_glass' | 'solid_minimal' | 'bold_streamer'
  readonly baseTheme: 'molten' | 'daylight'
  readonly styles: Readonly<Record<MainSceneStyledKind, WidgetStyle>>
}

export const WIDGET_THEME_STYLE_OPTIONS: readonly WidgetThemeStyleOption[] = [
  {
    id: 'builtin.clean-glass',
    name: 'Clean glass',
    variant: 'clean_glass',
    baseTheme: 'daylight',
    styles: CLEAN_GLASS_WIDGET_STYLES,
  },
  {
    id: 'builtin.solid-minimal',
    name: 'Solid minimal',
    variant: 'solid_minimal',
    baseTheme: 'molten',
    styles: SOLID_MINIMAL_WIDGET_STYLES,
  },
  {
    id: 'builtin.bold-streamer',
    name: 'Bold streamer',
    variant: 'bold_streamer',
    baseTheme: 'molten',
    styles: BOLD_STREAMER_WIDGET_STYLES,
  },
] as const

export function isMainSceneStyledKind(kind: Widget['kind']): kind is MainSceneStyledKind {
  return MAIN_SCENE_STYLED_KINDS.has(kind)
}

function isMainSceneStyledWidget(w: Widget): w is MainSceneStyledWidget {
  return isMainSceneStyledKind(w.kind)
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

/** Applies a built-in widget theme style (or clears back to the default `molten` style when empty). */
export function applyWidgetThemeStyleOption(
  w: Widget,
  optionId: WidgetThemeStyleOption['id'] | '',
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const rest = { ...w.config } as Record<string, unknown>
  // Replacing a widget's style with a user-chosen theme style makes it user-owned rather than a
  // branded built-in widget design, avoiding orphaned design_id/branded pairs (engine check_branding).
  delete rest.design_id
  delete rest.branded
  if (!optionId) {
    delete rest.style
    return { ...w, config: { ...rest, theme: DEFAULT_THEME } } as Widget
  }
  const opt = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === optionId)
  if (!opt) return w
  return {
    ...w,
    config: {
      ...rest,
      theme: opt.baseTheme,
      style: structuredClone(opt.styles[w.kind]),
    },
  } as Widget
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

function clampStyleInt(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)))
}

/** Filters and clamps a `WidgetStyle` object to values accepted by `validate_widget_style`. */
export function sanitizeWidgetStyle(input: WidgetStyle | null | undefined): WidgetStyle | undefined {
  if (!input || typeof input !== 'object') return undefined
  const out: Record<string, unknown> = {}
  if (typeof input.variant === 'string' && VALID_VARIANT_RE.test(input.variant)) {
    out.variant = input.variant
  }
  if (typeof input.font === 'string') {
    const trimmed = input.font.trim()
    if (isFontFamily(trimmed)) out.font = trimmed
  }
  for (const key of ['text', 'accent', 'background', 'track', 'muted'] as const) {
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
  if (typeof input.font_size === 'number' && Number.isFinite(input.font_size)) {
    out.font_size = clampStyleInt(
      input.font_size,
      WIDGET_STYLE_FONT_SIZE_MIN,
      WIDGET_STYLE_FONT_SIZE_MAX,
    )
  }
  if (typeof input.uppercase === 'boolean') {
    out.uppercase = input.uppercase
  }
  if (typeof input.brand === 'string' && BRAND_SPOT_SET.has(input.brand)) {
    out.brand = input.brand as BrandSpot
  }
  return Object.keys(out).length > 0 ? (out as WidgetStyle) : undefined
}

function baseThemeForWidget(w: Widget): WidgetThemeId {
  const cfg = w.config as { theme?: string }
  return cfg.theme && cfg.theme in BASE_THEME_DEFAULTS
    ? (cfg.theme as WidgetThemeId)
    : DEFAULT_THEME
}

/** Finds the built-in theme style option whose `variant` matches `w.config.style?.variant`. */
export function widgetBaseThemeOption(w: Widget): WidgetThemeStyleOption | undefined {
  if (!isMainSceneStyledWidget(w)) return undefined
  const variant = w.config.style?.variant
  return variant ? WIDGET_THEME_STYLE_OPTIONS.find((opt) => opt.variant === variant) : undefined
}

/** Returns the effective visual style values currently displayed for a widget. */
export function resolveWidgetStyleValues(w: Widget): ResolvedWidgetStyle {
  const baseTheme = baseThemeForWidget(w)
  const themeDefaults = BASE_THEME_DEFAULTS[baseTheme]
  const kind: MainSceneStyledKind = isMainSceneStyledWidget(w) ? w.kind : 'goal'
  const baseOpt = widgetBaseThemeOption(w)
  const preset = baseOpt ? baseOpt.styles[kind] : undefined
  const s = (isMainSceneStyledWidget(w) ? w.config.style : undefined) ?? {}
  const presetTrack = baseOpt ? VARIANT_DEFAULT_TRACK[baseOpt.variant] : undefined

  const radiusFallback =
    preset?.radius ??
    (kind === 'viewers' && baseTheme !== 'arcade' && baseTheme !== 'minimal'
      ? 32
      : themeDefaults.radius)

  return {
    font:
      typeof s.font === 'string' && s.font.trim()
        ? s.font.trim()
        : (preset?.font ?? themeDefaults.font),
    font_size:
      typeof s.font_size === 'number' && Number.isFinite(s.font_size)
        ? clampStyleInt(s.font_size, WIDGET_STYLE_FONT_SIZE_MIN, WIDGET_STYLE_FONT_SIZE_MAX)
        : (preset?.font_size ?? DEFAULT_KIND_FONT_SIZE[kind]),
    uppercase:
      typeof s.uppercase === 'boolean'
        ? s.uppercase
        : (preset?.uppercase ?? themeDefaults.uppercase),
    text: s.text ?? preset?.text ?? themeDefaults.text,
    muted: s.muted ?? preset?.muted ?? themeDefaults.muted,
    accent: s.accent ?? preset?.accent ?? themeDefaults.accent,
    background: s.background ?? preset?.background ?? themeDefaults.background,
    track: s.track ?? preset?.track ?? presetTrack ?? themeDefaults.track,
    radius:
      typeof s.radius === 'number' && Number.isFinite(s.radius)
        ? clampStyleInt(s.radius, WIDGET_STYLE_RADIUS_MIN, WIDGET_STYLE_RADIUS_MAX)
        : radiusFallback,
  }
}

function styleValuesEqual(key: (typeof STYLE_COMPARE_KEYS)[number], a: unknown, b: unknown): boolean {
  if (key === 'uppercase') return Boolean(a) === Boolean(b)
  if (key === 'radius' || key === 'font_size') {
    const na = typeof a === 'number' && Number.isFinite(a) ? Math.round(a) : undefined
    const nb = typeof b === 'number' && Number.isFinite(b) ? Math.round(b) : undefined
    return na === nb
  }
  if (key === 'font') {
    return (typeof a === 'string' ? a.trim() : '') === (typeof b === 'string' ? b.trim() : '')
  }
  return (
    normalizeWidgetStyleColor(typeof a === 'string' ? a : undefined) ===
    normalizeWidgetStyleColor(typeof b === 'string' ? b : undefined)
  )
}

function exactStylesMatch(a: WidgetStyle | undefined, b: WidgetStyle | undefined): boolean {
  if (!a || !b) return !a && !b
  if ((a.variant ?? '') !== (b.variant ?? '')) return false
  return STYLE_COMPARE_KEYS.every((k) => styleValuesEqual(k, a[k], b[k]))
}

function differsFromBuiltinPreset(
  style: WidgetStyle,
  preset: WidgetStyle,
  baseTheme: WidgetThemeId,
): boolean {
  for (const key of STYLE_COMPARE_KEYS) {
    const val = style[key]
    if (val === undefined) continue
    if (key === 'uppercase') {
      const presetUpper = preset.uppercase ?? BASE_THEME_DEFAULTS[baseTheme].uppercase
      if (Boolean(val) !== presetUpper) return true
      continue
    }
    if (!styleValuesEqual(key, val, preset[key])) return true
  }
  return false
}

/** Inspects a widget's `config.style` against built-in presets and user-saved widget themes. */
export function inspectWidgetStyle(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): WidgetStyleInspection {
  if (!isMainSceneStyledWidget(w)) {
    return { selection: '', customized: false, baseOption: undefined, matchedDesign: undefined }
  }
  const style = w.config.style
  const hasAnyField =
    style !== undefined &&
    (style.variant !== undefined || STYLE_COMPARE_KEYS.some((k) => style[k] !== undefined))

  if (!style || !hasAnyField) {
    return { selection: '', customized: false, baseOption: undefined, matchedDesign: undefined }
  }

  const baseOption = widgetBaseThemeOption(w)
  const matchedUser = userThemes.find(
    (d) =>
      d.kind === 'widget' &&
      !d.built_in &&
      exactStylesMatch(sanitizeWidgetStyle(style), sanitizeWidgetStyle(d.content.style)),
  )
  if (matchedUser) {
    return {
      selection: `design:${matchedUser.id}`,
      customized: false,
      baseOption,
      matchedDesign: matchedUser,
    }
  }

  if (baseOption) {
    const preset = baseOption.styles[w.kind]
    const customized = differsFromBuiltinPreset(style, preset, baseOption.baseTheme)
    return {
      selection: customized ? 'custom' : baseOption.id,
      customized,
      baseOption,
      matchedDesign: undefined,
    }
  }

  return { selection: 'custom', customized: true, baseOption: undefined, matchedDesign: undefined }
}

/** Returns whether any `config.style` field has been customized away from its theme preset. */
export function isWidgetStyleCustom(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): boolean {
  return inspectWidgetStyle(w, userThemes).customized
}

/** Returns the Style tab selector value (`''`, `builtin.*`, `design:*`, or `'custom'`). */
export function widgetStyleSelectionId(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): WidgetStyleSelection {
  return inspectWidgetStyle(w, userThemes).selection
}

/** Applies a partial style patch to a widget, preserving `variant` and engine validity. */
export function applyWidgetStylePatch(
  w: Widget,
  patch: Partial<Record<keyof WidgetStyle, WidgetStyle[keyof WidgetStyle] | undefined>>,
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.design_id
  delete restConfig.branded

  const baseOpt = widgetBaseThemeOption(w)
  const baseTheme = baseThemeForWidget(w)
  const preset = baseOpt ? baseOpt.styles[w.kind] : undefined

  const nextStyle: Record<string, unknown> = { ...(w.config.style ?? {}) }
  for (const [key, raw] of Object.entries(patch)) {
    if (raw === undefined) {
      delete nextStyle[key]
    } else if (key === 'uppercase') {
      const presetUpper = preset?.uppercase ?? BASE_THEME_DEFAULTS[baseTheme].uppercase
      if (!raw && !presetUpper) delete nextStyle.uppercase
      else nextStyle.uppercase = Boolean(raw)
    } else {
      nextStyle[key] = raw
    }
  }

  const sanitized = sanitizeWidgetStyle(nextStyle as WidgetStyle)
  if (!sanitized) {
    delete restConfig.style
    return { ...w, config: restConfig } as unknown as Widget
  }
  return { ...w, config: { ...restConfig, style: sanitized } } as unknown as Widget
}

/** Applies a user-saved `WidgetDesign` style onto a styleable widget. */
export function applyUserWidgetDesign(w: Widget, design: WidgetDesign): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.design_id
  delete restConfig.branded
  const sanitized = sanitizeWidgetStyle(design.content.style)
  if (!sanitized) {
    delete restConfig.style
    return { ...w, config: { ...restConfig, theme: DEFAULT_THEME } } as unknown as Widget
  }
  delete sanitized.brand
  const matchingOpt = sanitized.variant
    ? WIDGET_THEME_STYLE_OPTIONS.find((opt) => opt.variant === sanitized.variant)
    : undefined
  return {
    ...w,
    config: {
      ...restConfig,
      theme: matchingOpt?.baseTheme ?? baseThemeForWidget(w),
      style: sanitized,
    },
  } as unknown as Widget
}

/** Builds a valid `WidgetDesign` payload for saving the current style via `createDesign`. */
export function buildWidgetThemeDesign(name: string, w: Widget): WidgetDesign {
  const cleanName = name.trim().slice(0, 60) || 'Custom style'
  const kind: Exclude<Widget['kind'], 'layer'> = w.kind === 'layer' ? 'goal' : w.kind
  const rawConfig = { ...w.config } as Record<string, unknown>
  delete rawConfig.style
  delete rawConfig.design_id
  delete rawConfig.branded

  const resolved = resolveWidgetStyleValues(w)
  const existingVariant =
    isMainSceneStyledWidget(w) && w.config.style?.variant && VALID_VARIANT_RE.test(w.config.style.variant)
      ? w.config.style.variant
      : undefined
  const style = sanitizeWidgetStyle({
    ...(existingVariant ? { variant: existingVariant } : {}),
    font: resolved.font,
    font_size: resolved.font_size,
    uppercase: resolved.uppercase,
    text: resolved.text,
    muted: resolved.muted,
    accent: resolved.accent,
    background: resolved.background,
    track: resolved.track,
    radius: resolved.radius,
  }) ?? {}

  return {
    schema: 1,
    id: 'new',
    kind: 'widget',
    name: cleanName,
    description: '',
    tags: { style: 'minimal', motion: 'still' },
    pro: false,
    built_in: false,
    branded: false,
    origin: { type: 'scratch', from: null },
    content: {
      widget: kind,
      w: clampStyleInt(w.w, 40, 1920),
      h: clampStyleInt(w.h, 20, 1080),
      config: rawConfig,
      style,
    },
    created_at: 0,
    updated_at: 0,
  }
}

/** Resets a widget back to the preset for its current `variant` (or Default if none). */
export function resetWidgetStyleToTheme(w: Widget): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const baseOpt = widgetBaseThemeOption(w)
  return applyWidgetThemeStyleOption(w, baseOpt ? baseOpt.id : '')
}

/** Copies the source widget's style and theme across all unlocked styleable widgets. */
export function applyWidgetStyleToAll(
  widgets: readonly Widget[],
  source: Widget,
): Widget[] {
  if (!isMainSceneStyledWidget(source)) return [...widgets]
  const sourceTheme = baseThemeForWidget(source)
  const sanitizedSource = sanitizeWidgetStyle(source.config.style)
  const sharedStyle = sanitizedSource ? { ...sanitizedSource } : undefined
  if (sharedStyle) delete sharedStyle.brand

  return widgets.map((item) => {
    if (item.locked || !isMainSceneStyledWidget(item)) return item
    const restConfig = { ...item.config } as Record<string, unknown>
    delete restConfig.design_id
    delete restConfig.branded
    if (!sharedStyle) {
      delete restConfig.style
      return { ...item, config: { ...restConfig, theme: sourceTheme } } as unknown as Widget
    }
    return {
      ...item,
      config: {
        ...restConfig,
        theme: sourceTheme,
        style: structuredClone(sharedStyle),
      },
    } as unknown as Widget
  })
}
