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

/** The layers of a scene without its camera: the webcam widget (it draws the frame and the LIVE
 *  badge itself) and the tall frame/side shapes drawn around it. Short shapes and text next to
 *  it (the link bar, its plate) stay: the store shots show the theme's art and bars, with no
 *  camera frame and no grey stand-in figure (owner, 6 Dec). */
export function withoutCamera(layers: Widget[]): Widget[] {
  const cams = layers.filter(
    (l) => l.kind === 'layer' && (l.config as { type?: string }).type === 'webcam',
  )
  if (!cams.length) return layers
  const isFrame = (l: Widget): boolean =>
    l.kind === 'layer' &&
    (l.config as { type?: string }).type === 'shape' &&
    cams.some(
      (c) =>
        l.x >= c.x - 80 &&
        l.y >= c.y - 80 &&
        l.x + l.w <= c.x + c.w + 80 &&
        l.y + l.h <= c.y + c.h + 80 &&
        l.h >= c.h * 0.6,
    )
  return layers.filter((l) => !cams.includes(l) && !isFrame(l))
}

const typeOf = (l: Widget): string =>
  l.kind === 'layer' ? String((l.config as { type?: string }).type) : l.kind

/** Just chatting, as a store shot: the bars only (chat, link bar, goal, labels, music, alerts) with
 *  the plates directly behind them. Its own pictures, the mat shapes around the camera and the
 *  camera are left out, so the pack's whole backdrop shows behind the bars instead of an empty hole
 *  in a frame. */
export function barsOnly(scene: Scene): Scene {
  const area = scene.width * scene.height
  const content = scene.layers.filter(
    (l) => !['shape', 'video', 'image', 'webcam', 'fx'].includes(typeOf(l)),
  )
  const overlap = (a: Widget, b: Widget): number =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const keep = (l: Widget): boolean => {
    const type = typeOf(l)
    if (type === 'video' || type === 'image' || type === 'webcam' || type === 'fx') return false
    if (type !== 'shape') return true
    // A plate: small, and sitting under a bar it belongs to.
    return l.w * l.h <= area * 0.2 && content.some((c) => overlap(c, l) >= c.w * c.h * 0.5)
  }
  return { ...scene, layers: scene.layers.filter(keep) }
}
