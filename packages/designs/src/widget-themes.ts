// Widget theme style presets, unified resolver, and sparse override helpers shared by
// the dashboard Style panel and the overlays runtime (`apps/overlays`).

import {
  BRAND_SPOTS,
  DEFAULT_THEME,
  WIDGET_ANIMS,
  WIDGET_SHADOWS,
  isColor,
  isFontFamily,
  type BrandSpot,
  type Widget,
  type WidgetAnim,
  type WidgetDesign,
  type WidgetShadow,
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
export const WIDGET_STYLE_BAR_HEIGHT_MIN = 2
export const WIDGET_STYLE_BAR_HEIGHT_MAX = 40
export const WIDGET_STYLE_BORDER_WIDTH_MIN = 0
export const WIDGET_STYLE_BORDER_WIDTH_MAX = 8
export const WIDGET_STYLE_OUTLINE_WIDTH_MIN = 0
export const WIDGET_STYLE_OUTLINE_WIDTH_MAX = 4
export const WIDGET_STYLE_ANIM_MS_MIN = 100
export const WIDGET_STYLE_ANIM_MS_MAX = 2000

export { WIDGET_ANIMS, WIDGET_SHADOWS }

export type WidgetStyleColorKey =
  | 'text'
  | 'muted'
  | 'accent'
  | 'background'
  | 'track'
  | 'border'
  | 'shadow_color'
  | 'outline'
  | 'title_color'
  | 'value_color'

export type WidgetStyleOverrideKey = Exclude<keyof WidgetStyle, 'variant' | 'brand'>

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
  readonly bar_height: number
  readonly border_width: number
  readonly border: string
  readonly shadow: WidgetShadow
  readonly shadow_color: string
  readonly outline_width: number
  readonly outline: string
  readonly title_font: string
  readonly title_color: string
  readonly title_size: number
  readonly value_font: string
  readonly value_color: string
  readonly value_size: number
  readonly enter: WidgetAnim
  readonly exit: WidgetAnim
  readonly anim_ms: number
}

export type WidgetStyleSelection =
  | ''
  | WidgetThemeStyleOption['id']
  | `design:${string}`
  | 'custom'

export interface WidgetStyleInspection {
  readonly selection: WidgetStyleSelection
  readonly customized: boolean
  readonly hasOverrides: boolean
  readonly baseOption: WidgetThemeStyleOption | undefined
  readonly matchedDesign: WidgetDesign | undefined
}

const VALID_VARIANT_RE = /^[a-z_]{1,24}$/
const HEX_3_RE = /^#([0-9a-fA-F]{3})$/
const HEX_4_RE = /^#([0-9a-fA-F]{4})$/
const HEX_6_RE = /^#([0-9a-fA-F]{6})$/
const HEX_8_RE = /^#([0-9a-fA-F]{8})$/
const BRAND_SPOT_SET = new Set<string>(BRAND_SPOTS)
const SHADOW_SET = new Set<string>(WIDGET_SHADOWS)
const ANIM_SET = new Set<string>(WIDGET_ANIMS)

const COLOR_KEYS = [
  'text',
  'accent',
  'background',
  'track',
  'muted',
  'border',
  'shadow_color',
  'outline',
  'title_color',
  'value_color',
] as const satisfies readonly WidgetStyleColorKey[]

const FONT_KEYS = ['font', 'title_font', 'value_font'] as const

const OVERRIDE_KEYS: readonly WidgetStyleOverrideKey[] = [
  'font',
  'font_size',
  'uppercase',
  'text',
  'muted',
  'accent',
  'background',
  'track',
  'radius',
  'bar_height',
  'border_width',
  'border',
  'shadow',
  'shadow_color',
  'outline_width',
  'outline',
  'title_font',
  'title_color',
  'title_size',
  'value_font',
  'value_color',
  'value_size',
  'enter',
  'exit',
  'anim_ms',
]

interface BaseThemeDefault {
  readonly uppercase: boolean
  readonly text: string
  readonly muted: string
  readonly accent: string
  readonly goalFill: string
  readonly background: string
  readonly track: string
  readonly radius: number
  readonly bar_height: number
  readonly border_width: number
  readonly chat_border_width: number
  readonly border: string
  readonly shadow: WidgetShadow
  readonly shadow_color: string
  readonly outline: string
}

const BASE_THEME_DEFAULTS: Readonly<Record<WidgetThemeId, BaseThemeDefault>> = {
  molten: {
    uppercase: false,
    text: '#eef0f4',
    muted: '#b8bec9',
    accent: '#33d4ff',
    goalFill: '#ffa424',
    background: '#0e1014db',
    track: '#ffffff1a',
    radius: 14,
    bar_height: 12,
    border_width: 1,
    chat_border_width: 1,
    border: '#ffffff12',
    shadow: 'soft',
    shadow_color: '#000000bf',
    outline: '#ffffff',
  },
  daylight: {
    uppercase: false,
    text: '#0e1014',
    muted: '#454b56',
    accent: '#05678c',
    goalFill: '#b86600',
    background: '#fffffff7',
    track: '#0e101417',
    radius: 14,
    bar_height: 12,
    border_width: 1,
    chat_border_width: 1,
    border: '#0e101414',
    shadow: 'soft',
    shadow_color: '#080c1873',
    outline: '#0e1014',
  },
  arcade: {
    uppercase: true,
    text: '#f4f6fa',
    muted: '#c3c9d4',
    accent: '#33d4ff',
    goalFill: '#ffa424',
    background: '#101216',
    track: '#262b33',
    radius: 6,
    bar_height: 14,
    border_width: 3,
    chat_border_width: 2,
    border: '#eef0f4',
    shadow: 'strong',
    shadow_color: '#33d4ff',
    outline: '#ffffff',
  },
  minimal: {
    uppercase: false,
    text: '#ffffff',
    muted: '#e9ecf2',
    accent: '#9ae6ff',
    goalFill: '#ffffff',
    background: 'transparent',
    track: '#ffffff47',
    radius: 0,
    bar_height: 12,
    border_width: 0,
    chat_border_width: 0,
    border: '#ffffff4d',
    shadow: 'none',
    shadow_color: '#00000080',
    outline: '#ffffff',
  },
  sticker: {
    uppercase: false,
    text: '#0e1014',
    muted: '#31363f',
    accent: '#05678c',
    goalFill: '#b86600',
    background: '#ffffff',
    track: '#e4e7ec',
    radius: 16,
    bar_height: 16,
    border_width: 3,
    chat_border_width: 2,
    border: '#0e1014',
    shadow: 'strong',
    shadow_color: '#0e1014',
    outline: '#0e1014',
  },
}

const DEFAULT_KIND_FONT_SIZE: Readonly<Record<MainSceneStyledKind, number>> = {
  goal: 22,
  label: 24,
  chat: 22,
  events: 19,
  viewers: 26,
}

interface VariantPresetBoxDefaults {
  readonly bar_height: number
  readonly border_width: number
  readonly border: string
  readonly shadow: WidgetShadow
  readonly shadow_color: string
  readonly outline: string
  readonly track: string
}

const VARIANT_BOX_DEFAULTS: Readonly<
  Record<WidgetThemeStyleOption['variant'], VariantPresetBoxDefaults>
> = {
  clean_glass: {
    bar_height: 10,
    border_width: 1,
    border: '#ffffffb8',
    shadow: 'soft',
    shadow_color: '#0f172a57',
    outline: '#0f172a',
    track: CLEAN_GLASS_WIDGET_STYLES.goal.track ?? '#0f172a1a',
  },
  solid_minimal: {
    bar_height: 8,
    border_width: 0,
    border: '#ffffff2e',
    shadow: 'soft',
    shadow_color: '#000000a6',
    outline: '#ffffff',
    track: SOLID_MINIMAL_WIDGET_STYLES.goal.track ?? '#ffffff1a',
  },
  bold_streamer: {
    bar_height: 8,
    border_width: 1,
    border: '#ffffff14',
    shadow: 'soft',
    shadow_color: '#000000b8',
    outline: '#ffffff',
    track: BOLD_STREAMER_WIDGET_STYLES.goal.track ?? '#ffffff1f',
  },
}

const GALLERY_VARIANT_DEFAULTS: Readonly<
  Record<
    string,
    Partial<{
      font: string
      font_size: number
      title_size: number
      value_size: number
      bar_height: number
      radius: number
    }>
  >
> = {
  chevron: { bar_height: 16, radius: 0 },
  liquid: { bar_height: 24 },
  tube: { bar_height: 14 },
  ticks: { bar_height: 4, value_size: 26 },
  candy: { bar_height: 22 },
  sketch: { bar_height: 18 },
  gold: { font_size: 15, title_size: 15, bar_height: 6 },
  hp: { font_size: 14, title_size: 14, value_size: 14, bar_height: 20, radius: 0 },
  ring: { radius: 64 },
  segments: { bar_height: 18 },
  bracket: { font_size: 20, radius: 0 },
  ribbon: { radius: 0 },
  hud: { font: 'JetBrains Mono', font_size: 16, radius: 0 },
  terminal: { font: 'JetBrains Mono' },
  paper: { radius: 6 },
}

const ACCENT_LABEL_VARIANTS = new Set([
  'bold_streamer',
  'tag',
  'ticker',
  'chip',
  'bracket',
  'ribbon',
  'ticket',
  'underline',
  'neon',
])

const ACCENT_EVENTS_VARIANTS = new Set([
  'bold_streamer',
  'cards',
  'hud',
  'timeline',
  'ticker',
  'stack',
])

const ACCENT_VIEWERS_VARIANTS = new Set(['solid_minimal', 'bold_streamer'])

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

const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)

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

/** Applies a built-in widget theme style sparsely (only `variant`, no derived preset values). */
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
      style: { variant: opt.variant },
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

function clampStyleNumber(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value))
  return Math.round(clamped * 100) / 100
}

/** Filters and clamps a `WidgetStyle` object to values accepted by `validate_widget_style`. */
export function sanitizeWidgetStyle(input: WidgetStyle | null | undefined): WidgetStyle | undefined {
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
    out.anim_ms = clampStyleInt(
      input.anim_ms,
      WIDGET_STYLE_ANIM_MS_MIN,
      WIDGET_STYLE_ANIM_MS_MAX,
    )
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

function baseThemeForWidget(w: Widget): WidgetThemeId {
  const cfg = w.config as { theme?: string }
  return normalizeWidgetThemeId(cfg.theme)
}

function optionForVariant(variant: string | undefined): WidgetThemeStyleOption | undefined {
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
  const baseFont =
    s.font ?? preset?.font ?? gallery?.font ?? lookKindDefaultFont

  const chatDefaultSize =
    k === 'chat' && typeof opts?.chatFontSize === 'number' && Number.isFinite(opts.chatFontSize)
      ? clampStyleInt(opts.chatFontSize, 10, 72)
      : DEFAULT_KIND_FONT_SIZE[k]

  const baseSizeFallback =
    gallery?.font_size ?? preset?.font_size ?? chatDefaultSize
  const fontSize = s.font_size ?? baseSizeFallback

  const defaultUppercase = baseOpt ? false : themeDefaults.uppercase
  const uppercase =
    typeof s.uppercase === 'boolean' ? s.uppercase : (preset?.uppercase ?? defaultUppercase)

  const baseText = preset?.text ?? themeDefaults.text
  const text = s.text ?? baseText

  const baseMuted = preset?.muted ?? themeDefaults.muted
  const muted = s.muted ?? baseMuted

  const baseAccent = preset?.accent ?? (k === 'goal' ? themeDefaults.goalFill : themeDefaults.accent)
  const accent = s.accent ?? baseAccent

  const baseBackground = preset?.background ?? themeDefaults.background
  const background = s.background ?? baseBackground

  const baseTrack = preset?.track ?? presetBox?.track ?? themeDefaults.track
  const track = s.track ?? baseTrack

  const viewersDefaultRadius =
    baseTheme === 'arcade' ? 6 : baseTheme === 'minimal' ? 0 : 32
  const radiusFallback =
    preset?.radius ?? gallery?.radius ?? (k === 'viewers' ? viewersDefaultRadius : themeDefaults.radius)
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

  const defaultGoalValueFont =
    baseOpt ? (preset?.font ?? 'Hanken Grotesk') : 'Hanken Grotesk'
  const valueFont = s.value_font ?? s.font ?? gallery?.font ?? defaultGoalValueFont
  const valueColor = s.value_color ?? muted
  const defaultGoalValueSize = gallery?.value_size ?? (k === 'goal' ? 18 : chatDefaultSize)
  const valueSize =
    s.value_size ??
    (typeof s.font_size === 'number'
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

function styleValuesEqual(key: WidgetStyleOverrideKey, a: unknown, b: unknown): boolean {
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

const LEGACY_PRESET_MUTED: Readonly<
  Partial<Record<WidgetThemeStyleOption['variant'], Readonly<Partial<Record<MainSceneStyledKind, string>>>>>
> = {
  bold_streamer: {
    viewers: '#cbd5e1',
    goal: '#cbd5e1',
    label: '#cbd5e1',
    chat: '#cbd5e1',
    events: '#cbd5e1',
  },
  clean_glass: {
    events: '#334155',
  },
  solid_minimal: {
    events: '#cbd5e1',
  },
}

function isLegacyUntouchedPreset(
  kind: MainSceneStyledKind,
  baseOpt: WidgetThemeStyleOption | undefined,
  sanitized: WidgetStyle,
): boolean {
  if (!baseOpt) return false
  const legacyMuted = LEGACY_PRESET_MUTED[baseOpt.variant]?.[kind]
  if (!legacyMuted) return false
  const preset = baseOpt.styles[kind]
  const presetKeys = OVERRIDE_KEYS.filter((k) => preset[k] !== undefined)
  if (presetKeys.length === 0) return false
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (preset[key] === undefined) {
      if (val !== undefined) return false
      continue
    }
    if (val === undefined) return false
    if (key === 'muted') {
      if (!styleValuesEqual('muted', val, legacyMuted) && !styleValuesEqual('muted', val, preset.muted)) {
        return false
      }
    } else if (!styleValuesEqual(key, val, preset[key])) {
      return false
    }
  }
  return styleValuesEqual('muted', sanitized.muted, legacyMuted)
}

function resolvedStylesEqual(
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

function pruneRedundantOverrides(
  kind: MainSceneStyledKind,
  look: WidgetThemeId,
  rawStyle: WidgetStyle | null | undefined,
  opts?: { readonly chatFontSize?: number | undefined },
): WidgetStyle {
  const sanitized = sanitizeWidgetStyle(rawStyle)
  if (!sanitized) return {}
  delete sanitized.brand
  const baseOpt = optionForVariant(sanitized.variant)
  if (isLegacyUntouchedPreset(kind, baseOpt, sanitized)) {
    return sanitized.variant ? { variant: sanitized.variant } : {}
  }

  const working: Record<string, unknown> = {}
  if (sanitized.variant) working.variant = sanitized.variant
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (val === undefined) continue
    if (!widgetStyleSupportsKey(kind, key, sanitized.variant)) continue
    working[key] = val
  }

  for (const key of [...OVERRIDE_KEYS].reverse()) {
    if (working[key] === undefined) continue
    const candidate = { ...working }
    delete candidate[key]
    const withKey = resolveWidgetStyle(kind, look, working as WidgetStyle, opts)
    const withoutKey = resolveWidgetStyle(kind, look, candidate as WidgetStyle, opts)
    if (resolvedStylesEqual(kind, withKey, withoutKey)) {
      delete working[key]
    }
  }
  return working as WidgetStyle
}

function extractSparseOverrides(
  kind: MainSceneStyledKind,
  look: WidgetThemeId,
  rawStyle: WidgetStyle | null | undefined,
  opts?: { readonly chatFontSize?: number | undefined },
): WidgetStyle {
  const pruned = pruneRedundantOverrides(kind, look, rawStyle, opts)
  const out: Record<string, unknown> = {}
  for (const key of OVERRIDE_KEYS) {
    if (pruned[key] !== undefined) out[key] = pruned[key]
  }
  return out as WidgetStyle
}

function sparseStylesMatch(
  kind: MainSceneStyledKind,
  lookA: WidgetThemeId,
  styleA: WidgetStyle | undefined,
  lookB: WidgetThemeId,
  styleB: WidgetStyle | undefined,
  chatFontSize?: number,
): boolean {
  if (lookA !== lookB) return false
  const sa = sanitizeWidgetStyle(styleA)
  const sb = sanitizeWidgetStyle(styleB)
  if ((sa?.variant ?? '') !== (sb?.variant ?? '')) return false
  const oa = extractSparseOverrides(kind, lookA, sa, { chatFontSize })
  const ob = extractSparseOverrides(kind, lookB, sb, { chatFontSize })
  return OVERRIDE_KEYS.every((k) => {
    const va = oa[k]
    const vb = ob[k]
    if (va === undefined && vb === undefined) return true
    if (va === undefined || vb === undefined) return false
    return styleValuesEqual(k, va, vb)
  })
}

function designLook(design: WidgetDesign, matchingOpt: WidgetThemeStyleOption | undefined): WidgetThemeId {
  const cfg = design.content.config as { theme?: unknown } | undefined
  if (typeof cfg?.theme === 'string' && hasOwn(BASE_THEME_DEFAULTS, cfg.theme)) {
    return cfg.theme as WidgetThemeId
  }
  return matchingOpt?.baseTheme ?? DEFAULT_THEME
}

/** Inspects a widget's Look + `config.style` against built-in presets and user-saved widget themes. */
export function inspectWidgetStyle(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): WidgetStyleInspection {
  if (!isMainSceneStyledWidget(w)) {
    return {
      selection: '',
      customized: false,
      hasOverrides: false,
      baseOption: undefined,
      matchedDesign: undefined,
    }
  }
  const look = baseThemeForWidget(w)
  const chatFontSize = w.kind === 'chat' ? w.config.font_size : undefined
  const style = sanitizeWidgetStyle(w.config.style)
  const baseOption = optionForVariant(style?.variant)
  const overrides = extractSparseOverrides(w.kind, look, style, { chatFontSize })
  const hasOverrides = Object.keys(overrides).length > 0

  const matchedUser = userThemes.find((d) => {
    if (d.kind !== 'widget' || d.built_in) return false
    const dOpt = optionForVariant(d.content.style?.variant)
    const dLook = designLook(d, dOpt)
    return sparseStylesMatch(w.kind, look, style, dLook, d.content.style, chatFontSize)
  })
  if (matchedUser) {
    return {
      selection: `design:${matchedUser.id}`,
      customized: false,
      hasOverrides,
      baseOption,
      matchedDesign: matchedUser,
    }
  }

  if (baseOption) {
    return {
      selection: hasOverrides ? 'custom' : baseOption.id,
      customized: hasOverrides,
      hasOverrides,
      baseOption,
      matchedDesign: undefined,
    }
  }

  const hasGalleryVariant = Boolean(style?.variant)
  if (!hasOverrides && !hasGalleryVariant) {
    return {
      selection: '',
      customized: false,
      hasOverrides: false,
      baseOption: undefined,
      matchedDesign: undefined,
    }
  }

  return {
    selection: 'custom',
    customized: true,
    hasOverrides: hasOverrides || hasGalleryVariant,
    baseOption: undefined,
    matchedDesign: undefined,
  }
}

/** Returns whether any `config.style` override key is active relative to its Look/variant preset. */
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

/**
 * Applies a sparse partial style patch to a widget, preserving `variant`, stripping derived
 * preset copies and stale `brand` metadata, and validating every value within engine bounds.
 */
export function applyWidgetStylePatch(
  w: Widget,
  patch: Partial<Record<keyof WidgetStyle, WidgetStyle[keyof WidgetStyle] | undefined>>,
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.design_id
  delete restConfig.branded

  const look = baseThemeForWidget(w)
  const chatFontSize = w.kind === 'chat' ? w.config.font_size : undefined
  const curStyle = sanitizeWidgetStyle(w.config.style)
  const priorOverrides = extractSparseOverrides(w.kind, look, curStyle, { chatFontSize })

  const nextStyle: Record<string, unknown> = { ...priorOverrides }
  if (curStyle?.variant) nextStyle.variant = curStyle.variant

  for (const [key, raw] of Object.entries(patch)) {
    if (key === 'brand') continue
    if (raw === undefined) {
      delete nextStyle[key]
      continue
    }
    nextStyle[key] = raw
  }

  const sanitized = sanitizeWidgetStyle(nextStyle as WidgetStyle)
  if (!sanitized) {
    delete restConfig.style
    return { ...w, config: restConfig } as unknown as Widget
  }

  const pruned = pruneRedundantOverrides(w.kind, look, sanitized, { chatFontSize })
  if (Object.keys(pruned).length === 0) {
    delete restConfig.style
    return { ...w, config: restConfig } as unknown as Widget
  }
  return { ...w, config: { ...restConfig, style: pruned } } as unknown as Widget
}

/** Applies a user-saved `WidgetDesign` style, restoring Look + variant + sparse overrides. */
export function applyUserWidgetDesign(w: Widget, design: WidgetDesign): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.design_id
  delete restConfig.branded
  const sanitized = sanitizeWidgetStyle(design.content.style)
  const matchingOpt = sanitized?.variant ? optionForVariant(sanitized.variant) : undefined
  const restoredTheme = designLook(design, matchingOpt)

  if (!sanitized) {
    delete restConfig.style
    return { ...w, config: { ...restConfig, theme: restoredTheme } } as unknown as Widget
  }
  delete sanitized.brand

  const filteredStyle: Record<string, unknown> = {}
  if (sanitized.variant) filteredStyle.variant = sanitized.variant
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (val === undefined) continue
    if (!widgetStyleSupportsKey(w.kind, key, sanitized.variant)) continue
    filteredStyle[key] = val
  }

  if (Object.keys(filteredStyle).length === 0) {
    delete restConfig.style
    return { ...w, config: { ...restConfig, theme: restoredTheme } } as unknown as Widget
  }

  return {
    ...w,
    config: {
      ...restConfig,
      theme: restoredTheme,
      style: filteredStyle as WidgetStyle,
    },
  } as unknown as Widget
}

/** Builds a valid `WidgetDesign` storing Look + variant + sparse overrides (never derived values). */
export function buildWidgetThemeDesign(name: string, w: Widget): WidgetDesign {
  const cleanName = Array.from(name.trim()).slice(0, 60).join('') || 'Custom style'
  const kind: Exclude<Widget['kind'], 'layer'> = w.kind === 'layer' ? 'goal' : w.kind
  const look = baseThemeForWidget(w)
  const rawConfig = { ...w.config, theme: look } as Record<string, unknown>
  delete rawConfig.style
  delete rawConfig.design_id
  delete rawConfig.branded

  const curStyle = isMainSceneStyledWidget(w) ? sanitizeWidgetStyle(w.config.style) : undefined
  const existingVariant =
    curStyle?.variant && VALID_VARIANT_RE.test(curStyle.variant) ? curStyle.variant : undefined
  const overrides = isMainSceneStyledWidget(w)
    ? extractSparseOverrides(w.kind, look, curStyle, {
        chatFontSize: w.kind === 'chat' ? w.config.font_size : undefined,
      })
    : {}
  const style =
    sanitizeWidgetStyle({
      ...(existingVariant ? { variant: existingVariant } : {}),
      ...overrides,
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

/** Deletes override keys only while preserving `config.theme` (Look) and `variant`. */
export function resetWidgetStyleToTheme(w: Widget): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const rest = { ...w.config } as Record<string, unknown>
  delete rest.design_id
  delete rest.branded
  const variant =
    typeof w.config.style?.variant === 'string' && VALID_VARIANT_RE.test(w.config.style.variant)
      ? w.config.style.variant
      : undefined
  if (variant) {
    return {
      ...w,
      config: { ...rest, theme: baseThemeForWidget(w), style: { variant } },
    } as unknown as Widget
  }
  delete rest.style
  return {
    ...w,
    config: { ...rest, theme: baseThemeForWidget(w) },
  } as unknown as Widget
}

/**
 * Copies the source widget's Look, `variant`, and applicable sparse override keys onto all
 * unlocked styleable widgets without writing derived values or marking untouched widgets Custom.
 */
export function applyWidgetStyleToAll(
  widgets: readonly Widget[],
  source: Widget,
): Widget[] {
  if (!isMainSceneStyledWidget(source)) return [...widgets]
  const sourceTheme = baseThemeForWidget(source)
  const sanitizedSource = sanitizeWidgetStyle(source.config.style)
  const variant = sanitizedSource?.variant
  const sourceOverrides = extractSparseOverrides(source.kind, sourceTheme, sanitizedSource, {
    chatFontSize: source.kind === 'chat' ? source.config.font_size : undefined,
  })

  return widgets.map((item) => {
    if (item.locked || !isMainSceneStyledWidget(item)) return item
    const restConfig = { ...item.config } as Record<string, unknown>
    delete restConfig.design_id
    delete restConfig.branded

    const nextStyle: Record<string, unknown> = {}
    if (variant) nextStyle.variant = variant
    for (const [key, val] of Object.entries(sourceOverrides)) {
      if (val === undefined) continue
      if (!widgetStyleSupportsKey(item.kind, key as WidgetStyleOverrideKey, variant)) continue
      nextStyle[key] = val
    }

    if (Object.keys(nextStyle).length === 0) {
      delete restConfig.style
      return { ...item, config: { ...restConfig, theme: sourceTheme } } as unknown as Widget
    }
    return {
      ...item,
      config: {
        ...restConfig,
        theme: sourceTheme,
        style: nextStyle as WidgetStyle,
      },
    } as unknown as Widget
  })
}
