// The owner does not want generic icon tiles in alerts (6 Dec). An alert with no picture shows
// Ferrocast's own mark (see apps/overlays/test/alert-emblem-mark.test.ts), and no design paints a
// plain coloured tile behind it. A design may keep its own painted emblem only when it is a
// shape of its own (a ball, a flame, a porthole): it is named here, with what it is.

import type { Design } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../src'
import { STORE_PACKS, THEME_STORE_DESIGNS } from '../src/store-packs'

/** Designs whose painted emblem is art of its own, not a tile. */
const OWN_EMBLEM: Record<string, string> = {
  'builtin.cricket-sixer': 'a red cricket ball',
  'builtin.diya-glow': 'a lamp flame shape',
  'builtin.chalk-menu': 'a round coaster',
  'builtin.cabin-window': 'a porthole with a latch',
  'builtin.orbit-ring': 'a glowing orb',
  'builtin.mochi-sticker': 'a round sticker',
  'builtin.sakura-petal': 'a flower cut-out',
  'builtin.quest-dialog': 'a sky and grass scene',
  'builtin.pit-board': 'a red pit-board sign with its own number',
  'liquid-chrome': 'a chrome sphere',
  'liquid-chrome-vertical': 'a chrome sphere',
  'builtin.lower-third': 'the red bar of a lower third',
}

function alertDesigns(): Design[] {
  const fromPacks = STORE_PACKS.flatMap((p) => [p.layouts.landscape, p.layouts.vertical])
  return [...BUILTINS, ...fromPacks, ...THEME_STORE_DESIGNS].filter((d) => d.kind === 'alert')
}

/** Every `.fa-emblem{...}` rule body in a look's CSS. */
const emblemRules = (css: string): string[] =>
  [...css.matchAll(/\.fa-emblem\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '')

describe('alert picture slot', () => {
  it('has no painted tile unless the design has an emblem of its own', () => {
    const tiles: string[] = []
    for (const d of alertDesigns()) {
      if (d.kind !== 'alert' || OWN_EMBLEM[d.id]) continue
      const css = Object.values(d.content.events).flatMap((g) =>
        (g?.variations ?? []).map((v) => v.look.css),
      )
      const p = d.content.platform_events ?? {}
      void p
      for (const c of css)
        for (const rule of emblemRules(c))
          if (/background(?!:\s*none)/.test(rule)) tiles.push(`${d.id}: .fa-emblem{${rule}}`)
    }
    expect([...new Set(tiles)]).toEqual([])
  })

  it('names only designs that still exist and still paint an emblem', () => {
    const byId = new Map(alertDesigns().map((d) => [d.id, d]))
    for (const id of Object.keys(OWN_EMBLEM)) {
      const d = byId.get(id)
      expect(d, `${id} is not a design`).toBeDefined()
      const painted =
        d?.kind === 'alert' &&
        Object.values(d.content.events).some((g) =>
          (g?.variations ?? []).some((v) => emblemRules(v.look.css).length > 0),
        )
      expect(painted, `${id} no longer paints its emblem: remove it from the list`).toBe(true)
    }
  })
})
