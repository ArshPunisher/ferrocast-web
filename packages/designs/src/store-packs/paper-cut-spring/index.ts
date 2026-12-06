import type { Design } from '@ferrocast/api'
import { paperCutSpringAlert } from './alert'
import { paperCutSpringLandscape, paperCutSpringVertical } from './theme'
import {
  PAPER_DESIGN_IDS,
  PAPER_FONTS,
  PAPER_PACK_DESCRIPTION,
  PAPER_PACK_ID,
  PAPER_PACK_NAME,
  PAPER_SPRING,
  PAPER_WIDGET_STYLES,
} from './tokens'
import {
  PAPER_CUT_SPRING_WIDGETS,
  paperCutSpringChat,
  paperCutSpringEvents,
  paperCutSpringGoal,
  paperCutSpringLabel,
} from './widgets'

export const PAPER_CUT_SPRING_DESIGNS: readonly Design[] = [
  paperCutSpringLandscape,
  paperCutSpringVertical,
  paperCutSpringAlert,
  ...PAPER_CUT_SPRING_WIDGETS,
]

export const paperCutSpringPack = {
  id: PAPER_PACK_ID,
  name: PAPER_PACK_NAME,
  description: PAPER_PACK_DESCRIPTION,
  tags: { style: 'cozy' as const, motion: 'smooth' as const },
  tokens: PAPER_SPRING,
  fonts: PAPER_FONTS,
  widgetStyles: PAPER_WIDGET_STYLES,
  designIds: PAPER_DESIGN_IDS,
  layouts: {
    landscape: paperCutSpringLandscape,
    vertical: paperCutSpringVertical,
  },
  alert: paperCutSpringAlert,
  widgets: PAPER_CUT_SPRING_WIDGETS,
  designs: PAPER_CUT_SPRING_DESIGNS,
  version: '1.0.1',
} as const

export {
  PAPER_CUT_SPRING_WIDGETS,
  PAPER_DESIGN_IDS,
  PAPER_FONTS,
  PAPER_PACK_DESCRIPTION,
  PAPER_PACK_ID,
  PAPER_PACK_NAME,
  PAPER_SPRING,
  PAPER_WIDGET_STYLES,
  paperCutSpringAlert,
  paperCutSpringChat,
  paperCutSpringEvents,
  paperCutSpringGoal,
  paperCutSpringLabel,
  paperCutSpringLandscape,
  paperCutSpringVertical,
}
