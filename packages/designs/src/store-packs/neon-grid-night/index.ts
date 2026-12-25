import type { Design } from '@ferrocast/api'
import { neonGridNightAlert } from './alert'
import { neonGridNightLandscape, neonGridNightVertical } from './theme'
import {
  NEON_DESIGN_IDS,
  NEON_FONTS,
  NEON_NIGHT,
  NEON_PACK_DESCRIPTION,
  NEON_PACK_ID,
  NEON_PACK_NAME,
  NEON_WIDGET_STYLES,
} from './tokens'
import {
  NEON_GRID_NIGHT_WIDGETS,
  neonGridNightChat,
  neonGridNightEvents,
  neonGridNightGoal,
  neonGridNightLabel,
} from './widgets'

export const NEON_GRID_NIGHT_DESIGNS: readonly Design[] = [
  neonGridNightLandscape,
  neonGridNightVertical,
  neonGridNightAlert,
  ...NEON_GRID_NIGHT_WIDGETS,
]

export const neonGridNightPack = {
  id: NEON_PACK_ID,
  name: NEON_PACK_NAME,
  description: NEON_PACK_DESCRIPTION,
  tags: { style: 'bold' as const, motion: 'lively' as const },
  tokens: NEON_NIGHT,
  fonts: NEON_FONTS,
  widgetStyles: NEON_WIDGET_STYLES,
  designIds: NEON_DESIGN_IDS,
  layouts: {
    landscape: neonGridNightLandscape,
    vertical: neonGridNightVertical,
  },
  alert: neonGridNightAlert,
  widgets: NEON_GRID_NIGHT_WIDGETS,
  designs: NEON_GRID_NIGHT_DESIGNS,
  version: '1.0.2',
  /** Alert characters arrived in 4.2. */
  minAppVersion: '4.2.0',
} as const

export {
  NEON_DESIGN_IDS,
  NEON_FONTS,
  NEON_GRID_NIGHT_WIDGETS,
  NEON_NIGHT,
  NEON_PACK_DESCRIPTION,
  NEON_PACK_ID,
  NEON_PACK_NAME,
  NEON_WIDGET_STYLES,
  neonGridNightAlert,
  neonGridNightChat,
  neonGridNightEvents,
  neonGridNightGoal,
  neonGridNightLabel,
  neonGridNightLandscape,
  neonGridNightVertical,
}
