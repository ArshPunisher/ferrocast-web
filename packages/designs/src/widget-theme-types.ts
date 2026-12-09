// Shared widget theme constants, bounds, and types used across style resolution and sparse
// override operations.

import {
  BRAND_SPOTS,
  WIDGET_ANIMS,
  WIDGET_SHADOWS,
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

export type WidgetStyleSelection = '' | WidgetThemeStyleOption['id'] | `design:${string}` | 'custom'

export interface WidgetStyleInspection {
  readonly selection: WidgetStyleSelection
  readonly customized: boolean
  readonly hasOverrides: boolean
  readonly baseOption: WidgetThemeStyleOption | undefined
  readonly matchedDesign: WidgetDesign | undefined
}

export const VALID_VARIANT_RE = /^[a-z_]{1,24}$/
export const HEX_3_RE = /^#([0-9a-fA-F]{3})$/
export const HEX_4_RE = /^#([0-9a-fA-F]{4})$/
export const HEX_6_RE = /^#([0-9a-fA-F]{6})$/
export const HEX_8_RE = /^#([0-9a-fA-F]{8})$/
export const BRAND_SPOT_SET = new Set<string>(BRAND_SPOTS)
export const SHADOW_SET = new Set<string>(WIDGET_SHADOWS)
export const ANIM_SET = new Set<string>(WIDGET_ANIMS)

export const COLOR_KEYS = [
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

export const FONT_KEYS = ['font', 'title_font', 'value_font'] as const

export const OVERRIDE_KEYS: readonly WidgetStyleOverrideKey[] = [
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

export interface BaseThemeDefault {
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

export const BASE_THEME_DEFAULTS: Readonly<Record<WidgetThemeId, BaseThemeDefault>> = {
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

export const DEFAULT_KIND_FONT_SIZE: Readonly<Record<MainSceneStyledKind, number>> = {
  goal: 22,
  label: 24,
  chat: 22,
  events: 19,
  viewers: 26,
}

export interface VariantPresetBoxDefaults {
  readonly bar_height: number
  readonly border_width: number
  readonly border: string
  readonly shadow: WidgetShadow
  readonly shadow_color: string
  readonly outline: string
  readonly track: string
}

export const VARIANT_BOX_DEFAULTS: Readonly<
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

export const GALLERY_VARIANT_DEFAULTS: Readonly<
  Record<
    string,
    Partial<{
      font: string
      font_size: number
      title_size: number
      value_size: number
      bar_height: number
      radius: number
      uppercase: boolean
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
  hud: { font: 'JetBrains Mono', font_size: 16, radius: 0, uppercase: true },
  terminal: { font: 'JetBrains Mono' },
  paper: { radius: 6 },
}

export const ACCENT_LABEL_VARIANTS = new Set([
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

export const ACCENT_EVENTS_VARIANTS = new Set([
  'clean_glass',
  'bold_streamer',
  'cards',
  'hud',
  'timeline',
  'ticker',
  'stack',
])

export const ACCENT_VIEWERS_VARIANTS = new Set(['solid_minimal', 'bold_streamer'])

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

export const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key)
