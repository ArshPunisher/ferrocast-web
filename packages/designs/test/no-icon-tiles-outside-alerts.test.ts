// The owner does not want generic icon tiles anywhere (6 Dec, item 12); alerts are covered by
// emblem-tiles.test.ts. This looks at every other built-in design (themes, scenes, widgets) and
// every store theme: no layer may be named like an icon or an emblem unless it is listed here with
// what it is. Platform logos in chat, counters and credits are drawn by the overlay runtime from
// the platform's own mark (functional, not decoration), so they are not layers and not checked.

import type { Design } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../src'
import { THEME_STORE_DESIGNS } from '../src/store-packs'

/** `design id` -> layer ids that look like an icon tile but are not one. */
const KEPT: Record<string, { layer: string; why: string }[]> = {
  'builtin.rotator-neon': [
    { layer: 'icon', why: 'the "@" disc in front of a social handle: it says "this is a handle"' },
  ],
}

// ("tile" alone is not here: a cafe's wall tiles and a flip clock's digit cards are not icons.)
const LOOKS_LIKE_A_TILE = /icon|emblem|avatar-?tile|tile-?icon/i

function layersOf(d: Design): { id: string }[] {
  if (d.kind === 'theme') return d.content.scenes.flatMap((s) => s.layers)
  if (d.kind === 'scene') return d.content.layers
  return []
}

describe('icon tiles outside alerts', () => {
  const designs = [...BUILTINS, ...THEME_STORE_DESIGNS].filter((d) => d.kind !== 'alert')

  it('no built-in or store design has a layer that is a generic icon or tile', () => {
    const found = designs.flatMap((d) =>
      layersOf(d)
        .filter((l) => LOOKS_LIKE_A_TILE.test(l.id))
        .filter((l) => !KEPT[d.id]?.some((k) => k.layer === l.id))
        .map((l) => `${d.id}: ${l.id}`),
    )
    expect([...new Set(found)]).toEqual([])
  })

  it('no widget design (chat box, goal bar, label, ticker) asks for an icon', () => {
    const found = designs
      .filter((d) => d.kind === 'widget')
      .filter((d) => /icon|emoji|glyph/i.test(JSON.stringify(d.content)))
      .map((d) => d.id)
    expect(found).toEqual([])
  })

  it('lists only layers that still exist', () => {
    for (const [id, kept] of Object.entries(KEPT)) {
      const d = designs.find((x) => x.id === id)
      expect(d, `${id} is not a design`).toBeDefined()
      for (const k of kept)
        expect(
          layersOf(d!).some((l) => l.id === k.layer),
          `${id} has no layer ${k.layer}`,
        ).toBe(true)
    }
  })
})
