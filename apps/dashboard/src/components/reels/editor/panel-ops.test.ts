import { describe, expect, it } from 'vitest'
import type { PackAsset, ReelDoc } from '@ferrocast/api'
import { deleteCaptionWords, type EditResult } from '../core/ops'
import { clampSideWidths } from './layout-prefs'
import { setTextProps } from './ops'
import { groupCaptionLines, overlayPlaceAt } from '../core/time'
import { validateReelDoc } from '../core/validate'
import {
  addOverlayKeyframeAtPlayhead,
  alignOverlayToFrame,
  alignTextToFrame,
  applyCopiedOverlayLook,
  applyCopiedTextLook,
  applyLayoutToAllSegments,
  copyOverlayLook,
  copyTextLook,
  dbToPercent,
  deriveAssetFilterTags,
  findSourceSegment,
  paneCropForZoom,
  paneZoomPercent,
  touchesLockedTrack,
  mergeCaptionLines,
  moveOverlayLane,
  percentToDb,
  removeOverlayKeyframe,
  setAudioStartInFile,
  setLayoutCameraShare,
  setLayoutCorners,
  setLayoutGap,
  setLayoutPipCorner,
  splitCaptionLineBeforeWord,
  swapLayoutSplitOrder,
  toggleCaptionWordKey,
  updateOverlayKeyframe,
} from './panel-ops'
import { PLAIN_TEXT, addTitleAt } from './ops'
import { measureTextItemBox } from './stage-geometry'

function makeDoc(): ReelDoc {
  return {
    v: 1,
    title: 'Test Reel',
    hashtags: [],
    canvas: { w: 1080, h: 1920, fps: 60 },
    style: null,
    media: {
      rec: { kind: 'clip', ref: 'rec1' },
      st1: { kind: 'pack', ref: 'essentials/bolt.svg' },
      au1: { kind: 'pack', ref: 'essentials/whoosh.wav' },
    },
    main: [
      {
        id: 's1',
        media: 'rec',
        cam: null,
        cam_area: { x: 0.75, y: 0.72, w: 0.25, h: 0.28 },
        in: 0,
        out: 6000,
        speed: 1,
        volume: 100,
        layout: {
          kind: 'split',
          back: { kind: 'color', color: '#0c1218' },
          panes: [
            {
              from: 'main',
              crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
              dst: { x: 0, y: 720, w: 1080, h: 1200 },
              radius: 0,
            },
            {
              from: 'main',
              crop: { x: 0.75, y: 0.72, w: 0.25, h: 0.28 },
              dst: { x: 0, y: 0, w: 1080, h: 720 },
              radius: 0,
            },
          ],
        },
        zooms: [],
        colour: null,
        transition: null,
      },
      {
        id: 's2',
        media: 'rec',
        cam: null,
        cam_area: { x: 0.75, y: 0.72, w: 0.25, h: 0.28 },
        in: 6000,
        out: 10000,
        speed: 1,
        volume: 100,
        layout: {
          kind: 'full',
          back: { kind: 'blur' },
          panes: [
            {
              from: 'main',
              crop: { x: 0, y: 0, w: 1, h: 1 },
              dst: { x: 0, y: 656, w: 1080, h: 608 },
              radius: 24,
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
        id: 'o1',
        media: 'st1',
        lane: 1,
        at: 500,
        dur: 3000,
        w: 200,
        h: 200,
        sprite: null,
        place: { x: 540, y: 960, scale: 1, rotation: 0 },
        keys: [],
        opacity: 85,
        fade_in: 120,
        fade_out: 180,
      },
    ],
    texts: [
      {
        id: 't1',
        lane: 1,
        at: 200,
        dur: 2500,
        text: 'Big moment',
        align: 'center',
        enter: 'pop',
        enter_dur: 220,
        exit: 'fade',
        exit_dur: 180,
        place: { x: 540, y: 400, scale: 1, rotation: 0 },
        style: {
          font: { kind: 'builtin', ref: 'Anton' },
          size: 120,
          colour: '#ffffff',
          outline: 6,
          outline_colour: '#000000',
          shadow: 4,
          shadow_colour: '#000000',
          plate: null,
          spacing: 0,
          upper: true,
        },
      },
    ],
    captions: {
      on: true,
      mode: 'colour',
      active: '#ffa424',
      key: '#33d4ff',
      x: 540,
      y: 1344,
      max_words: 3,
      style: {
        font: { kind: 'builtin', ref: 'Anton' },
        size: 140,
        colour: '#ffffff',
        outline: 8,
        outline_colour: '#0c1218',
        shadow: 0,
        shadow_colour: '#000000',
        plate: null,
        spacing: 0,
        upper: true,
      },
      words: [
        { at: 0, end: 400, text: 'no' },
        { at: 420, end: 800, text: 'way' },
        { at: 820, end: 1200, text: 'bro' },
        { at: 2200, end: 2600, text: 'what' },
        { at: 2620, end: 3000, text: 'a' },
        { at: 3020, end: 3500, text: 'shot' },
      ],
    },
    audio: [
      {
        id: 'a1',
        media: 'au1',
        lane: 1,
        at: 400,
        in: 100,
        dur: 2000,
        volume: 100,
        fade_in: 50,
        fade_out: 100,
        loop: false,
        duck: false,
      },
    ],
    loudness: true,
  }
}

describe('panel-ops', () => {
  it('converts between percent and dB cleanly with mute boundary', () => {
    expect(percentToDb(100)).toBeCloseTo(0, 3)
    expect(percentToDb(200)).toBeCloseTo(6.02, 1)
    expect(percentToDb(0)).toBe(-Infinity)
    expect(dbToPercent(0)).toBe(100)
    expect(dbToPercent(-Infinity)).toBe(0)
    expect(dbToPercent(6.02)).toBe(200)
    expect(dbToPercent(-6.02)).toBe(50)
  })

  it('sets audio start in source file cleanly', () => {
    const res = setAudioStartInFile(makeDoc(), 'a1', 750)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.audio[0]!.in).toBe(750)
    expect(validateReelDoc(res.doc)).toBeNull()
  })

  it('adds, updates, and deletes overlay keyframes + adjusts lane & alignment', () => {
    let res = addOverlayKeyframeAtPlayhead(makeDoc(), 'o1', 1500, 'in_out')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.keys).toHaveLength(1)
    expect(res.doc.overlays[0]!.keys[0]!.at).toBe(1000)

    res = updateOverlayKeyframe(res.doc, 'o1', 0, { scale: 1.5, ease: 'linear' })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.keys[0]!.scale).toBe(1.5)
    expect(res.doc.overlays[0]!.keys[0]!.ease).toBe('linear')

    res = removeOverlayKeyframe(res.doc, 'o1', 0)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.keys).toHaveLength(0)

    res = moveOverlayLane(res.doc, 'o1', 1)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.lane).toBe(2)

    res = alignOverlayToFrame(res.doc, 'o1', 'left', 'top')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.place.x).toBe(100)
    expect(res.doc.overlays[0]!.place.y).toBe(100)
    expect(validateReelDoc(res.doc)).toBeNull()
  })

  it('aligns text and copies/pastes overlay and text look', () => {
    const doc = makeDoc()
    const aligned = alignTextToFrame(doc, 't1', 'right', 'bottom')
    expect(aligned.ok).toBe(true)
    if (!aligned.ok) return
    expect(aligned.doc.texts[0]!.place.x).toBeGreaterThan(540)
    expect(aligned.doc.texts[0]!.place.y).toBeGreaterThan(960)
    const box = measureTextItemBox(aligned.doc.texts[0]!)
    expect(Math.abs(box.x + box.w - 972)).toBeLessThanOrEqual(1)

    const oLook = copyOverlayLook(doc.overlays[0]!)
    const targetDoc = makeDoc()
    targetDoc.overlays[0]!.opacity = 20
    targetDoc.overlays[0]!.place.rotation = 45
    const pastedO = applyCopiedOverlayLook(targetDoc, 'o1', oLook)
    expect(pastedO.ok).toBe(true)
    if (!pastedO.ok) return
    expect(pastedO.doc.overlays[0]!.opacity).toBe(85)
    expect(pastedO.doc.overlays[0]!.place.rotation).toBe(0)

    const tLook = copyTextLook(doc.texts[0]!)
    const targetTextDoc = makeDoc()
    targetTextDoc.texts[0]!.enter = 'none'
    const pastedT = applyCopiedTextLook(targetTextDoc, 't1', tLook)
    expect(pastedT.ok).toBe(true)
    if (!pastedT.ok) return
    expect(pastedT.doc.texts[0]!.enter).toBe('pop')
    expect(validateReelDoc(pastedT.doc)).toBeNull()
  })

  it('adjusts layout camera share, gap, corners/circle, pip corner, split swap, and apply to all', () => {
    const sizes = { rec: { w: 1920, h: 1080 } }
    let res = setLayoutCameraShare(makeDoc(), 's1', 0.5, sizes)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.main[0]!.layout.panes[1]!.dst.h).toBe(960)
    expect(res.doc.main[0]!.layout.panes[0]!.dst.h).toBe(960)

    res = setLayoutGap(res.doc, 's1', 24)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const pMain = res.doc.main[0]!.layout.panes[0]!
    const pCam = res.doc.main[0]!.layout.panes[1]!
    expect(pMain.dst.y - (pCam.dst.y + pCam.dst.h)).toBe(24)

    res = swapLayoutSplitOrder(res.doc, 's1')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    // Cam pane moved to bottom
    expect(res.doc.main[0]!.layout.panes[1]!.dst.y).toBeGreaterThan(
      res.doc.main[0]!.layout.panes[0]!.dst.y,
    )

    // Switch s1 to pip and test corner & circle shape
    const pipDoc = makeDoc()
    pipDoc.main[0]!.layout = {
      kind: 'pip',
      back: { kind: 'color', color: '#0c1218' },
      panes: [
        {
          from: 'main',
          crop: { x: 0, y: 0, w: 1, h: 1 },
          dst: { x: 0, y: 0, w: 1080, h: 1920 },
          radius: 0,
        },
        {
          from: 'main',
          crop: { x: 0.75, y: 0.72, w: 0.25, h: 0.28 },
          dst: { x: 670, y: 44, w: 366, h: 420 },
          radius: 24,
        },
      ],
    }
    res = setLayoutPipCorner(pipDoc, 's1', 'bl')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.main[0]!.layout.panes[1]!.dst.x).toBeLessThan(100)
    expect(res.doc.main[0]!.layout.panes[1]!.dst.y).toBeGreaterThan(1000)

    res = setLayoutCorners(res.doc, 's1', 999, 'circle')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const circleCam = res.doc.main[0]!.layout.panes[1]!
    expect(circleCam.dst.w).toBe(circleCam.dst.h)
    expect(circleCam.radius).toBeGreaterThanOrEqual(circleCam.dst.w / 2)

    const allRes = applyLayoutToAllSegments(res.doc, 's1')
    expect(allRes.ok).toBe(true)
    if (!allRes.ok) return
    expect(allRes.doc.main[1]!.layout.kind).toBe('pip')
    expect(validateReelDoc(allRes.doc)).toBeNull()
  })

  it('toggles caption key words, splits a line into two, and merges two lines', () => {
    let res = toggleCaptionWordKey(makeDoc(), 1)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.captions!.words[1]!.key).toBe(true)

    const initialLines = groupCaptionLines(res.doc.captions!.words, res.doc.captions!.max_words)
    expect(initialLines).toHaveLength(2)

    // Split line 0 before word index 1 ("way") -> should produce 3 lines
    res = splitCaptionLineBeforeWord(res.doc, 1)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const afterSplit = groupCaptionLines(res.doc.captions!.words, res.doc.captions!.max_words)
    expect(afterSplit).toHaveLength(3)
    expect(validateReelDoc(res.doc)).toBeNull()

    // Merge lines back together (line 0 + line 1) -> back to 2 lines
    res = mergeCaptionLines(res.doc, 0)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const afterMerge = groupCaptionLines(res.doc.captions!.words, res.doc.captions!.max_words)
    expect(afterMerge).toHaveLength(2)
    expect(validateReelDoc(res.doc)).toBeNull()
  })

  it('adds a key on an eased move without moving the picture', () => {
    const doc = makeDoc()
    const o = doc.overlays[0]!
    o.keys = [
      { at: 0, x: 100, y: 100, scale: 1, rotation: 0, ease: 'in_out' },
      { at: o.dur, x: 900, y: 100, scale: 1, rotation: 0, ease: 'linear' },
    ]
    const at = Math.round(o.dur / 4)
    const res = addOverlayKeyframeAtPlayhead(doc, o.id, o.at + at)
    expect(res.ok && res.doc.overlays[0]!.keys).toHaveLength(3)
    if (!res.ok) return
    expect(res.doc.overlays[0]!.keys[1]).toMatchObject({ ...overlayPlaceAt(o, at), ease: 'in_out' })
  })

  it('a pasted size and turn also reach an overlay that moves', () => {
    const doc = makeDoc()
    const o = doc.overlays[0]!
    o.place = { ...o.place, scale: 1, rotation: 0 }
    o.keys = [
      { at: 0, x: 100, y: 100, scale: 1, rotation: 0, ease: 'linear' },
      { at: 500, x: 300, y: 100, scale: 2, rotation: 10, ease: 'linear' },
    ]
    const res = applyCopiedOverlayLook(doc, o.id, {
      ...copyOverlayLook(o),
      scale: 0.5,
      rotation: 20,
    })
    if (!res.ok) throw new Error(res.reason)
    expect(res.doc.overlays[0]!.keys.map((k) => [k.x, k.scale, k.rotation])).toEqual([
      [100, 0.5, 20],
      [300, 1, 30],
    ])
  })

  it('new things skip an empty locked track', () => {
    const doc = { ...makeDoc(), texts: [], tracks: [{ id: 'text:0' as const, locked: true }] }
    const { res, addedId } = addTitleAt(doc, PLAIN_TEXT, 0)
    if (!res.ok) throw new Error(res.reason)
    expect(res.doc.texts.find((t) => t.id === addedId)!.lane).toBe(1)
  })

  it('a locked track keeps its look', () => {
    const doc = makeDoc()
    const o = doc.overlays[0]!
    const t = doc.texts[0]!
    doc.tracks = [
      { id: `overlay:${o.lane}`, locked: true },
      { id: `text:${t.lane}`, locked: true },
    ]
    expect(applyCopiedOverlayLook(doc, o.id, { ...copyOverlayLook(o), opacity: 10 }).ok).toBe(false)
    expect(applyCopiedTextLook(doc, t.id, copyTextLook(t)).ok).toBe(false)
  })

  it('offers the group of every asset, biggest first', () => {
    const asset = (...tags: string[]) =>
      ({ kind: 'sticker', tags, title: 'a', path: 'a' }) as PackAsset
    expect(
      deriveAssetFilterTags([
        asset('shapes', 'arrows'),
        asset('faces', 'happy'),
        asset('faces', 'arrows'),
        asset(),
      ]),
    ).toEqual(['faces', 'shapes'])
  })

  it('splitting and merging lines keeps every word on time and the other lines as they were', () => {
    const doc = makeDoc()
    const caps = doc.captions!
    caps.max_words = 3
    caps.words = Array.from({ length: 9 }, (_, i) => ({
      at: i * 300,
      end: i * 300 + 280,
      text: `w${i}`,
    }))
    const lines = (d: ReelDoc) =>
      groupCaptionLines(d.captions!.words, d.captions!.max_words).map((l) =>
        l.words.map((w) => w.text).join(' '),
      )
    const times = (d: ReelDoc) => d.captions!.words.map((w) => [w.at, w.end])

    const split = splitCaptionLineBeforeWord(doc, 1)
    if (!split.ok) throw new Error(split.reason)
    expect(lines(split.doc)).toEqual(['w0', 'w1 w2', 'w3 w4 w5', 'w6 w7 w8'])
    const merged = mergeCaptionLines(split.doc, 1)
    if (!merged.ok) throw new Error(merged.reason)
    expect(lines(merged.doc)).toEqual(['w0', 'w1 w2 w3 w4 w5', 'w6 w7 w8'])
    expect(merged.doc.captions!.max_words).toBe(3)
    expect(times(merged.doc)).toEqual(times(doc))

    // The start of a line stays one when its first word goes.
    const cut = deleteCaptionWords(merged.doc, [1])
    if (!cut.ok) throw new Error(cut.reason)
    expect(lines(cut.doc)).toEqual(['w0', 'w2 w3 w4 w5', 'w6 w7 w8'])
    expect(validateReelDoc(cut.doc)).toBeNull()
  })

  it('"Use for all" gives each part its own camera', () => {
    const doc = makeDoc()
    const other = doc.main[1]!
    other.cam_area = { x: 0, y: 0, w: 0.3, h: 0.3 }
    const third = structuredClone(other)
    third.id = 's3'
    third.cam = { media: 'camfile', offset: 0 }
    third.cam_area = null
    doc.media.camfile = { kind: 'clip', ref: 'cam1' }
    doc.main.push(third)
    const res = applyLayoutToAllSegments(doc, 's1', {
      rec: { w: 1920, h: 1080 },
      camfile: { w: 1280, h: 720 },
    })
    if (!res.ok) throw new Error(res.reason)
    const [a, b, c] = res.doc.main
    const inside = b!.layout.panes[1]!.crop
    expect(inside.x + inside.w).toBeLessThanOrEqual(0.3001)
    expect(inside.y + inside.h).toBeLessThanOrEqual(0.3001)
    expect(c!.layout.panes[1]!.from).toBe('cam')
    expect(b!.layout.panes[0]).toEqual(a!.layout.panes[0])
  })

  const step = (res: EditResult): ReelDoc => {
    if (!res.ok) throw new Error(res.reason)
    return res.doc
  }
  const REC = { rec: { w: 1920, h: 1080 } }

  it('dragging the gap never changes how the split is shared', () => {
    let doc = makeDoc()
    const share = () => {
      const [main, cam] = doc.main[0]!.layout.panes
      return cam!.dst.h / (cam!.dst.h + main!.dst.h)
    }
    const before = share()
    for (let gap = 0; gap <= 80; gap++) doc = step(setLayoutGap(doc, 's1', gap))
    for (let gap = 80; gap >= 0; gap--) doc = step(setLayoutGap(doc, 's1', gap))
    expect(share()).toBeCloseTo(before, 1)
  })

  it('a gap taken away again leaves a wide picture as it was', () => {
    const doc = makeDoc()
    doc.canvas = { w: 1920, h: 1080, fps: 60 }
    doc.captions = null
    doc.texts = []
    const dst = { x: 0, y: 0, w: 1920, h: 1080 }
    doc.main[0]!.layout = {
      ...doc.main[0]!.layout,
      kind: 'full',
      panes: [{ from: 'main', crop: { x: 0, y: 0, w: 1, h: 1 }, dst, radius: 0 }],
    }
    const back = step(setLayoutGap(step(setLayoutGap(doc, 's1', 80)), 's1', 0))
    expect(back.main[0]!.layout.panes[0]!.dst).toEqual(dst)
  })

  it('a picture made smaller by hand keeps its shape when the gap changes', () => {
    const doc = makeDoc()
    doc.canvas = { w: 1920, h: 1080, fps: 60 }
    doc.captions = null
    doc.texts = []
    doc.main[0]!.layout = {
      ...doc.main[0]!.layout,
      kind: 'full',
      panes: [
        {
          from: 'main',
          crop: { x: 0, y: 0, w: 1, h: 1 },
          dst: { x: 500, y: 340, w: 920, h: 400 },
          radius: 0,
        },
      ],
    }
    const { w, h } = step(setLayoutGap(doc, 's1', 0)).main[0]!.layout.panes[0]!.dst
    expect([w, h]).toEqual([1920, 835])
  })

  it('a corner camera stays on a wide canvas and in its corner', () => {
    const doc = makeDoc()
    doc.canvas = { w: 1920, h: 1080, fps: 60 }
    doc.captions = null
    doc.texts = []
    const [main, cam] = doc.main[0]!.layout.panes
    main!.dst = { x: 0, y: 0, w: 1920, h: 1080 }
    cam!.dst = { x: 1580, y: 716, w: 300, h: 324 }
    doc.main[0]!.layout.kind = 'pip'
    const big = step(setLayoutCameraShare(doc, 's1', 0.52, REC))
    for (const d of [
      big,
      step(setLayoutGap(big, 's1', 80)),
      step(setLayoutPipCorner(big, 's1', 'tl')),
    ]) {
      const { x, y, w, h } = d.main[0]!.layout.panes[1]!.dst
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(1920)
      expect(y + h).toBeLessThanOrEqual(1080)
    }
    expect(big.main[0]!.layout.panes[1]!.dst.y).toBeGreaterThanOrEqual(16)
    const round = step(setLayoutCorners(doc, 's1', 0, 'circle')).main[0]!.layout.panes[1]!.dst
    expect(1920 - round.x - round.w).toBe(40)
  })

  it('a new camera size keeps the zoom and spot of both pictures', () => {
    const doc = makeDoc()
    const pane = doc.main[0]!.layout.panes[0]!
    pane.crop = paneCropForZoom(
      { dst: pane.dst, crop: { x: 0.6, y: 0.2, w: 0.2, h: 0.2 } },
      REC.rec,
      200,
    )
    const now = step(setLayoutCameraShare(doc, 's1', 0.4, REC)).main[0]!.layout.panes[0]!
    expect(Math.abs(paneZoomPercent(now, REC.rec) - 200)).toBeLessThanOrEqual(2)
    expect(now.crop.x + now.crop.w / 2).toBeCloseTo(pane.crop.x + pane.crop.w / 2, 2)
  })

  it('a camera view inside its corner stays inside at every size', () => {
    const doc = makeDoc()
    const box = doc.main[0]!.cam_area!
    doc.main[0]!.layout.panes[1]!.crop = { x: 0.75, y: 0.72, w: 0.1688, h: 0.2 }
    for (const share of [0.18, 0.3, 0.5, 0.65]) {
      const { crop } = step(setLayoutCameraShare(doc, 's1', share, REC)).main[0]!.layout.panes[1]!
      expect(crop.x).toBeGreaterThanOrEqual(box.x - 0.001)
      expect(crop.y).toBeGreaterThanOrEqual(box.y - 0.001)
      expect(crop.x + crop.w).toBeLessThanOrEqual(box.x + box.w + 0.001)
      expect(crop.y + crop.h).toBeLessThanOrEqual(box.y + box.h + 0.001)
    }
  })

  it('"Use for all" shows a video of another shape whole', () => {
    const doc = makeDoc()
    doc.media.phone = { kind: 'clip', ref: 'phone1' }
    doc.main[1]!.media = 'phone'
    const sizes = { ...REC, phone: { w: 1080, h: 1920 } }
    const main = step(applyLayoutToAllSegments(doc, 's1', sizes)).main[1]!.layout.panes[0]!
    expect(paneZoomPercent(main, sizes.phone)).toBe(100)
    expect(main.crop.w).toBeCloseTo(1)
  })

  it('nothing is added or moved onto a locked track', () => {
    const doc = makeDoc()
    const o = doc.overlays[0]!
    const away: ReelDoc = { ...doc, tracks: [{ id: `overlay:${o.lane + 1}`, locked: true }] }
    const move = { ...away, overlays: [{ ...o, lane: o.lane + 1 }, ...doc.overlays.slice(1)] }
    expect(touchesLockedTrack(away, move)).toBe(true)
    const none: ReelDoc = { ...doc, captions: null, tracks: [{ id: 'captions', locked: true }] }
    expect(touchesLockedTrack(none, { ...none, captions: doc.captions! })).toBe(true)
  })

  it('words of locked captions cannot be cut out of the video', () => {
    const doc: ReelDoc = { ...makeDoc(), tracks: [{ id: 'captions', locked: true }] }
    expect(deleteCaptionWords(doc, [0], { cutVideo: true }).ok).toBe(false)
  })

  it('a new title is refused when the only track left is locked', () => {
    const doc = makeDoc()
    const one = step(addTitleAt({ ...doc, texts: [] }, PLAIN_TEXT, 0).res).texts[0]!
    doc.texts = Array.from({ length: 20 }, (_, lane) => ({ ...one, id: `tt${lane}`, lane }))
    doc.tracks = [{ id: 'text:20', locked: true }]
    const { res } = addTitleAt(doc, PLAIN_TEXT, 0)
    expect(!res.ok || touchesLockedTrack(doc, res.doc)).toBe(true)
  })

  it('a tall new title stays on a wide canvas', () => {
    const doc = makeDoc()
    doc.canvas = { w: 1920, h: 1080, fps: 60 }
    doc.texts = []
    Object.assign(doc.captions!, { on: true, y: 300 })
    const tall = { ...PLAIN_TEXT, text: 'A\nB\nC', place: { ...PLAIN_TEXT.place, y: 0.3 } }
    tall.style = { ...tall.style, size: 160 }
    const t = step(addTitleAt(doc, tall, 0).res).texts[0]!
    const half = (3 * t.style.size * t.place.scale) / 2
    expect(t.place.y - half).toBeGreaterThanOrEqual(0)
    expect(t.place.y + half).toBeLessThanOrEqual(1080)
  })

  it('a joined line stays in its place when its first words are deleted', () => {
    const doc = makeDoc()
    doc.captions!.max_words = 2
    doc.captions!.words = [0, 200, 1500, 1700, 2700].map((at, i) => ({
      at,
      end: at + 200,
      text: `w${i}`,
    }))
    const joined = step(mergeCaptionLines(doc, 1))
    const left = step(deleteCaptionWords(joined, [2, 3])).captions!
    expect(groupCaptionLines(left.words, 2).map((l) => l.words.length)).toEqual([2, 1])
  })

  it('reads back the zoom it was given, and 100% is the whole picture', () => {
    const src = { w: 1920, h: 1080 }
    for (const dst of [
      { x: 0, y: 0, w: 1080, h: 1200 },
      { x: 0, y: 0, w: 1080, h: 608 },
    ]) {
      const pane = { from: 'main' as const, crop: { x: 0, y: 0, w: 1, h: 1 }, dst, radius: 0 }
      expect(paneZoomPercent(pane, src)).toBe(100)
      for (const zoom of [100, 135, 200, 350]) {
        const crop = paneCropForZoom(pane, src, zoom)
        expect(Math.abs(paneZoomPercent({ ...pane, crop }, src) - zoom)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('links a stream sound to the part it came from', () => {
    const doc = makeDoc()
    const sound = { ...doc.audio[0]!, media: 'rec', voice: true, at: 6000, in: 6000, dur: 4000 }
    expect(findSourceSegment(doc, sound)?.id).toBe('s2')
    expect(findSourceSegment(doc, { ...sound, at: 0, in: 0 })?.id).toBe('s1')
    expect(findSourceSegment(doc, { ...sound, media: 'gone' })).toBeNull()
  })

  it('knows when an edit touches a locked track', () => {
    const doc = makeDoc()
    const o = doc.overlays[0]!
    doc.tracks = [{ id: `overlay:${o.lane}`, locked: true }]
    const edit = (fn: (d: ReelDoc) => void) => {
      const next = structuredClone(doc)
      fn(next)
      return touchesLockedTrack(doc, next)
    }
    expect(edit((d) => void (d.overlays[0]!.opacity = 20))).toBe(true)
    expect(edit((d) => void d.overlays.shift())).toBe(true)
    expect(edit((d) => void (d.main[0]!.volume = 10))).toBe(false)
    // A cut in the video may still carry the items after it along.
    expect(
      edit((d) => {
        d.main[0]!.out = 5000
        d.overlays[0]!.at = 400
      }),
    ).toBe(false)
    expect(
      edit((d) => {
        d.main[0]!.out = 5000
        d.overlays[0]!.opacity = 20
      }),
    ).toBe(true)
    doc.tracks = [{ id: 'video', locked: true }]
    expect(edit((d) => void (d.main[0]!.layout.panes[0]!.radius = 40))).toBe(true)
  })

  it('an animation picked for a text with no time for it gets some', () => {
    const doc = makeDoc()
    const t = doc.texts[0]!
    t.enter = 'none'
    t.enter_dur = 0
    t.exit = 'none'
    t.exit_dur = 0
    const res = setTextProps(doc, t.id, { enter: 'fade', exit: 'fade' })
    if (!res.ok) throw new Error(res.reason)
    expect(res.doc.texts[0]!.enter_dur).toBeGreaterThan(0)
    expect(res.doc.texts[0]!.exit_dur).toBeGreaterThan(0)
    expect(validateReelDoc(res.doc)).toBeNull()
  })

  it('two open panels always fit', () => {
    for (const wantLeftWidth of [240, 340, 440])
      for (const wantRightWidth of [248, 320, 440]) {
        const w = clampSideWidths({
          shellWidth: 1000,
          leftOpen: true,
          rightDockedOpen: true,
          wantLeftWidth,
          wantRightWidth,
        })
        expect(w.leftWidth + w.rightWidth).toBeLessThanOrEqual(624)
      }
  })
})
