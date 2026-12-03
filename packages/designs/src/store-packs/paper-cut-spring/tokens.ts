import type { WidgetStyle } from '@ferrocast/api'

export const PAPER_PACK_ID = 'paper-cut-spring' as const
export const PAPER_PACK_NAME = 'Paper Cut Spring'
export const PAPER_PACK_DESCRIPTION =
  'Sunlit spring diorama with layered cardstock hills, drifting cherry blossoms, and gentle paper motion in landscape and vertical layouts.'

export const PAPER_ORIGIN = {
  type: 'import' as const,
  from: `store:${PAPER_PACK_ID}`,
}

export const PAPER_DESIGN_IDS = {
  landscape: `store.${PAPER_PACK_ID}.theme`,
  vertical: `store.${PAPER_PACK_ID}.theme-vertical`,
  alert: `store.${PAPER_PACK_ID}.alert`,
  goal: `store.${PAPER_PACK_ID}.goal`,
  label: `store.${PAPER_PACK_ID}.label`,
  events: `store.${PAPER_PACK_ID}.events`,
  chat: `store.${PAPER_PACK_ID}.chat`,
} as const

/** Semantic color tokens for light cardstock paper diorama (text pairs >= 4.5:1). */
export const PAPER_SPRING = {
  paper: '#fbf6ec',
  skyPaper: '#e7f3f9',
  paperCard: '#fffcf5',
  paperCardAlpha: '#fffcf5f2',
  blushPetal: '#fbd3dc',
  petalHex: '#f29db2',
  petalDrift: '#e887a099',
  leafDrift: '#5da6787a',
  butterSun: '#fde39b',
  sunCore: '#fff3c4',
  lilacHill: '#e8e3f4',
  sageWash: '#dceee0',
  mintHill: '#bfe0c8',
  leafSoft: '#8ccaa0',
  track: '#e5ded0',
  ink: '#1a2530',
  inkMuted: '#3c4b5c',
  inkDropShadow: '#1a253044',
  berryText: '#991f48',
  forestText: '#165936',
  ochreText: '#7a4700',
} as const

export const PAPER_FONTS = {
  display: 'Playfair Display',
  label: 'Bricolage Grotesque',
  body: 'Hanken Grotesk',
  mono: 'JetBrains Mono',
} as const

export const PAPER_WIDGET_STYLES = {
  goal: {
    variant: 'liquid',
    font: PAPER_FONTS.body,
    text: PAPER_SPRING.ink,
    accent: PAPER_SPRING.forestText,
    background: PAPER_SPRING.paperCardAlpha,
    track: PAPER_SPRING.track,
    radius: 18,
  } satisfies WidgetStyle,
  label: {
    variant: 'sticker',
    font: PAPER_FONTS.label,
    text: PAPER_SPRING.ink,
    accent: PAPER_SPRING.berryText,
    background: PAPER_SPRING.paperCard,
    radius: 14,
  } satisfies WidgetStyle,
  events: {
    variant: 'stickers',
    font: PAPER_FONTS.body,
    text: PAPER_SPRING.ink,
    accent: PAPER_SPRING.forestText,
    background: PAPER_SPRING.paperCardAlpha,
    radius: 14,
  } satisfies WidgetStyle,
  chat: {
    variant: 'speech',
    font: PAPER_FONTS.body,
    text: PAPER_SPRING.ink,
    accent: PAPER_SPRING.berryText,
    background: PAPER_SPRING.paperCardAlpha,
    radius: 16,
  } satisfies WidgetStyle,
} as const
