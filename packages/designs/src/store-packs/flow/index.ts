import { flowPack } from './build'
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
export { IRON_WOLF, NIGHT_RAVEN, ONI_BLADE, PHOENIX_RISE, VECTOR_OPS, VIPER_SIGHT }

export const vectorOpsPack = flowPack(VECTOR_OPS)
export const nightRavenPack = flowPack(NIGHT_RAVEN)
export const viperSightPack = flowPack(VIPER_SIGHT)
export const ironWolfPack = flowPack(IRON_WOLF)
export const phoenixRisePack = flowPack(PHOENIX_RISE)
export const oniBladePack = flowPack(ONI_BLADE)

/** Store packs built from Google Flow art (a looping clip per scene). */
export const FLOW_STORE_PACKS = [
  vectorOpsPack,
  nightRavenPack,
  viperSightPack,
  ironWolfPack,
  phoenixRisePack,
  oniBladePack,
] as const
