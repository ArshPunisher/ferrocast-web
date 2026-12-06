// Development only: the store packs the preview page can draw (never part of the OBS bundle).
import { FLOW_ALERT_PACKS, FLOW_STORE_PACKS } from '@ferrocast/designs/store-packs/flow'
import { STORE_PACKS } from '@ferrocast/designs/store-packs'

/** The three alert-only packs written in code (Pixel Pop, Liquid Chrome, Minimal Ink). */
const CODE_ALERT_PACKS = STORE_PACKS.map((p) => ({ id: p.id, designs: [p.layouts.landscape] }))

export const ALL_PACKS_FOR_PREVIEW = [...FLOW_STORE_PACKS, ...FLOW_ALERT_PACKS, ...CODE_ALERT_PACKS]
