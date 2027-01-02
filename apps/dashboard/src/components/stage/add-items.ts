// Pure catalog, search, kind mapping, centred placement and theme-styling helpers
// for the Stage Add panel (Part 5 / screen S2).
//
// Helpers copied minimally from LayoutEditor.tsx and widget-settings.tsx so Parts 4 and 5
// stay conflict-free in parallel: GRID, snap, clampWidget, nextWidgetId, newWidget/newLayer
// defaults, and the 40-layer limit constants/messages.

import {
  DEFAULT_THEME,
  MAX_OVERLAY_WIDGETS,
  isColor,
  isFontFamily,
  isMediaRef,
  type Design,
  type DesignRef,
  type FxPreset,
  type LayerConfig,
  type Media,
  type Scene,
  type Theme,
  type Widget,
  type WidgetKind,
  type WidgetStyle,
} from '@ferrocast/api'
import { FX_PALETTE } from '@ferrocast/overlays'
import type { WidgetThemeStyleOption } from '@ferrocast/designs/widget-themes'

export const GRID = 8
export const WIDGET_LIMIT = MAX_OVERLAY_WIDGETS
export const WIDGET_LIMIT_MESSAGE = 'A layout can hold up to 40 layers.'
export const WIDGET_LIMIT_HINT = 'Remove one first.'
export const DEFAULT_IMAGE_MEDIA_REF = 'asset:placeholder.png'

export interface BuildWidgetOptions {
  media?: readonly Media[] | undefined
}

const VALID_WIDGET_THEMES = new Set(['molten', 'daylight', 'arcade', 'minimal', 'sticker'])
const ALLOWED_FX_PRESETS = new Set<string>(Object.keys(FX_PALETTE))

export type AddLayerType = Exclude<Extract<LayerConfig, { type: string }>['type'], 'brand'>

export type AddCategoryId =
  'all' | 'text' | 'media' | 'alerts' | 'chat' | 'goals' | 'timers' | 'shapes' | 'other'

export interface AddCategory {
  id: AddCategoryId
  label: string
}

export interface AddPanelOverlay {
  name?: string | undefined
  width: number
  height: number
  widgets: readonly Widget[]
  design?: DesignRef | null | undefined
}

export type AddPanelTheme = Design | Theme | WidgetThemeStyleOption

export interface AddItemSpec {
  id: string
  name: string
  subtitle: string
  category: Exclude<AddCategoryId, 'all'>
  widgetKind: WidgetKind
  layerType?: AddLayerType | undefined
  keywords: readonly string[]
  defaultWidth: number
  defaultHeight: number
  fillCanvas?: boolean | undefined
  build: (id: string, box: { x: number; y: number; w: number; h: number }) => Widget
}

export interface ThemeTokens {
  widgetTheme: 'molten' | 'daylight' | 'arcade' | 'minimal' | 'sticker'
  isLight: boolean
  displayFont: string
  bodyFont: string
  monoFont: string
  text: string
  muted: string
  accent: string
  accent2: string
  background: string
  surface: string
  sceneBackground: string
  track: string
  radius: number
  uppercase: boolean
  italicDisplay: boolean
  fxPreset: FxPreset
  frameStyle: 'line' | 'double' | 'corners' | 'notch' | 'glow'
  byKind: Partial<Record<Exclude<WidgetKind, 'layer'>, WidgetStyle>>
}

/**
 * Category chips exposed in S2.
 *
 * Mapping against packages/api/src/types.ts:
 * - `text` -> layer:text (Text, Social rotator) & label (`latest_follower`)
 * - `media` -> layer:image (only `image` exists in `LayerConfig`; `video` is absent on this branch)
 * - `alerts` -> `alerts`
 * - `chat` -> `chat`, `chat_highlight`
 * - `goals` also holds the `counter` widget; `media` also holds layer:video
 * - `goals` -> `goal`
 * - `timers` -> layer:text (`countdown` / `countdown_look` digital, ring, bar) & `hype_train`
 * - `shapes` -> layer:shape (`rect`, `ellipse`, `line`), layer:frame, layer:webcam
 * - `other` -> `events`, `viewers`, `poll`, `giveaway`, `end_credits`, `emote_wall`, fx/music/sound
 */
export const ADD_CATEGORIES: readonly AddCategory[] = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text' },
  { id: 'media', label: 'Media' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'chat', label: 'Chat' },
  { id: 'goals', label: 'Goals/Bars' },
  { id: 'timers', label: 'Timers' },
  { id: 'shapes', label: 'Shapes' },
  { id: 'other', label: 'Other' },
]

export const KIND_MAPPING_SUMMARY: Readonly<
  Record<Exclude<AddCategoryId, 'all'>, readonly string[]>
> = {
  text: ['layer:text', 'layer:text(rotate)', 'label(latest_follower)', 'subtitles'],
  media: ['layer:image', 'layer:video'],
  alerts: ['alerts'],
  chat: ['chat', 'chat_highlight'],
  goals: ['goal', 'counter'],
  timers: ['layer:text(countdown)', 'label(hype_train)'],
  shapes: ['layer:shape', 'layer:frame', 'layer:webcam'],
  other: [
    'events',
    'viewers',
    'poll',
    'giveaway',
    'end_credits',
    'emote_wall',
    'layer:fx',
    'layer:music',
    'layer:sound',
  ],
}

/** Copied from widget-settings.tsx so placement matches LayoutEditor grid snapping. */
export const snap = (n: number): number => Math.round(n / GRID) * GRID

function finitePositive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** Copied from widget-settings.tsx to keep widget boxes valid and inside bounds. */
export function clampWidget(w: Widget, o: { width: number; height: number }): Widget {
  const maxW = Math.max(1, Math.round(finitePositive(o.width, 1920)))
  const maxH = Math.max(1, Math.round(finitePositive(o.height, 1080)))
  const minW = Math.min(40, maxW)
  const minH = Math.min(32, maxH)
  const rawW = Number.isFinite(w.w) ? w.w : minW
  const rawH = Number.isFinite(w.h) ? w.h : minH
  const rawX = Number.isFinite(w.x) ? w.x : 0
  const rawY = Number.isFinite(w.y) ? w.y : 0
  const ww = Math.min(Math.max(Math.round(rawW), minW), maxW)
  const hh = Math.min(Math.max(Math.round(rawH), minH), maxH)
  return {
    ...w,
    w: ww,
    h: hh,
    x: Math.min(Math.max(Math.round(rawX), 0), maxW - ww),
    y: Math.min(Math.max(Math.round(rawY), 0), maxH - hh),
  }
}

let idSeq = 0

/** Copied from widget-settings.tsx to produce collision-free widget and layer IDs. */
export function nextWidgetId(prefix: 'l' | 'w', existing: readonly { id: string }[] = []): string {
  const taken = new Set(existing.map((w) => w.id))
  const stamp = Date.now().toString(36)
  let candidate: string
  do {
    idSeq += 1
    candidate = `${prefix}-${stamp}-${idSeq.toString(36)}`
  } while (taken.has(candidate))
  return candidate
}

/** Checks whether the overlay has reached the workspace 40-layer ceiling. */
export function isLimitReached(overlay: Pick<AddPanelOverlay, 'widgets'>): boolean {
  return overlay.widgets.length >= WIDGET_LIMIT
}

/** Places a box centred inside the overlay on the 8px grid, strictly clamped within bounds. */
export function placeCentered(
  defaultWidth: number,
  defaultHeight: number,
  overlay: { width: number; height: number },
  options: { fillCanvas?: boolean | undefined } = {},
): { x: number; y: number; w: number; h: number } {
  const maxW = Math.max(1, Math.round(finitePositive(overlay.width, 1920)))
  const maxH = Math.max(1, Math.round(finitePositive(overlay.height, 1080)))
  if (options.fillCanvas) {
    return { x: 0, y: 0, w: maxW, h: maxH }
  }
  const minW = Math.min(40, maxW)
  const minH = Math.min(32, maxH)
  const safeW = finitePositive(defaultWidth, minW)
  const safeH = finitePositive(defaultHeight, minH)
  const w = Math.min(Math.max(Math.round(safeW), minW), maxW)
  const h = Math.min(Math.max(Math.round(safeH), minH), maxH)
  const rawX = snap((maxW - w) / 2)
  const rawY = snap((maxH - h) / 2)
  const x = Math.min(Math.max(rawX, 0), maxW - w)
  const y = Math.min(Math.max(rawY, 0), maxH - h)
  return { x, y, w, h }
}

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

function validColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return isColor(trimmed) && trimmed !== 'transparent' ? trimmed : undefined
}

function parseHexRgba(hex: string): Rgba | null {
  if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(hex)) {
    return null
  }
  const body = hex.slice(1)
  if (body.length === 3 || body.length === 4) {
    const r = Number.parseInt(body.charAt(0) + body.charAt(0), 16)
    const g = Number.parseInt(body.charAt(1) + body.charAt(1), 16)
    const b = Number.parseInt(body.charAt(2) + body.charAt(2), 16)
    const a = body.length === 4 ? Number.parseInt(body.charAt(3) + body.charAt(3), 16) / 255 : 1
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) return null
    return { r, g, b, a }
  }
  if (body.length === 6 || body.length === 8) {
    const r = Number.parseInt(body.slice(0, 2), 16)
    const g = Number.parseInt(body.slice(2, 4), 16)
    const b = Number.parseInt(body.slice(4, 6), 16)
    const a = body.length === 8 ? Number.parseInt(body.slice(6, 8), 16) / 255 : 1
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) return null
    return { r, g, b, a }
  }
  return null
}

/** True when a hex colour string has a non-zero alpha channel (rejects `transparent` and `#...00`). */
export function isVisibleColor(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'transparent') return false
  const rgba = parseHexRgba(trimmed)
  return rgba !== null && rgba.a > 0
}

function validOpaqueColor(value: unknown, minAlpha = 0.25): string | undefined {
  const c = validColor(value)
  if (!c) return undefined
  const rgba = parseHexRgba(c)
  if (!rgba || rgba.a < minAlpha) return undefined
  return c
}

function validFont(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return isFontFamily(trimmed) ? trimmed : undefined
}

function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  }
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b)
}

/** Computes WCAG 2.1 contrast ratio between `fgHex` and `bgHex` composited over `backdropHex`. */
export function contrastRatio(fgHex: string, bgHex: string, backdropHex = '#0a0b0d'): number {
  const fg = parseHexRgba(fgHex)
  const bg = parseHexRgba(bgHex)
  const backdrop = parseHexRgba(backdropHex) ?? { r: 10, g: 11, b: 13, a: 1 }
  if (!fg || !bg) return 1
  const opaqueBg = bg.a < 1 ? compositeOver(bg, backdrop) : bg
  const opaqueFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg
  const l1 = relativeLuminance(opaqueFg)
  const l2 = relativeLuminance(opaqueBg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Picks a candidate foreground meeting `minRatio` contrast over `bgHex`, or highest contrast. */
export function pickContrastingColor(
  preferred: string | undefined,
  fallbacks: readonly string[],
  bgHex: string,
  backdropHex = '#0a0b0d',
  minRatio = 4.5,
): string {
  const seen = new Set<string>()
  const pool: string[] = []
  for (const raw of [...(preferred ? [preferred] : []), ...fallbacks]) {
    const c = validOpaqueColor(raw, 0.5)
    if (c && !seen.has(c.toLowerCase())) {
      seen.add(c.toLowerCase())
      pool.push(c)
    }
  }
  let best = pool[0] ?? '#ffffff'
  let bestRatio = -1
  for (const cand of pool) {
    const ratio = contrastRatio(cand, bgHex, backdropHex)
    if (ratio >= minRatio) return cand
    if (ratio > bestRatio) {
      bestRatio = ratio
      best = cand
    }
  }
  return best
}

function isLightColor(hex: string, backdropHex = '#0a0b0d'): boolean {
  const rgba = parseHexRgba(hex)
  if (!rgba) return false
  const backdrop = parseHexRgba(backdropHex) ?? { r: 10, g: 11, b: 13, a: 1 }
  const opaque = rgba.a < 1 ? compositeOver(rgba, backdrop) : rgba
  return relativeLuminance(opaque) > 0.1791287847
}

const DEFAULT_TOKENS: ThemeTokens = {
  widgetTheme: DEFAULT_THEME,
  isLight: false,
  displayFont: 'Bricolage Grotesque',
  bodyFont: 'Hanken Grotesk',
  monoFont: 'JetBrains Mono',
  text: '#eef0f4',
  muted: '#b3b9c4',
  accent: '#ffa424',
  accent2: '#33d4ff',
  background: '#101216e6',
  surface: '#16191e',
  sceneBackground: '#0a0b0d',
  track: '#232830',
  radius: 12,
  uppercase: false,
  italicDisplay: false,
  fxPreset: 'hex',
  frameStyle: 'line',
  byKind: {},
}

const LEGACY_THEME_PRESETS: Record<string, Partial<ThemeTokens>> = {
  molten: DEFAULT_TOKENS,
  daylight: {
    widgetTheme: 'daylight',
    isLight: true,
    displayFont: 'Bricolage Grotesque',
    bodyFont: 'Hanken Grotesk',
    monoFont: 'JetBrains Mono',
    text: '#181a20',
    muted: '#5b6472',
    accent: '#d97706',
    accent2: '#0284c7',
    background: '#ffffffeb',
    surface: '#f4f6f9',
    sceneBackground: '#f2f3f6',
    track: '#dbe2ea',
    radius: 12,
    fxPreset: 'hex',
  },
  arcade: {
    widgetTheme: 'arcade',
    isLight: false,
    displayFont: 'Space Grotesk',
    bodyFont: 'Space Grotesk',
    monoFont: 'JetBrains Mono',
    text: '#f8fafc',
    muted: '#9aa4d4',
    accent: '#00f0ff',
    accent2: '#ff4fa3',
    background: '#0b0e24e6',
    surface: '#141938',
    sceneBackground: '#070919',
    track: '#1c234d',
    radius: 8,
    fxPreset: 'arena',
    frameStyle: 'corners',
  },
  minimal: {
    widgetTheme: 'minimal',
    isLight: false,
    displayFont: 'Hanken Grotesk',
    bodyFont: 'Hanken Grotesk',
    monoFont: 'JetBrains Mono',
    text: '#f3f5f8',
    muted: '#9ba3b0',
    accent: '#eef0f4',
    accent2: '#9aa3b2',
    background: '#11141ae6',
    surface: '#191d26',
    sceneBackground: '#0d0f14',
    track: '#272d3a',
    radius: 10,
    fxPreset: 'dunes',
    frameStyle: 'line',
  },
  sticker: {
    widgetTheme: 'sticker',
    isLight: false,
    displayFont: 'Bricolage Grotesque',
    bodyFont: 'Bricolage Grotesque',
    monoFont: 'JetBrains Mono',
    text: '#ffffff',
    muted: '#d1c4e9',
    accent: '#ffb703',
    accent2: '#fb5607',
    background: '#22183be6',
    surface: '#312352',
    sceneBackground: '#18102b',
    track: '#43316d',
    radius: 18,
    fxPreset: 'tunnel',
    frameStyle: 'double',
  },
}

function isDesignObject(theme: AddPanelTheme): theme is Design {
  return 'schema' in theme && 'kind' in theme && 'content' in theme
}

function isWidgetThemeStyleOption(theme: AddPanelTheme): theme is WidgetThemeStyleOption {
  return (
    !isDesignObject(theme) &&
    'styles' in theme &&
    'baseTheme' in theme &&
    'variant' in theme &&
    typeof theme.styles === 'object' &&
    theme.styles !== null
  )
}

function collectFromStyleOption(option: WidgetThemeStyleOption): Partial<ThemeTokens> {
  const displayFont = validFont(option.styles.viewers.font) ?? validFont(option.styles.goal.font)
  const partial: Partial<ThemeTokens> = {
    widgetTheme: option.baseTheme,
    ...(displayFont ? { displayFont } : {}),
    byKind: structuredClone(option.styles) as Partial<
      Record<Exclude<WidgetKind, 'layer'>, WidgetStyle>
    >,
  }
  for (const key of ['label', 'chat', 'events', 'goal', 'viewers'] as const) {
    collectStyle(partial, option.styles[key], option.baseTheme)
  }
  return partial
}

function collectStyle(
  target: Partial<ThemeTokens>,
  style: WidgetStyle | undefined,
  fromTheme?: unknown,
): void {
  if (!style) return
  if (
    typeof fromTheme === 'string' &&
    fromTheme !== DEFAULT_THEME &&
    VALID_WIDGET_THEMES.has(fromTheme) &&
    !target.widgetTheme
  ) {
    target.widgetTheme = fromTheme as ThemeTokens['widgetTheme']
  }
  const f = validFont(style.font)
  if (f && !target.bodyFont) target.bodyFont = f
  const t = validOpaqueColor(style.text, 0.5)
  if (t && !target.text) target.text = t
  const m = validOpaqueColor(style.muted, 0.5)
  if (m && !target.muted) target.muted = m
  const a = validOpaqueColor(style.accent, 0.5)
  if (a && !target.accent) target.accent = a
  const bg = validOpaqueColor(style.background, 0.5)
  if (bg && !target.background) target.background = bg
  const tr = validOpaqueColor(style.track)
  if (tr && !target.track) target.track = tr
  if (
    typeof style.radius === 'number' &&
    Number.isFinite(style.radius) &&
    target.radius === undefined
  ) {
    target.radius = Math.min(64, Math.max(0, Math.round(style.radius)))
  }
  if (typeof style.uppercase === 'boolean' && target.uppercase === undefined) {
    target.uppercase = style.uppercase
  }
}

function collectFromScenes(scenes: readonly Scene[]): Partial<ThemeTokens> {
  const cardTokens: Partial<ThemeTokens> = {}
  const labelTokens: Partial<ThemeTokens> = {}
  const layerTokens: Partial<ThemeTokens> = {}
  const byKind: ThemeTokens['byKind'] = {}

  let fxAccent: string | undefined
  let fxAccent2: string | undefined
  let shapeStrokeAccent: string | undefined
  let camAccent: string | undefined
  let camFrameColor: string | undefined
  let countdownAccent: string | undefined

  for (const sc of scenes) {
    const scBg = validOpaqueColor(sc.background, 0.5)
    if (scBg && !layerTokens.sceneBackground) layerTokens.sceneBackground = scBg

    for (const layer of sc.layers) {
      if (layer.kind !== 'layer') {
        const cfg = layer.config as { style?: WidgetStyle; theme?: string }
        if (cfg.style && !byKind[layer.kind]) {
          byKind[layer.kind] = structuredClone(cfg.style)
        }
        const bucket = layer.kind === 'label' ? labelTokens : cardTokens
        collectStyle(bucket, cfg.style, cfg.theme)
        continue
      }

      const c = layer.config
      if (c.type === 'fx') {
        if (ALLOWED_FX_PRESETS.has(c.preset) && !layerTokens.fxPreset) {
          layerTokens.fxPreset = c.preset
        }
        const ca = validOpaqueColor(c.color, 0.5)
        if (ca && !fxAccent) fxAccent = ca
        const cb = validOpaqueColor(c.color2, 0.5)
        if (cb && !fxAccent2) fxAccent2 = cb
        const cbg = validOpaqueColor(c.background, 0.5)
        if (cbg && !layerTokens.sceneBackground) layerTokens.sceneBackground = cbg
      } else if (c.type === 'webcam' || c.type === 'frame') {
        if (c.style && !layerTokens.frameStyle) layerTokens.frameStyle = c.style
        const fc = validOpaqueColor(c.color, 0.5)
        if (fc && !camFrameColor) camFrameColor = fc
        const fa = validOpaqueColor(c.accent, 0.5)
        if (fa && !camAccent) camAccent = fa
        if (
          typeof c.radius === 'number' &&
          Number.isFinite(c.radius) &&
          layerTokens.radius === undefined
        ) {
          layerTokens.radius = Math.min(64, Math.max(0, Math.round(c.radius)))
        }
      } else if (c.type === 'shape') {
        const fill = validOpaqueColor(c.fill, 0.5)
        if (
          fill &&
          !layerTokens.sceneBackground &&
          (layer.id === 'bg' || layer.id === 'paper' || layer.w >= sc.width * 0.8)
        ) {
          layerTokens.sceneBackground = fill
        } else if (fill && !layerTokens.surface && layer.w >= 160 && layer.h >= 40) {
          layerTokens.surface = fill
        }
        const stroke = validOpaqueColor(c.stroke, 0.75)
        if (stroke && !fill && !shapeStrokeAccent) {
          shapeStrokeAccent = stroke
        }
      } else if (c.type === 'text') {
        const f = validFont(c.font)
        const col = validOpaqueColor(c.color, 0.5)
        if (c.countdown) {
          if (f && !layerTokens.monoFont) layerTokens.monoFont = f
          if (col && !countdownAccent) countdownAccent = col
        } else if ((c.size ?? 0) >= 56 && !c.rotate) {
          if (f && !layerTokens.displayFont) layerTokens.displayFont = f
          if (col && !layerTokens.text) layerTokens.text = col
          if (typeof c.italic === 'boolean' && layerTokens.italicDisplay === undefined) {
            layerTokens.italicDisplay = c.italic
          }
        } else {
          if (f && !layerTokens.bodyFont) layerTokens.bodyFont = f
          if (col && !layerTokens.muted) layerTokens.muted = col
        }
      } else if (c.type === 'music') {
        const mc = validOpaqueColor(c.color, 0.5)
        if (mc && !fxAccent) fxAccent = mc
        const mc2 = validOpaqueColor(c.color2, 0.5)
        if (mc2 && !fxAccent2) fxAccent2 = mc2
        const mf = validFont(c.font)
        if (mf && !layerTokens.bodyFont) layerTokens.bodyFont = mf
      }
    }
  }

  const out: Partial<ThemeTokens> = { byKind }
  const widgetTheme = labelTokens.widgetTheme ?? cardTokens.widgetTheme
  const surface = layerTokens.surface ?? cardTokens.background
  const background = cardTokens.background ?? layerTokens.surface ?? labelTokens.background
  const text = cardTokens.text ?? layerTokens.text ?? labelTokens.text
  const muted = cardTokens.muted ?? layerTokens.muted ?? labelTokens.muted
  const track = cardTokens.track ?? labelTokens.track
  const radius = cardTokens.radius ?? labelTokens.radius ?? layerTokens.radius
  const uppercase = cardTokens.uppercase ?? labelTokens.uppercase
  const displayFont = layerTokens.displayFont ?? cardTokens.bodyFont ?? labelTokens.bodyFont
  const bodyFont = cardTokens.bodyFont ?? labelTokens.bodyFont ?? layerTokens.bodyFont
  const { sceneBackground, monoFont, italicDisplay, fxPreset, frameStyle } = layerTokens
  const accent =
    labelTokens.accent ??
    cardTokens.accent ??
    fxAccent ??
    shapeStrokeAccent ??
    camAccent ??
    camFrameColor ??
    countdownAccent
  const accent2 = fxAccent2 ?? camAccent ?? cardTokens.accent ?? labelTokens.accent

  if (widgetTheme !== undefined) out.widgetTheme = widgetTheme
  if (sceneBackground !== undefined) out.sceneBackground = sceneBackground
  if (surface !== undefined) out.surface = surface
  if (background !== undefined) out.background = background
  if (text !== undefined) out.text = text
  if (muted !== undefined) out.muted = muted
  if (track !== undefined) out.track = track
  if (radius !== undefined) out.radius = radius
  if (uppercase !== undefined) out.uppercase = uppercase
  if (displayFont !== undefined) out.displayFont = displayFont
  if (bodyFont !== undefined) out.bodyFont = bodyFont
  if (monoFont !== undefined) out.monoFont = monoFont
  if (italicDisplay !== undefined) out.italicDisplay = italicDisplay
  if (fxPreset !== undefined) out.fxPreset = fxPreset
  if (frameStyle !== undefined) out.frameStyle = frameStyle
  if (accent !== undefined) out.accent = accent
  if (accent2 !== undefined) out.accent2 = accent2
  return out
}

/** Extracts style tokens from a `Design` (`theme`, `scene`, `widget`, `alert`) or legacy theme. */
export function extractThemeTokens(theme?: AddPanelTheme | undefined): ThemeTokens {
  if (!theme) return { ...DEFAULT_TOKENS, byKind: {} }

  if (!isDesignObject(theme) && !isWidgetThemeStyleOption(theme)) {
    const preset = LEGACY_THEME_PRESETS[theme.id]
    if (!preset) return { ...DEFAULT_TOKENS, byKind: {} }
    return { ...DEFAULT_TOKENS, ...preset, byKind: {} }
  }

  let extracted: Partial<ThemeTokens> = {}

  if (isWidgetThemeStyleOption(theme)) {
    extracted = collectFromStyleOption(theme)
  } else if (theme.kind === 'theme') {
    extracted = collectFromScenes(theme.content.scenes)
  } else if (theme.kind === 'scene') {
    extracted = collectFromScenes([theme.content])
  } else if (theme.kind === 'widget') {
    const partial: Partial<ThemeTokens> = {
      byKind: { [theme.content.widget]: structuredClone(theme.content.style) },
    }
    collectStyle(partial, theme.content.style, theme.content.config.theme)
    extracted = partial
  } else if (theme.kind === 'alert') {
    const firstEvent = Object.values(theme.content.events).find(
      (entry) => entry && entry.variations.length > 0,
    )
    const look = firstEvent?.variations[0]?.look
    if (look) {
      extracted = {
        displayFont: validFont(look.font.family) ?? DEFAULT_TOKENS.displayFont,
        bodyFont: validFont(look.font.family) ?? DEFAULT_TOKENS.bodyFont,
        uppercase: look.font.uppercase,
        italicDisplay: look.font.italic,
        text: validOpaqueColor(look.colors.text, 0.5) ?? DEFAULT_TOKENS.text,
        accent:
          validOpaqueColor(look.colors.highlight, 0.5) ??
          validOpaqueColor(look.colors.accent, 0.5) ??
          DEFAULT_TOKENS.accent,
        accent2:
          validOpaqueColor(look.colors.accent, 0.5) ??
          validOpaqueColor(look.colors.highlight, 0.5) ??
          DEFAULT_TOKENS.accent2,
        background: validOpaqueColor(look.colors.plate, 0.5) ?? DEFAULT_TOKENS.background,
        surface: validOpaqueColor(look.colors.plate, 0.5) ?? DEFAULT_TOKENS.surface,
      }
    }
  }

  const sceneBg =
    extracted.sceneBackground ??
    extracted.surface ??
    extracted.background ??
    DEFAULT_TOKENS.sceneBackground
  const sceneIsLight = isLightColor(sceneBg, DEFAULT_TOKENS.sceneBackground)
  const panelBg =
    extracted.background ??
    extracted.surface ??
    (sceneIsLight ? '#ffffffeb' : DEFAULT_TOKENS.background)
  const isLight = isLightColor(panelBg, sceneBg)
  const fallbackTrack = isLight ? '#d3cec5' : DEFAULT_TOKENS.track
  const fallbackSurface = isLight ? '#f4f2ee' : DEFAULT_TOKENS.surface
  const textColor = pickContrastingColor(
    extracted.text,
    isLight ? ['#1c1d20', '#0a0b0d', '#000000', '#ffffff'] : ['#eef0f4', '#ffffff', '#000000'],
    panelBg,
    sceneBg,
    4.5,
  )
  const mutedColor = pickContrastingColor(
    extracted.muted,
    isLight
      ? ['#525864', '#374151', '#1c1d20', '#000000', '#ffffff']
      : ['#b3b9c4', '#cbd5e1', '#eef0f4', '#ffffff'],
    panelBg,
    sceneBg,
    4.5,
  )
  const fallbackAccent = isLight ? '#d97706' : DEFAULT_TOKENS.accent
  const accentColor = pickContrastingColor(
    extracted.accent,
    [extracted.accent2 ?? fallbackAccent, fallbackAccent, textColor],
    panelBg,
    sceneBg,
    2.0,
  )
  const accent2Color =
    validOpaqueColor(extracted.accent2, 0.5) ??
    (extracted.accent ? accentColor : DEFAULT_TOKENS.accent2)

  const widgetTheme = isLight ? 'daylight' : (extracted.widgetTheme ?? DEFAULT_THEME)

  return {
    widgetTheme,
    isLight,
    displayFont: extracted.displayFont ?? extracted.bodyFont ?? DEFAULT_TOKENS.displayFont,
    bodyFont: extracted.bodyFont ?? extracted.displayFont ?? DEFAULT_TOKENS.bodyFont,
    monoFont: extracted.monoFont ?? extracted.displayFont ?? DEFAULT_TOKENS.monoFont,
    text: textColor,
    muted: mutedColor,
    accent: accentColor,
    accent2: accent2Color,
    background: panelBg,
    surface: extracted.surface ?? fallbackSurface,
    sceneBackground: sceneBg,
    track: extracted.track ?? fallbackTrack,
    radius: extracted.radius ?? DEFAULT_TOKENS.radius,
    uppercase: extracted.uppercase ?? DEFAULT_TOKENS.uppercase,
    italicDisplay: extracted.italicDisplay ?? DEFAULT_TOKENS.italicDisplay,
    fxPreset: extracted.fxPreset ?? DEFAULT_TOKENS.fxPreset,
    frameStyle: extracted.frameStyle ?? DEFAULT_TOKENS.frameStyle,
    byKind: extracted.byKind ?? {},
  }
}

function buildWidgetStyle(kind: Exclude<WidgetKind, 'layer'>, tokens: ThemeTokens): WidgetStyle {
  const fromKind = tokens.byKind[kind]
  const style: WidgetStyle = {}

  const variant = fromKind?.variant
  if (typeof variant === 'string' && /^[a-z_]{1,24}$/.test(variant)) {
    style.variant = variant
  }
  const font = validFont(fromKind?.font) ?? validFont(tokens.bodyFont)
  if (font) style.font = font
  const background =
    validOpaqueColor(fromKind?.background, 0.5) ?? validOpaqueColor(tokens.background, 0.5)
  const effectiveBg = background ?? tokens.background
  const text = pickContrastingColor(
    validOpaqueColor(fromKind?.text, 0.5) ?? tokens.text,
    [tokens.text, '#1c1d20', '#0a0b0d', '#000000', '#eef0f4', '#ffffff'],
    effectiveBg,
    tokens.sceneBackground,
    4.5,
  )
  const muted = pickContrastingColor(
    validOpaqueColor(fromKind?.muted, 0.5) ?? tokens.muted,
    [tokens.muted, '#525864', '#b3b9c4', '#000000', '#ffffff'],
    effectiveBg,
    tokens.sceneBackground,
    4.5,
  )
  const accent = validOpaqueColor(fromKind?.accent, 0.5) ?? validColor(tokens.accent)
  if (text) style.text = text
  if (accent) style.accent = accent
  if (background) style.background = background
  const track = validOpaqueColor(fromKind?.track) ?? validColor(tokens.track)
  if (track) style.track = track
  if (muted) style.muted = muted
  const radius =
    typeof fromKind?.radius === 'number' && Number.isFinite(fromKind.radius)
      ? Math.min(64, Math.max(0, Math.round(fromKind.radius)))
      : tokens.radius
  style.radius = radius
  if (typeof fromKind?.uppercase === 'boolean' || tokens.uppercase) {
    style.uppercase = fromKind?.uppercase ?? tokens.uppercase
  }

  return style
}

/** Applies extracted theme colours, fonts, radii and variants onto any built widget. */
export function applyThemeToWidget(widget: Widget, tokens: ThemeTokens): Widget {
  if (widget.kind !== 'layer') {
    const style = buildWidgetStyle(widget.kind, tokens)
    if (widget.kind === 'end_credits') {
      return {
        ...widget,
        config: {
          ...widget.config,
          theme: tokens.widgetTheme,
          font: validFont(tokens.bodyFont) ?? widget.config.font,
          text_color: validOpaqueColor(tokens.text) ?? widget.config.text_color,
          accent_color: validOpaqueColor(tokens.accent) ?? widget.config.accent_color,
          background: validOpaqueColor(tokens.background) ?? widget.config.background,
          style,
        },
      }
    }
    return {
      ...widget,
      config: {
        ...widget.config,
        theme: tokens.widgetTheme,
        style,
      },
    } as Widget
  }

  const c = widget.config
  switch (c.type) {
    case 'text': {
      const sceneInk = pickContrastingColor(
        tokens.text,
        [tokens.text, '#1c1d20', '#0a0b0d', '#000000', '#eef0f4', '#ffffff'],
        tokens.sceneBackground,
        '#0a0b0d',
        4.5,
      )
      if (c.countdown) {
        const minRatio = c.countdown_look === 'ring' ? 4.5 : 3
        const countdownColor = pickContrastingColor(
          tokens.accent,
          [sceneInk],
          tokens.sceneBackground,
          '#0a0b0d',
          minRatio,
        )
        return {
          ...widget,
          config: {
            ...c,
            font: tokens.monoFont,
            color: countdownColor,
            ...(c.countdown_look && c.countdown_look !== 'digital' ? { color2: tokens.track } : {}),
          },
        }
      }
      if (c.rotate && c.rotate.length > 0) {
        return {
          ...widget,
          config: {
            ...c,
            font: tokens.bodyFont,
            color: sceneInk,
            uppercase: tokens.uppercase,
          },
        }
      }
      return {
        ...widget,
        config: {
          ...c,
          font: tokens.displayFont,
          color: sceneInk,
          italic: tokens.italicDisplay,
        },
      }
    }
    case 'image':
    case 'video':
      return {
        ...widget,
        config: {
          ...c,
          radius: tokens.radius,
        },
      }
    case 'shape': {
      if (c.shape === 'line') {
        return {
          ...widget,
          config: {
            ...c,
            fill: tokens.accent,
            fill2: tokens.accent2,
            stroke: tokens.accent,
          },
        }
      }
      return {
        ...widget,
        config: {
          ...c,
          fill: tokens.surface,
          stroke: tokens.track,
          ...(c.shape === 'rect' ? { radius: Math.min(2000, Math.max(0, tokens.radius)) } : {}),
        },
      }
    }
    case 'frame':
    case 'webcam':
      return {
        ...widget,
        config: {
          ...c,
          style: tokens.frameStyle,
          color: tokens.accent,
          accent: tokens.accent2,
          radius: tokens.radius,
        },
      }
    case 'fx':
      return {
        ...widget,
        config: {
          ...c,
          preset: tokens.fxPreset,
          color: tokens.accent,
          color2: tokens.accent2,
          background: tokens.sceneBackground,
        },
      }
    case 'music':
      return {
        ...widget,
        config: {
          ...c,
          color: tokens.accent,
          color2: tokens.accent2,
          text_color: tokens.text,
          background: tokens.background,
          font: tokens.bodyFont,
        },
      }
    case 'sound':
    case 'brand':
      return widget
  }
}

export const ADD_ITEMS: readonly AddItemSpec[] = [
  {
    id: 'alerts',
    name: 'Alert box',
    subtitle: 'Follows, subs, tips',
    category: 'alerts',
    widgetKind: 'alerts',
    keywords: ['alert', 'alerts', 'follow', 'sub', 'subscriber', 'tip', 'raid', 'bits', 'popup'],
    defaultWidth: 800,
    defaultHeight: 360,
    build: (id, box) => ({
      id,
      kind: 'alerts',
      ...box,
      config: { theme: DEFAULT_THEME, rule_ids: null },
    }),
  },
  {
    id: 'chat',
    name: 'Chat box',
    subtitle: 'Live stream messages',
    category: 'chat',
    widgetKind: 'chat',
    keywords: ['chat', 'messages', 'twitch', 'youtube', 'kick', 'feed', 'comments'],
    defaultWidth: 480,
    defaultHeight: 520,
    build: (id, box) => ({
      id,
      kind: 'chat',
      ...box,
      config: {
        platforms: ['twitch', 'youtube', 'kick'],
        max_messages: 30,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: true,
        hide_bots: true,
        font_size: 22,
        theme: DEFAULT_THEME,
      },
    }),
  },
  {
    id: 'chat_highlight',
    name: 'Chat highlight',
    subtitle: 'Pinned viewer message',
    category: 'chat',
    widgetKind: 'chat_highlight',
    keywords: ['chat', 'highlight', 'featured', 'pin', 'quote', 'message'],
    defaultWidth: 620,
    defaultHeight: 220,
    build: (id, box) => ({
      id,
      kind: 'chat_highlight',
      ...box,
      config: {
        theme: DEFAULT_THEME,
        duration_s: null,
        font_size: 24,
        show_badges: true,
        show_platform: true,
      },
    }),
  },
  {
    id: 'subtitles',
    name: 'Live subtitles',
    subtitle: 'Spoken mic captions on screen',
    category: 'text',
    widgetKind: 'subtitles',
    keywords: ['subtitles', 'captions', 'live', 'cc', 'speech', 'transcript', 'accessibility'],
    defaultWidth: 1100,
    defaultHeight: 140,
    build: (id, box) => ({
      id,
      kind: 'subtitles',
      ...box,
      config: {
        theme: DEFAULT_THEME,
        font_size: 32,
        max_lines: 2,
        hide_after_s: 6,
        bg_opacity: 0.72,
        align: 'center',
      },
    }),
  },
  {
    id: 'goal',
    name: 'Goal bar',
    subtitle: 'Subs, followers, tips',
    category: 'goals',
    widgetKind: 'goal',
    keywords: ['goal', 'bar', 'bars', 'progress', 'milestone', 'target', 'subs', 'followers'],
    defaultWidth: 440,
    defaultHeight: 112,
    build: (id, box) => ({
      id,
      kind: 'goal',
      ...box,
      config: { goal_id: '', theme: DEFAULT_THEME },
    }),
  },
  {
    id: 'text',
    name: 'Text',
    subtitle: 'Heading or caption',
    category: 'text',
    widgetKind: 'layer',
    layerType: 'text',
    keywords: ['text', 'title', 'headline', 'caption', 'heading', 'words', 'type'],
    defaultWidth: 800,
    defaultHeight: 120,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'text',
        text: 'Your text here',
        font: 'Bricolage Grotesque',
        size: 72,
        weight: 800,
        color: '#eef0f4',
        align: 'center',
        shadow: 'soft',
      },
    }),
  },
  {
    id: 'label',
    name: 'Stream label',
    subtitle: 'Latest follower or sub',
    category: 'text',
    widgetKind: 'label',
    keywords: ['label', 'latest', 'follower', 'sub', 'tip', 'top', 'counter', 'count', 'stats'],
    defaultWidth: 420,
    defaultHeight: 64,
    build: (id, box) => ({
      id,
      kind: 'label',
      ...box,
      config: {
        source: 'latest_follower',
        template: 'Latest follower: {value}',
        theme: DEFAULT_THEME,
      },
    }),
  },
  {
    id: 'text_rotator',
    name: 'Social rotator',
    subtitle: 'Cycling social handles',
    category: 'text',
    widgetKind: 'layer',
    layerType: 'text',
    keywords: ['social', 'rotator', 'socials', 'handles', 'links', 'ticker', 'rotate', 'text'],
    defaultWidth: 720,
    defaultHeight: 64,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'text',
        text: '{socials}',
        rotate: ['@handle'],
        rotate_s: 8,
        font: 'Hanken Grotesk',
        size: 28,
        weight: 600,
        color: '#eef0f4',
        align: 'center',
      },
    }),
  },
  {
    id: 'image',
    name: 'Picture',
    subtitle: 'PNG, WebP or logo',
    category: 'media',
    widgetKind: 'layer',
    layerType: 'image',
    keywords: ['image', 'picture', 'media', 'photo', 'logo', 'png', 'graphic', 'art'],
    defaultWidth: 480,
    defaultHeight: 320,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'image', media: DEFAULT_IMAGE_MEDIA_REF, fit: 'cover', radius: 12 },
    }),
  },
  {
    id: 'video',
    name: 'Video',
    subtitle: 'WebM or MP4 loop',
    category: 'media',
    widgetKind: 'layer',
    layerType: 'video',
    keywords: ['video', 'webm', 'mp4', 'clip', 'loop', 'animation', 'movie', 'media'],
    defaultWidth: 640,
    defaultHeight: 360,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'video',
        media: '',
        fit: 'contain',
        radius: 0,
        loop: true,
        muted: true,
        volume: 1,
        playback_rate: 1,
        hue: 0,
      },
    }),
  },
  {
    id: 'countdown',
    name: 'Countdown',
    subtitle: 'Numeric clock',
    category: 'timers',
    widgetKind: 'layer',
    layerType: 'text',
    keywords: ['timer', 'countdown', 'clock', 'starting', 'brb', 'digital', 'time'],
    defaultWidth: 440,
    defaultHeight: 120,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'text',
        text: '{time}',
        font: 'JetBrains Mono',
        size: 84,
        weight: 700,
        color: '#ffa424',
        align: 'center',
        countdown: 300,
        countdown_done: 'Live now',
        countdown_look: 'digital',
      },
    }),
  },
  {
    id: 'timer_ring',
    name: 'Ring timer',
    subtitle: 'Circular progress clock',
    category: 'timers',
    widgetKind: 'layer',
    layerType: 'text',
    keywords: ['timer', 'ring', 'countdown', 'circle', 'clock', 'round'],
    defaultWidth: 320,
    defaultHeight: 320,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'text',
        text: '{time}',
        font: 'JetBrains Mono',
        size: 64,
        weight: 700,
        color: '#ffa424',
        color2: '#232830',
        align: 'center',
        countdown: 300,
        countdown_done: 'Live now',
        countdown_look: 'ring',
      },
    }),
  },
  {
    id: 'timer_bar',
    name: 'Bar timer',
    subtitle: 'Progress strip clock',
    category: 'timers',
    widgetKind: 'layer',
    layerType: 'text',
    keywords: ['timer', 'bar', 'countdown', 'progress', 'clock'],
    defaultWidth: 520,
    defaultHeight: 96,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'text',
        text: '{time}',
        font: 'JetBrains Mono',
        size: 56,
        weight: 700,
        color: '#ffa424',
        color2: '#232830',
        align: 'center',
        countdown: 300,
        countdown_done: 'Live now',
        countdown_look: 'bar',
      },
    }),
  },
  {
    id: 'hype_train',
    name: 'Hype train timer',
    subtitle: 'Live combo countdown',
    category: 'timers',
    widgetKind: 'label',
    keywords: ['hype', 'train', 'combo', 'timer', 'countdown', 'streak'],
    defaultWidth: 440,
    defaultHeight: 64,
    build: (id, box) => ({
      id,
      kind: 'label',
      ...box,
      config: {
        source: 'hype_train',
        template: 'Hype train · {value}',
        theme: DEFAULT_THEME,
      },
    }),
  },
  {
    id: 'webcam',
    name: 'Webcam frame',
    subtitle: 'Border with Live tag',
    category: 'shapes',
    widgetKind: 'layer',
    layerType: 'webcam',
    keywords: ['webcam', 'camera', 'cam', 'facecam', 'frame', 'border', 'shape'],
    defaultWidth: 480,
    defaultHeight: 340,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'webcam',
        style: 'notch',
        color: '#ffa424',
        accent: '#33d4ff',
        thickness: 3,
        radius: 14,
        label: 'LIVE',
      },
    }),
  },
  {
    id: 'frame',
    name: 'Frame',
    subtitle: 'Overlay border box',
    category: 'shapes',
    widgetKind: 'layer',
    layerType: 'frame',
    keywords: ['frame', 'border', 'outline', 'panel', 'box', 'shape'],
    defaultWidth: 640,
    defaultHeight: 360,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: {
        type: 'frame',
        style: 'line',
        color: '#ffa424',
        accent: '#33d4ff',
        thickness: 4,
        radius: 16,
      },
    }),
  },
  {
    id: 'shape_rect',
    name: 'Box',
    subtitle: 'Rounded card backdrop',
    category: 'shapes',
    widgetKind: 'layer',
    layerType: 'shape',
    keywords: ['shape', 'box', 'rect', 'rectangle', 'card', 'panel', 'backdrop'],
    defaultWidth: 400,
    defaultHeight: 240,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'shape', shape: 'rect', fill: '#16191e', radius: 16 },
    }),
  },
  {
    id: 'shape_ellipse',
    name: 'Circle',
    subtitle: 'Badge or orb shape',
    category: 'shapes',
    widgetKind: 'layer',
    layerType: 'shape',
    keywords: ['shape', 'circle', 'ellipse', 'orb', 'dot', 'badge'],
    defaultWidth: 240,
    defaultHeight: 240,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'shape', shape: 'ellipse', fill: '#16191e' },
    }),
  },
  {
    id: 'shape_line',
    name: 'Line',
    subtitle: 'Accent divider rule',
    category: 'shapes',
    widgetKind: 'layer',
    layerType: 'shape',
    keywords: ['shape', 'line', 'rule', 'divider', 'seam', 'stroke'],
    defaultWidth: 600,
    defaultHeight: 32,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'shape', shape: 'line', fill: '#ffa424', stroke: '#ffa424', stroke_width: 4 },
    }),
  },
  {
    id: 'events',
    name: 'Event list',
    subtitle: 'Recent activity feed',
    category: 'other',
    widgetKind: 'events',
    keywords: ['events', 'event', 'activity', 'feed', 'recent', 'list', 'history'],
    defaultWidth: 320,
    defaultHeight: 400,
    build: (id, box) => ({
      id,
      kind: 'events',
      ...box,
      config: {
        kinds: ['follow', 'subscription', 'gift_batch', 'tip', 'raid'],
        max_items: 6,
        theme: DEFAULT_THEME,
      },
    }),
  },
  {
    id: 'viewers',
    name: 'Viewer count',
    subtitle: 'Live stream total',
    category: 'other',
    widgetKind: 'viewers',
    keywords: ['viewers', 'viewer', 'count', 'counter', 'watching', 'live', 'numbers'],
    defaultWidth: 260,
    defaultHeight: 64,
    build: (id, box) => ({
      id,
      kind: 'viewers',
      ...box,
      config: { platforms: ['twitch', 'youtube', 'kick'], theme: DEFAULT_THEME },
    }),
  },
  {
    id: 'poll',
    name: 'Poll',
    subtitle: 'Live viewer vote',
    category: 'other',
    widgetKind: 'poll',
    keywords: ['poll', 'vote', 'voting', 'choices', 'survey'],
    defaultWidth: 560,
    defaultHeight: 320,
    build: (id, box) => ({
      id,
      kind: 'poll',
      ...box,
      config: { theme: DEFAULT_THEME },
    }),
  },
  {
    id: 'giveaway',
    name: 'Giveaway',
    subtitle: 'Live raffle winner',
    category: 'other',
    widgetKind: 'giveaway',
    keywords: ['giveaway', 'raffle', 'draw', 'winner', 'contest', 'prize'],
    defaultWidth: 560,
    defaultHeight: 200,
    build: (id, box) => ({
      id,
      kind: 'giveaway',
      ...box,
      config: { theme: DEFAULT_THEME },
    }),
  },
  {
    id: 'end_credits',
    name: 'End credits',
    subtitle: 'Scrolling outro roll',
    category: 'other',
    widgetKind: 'end_credits',
    keywords: ['end', 'credits', 'outro', 'roll', 'scroll', 'thanks'],
    defaultWidth: 800,
    defaultHeight: 720,
    build: (id, box) => ({
      id,
      kind: 'end_credits',
      ...box,
      config: {
        theme: DEFAULT_THEME,
        title: 'Thanks for watching',
        sections: ['followers', 'subs', 'gifters', 'tippers', 'raiders', 'mods'],
        speed: 60,
        font: 'system',
        text_color: null,
        accent_color: null,
        background: null,
        loop: true,
      },
    }),
  },
  {
    id: 'counter',
    name: 'Counter',
    subtitle: 'Followers or subs total',
    category: 'goals',
    widgetKind: 'counter',
    keywords: [
      'counter',
      'count',
      'followers',
      'subs',
      'subscribers',
      'total',
      'number',
      'milestone',
    ],
    defaultWidth: 420,
    defaultHeight: 140,
    build: (id, box) => ({
      id,
      kind: 'counter',
      ...box,
      config: { theme: DEFAULT_THEME, preset: 'followers', look: 'big_number', motion: 'roll' },
    }),
  },
  {
    id: 'emote_wall',
    name: 'Emote wall',
    subtitle: 'Floating chat emotes',
    category: 'other',
    widgetKind: 'emote_wall',
    keywords: ['emote', 'emotes', 'wall', 'bounce', 'rain', 'emojis'],
    defaultWidth: 1920,
    defaultHeight: 1080,
    fillCanvas: true,
    build: (id, box) => ({
      id,
      kind: 'emote_wall',
      ...box,
      config: {
        theme: DEFAULT_THEME,
        platforms: [],
        max_emotes: 40,
        size: 56,
        lifetime_s: 6,
        physics: 'bounce',
      },
    }),
  },
  {
    id: 'fx',
    name: 'Motion background',
    subtitle: 'Animated canvas effect',
    category: 'other',
    widgetKind: 'layer',
    layerType: 'fx',
    keywords: ['fx', 'effect', 'effects', 'motion', 'background', 'shader', 'hex'],
    defaultWidth: 1920,
    defaultHeight: 1080,
    fillCanvas: true,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'fx', preset: 'hex', reactive: true },
    }),
  },
  {
    id: 'music',
    name: 'Music visualizer',
    subtitle: 'Song title & wave',
    category: 'other',
    widgetKind: 'layer',
    layerType: 'music',
    keywords: ['music', 'song', 'audio', 'visualizer', 'wave', 'track', 'spotify'],
    defaultWidth: 900,
    defaultHeight: 160,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'music', look: 'wave', color: '#ffffff', show_title: true },
    }),
  },
  {
    id: 'sound',
    name: 'Screen sound',
    subtitle: 'Stinger on scene show',
    category: 'other',
    widgetKind: 'layer',
    layerType: 'sound',
    keywords: ['sound', 'sfx', 'stinger', 'whoosh', 'chime', 'audio'],
    defaultWidth: 40,
    defaultHeight: 32,
    build: (id, box) => ({
      id,
      kind: 'layer',
      ...box,
      config: { type: 'sound', on_show: 'whoosh', volume: 0.6, duck: true },
    }),
  },
]

/** Builds a centred, clamped, theme-styled widget for insertion into `overlay`. */
export function buildThemedWidget(
  item: AddItemSpec,
  overlay: Pick<AddPanelOverlay, 'width' | 'height' | 'widgets'>,
  theme?: AddPanelTheme | undefined,
  options?: BuildWidgetOptions | undefined,
): Widget {
  const prefix: 'l' | 'w' = item.widgetKind === 'layer' ? 'l' : 'w'
  const id = nextWidgetId(prefix, overlay.widgets)
  const box = placeCentered(item.defaultWidth, item.defaultHeight, overlay, {
    fillCanvas: item.fillCanvas,
  })
  const base = item.build(id, box)
  // Alert boxes keep their own alert design: a scene widget style (Clean glass...) is for the
  // goal, chat, label, viewers and events widgets, not for them.
  const keepOwnLook = base.kind === 'alerts' && !!theme && isWidgetThemeStyleOption(theme)
  let styled = theme && !keepOwnLook ? applyThemeToWidget(base, extractThemeTokens(theme)) : base
  if (styled.kind === 'layer' && styled.config.type === 'image') {
    const picked = options?.media?.find((m) => m.kind === 'image' && isMediaRef(m.id))
    const resolvedMedia = picked?.id ?? DEFAULT_IMAGE_MEDIA_REF
    if (styled.config.media !== resolvedMedia) {
      styled = {
        ...styled,
        config: { ...styled.config, media: resolvedMedia },
      }
    }
  }
  if (styled.kind === 'layer' && styled.config.type === 'video') {
    // The first video in the library; none yet leaves it empty, to be chosen in the settings.
    const picked = options?.media?.find((m) => m.kind === 'video' && isMediaRef(m.id))
    if (picked && styled.config.media !== picked.id) {
      styled = { ...styled, config: { ...styled.config, media: picked.id } }
    }
  }
  return clampWidget(styled, overlay)
}

/** Scores how well an item matches a whitespace-separated search query; 0 means no match. */
export function scoreSearchItem(item: AddItemSpec, query: string): number {
  const q = query.trim().toLowerCase()
  if (!q) return 1
  const terms = q.split(/\s+/).filter(Boolean)
  if (terms.length === 0) return 1

  const idWords = item.id.toLowerCase().replace(/_/g, ' ')
  const name = item.name.toLowerCase()
  const subtitle = item.subtitle.toLowerCase()
  const kind = item.widgetKind.toLowerCase().replace(/_/g, ' ')
  const layer = item.layerType?.toLowerCase() ?? ''
  const keywords = item.keywords.map((k) => k.toLowerCase())

  let total = 0
  for (const term of terms) {
    let best = 0
    if (name === term) best = Math.max(best, 100)
    else if (name.startsWith(term)) best = Math.max(best, 80)
    else if (name.includes(term)) best = Math.max(best, 60)

    for (const kw of keywords) {
      if (kw === term) best = Math.max(best, 50)
      else if (kw.startsWith(term)) best = Math.max(best, 36)
      else if (kw.includes(term)) best = Math.max(best, 22)
    }

    if (subtitle.includes(term)) best = Math.max(best, 16)
    if (kind.includes(term) || layer.includes(term)) best = Math.max(best, 12)

    if (best === 0) return 0
    total += best
  }

  if (name === q) total += 80
  else if (name.startsWith(q)) total += 20
  if (idWords === q) total += 25
  if (kind === q || (layer.length > 0 && layer === q)) total += 15
  if (keywords[0] === q) total += 10
  else if (keywords.includes(q)) total += 5

  return total
}

/** Filters catalog items by category chip and ranked instant search (pure, offline). */
export function filterAddItems(
  items: readonly AddItemSpec[],
  query: string,
  category: AddCategoryId = 'all',
): AddItemSpec[] {
  const pool = category === 'all' ? items : items.filter((item) => item.category === category)
  if (!query.trim()) return [...pool]

  return pool
    .map((item, idx) => ({ item, idx, score: scoreSearchItem(item, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.item)
}

/** Counts available items per category across the full catalog. */
export function countByCategory(items: readonly AddItemSpec[]): Record<AddCategoryId, number> {
  const counts: Record<AddCategoryId, number> = {
    all: items.length,
    text: 0,
    media: 0,
    alerts: 0,
    chat: 0,
    goals: 0,
    timers: 0,
    shapes: 0,
    other: 0,
  }
  for (const item of items) {
    counts[item.category] += 1
  }
  return counts
}
