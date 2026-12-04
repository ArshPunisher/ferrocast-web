// Development only: the store packs the preview page can draw (never part of the OBS bundle).
import { FLOW_ALERT_PACKS, FLOW_STORE_PACKS } from '@ferrocast/designs/store-packs/flow'

export const ALL_PACKS_FOR_PREVIEW = [...FLOW_STORE_PACKS, ...FLOW_ALERT_PACKS]
