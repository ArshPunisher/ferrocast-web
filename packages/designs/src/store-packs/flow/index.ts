import { flowPack } from './build'
import { cinderPack } from './cinder'
import { ferriPack } from './ferri'
import { zipPack } from './zip'
import { MOCHI_MEADOW } from './packs/mm'
import { HOLLOW_HOUR } from './packs/hh'
import { KITSUNE_DAWN } from './packs/kd'
import { ROOKLINE } from './packs/rl'
import { CHROME_ALLEY } from './packs/ca'
import { WINDOW_SEAT } from './packs/ws'
import { PIXEL_PIER } from './packs/pp'
import { EMBERHOLD } from './packs/eh'
import { ORBIT_DRIFT } from './packs/od'
import { SPRAYCAN_ROW } from './packs/sr'
import { STILL_POND } from './packs/sp'
import { SUNSET_PLAZA } from './packs/sx'
import { REDLINE_RUN } from './packs/rr'
import { LANTERN_REEF } from './packs/lr'
import { OBSIDIAN_GILT } from './packs/og'
import { IRON_WOLF } from './packs/iw'
import { NIGHT_RAVEN } from './packs/nr'
import { ONI_BLADE } from './packs/ob'
import { PHOENIX_RISE } from './packs/pr'
import { VIPER_SIGHT } from './packs/vs'
import { VECTOR_OPS } from './packs/vo'

export {
  flowPack,
  buildFlowTheme,
  buildFlowAlert,
  minAppFor,
  packMedia,
  type FlowStorePack,
} from './build'
export { parseGrid } from './grid'
export type { FlowPackSpec, MediaFile } from './types'
export type { FlowAlertPack } from './build'
export { CINDER, cinderPack, type CinderPack } from './cinder'
export { FERRI, ferriPack } from './ferri'
export { ZIP, zipPack } from './zip'
export {
  MOCHI_MEADOW,
  HOLLOW_HOUR,
  KITSUNE_DAWN,
  ROOKLINE,
  CHROME_ALLEY,
  WINDOW_SEAT,
  PIXEL_PIER,
  EMBERHOLD,
  ORBIT_DRIFT,
  SPRAYCAN_ROW,
  STILL_POND,
  SUNSET_PLAZA,
  REDLINE_RUN,
  LANTERN_REEF,
  OBSIDIAN_GILT,
  IRON_WOLF,
  NIGHT_RAVEN,
  ONI_BLADE,
  PHOENIX_RISE,
  VECTOR_OPS,
  VIPER_SIGHT,
}

export const vectorOpsPack = flowPack(VECTOR_OPS)
export const nightRavenPack = flowPack(NIGHT_RAVEN)
export const viperSightPack = flowPack(VIPER_SIGHT)
export const ironWolfPack = flowPack(IRON_WOLF)
export const phoenixRisePack = flowPack(PHOENIX_RISE)
export const oniBladePack = flowPack(ONI_BLADE)
export const mochiMeadowPack = flowPack(MOCHI_MEADOW)
export const hollowHourPack = flowPack(HOLLOW_HOUR)
export const kitsuneDawnPack = flowPack(KITSUNE_DAWN)
export const rooklinePack = flowPack(ROOKLINE)
export const chromeAlleyPack = flowPack(CHROME_ALLEY)
export const windowSeatPack = flowPack(WINDOW_SEAT)
export const pixelPierPack = flowPack(PIXEL_PIER)
export const emberholdPack = flowPack(EMBERHOLD)
export const orbitDriftPack = flowPack(ORBIT_DRIFT)
export const spraycanRowPack = flowPack(SPRAYCAN_ROW)
export const stillPondPack = flowPack(STILL_POND)
export const sunsetPlazaPack = flowPack(SUNSET_PLAZA)
export const redlineRunPack = flowPack(REDLINE_RUN)
export const lanternReefPack = flowPack(LANTERN_REEF)
export const obsidianGiltPack = flowPack(OBSIDIAN_GILT)

/** Alert-only Flow packs: a mascot and its clip. */
export const FLOW_ALERT_PACKS = [cinderPack, zipPack, ferriPack] as const

/** Store packs built from Google Flow art (a looping clip per scene). */
export const FLOW_STORE_PACKS = [
  vectorOpsPack,
  nightRavenPack,
  viperSightPack,
  ironWolfPack,
  phoenixRisePack,
  oniBladePack,
  mochiMeadowPack,
  hollowHourPack,
  kitsuneDawnPack,
  rooklinePack,
  chromeAlleyPack,
  windowSeatPack,
  pixelPierPack,
  emberholdPack,
  orbitDriftPack,
  spraycanRowPack,
  stillPondPack,
  sunsetPlazaPack,
  redlineRunPack,
  lanternReefPack,
  obsidianGiltPack,
] as const
