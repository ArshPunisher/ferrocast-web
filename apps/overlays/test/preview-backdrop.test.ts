// The store's in-game shots sit on the pack's own art: its starting-soon backdrop, without the
// title card (owner, 6 Dec). Every real pack must give a backdrop, and never carry text with it.

import { describe, expect, it } from 'vitest'
import type { Widget } from '@ferrocast/api'
import { ALL_PACKS_FOR_PREVIEW } from '../src/preview-packs'
import { barsOnly, ownBackdrop, withoutCamera } from '../src/preview-backdrop'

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

describe('the store shots carry no camera', () => {
  const camScenes = themes.flatMap(({ theme }) =>
    theme.content.scenes
      .filter((s) => s.layers.some((l) => typeOf(l) === 'webcam'))
      .map((s) => ({ id: `${theme.id} ${s.key}`, scene: s })),
  )

  it('finds the in-game and just-chatting scenes of all 46 themes', () => {
    expect(camScenes.filter((c) => c.scene.key === 'in_game').length).toBe(46)
    expect(camScenes.filter((c) => c.scene.key === 'just_chatting').length).toBe(46)
  })

  it.each(camScenes.map((c) => [c.id, c.scene] as const))(
    '%s: no webcam, no frame shape around it; the bars and alert area stay',
    (_id, scene) => {
      const out = withoutCamera(scene.layers)
      expect(out.some((l) => typeOf(l) === 'webcam')).toBe(false)
      const cams = scene.layers.filter((l) => typeOf(l) === 'webcam')
      // Nothing left that is a tall shape sitting on the camera's rectangle.
      for (const l of out) {
        if (typeOf(l) !== 'shape') continue
        for (const c of cams) {
          const around =
            l.x >= c.x - 80 &&
            l.y >= c.y - 80 &&
            l.x + l.w <= c.x + c.w + 80 &&
            l.y + l.h <= c.y + c.h + 80
          expect(around && l.h >= c.h * 0.6, 'a frame shape was left around the camera').toBe(false)
        }
      }
      // The link bar's text and the alert area are never taken away with it.
      for (const keep of scene.layers.filter((l) => typeOf(l) === 'text' || l.kind === 'alerts'))
        expect(out).toContain(keep)
      expect(scene.layers.length - out.length).toBeLessThanOrEqual(5)
    },
  )

  it('a scene without a camera is returned as it is', () => {
    const start = themes[0]!.theme.content.scenes.find((s) => s.key === 'starting_soon')!
    expect(withoutCamera(start.layers)).toBe(start.layers)
  })
})

describe('the Just chatting store shot is the bars over the backdrop', () => {
  const chats = themes.map((t) => ({
    id: t.theme.id,
    scene: t.theme.content.scenes.find((s) => s.key === 'just_chatting')!,
  }))

  it.each(chats.map((c) => [c.id, c.scene] as const))(
    '%s: no camera, picture or frame; every bar stays',
    (_id, scene) => {
      const out = barsOnly(scene).layers
      const area = scene.width * scene.height
      for (const l of out) {
        expect(['video', 'image', 'webcam', 'fx']).not.toContain(typeOf(l))
        if (typeOf(l) === 'shape') expect(l.w * l.h).toBeLessThanOrEqual(area * 0.2)
      }
      const bars = scene.layers.filter(
        (l) => !['shape', 'video', 'image', 'webcam', 'fx'].includes(typeOf(l)),
      )
      expect(bars.length, 'the scene has bars').toBeGreaterThan(0)
      for (const b of bars) expect(out).toContain(b)
    },
  )

  it('keeps the plate under the chat (Still Pond) and drops its mat around the camera', () => {
    const sp = chats.find((c) => c.id === 'store.still-pond.theme')!.scene
    const out = barsOnly(sp).layers
    expect(out.some((l) => typeOf(l) === 'shape' && l.w === 480 && l.h === 480)).toBe(true)
    expect(out.some((l) => typeOf(l) === 'shape' && l.w === 1920)).toBe(false)
  })
})
