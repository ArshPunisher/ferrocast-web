import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FLOW_STORE_PACKS } from '../src/store-packs/flow'
import { buildStorePackExport, storePackVersion } from '../src/store-packs/export'

// BRB loops v2 (4 Dec): the BRB clips of four Flow packs were replaced by clean (inpainted)
// ones, so those packs ship as 1.0.1 and the rest of the Flow packs stay 1.0.0.

const BRB_V2 = ['vector-ops', 'night-raven', 'phoenix-rise', 'oni-blade'] as const

describe('Flow packs with the clean BRB loops', () => {
  it('ship the four as 1.0.1 (min app 4.1.0) and every other Flow pack as 1.0.0', () => {
    expect(FLOW_STORE_PACKS.map((p) => p.id)).toEqual(expect.arrayContaining([...BRB_V2]))
    for (const pack of FLOW_STORE_PACKS) {
      const want = (BRB_V2 as readonly string[]).includes(pack.id) ? '1.0.1' : '1.0.0'
      expect(storePackVersion(pack), pack.id).toBe(want)
    }
    for (const id of BRB_V2) {
      const pack = FLOW_STORE_PACKS.find((p) => p.id === id)!
      const built = buildStorePackExport(pack)
      expect(built.metadata.version).toBe('1.0.1')
      expect(built.packageFileName).toBe(`${id}-1.0.1.ferrodesign`)
      expect(built.metadata.min_app_version).toBe('4.1.0')
    }
  })

  it('no longer runs the delogo filter on the BRB clips (the sources are already clean)', () => {
    const sources = JSON.parse(
      readFileSync(new URL('../scripts/flow-sources.json', import.meta.url), 'utf8'),
    ) as { packs: Record<string, { delogo: { brb?: boolean } }> }
    for (const id of BRB_V2) expect(sources.packs[id]?.delogo.brb, id).toBe(false)
  })
})
