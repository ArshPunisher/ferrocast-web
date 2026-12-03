import { liquidChrome, type LiquidChromePack } from './liquid-chrome'
import { minimalInk, type MinimalInkPack } from './minimal-ink'
import { pixelPop, type PixelPopPack } from './pixel-pop'
import { neonGridNightPack } from './neon-grid-night'
import { paperCutSpringPack } from './paper-cut-spring'

export type AlertStorePack = PixelPopPack | LiquidChromePack | MinimalInkPack
export type ThemeStorePack = typeof neonGridNightPack | typeof paperCutSpringPack

export {
  pixelPop,
  pixelPopLandscape,
  pixelPopVertical,
  PIXEL_POP_TOKENS,
  type PixelPopPack,
  type PixelPopTokens,
} from './pixel-pop'

export {
  liquidChrome,
  liquidChromeLandscape,
  liquidChromeVertical,
  LIQUID_CHROME_TOKENS,
  type LiquidChromePack,
  type LiquidChromeTokens,
} from './liquid-chrome'

export {
  minimalInk,
  minimalInkLandscape,
  minimalInkVertical,
  MINIMAL_INK_TOKENS,
  type MinimalInkPack,
  type MinimalInkTokens,
} from './minimal-ink'

export {
  NEON_DESIGN_IDS,
  NEON_FONTS,
  NEON_GRID_NIGHT_DESIGNS,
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
  neonGridNightPack,
  neonGridNightVertical,
} from './neon-grid-night'

export {
  PAPER_CUT_SPRING_DESIGNS,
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
  paperCutSpringPack,
  paperCutSpringVertical,
} from './paper-cut-spring'

export const STORE_PACKS: readonly AlertStorePack[] = [pixelPop, liquidChrome, minimalInk]
export const THEME_STORE_PACKS: readonly ThemeStorePack[] = [neonGridNightPack, paperCutSpringPack]
export const THEME_STORE_DESIGNS = [
  ...neonGridNightPack.designs,
  ...paperCutSpringPack.designs,
] as const
