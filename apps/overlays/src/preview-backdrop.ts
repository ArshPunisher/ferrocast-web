// The in-game store shots are drawn over the pack's OWN art (see `preview.ts`, `&bg=own`).

import type { Scene, Widget } from '@ferrocast/api'

/** Layers of a pack's starting-soon scene that are its backdrop, not its title card: the leading
 *  full-width layers (the art, its dimming, the grid floor). Paper Cut Spring builds its whole
 *  paper landscape out of smaller shapes first, so it names how many layers are backdrop. */
const BACKDROP_LAYER_COUNT: Record<string, number> = { 'paper-cut-spring': 13 }

export function ownBackdropLayers(start: Scene, packId: string): Widget[] {
  const fixed = BACKDROP_LAYER_COUNT[packId]
  if (fixed !== undefined) return start.layers.slice(0, fixed)
  const out: Widget[] = []
  for (const l of start.layers) {
    if (l.w < start.width * 0.99) break
    out.push(l)
  }
  return out
}

/** The pack's own backdrop layers, renamed so they never clash with the scene's own ids. */
export function ownBackdrop(start: Scene, packId: string): Widget[] {
  return ownBackdropLayers(start, packId).map((l) => ({ ...l, id: `bd-${l.id}` }))
}
