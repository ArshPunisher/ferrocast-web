import { describe, expect, it } from 'vitest'
import type { ReelDoc } from '@ferrocast/api'
import { dragEdit } from './stage-handles'

const box = { x: 100, y: 100, w: 200, h: 200, cx: 200, cy: 200, rotation: 0 }
const drag = (over: Partial<Parameters<typeof dragEdit>[0]>) =>
  ({
    active: true,
    mode: { kind: 'move' },
    target: { kind: 'overlay', id: 'ov1' },
    startBox: box,
    startClientX: 0,
    startClientY: 0,
    latestClientX: 0,
    latestClientY: 0,
    pinchStartDist: 0,
    pinchStartAngle: 0,
    pinchStartMidX: 0,
    pinchStartMidY: 0,
    latestScale: 1,
    latestRot: 0,
    latestDx: 0,
    latestDy: 0,
    latestRect: box,
    latestCrop: null,
    raf: 0,
    ...over,
  }) as Parameters<typeof dragEdit>[0]
const doc: ReelDoc = {
  v: 1,
  title: 't',
  hashtags: [],
  canvas: { w: 1080, h: 1920, fps: 30 },
  style: null,
  media: {
    rec: { kind: 'clip', ref: 'rec1' },
    st1: { kind: 'pack', ref: 'essentials/bolt.svg' },
  },
  main: [
    {
      id: 's1',
      media: 'rec',
      cam: null,
      cam_area: null,
      in: 0,
      out: 6000,
      speed: 1,
      volume: 100,
      layout: {
        kind: 'full',
        back: { kind: 'color', color: '#0c1218' },
        panes: [
          {
            from: 'main',
            crop: { x: 0, y: 0, w: 1, h: 1 },
            dst: { x: 0, y: 0, w: 1080, h: 1920 },
            radius: 0,
          },
        ],
      },
      zooms: [],
      colour: null,
      transition: null,
    },
  ],
  overlays: [
    {
      id: 'ov1',
      lane: 0,
      at: 0,
      dur: 2000,
      media: 'st1',
      w: 300,
      h: 300,
      place: { x: 200, y: 200, scale: 1, rotation: 0 },
      opacity: 100,
      fade_in: 0,
      fade_out: 0,
      keys: [],
      sprite: null,
    },
  ],
  texts: [],
  audio: [],
  captions: null,
  loudness: true,
}

describe('dragEdit', () => {
  it('is the move the pointer has made so far, and never touches the saved reel', () => {
    const edit = dragEdit(drag({ latestClientX: 30, latestDx: 90, latestDy: 40 }))
    const res = edit!(doc)
    if (!res.ok) throw new Error(res.reason)
    expect(res.doc.overlays[0]!.place).toMatchObject({ x: 290, y: 240, scale: 1 })
    expect(doc.overlays[0]!.place.x).toBe(200)
  })

  it('is nothing for a click, or for an item that is gone', () => {
    expect(dragEdit(drag({ latestClientX: 2 }))).toBeNull()
    const edit = dragEdit(drag({ latestClientX: 30, latestDx: 90 }))
    expect(edit!({ ...doc, overlays: [] }).ok).toBe(false)
  })
})
