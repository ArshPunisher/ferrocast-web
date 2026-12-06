// The store's in-game shots sit on the pack's own art: its starting-soon backdrop, without the
// title card (owner, 6 Dec). Every real pack must give a backdrop, and never carry text with it.

import { describe, expect, it } from 'vitest'
import type { Widget } from '@ferrocast/api'
import { ALL_PACKS_FOR_PREVIEW } from '../src/preview-packs'
import { ownBackdrop } from '../src/preview-backdrop'

const typeOf = (l: Widget): string =>
  l.kind === 'layer' ? String((l.config as { type?: string }).type) : l.kind
const DECOR = new Set(['video', 'image', 'shape', 'fx'])

const themes = ALL_PACKS_FOR_PREVIEW.flatMap((p) =>
  p.designs.flatMap((d) => (d.kind === 'theme' ? [{ pack: p.id, theme: d }] : [])),
)

describe('the pack own backdrop for the in-game store shots', () => {
  it('finds the 23 theme packs, each with a wide and a vertical theme', () => {
    expect(new Set(themes.map((t) => t.pack)).size).toBe(23)
    expect(themes.length).toBe(46)
  })

  it.each(themes.map((t) => [t.theme.id, t] as const))(
    '%s: some art, and no text, goals, labels, music or sound',
    (_id, { pack, theme }) => {
      const start = theme.content.scenes.find((s) => s.key === 'starting_soon')!
      const back = ownBackdrop(start, pack)
      expect(back.length, 'has a backdrop').toBeGreaterThan(0)
      for (const l of back)
        expect(DECOR.has(typeOf(l)), `${typeOf(l)} is not decoration`).toBe(true)
    },
  )

  it('the backdrop ids never clash with the in-game scene ids', () => {
    for (const { pack, theme } of themes) {
      const start = theme.content.scenes.find((s) => s.key === 'starting_soon')!
      const game = theme.content.scenes.find((s) => s.key === 'in_game')!
      const ids = new Set(game.layers.map((l) => l.id))
      for (const l of ownBackdrop(start, pack)) expect(ids.has(l.id)).toBe(false)
    }
  })

  it('the first layer of a media pack is its video or picture', () => {
    for (const { pack, theme } of themes) {
      if (pack === 'neon-grid-night' || pack === 'paper-cut-spring') continue
      const start = theme.content.scenes.find((s) => s.key === 'starting_soon')!
      expect(['video', 'image']).toContain(typeOf(ownBackdrop(start, pack)[0]!))
    }
  })
})
