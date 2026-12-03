import { flowPack } from './build'
import { NIGHT_RAVEN } from './packs/nr'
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
export { NIGHT_RAVEN, VECTOR_OPS }

export const vectorOpsPack = flowPack(VECTOR_OPS)
export const nightRavenPack = flowPack(NIGHT_RAVEN)

/** Store packs built from Google Flow art (a looping clip per scene). */
export const FLOW_STORE_PACKS = [vectorOpsPack, nightRavenPack] as const
