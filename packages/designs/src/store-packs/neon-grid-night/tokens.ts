import type { WidgetStyle } from '@ferrocast/api'

export const NEON_PACK_ID = 'neon-grid-night' as const
export const NEON_PACK_NAME = 'Neon Grid Night'
export const NEON_PACK_DESCRIPTION =
  'Midnight synth grid with cyan and magenta motion rails, glowing tube alerts, and crisp dark HUD panels in landscape and vertical layouts.'

export const NEON_ORIGIN = {
  type: 'import' as const,
  from: `store:${NEON_PACK_ID}`,
}

export const NEON_DESIGN_IDS = {
  landscape: `store.${NEON_PACK_ID}.theme`,
  vertical: `store.${NEON_PACK_ID}.theme-vertical`,
  alert: `store.${NEON_PACK_ID}.alert`,
  goal: `store.${NEON_PACK_ID}.goal`,
  label: `store.${NEON_PACK_ID}.label`,
  events: `store.${NEON_PACK_ID}.events`,
  chat: `store.${NEON_PACK_ID}.chat`,
} as const

/** Semantic color tokens (contrast >= 4.5:1 against every paired surface). */
export const NEON_NIGHT = {
  bg: '#070917',
  bgDeep: '#050712',
  panel: '#0d1229eb',
  panelSolid: '#0d1229',
  panelDeep: '#090d20f0',
  panelSide: '#080c1eb8',
  panelGradientTop: '#12183a',
  panelGradientBottom: '#080b1af5',
  shadeTop: '#07091759',
  shadeBottom: '#070917e6',
  text: '#eef5ff',
  textMuted: '#b7c9e8',
  cyan: '#2ee6ff',
  cyanText: '#66f0ff',
  cyanWash: '#2ee6ff24',
  cyanGlow: '#2ee6ff66',
  scanlineTint: '#2ee6ff14',
  magenta: '#ff4fd8',
  magentaText: '#ff7ae2',
  magentaGlow: '#ff4fd877',
  magentaMist: '#ff4fd828',
  goldText: '#ffd24c',
  track: '#1f2b52',
} as const

export const NEON_FONTS = {
  display: 'Orbitron',
  body: 'Space Grotesk',
  ui: 'Hanken Grotesk',
  mono: 'JetBrains Mono',
} as const

export const NEON_WIDGET_STYLES = {
  goal: {
    variant: 'tube',
    font: NEON_FONTS.body,
    text: NEON_NIGHT.text,
    accent: NEON_NIGHT.cyan,
    background: NEON_NIGHT.panel,
    track: NEON_NIGHT.track,
    radius: 10,
  } satisfies WidgetStyle,
  label: {
    variant: 'neon',
    font: NEON_FONTS.mono,
    text: NEON_NIGHT.text,
    accent: NEON_NIGHT.cyan,
    background: NEON_NIGHT.panel,
    radius: 10,
  } satisfies WidgetStyle,
  events: {
    variant: 'hud',
    font: NEON_FONTS.mono,
    text: NEON_NIGHT.text,
    accent: NEON_NIGHT.cyanText,
    background: NEON_NIGHT.panel,
    radius: 6,
  } satisfies WidgetStyle,
  chat: {
    variant: 'neon',
    font: NEON_FONTS.body,
    text: NEON_NIGHT.text,
    accent: NEON_NIGHT.magenta,
    background: NEON_NIGHT.panel,
    radius: 10,
  } satisfies WidgetStyle,
} as const
