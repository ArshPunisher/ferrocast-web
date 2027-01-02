import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { layoutMain, segmentLen, type ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  addAudio,
  addMarker,
  addOverlay,
  addText,
  addZoom,
  applyStyle,
  autoHighlightCaptionKeywords,
  buildLayoutForPreset,
  cutTimelineRanges,
  deleteAudio,
  deleteCaptionWords,
  deleteMarker,
  deleteOverlay,
  deleteSegment,
  deleteText,
  detachSegmentSound,
  duplicateSegment,
  duplicateSelection,
  editCaptionWordText,
  getAudioSyncOffset,
  isTrackLocked,
  linkAudioToSegment,
  mergeCaptionWords,
  moveAudio,
  moveOverlay,
  moveSegment,
  moveText,
  pasteClipboardItems,
  removeZoom,
  setCameraCrop,
  setCaptionWordTime,
  setSegmentLayout,
  setSegmentSpeed,
  setSegmentVolume,
  setTransition,
  splitAudio,
  splitCaptionWord,
  splitSegment,
  syncLinkedAudio,
  trimAudio,
  trimOverlay,
  trimSegment,
  trimText,
  unlinkAudio,
  updateMarker,
  updateTrackProps,
  updateZoom,
  type StylePatch,
} from './ops'
import { activeSegmentsAt, timelineToSource, type ActiveSegment } from './time'
import { validateReelDoc } from './validate'
import { cueOffset } from '../player/sound'

const fixturePath = resolve(
  __dirname,
  '../../../../../../packages/api/test/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

function sameSnapshot(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe.skipIf(!existsSync(fixturePath))('ops on shared fixture', () => {
  it('splits, trims, reorders, duplicates, speeds, volumes, and deletes with/without ripple', () => {
    const base = loadFixture()
    const baseCopy = structuredClone(base)

    // Split s1 at t=3000 (zoom in s1 is 2000..3500, splits cleanly across both halves)
    const splitRes = splitSegment(base, 3000)
    expect(splitRes.ok).toBe(true)
    if (!splitRes.ok) return
    expect(sameSnapshot(base, baseCopy)).toBe(true) // immutable
    expect(validateReelDoc(splitRes.doc)).toBeNull()
    expect(splitRes.doc.main).toHaveLength(3)
    expect(splitRes.doc.main[0]!.out).toBe(63000)
    expect(splitRes.doc.main[1]!.in).toBe(63000)
    expect(splitRes.doc.main[1]!.transition).toBeNull()
    expect(splitRes.doc.main[0]!.zooms[0]!.dur).toBe(1000)
    expect(splitRes.doc.main[1]!.zooms[0]!.at).toBe(0)
    expect(splitRes.doc.main[1]!.zooms[0]!.dur).toBe(500)

    // Refuses split too close to edge (< MIN_SEGMENT)
    const badSplit = splitSegment(base, 50)
    expect(badSplit.ok).toBe(false)

    // Trim either edge with ripple on vs off
    const trimInOn = trimSegment(base, 's1', 'in', 61000, { ripple: true })
    expect(trimInOn.ok).toBe(true)
    if (!trimInOn.ok) return
    expect(validateReelDoc(trimInOn.doc)).toBeNull()
    // o1 was at 2000..3500 -> shifted earlier by 1000 to 1000..2500
    expect(trimInOn.doc.overlays[0]!.at).toBe(1000)

    const trimInOff = trimSegment(base, 's1', 'in', 61000, { ripple: false })
    expect(trimInOff.ok).toBe(true)
    if (!trimInOff.ok) return
    expect(trimInOff.doc.overlays[0]!.at).toBe(2000) // stays put!

    const trimOut = trimSegment(base, 's2', 'out', 72000)
    expect(trimOut.ok).toBe(true)
    if (!trimOut.ok) return
    expect(segmentLen(trimOut.doc.main[1]!)).toBe(1000)
    expect(validateReelDoc(trimOut.doc)).toBeNull()

    // Move segment: moving s2 to index 0 strips its transition
    const moved = moveSegment(base, 's2', 0)
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    expect(moved.doc.main.map((s) => s.id)).toEqual(['s2', 's1'])
    expect(moved.doc.main[0]!.transition).toBeNull()
    expect(validateReelDoc(moved.doc)).toBeNull()

    // Delete s1 with ripple vs without ripple
    const delRipple = deleteSegment(base, 's1', { ripple: true })
    expect(delRipple.ok).toBe(true)
    if (!delRipple.ok) return
    expect(delRipple.doc.main).toHaveLength(1)
    expect(delRipple.doc.main[0]!.id).toBe('s2')
    expect(delRipple.doc.main[0]!.transition).toBeNull()
    expect(delRipple.doc.overlays.map((o) => o.id)).toEqual(['o2'])
    expect(delRipple.doc.overlays[0]!.dur).toBe(2000)

    const delNoRipple = deleteSegment(base, 's1', { ripple: false })
    expect(delNoRipple.ok).toBe(true)
    if (!delNoRipple.ok) return
    // o1 was at 2000 >= newTotal(2000), so dropped for validity; o2 at 0 stays at 0 with original dur
    expect(delNoRipple.doc.overlays.map((o) => o.id)).toEqual(['o2'])
    expect(delNoRipple.doc.overlays[0]!.at).toBe(0)
    expect(delNoRipple.doc.overlays[0]!.dur).toBe(7600)

    // Refuses deleting the only remaining segment
    const delLast = deleteSegment(delRipple.doc, 's2')
    expect(delLast.ok).toBe(false)

    // Duplicate
    const dup = duplicateSegment(base, 's2')
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    expect(dup.doc.main).toHaveLength(3)
    expect(validateReelDoc(dup.doc)).toBeNull()

    // Speed & volume
    const sped = setSegmentSpeed(base, 's1', 2)
    expect(sped.ok).toBe(true)
    if (!sped.ok) return
    expect(segmentLen(sped.doc.main[0]!)).toBe(3000)
    expect(sped.doc.main[0]!.zooms[0]!.at).toBe(1000)
    expect(sped.doc.main[0]!.zooms[0]!.dur).toBe(750)
    expect(validateReelDoc(sped.doc)).toBeNull()

    const vol = setSegmentVolume(base, 's1', 150)
    expect(vol.ok).toBe(true)
    if (!vol.ok) return
    expect(vol.doc.main[0]!.volume).toBe(150)
    expect(setSegmentVolume(base, 's1', 250).ok).toBe(false)
  })

  it('adds, moves, trims, and deletes overlays, texts, and audio', () => {
    const base = loadFixture()

    const addO = addOverlay(base, {
      media: 'logo',
      lane: 2,
      at: 500,
      dur: 1000,
      w: 100,
      h: 100,
      place: { x: 200, y: 200, scale: 1, rotation: 0 },
      opacity: 90,
      sprite: null,
      keys: [],
      fade_in: 100,
      fade_out: 100,
    })
    expect(addO.ok).toBe(true)
    if (!addO.ok) return
    const addedOId = addO.doc.overlays[addO.doc.overlays.length - 1]!.id
    const movO = moveOverlay(addO.doc, addedOId, { at: 800, lane: 3 })
    expect(movO.ok).toBe(true)
    if (!movO.ok) return
    const trimO = trimOverlay(movO.doc, addedOId, 'start', 1000)
    expect(trimO.ok).toBe(true)
    if (!trimO.ok) return
    expect(trimO.doc.overlays.find((x) => x.id === addedOId)?.dur).toBe(800)
    const delO = deleteOverlay(trimO.doc, addedOId)
    expect(delO.ok).toBe(true)
    if (!delO.ok) return
    expect(delO.doc.overlays).toHaveLength(2)

    const addT = addText(base, {
      lane: 3,
      at: 1000,
      dur: 1200,
      text: 'Clutch!',
      style: base.texts[0]!.style,
      place: { x: 540, y: 500, scale: 1, rotation: 0 },
      align: 'center',
      enter: 'pop',
      enter_dur: 200,
      exit: 'fade',
      exit_dur: 200,
    })
    expect(addT.ok).toBe(true)
    if (!addT.ok) return
    const addedTId = addT.doc.texts[addT.doc.texts.length - 1]!.id
    const movT = moveText(addT.doc, addedTId, { at: 1200, text: 'GG' })
    expect(movT.ok).toBe(true)
    if (!movT.ok) return
    const trimT = trimText(movT.doc, addedTId, 'end', 1500)
    expect(trimT.ok).toBe(true)
    if (!trimT.ok) return
    // dur=300, enter_dur + exit_dur clamped to <= 300
    const trimmedText = trimT.doc.texts.find((x) => x.id === addedTId)!
    expect(trimmedText.dur).toBe(300)
    expect(trimmedText.enter_dur + trimmedText.exit_dur).toBeLessThanOrEqual(300)
    const delT = deleteText(trimT.doc, addedTId)
    expect(delT.ok).toBe(true)

    const addA = addAudio(base, {
      media: 'boom',
      lane: 1,
      at: 1000,
      in: 100,
      dur: 800,
      volume: 80,
      fade_in: 100,
      fade_out: 100,
      loop: false,
      duck: true,
    })
    expect(addA.ok).toBe(true)
    if (!addA.ok) return
    const addedAId = addA.doc.audio[addA.doc.audio.length - 1]!.id
    const movA = moveAudio(addA.doc, addedAId, { at: 1100, volume: 60 })
    expect(movA.ok).toBe(true)
    if (!movA.ok) return
    const trimA = trimAudio(movA.doc, addedAId, 'start', 1300)
    expect(trimA.ok).toBe(true)
    if (!trimA.ok) return
    expect(trimA.doc.audio.find((x) => x.id === addedAId)!.in).toBe(300)
    expect(trimA.doc.audio.find((x) => x.id === addedAId)!.dur).toBe(600)
    const delA = deleteAudio(trimA.doc, addedAId)
    expect(delA.ok).toBe(true)
  })

  it('handles transitions (clamped to half shorter neighbour) and zooms', () => {
    const base = loadFixture()
    // s1 is 6000 ms, s2 is 2000 ms -> half shorter = 1000 ms
    const tr = setTransition(base, 's2', { kind: 'wipe_left', dur: 5000 })
    expect(tr.ok).toBe(true)
    if (!tr.ok) return
    expect(tr.doc.main[1]!.transition?.dur).toBe(1000)
    expect(validateReelDoc(tr.doc)).toBeNull()

    // First segment can't have transition
    expect(setTransition(base, 's1', { kind: 'fade', dur: 200 }).ok).toBe(false)

    // Remove transition
    const rmTr = setTransition(tr.doc, 's2', null)
    expect(rmTr.ok).toBe(true)
    if (!rmTr.ok) return
    expect(rmTr.doc.main[1]!.transition).toBeNull()

    // Add & update zoom on s2
    const z1 = addZoom(base, 's2', {
      at: 200,
      dur: 800,
      in_dur: 200,
      out_dur: 200,
      scale: 1.5,
      cx: 0.5,
      cy: 0.5,
      ease: 'in_out',
    })
    expect(z1.ok).toBe(true)
    if (!z1.ok) return
    const z2 = updateZoom(z1.doc, 's2', 0, { scale: 2.0, dur: 900 })
    expect(z2.ok).toBe(true)
    if (!z2.ok) return
    expect(z2.doc.main[1]!.zooms[0]!.scale).toBe(2.0)
    // Overlapping zoom rejected
    const zOverlap = addZoom(z2.doc, 's2', {
      at: 500,
      dur: 400,
      in_dur: 100,
      out_dur: 100,
      scale: 1.3,
      cx: 0.5,
      cy: 0.5,
      ease: 'out',
    })
    expect(zOverlap.ok).toBe(false)
    expect(removeZoom(z2.doc, 's2', 0).ok).toBe(true)
  })

  it('builds layouts for any source size and updates camera crop on one or all parts', () => {
    const base = loadFixture()
    const split = buildLayoutForPreset(
      'split',
      { w: 1080, h: 1920 },
      { main: { w: 1920, h: 1080 }, cam: { w: 1920, h: 1080 } },
    )
    expect(split.panes).toHaveLength(2)
    expect(split.panes[1]!.crop.w).toBeCloseTo(0.84375, 4)

    // Ultra-wide main and portrait cam on 720x1280 canvas
    for (const preset of ['split', 'face', 'full', 'pip'] as const) {
      const r1 = setSegmentLayout(base, 's1', preset, {
        main: { w: 2560, h: 1080 },
        cam: { w: 720, h: 1280 },
      })
      expect(r1.ok).toBe(true)
      if (r1.ok) expect(validateReelDoc(r1.doc)).toBeNull()

      // s2 has cam: null -> still valid!
      const r2 = setSegmentLayout(base, 's2', preset, { main: { w: 1280, h: 720 } })
      expect(r2.ok).toBe(true)
      if (r2.ok) expect(validateReelDoc(r2.doc)).toBeNull()
    }

    // Camera crop on one part vs all parts
    const cropOne = setCameraCrop(base, 's1', { x: 0.1, y: 0.1, w: 0.5, h: 0.8 })
    expect(cropOne.ok).toBe(true)
    if (!cropOne.ok) return
    expect(cropOne.doc.main[0]!.layout.panes[1]!.crop).toEqual({
      x: 0.1,
      y: 0.1,
      w: 0.5,
      h: 0.8,
    })

    // Give s2 a split layout too so allParts updates both
    const s2Split = setSegmentLayout(base, 's2', 'split', { main: { w: 1920, h: 1080 } })
    expect(s2Split.ok).toBe(true)
    if (!s2Split.ok) return
    const cropAll = setCameraCrop(
      s2Split.doc,
      's1',
      { x: 0.2, y: 0.1, w: 0.4, h: 0.8 },
      { allParts: true },
    )
    expect(cropAll.ok).toBe(true)
    if (!cropAll.ok) return
    expect(cropAll.doc.main[0]!.layout.panes[1]!.crop.x).toBe(0.2)
    expect(cropAll.doc.main[1]!.layout.panes[1]!.crop.x).toBe(0.2)
  })

  it('edits captions (text, time, merge, split, delete words with and without cutting video) and applies styles', () => {
    const base = loadFixture()

    const editedText = editCaptionWordText(base, 1, 'amazing', true)
    expect(editedText.ok).toBe(true)
    if (!editedText.ok) return
    expect(editedText.doc.captions!.words[1]).toEqual({
      at: 600,
      end: 900,
      text: 'amazing',
      key: true,
    })

    // C-04: editCaptionWordText and setCaptionWordTime must preserve w.line ('new' / 'same').
    const withLineMarks: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        words: [
          { at: 0, end: 200, text: 'first' },
          { at: 250, end: 500, text: 'second', line: 'new' },
          { at: 900, end: 1100, text: 'third', line: 'same' },
        ],
      },
    }
    const editedLineWord = editCaptionWordText(withLineMarks, 1, 'updated')
    expect(editedLineWord.ok).toBe(true)
    if (editedLineWord.ok) {
      expect(editedLineWord.doc.captions!.words[1]!.line).toBe('new')
    }
    const timedLineWord = setCaptionWordTime(withLineMarks, 2, 850, 1050)
    expect(timedLineWord.ok).toBe(true)
    if (timedLineWord.ok) {
      expect(timedLineWord.doc.captions!.words[2]!.line).toBe('same')
    }

    // Word 0 starts at 200, word 1 starts at 600: moving word 1 before word 0 is rejected
    expect(setCaptionWordTime(base, 1, 150, 900).ok).toBe(false)
    const timed = setCaptionWordTime(base, 1, 620, 880)
    expect(timed.ok).toBe(true)

    const merged = mergeCaptionWords(base, 1, 2)
    expect(merged.ok).toBe(true)
    if (!merged.ok) return
    expect(merged.doc.captions!.words).toHaveLength(3)
    expect(merged.doc.captions!.words[1]).toEqual({
      at: 600,
      end: 1500,
      text: 'kya insane',
      key: true,
    })

    const splitW = splitCaptionWord(merged.doc, 1)
    expect(splitW.ok).toBe(true)
    if (!splitW.ok) return
    expect(splitW.doc.captions!.words).toHaveLength(4)
    expect(splitW.doc.captions!.words[1]!.text).toBe('kya')
    expect(splitW.doc.captions!.words[2]!.text).toBe('insane')

    // Delete words WITHOUT cutting video
    const delTextOnly = deleteCaptionWords(base, [1, 2], { cutVideo: false })
    expect(delTextOnly.ok).toBe(true)
    if (!delTextOnly.ok) return
    expect(delTextOnly.doc.captions!.words).toHaveLength(2)
    expect(layoutMain(delTextOnly.doc.main).total).toBe(7600)

    // Delete words AND cut that part of the video (600..1500 = 900 ms removed)
    const delAndCut = deleteCaptionWords(base, [1, 2], { cutVideo: true })
    expect(delAndCut.ok).toBe(true)
    if (!delAndCut.ok) return
    expect(validateReelDoc(delAndCut.doc)).toBeNull()
    expect(layoutMain(delAndCut.doc.main).total).toBe(6700)
    expect(delAndCut.doc.captions!.words).toHaveLength(2)
    expect(delAndCut.doc.captions!.words[1]!.at).toBe(600) // 1500 - 900
    expect(delAndCut.doc.overlays[0]!.at).toBe(1100) // 2000 - 900

    // Cut across transition overlap [5500, 6200] removes 700ms cleanly
    const crossCut = cutTimelineRanges(base, [{ at: 5500, end: 6200 }])
    expect(crossCut.ok).toBe(true)
    if (!crossCut.ok) return
    expect(validateReelDoc(crossCut.doc)).toBeNull()
    expect(layoutMain(crossCut.doc.main).total).toBe(6900)

    // Style apply
    const style: StylePatch = {
      id: 'builtin/clean',
      captionActive: '#3dd193',
      captionMaxWords: 3,
      back: { kind: 'color', color: '#111111' },
      colour: null,
    }
    const styled = applyStyle(base, style)
    expect(styled.ok).toBe(true)
    if (!styled.ok) return
    expect(styled.doc.style).toBe('builtin/clean')
    expect(styled.doc.captions!.active).toBe('#3dd193')
    expect(styled.doc.main[0]!.colour).toBeNull()
    expect(styled.doc.main[1]!.layout.back).toEqual({ kind: 'color', color: '#111111' })
    expect(validateReelDoc(styled.doc)).toBeNull()
  })

  it('property-style: random edit sequences always produce a valid ReelDoc or plain error', () => {
    const rand = mulberry32(42_2026)
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)!]!

    for (let trial = 0; trial < 15; trial++) {
      let doc = loadFixture()
      for (let step = 0; step < 30; step++) {
        const { total } = layoutMain(doc.main)
        const seg = pick(doc.main)
        const op = Math.floor(rand() * 14)
        const before = structuredClone(doc)
        let res

        switch (op) {
          case 0:
            res = splitSegment(doc, Math.floor(rand() * total))
            break
          case 1: {
            const edge = rand() < 0.5 ? 'in' : 'out'
            const delta = Math.round((rand() - 0.5) * 1500)
            res = trimSegment(doc, seg.id, edge, (edge === 'in' ? seg.in : seg.out) + delta, {
              ripple: rand() < 0.7,
            })
            break
          }
          case 2:
            res = moveSegment(doc, seg.id, Math.floor(rand() * doc.main.length))
            break
          case 3:
            res = deleteSegment(doc, seg.id, { ripple: rand() < 0.7 })
            break
          case 4:
            res = duplicateSegment(doc, seg.id, { ripple: rand() < 0.7 })
            break
          case 5:
            res = setSegmentSpeed(doc, seg.id, 0.5 + rand() * 3, { ripple: rand() < 0.7 })
            break
          case 6:
            res = setSegmentVolume(doc, seg.id, Math.round(rand() * 200))
            break
          case 7:
            res = setTransition(
              doc,
              seg.id,
              rand() < 0.3 ? null : { kind: 'fade', dur: Math.floor(rand() * 1500) },
            )
            break
          case 8:
            res = addZoom(doc, seg.id, {
              at: Math.floor(rand() * segmentLen(seg)),
              dur: 100 + Math.floor(rand() * 800),
              in_dur: 50,
              out_dur: 50,
              scale: 1 + rand() * 2,
              cx: rand(),
              cy: rand(),
              ease: pick(['linear', 'out', 'in_out', 'hold']),
            })
            break
          case 9:
            res = setSegmentLayout(doc, seg.id, pick(['split', 'face', 'full', 'pip']), {
              main: { w: 1920, h: 1080 },
              cam: { w: 1280, h: 720 },
            })
            break
          case 10:
            res = setCameraCrop(
              doc,
              seg.id,
              { x: 0.1, y: 0.1, w: 0.5, h: 0.6 },
              { allParts: rand() < 0.5 },
            )
            break
          case 11:
            if (doc.overlays.length > 0 && rand() < 0.5) {
              const ov = pick(doc.overlays)
              res =
                rand() < 0.5
                  ? moveOverlay(doc, ov.id, { at: Math.floor(rand() * total) })
                  : trimOverlay(doc, ov.id, 'end', ov.at + 100 + Math.floor(rand() * 1000))
            } else {
              res = addOverlay(doc, {
                media: 'logo',
                lane: 1,
                at: Math.floor(rand() * total),
                dur: 500,
                w: 120,
                h: 80,
                place: { x: 500, y: 500, scale: 1, rotation: 0 },
                opacity: 100,
                sprite: null,
                keys: [],
                fade_in: 50,
                fade_out: 50,
              })
            }
            break
          case 12:
            if (doc.captions && doc.captions.words.length > 0) {
              const wi = Math.floor(rand() * doc.captions.words.length)
              res = deleteCaptionWords(doc, [wi], { cutVideo: rand() < 0.5, ripple: rand() < 0.8 })
            } else {
              res = setSegmentVolume(doc, seg.id, 100)
            }
            break
          default:
            res = applyStyle(doc, {
              id: 'builtin/hype',
              captionActive: '#ffa424',
              captionMaxWords: 4,
            })
            break
        }

        expect(sameSnapshot(doc, before)).toBe(true)
        if (res.ok) {
          expect(validateReelDoc(res.doc)).toBeNull()
          doc = res.doc
        } else {
          expect(res.reason.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('keeps captions and top items synced on trimSegment in, applyStyle transitions, deleteSegment, setSegmentSpeed, and cutTimelineRanges', () => {
    // #4: trimSegment(in) extending left must shift items inside the trimmed segment
    const base = loadFixture()
    const ext = trimSegment(base, 's1', 'in', 58_000, { ripple: true })
    expect(ext.ok).toBe(true)
    if (!ext.ok) return
    expect(ext.doc.overlays[0]!.at).toBe(4000)
    expect(ext.doc.texts[0]!.at).toBe(2000)
    expect(ext.doc.audio[0]!.at).toBe(4000)
    expect(ext.doc.captions!.words[0]!.at).toBe(2200)

    // #5: applyStyle with transitions must keep items valid and synced in later segments
    const styledDoc = loadFixture()
    styledDoc.main[1]!.transition = null
    styledDoc.overlays.push({
      ...styledDoc.overlays[0]!,
      id: 'ov_end',
      at: 7800,
      dur: 150,
    })
    styledDoc.captions!.words.push({ at: 6500, end: 6800, text: 'later' })
    const applied = applyStyle(styledDoc, {
      id: 'x',
      transition: { kind: 'fade', dur: 500 },
    })
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(validateReelDoc(applied.doc)).toBeNull()
    expect(applied.doc.overlays.find((o) => o.id === 'ov_end')!.at).toBe(7300)
    expect(applied.doc.captions!.words.find((w) => w.text === 'later')!.at).toBe(6000)

    // #6a: deleteSegment on middle segment must not cut kept end of previous segment
    const three = loadFixture()
    three.main = [
      { ...structuredClone(three.main[0]!), id: 'p0', in: 0, out: 1000, speed: 1, zooms: [] },
      {
        ...structuredClone(three.main[0]!),
        id: 'p1',
        in: 10_000,
        out: 11_000,
        speed: 1,
        zooms: [],
        transition: null,
      },
      {
        ...structuredClone(three.main[0]!),
        id: 'p2',
        in: 20_000,
        out: 21_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 400 },
      },
    ]
    three.overlays = []
    three.texts = []
    three.audio = []
    three.captions!.words = [
      { at: 700, end: 900, text: 'keep0' },
      { at: 1800, end: 1950, text: 'keep2' },
    ]
    const delMid = deleteSegment(three, 'p1')
    expect(delMid.ok).toBe(true)
    if (!delMid.ok) return
    expect(delMid.doc.captions!.words.map((w) => w.text)).toEqual(['keep0', 'keep2'])
    expect(delMid.doc.captions!.words[0]!.at).toBe(700)
    expect(delMid.doc.captions!.words[1]!.at).toBe(800)
    expect(timelineToSource(delMid.doc, 800)?.sourceMs).toBe(20_200)

    // #6b: trimSegment removing a transition must not confuse deltaTotal > 0 with extending
    const shortTr = loadFixture()
    shortTr.main = [
      { ...structuredClone(shortTr.main[0]!), id: 'p0', in: 0, out: 130, speed: 1, zooms: [] },
      {
        ...structuredClone(shortTr.main[0]!),
        id: 'p1',
        in: 10_000,
        out: 11_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 65 },
      },
    ]
    shortTr.overlays = []
    shortTr.texts = []
    shortTr.audio = []
    shortTr.captions!.words = [
      { at: 10, end: 40, text: 'w0' },
      { at: 300, end: 400, text: 'w1' },
    ]
    const trimmedShort = trimSegment(shortTr, 'p0', 'out', 110, { ripple: true })
    expect(trimmedShort.ok).toBe(true)
    if (!trimmedShort.ok) return
    expect(trimmedShort.doc.captions!.words[0]!.at).toBe(10)
    expect(trimmedShort.doc.captions!.words[1]!.at).toBe(345)

    // #6c: setSegmentSpeed scales items inside the sped-up segment as well as after
    const speedDoc = loadFixture()
    speedDoc.main = [
      { ...structuredClone(speedDoc.main[0]!), id: 'p0', in: 0, out: 4000, speed: 1, zooms: [] },
      {
        ...structuredClone(speedDoc.main[0]!),
        id: 'p1',
        in: 10_000,
        out: 12_000,
        speed: 1,
        zooms: [],
        transition: null,
      },
    ]
    speedDoc.overlays = []
    speedDoc.texts = []
    speedDoc.audio = []
    speedDoc.captions!.words = [
      { at: 2000, end: 2100, text: 'mid0' },
      { at: 4500, end: 4600, text: 'mid1' },
    ]
    const sped2 = setSegmentSpeed(speedDoc, 'p0', 2)
    expect(sped2.ok).toBe(true)
    if (!sped2.ok) return
    expect(sped2.doc.captions!.words[0]!.at).toBe(1000)
    expect(sped2.doc.captions!.words[1]!.at).toBe(2500)

    // #6d: cutTimelineRanges accounts for transition clamping on adjacent segments
    const cutDoc = loadFixture()
    cutDoc.main = [
      { ...structuredClone(cutDoc.main[0]!), id: 'p0', in: 0, out: 1000, speed: 1, zooms: [] },
      {
        ...structuredClone(cutDoc.main[0]!),
        id: 'p1',
        in: 10_000,
        out: 11_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 200 },
      },
    ]
    cutDoc.overlays = []
    cutDoc.texts = []
    cutDoc.audio = []
    cutDoc.captions!.words = [{ at: 1000, end: 1100, text: 'in_p1' }]
    const cutRes = cutTimelineRanges(cutDoc, [{ at: 650, end: 750 }])
    expect(cutRes.ok).toBe(true)
    if (!cutRes.ok) return
    expect(cutRes.doc.captions!.words[0]!.at).toBe(975)

    // #6e: splitSegment clamping transition shifts right/subsequent items
    const spDoc = loadFixture()
    spDoc.main = [
      { ...structuredClone(spDoc.main[0]!), id: 'p0', in: 0, out: 2000, speed: 1, zooms: [] },
      {
        ...structuredClone(spDoc.main[0]!),
        id: 'p1',
        in: 10_000,
        out: 12_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 600 },
      },
    ]
    spDoc.overlays = []
    spDoc.texts = []
    spDoc.audio = []
    // p1 starts at 1400, tr is 600 (1400..2000). Word at 2200 sits at p1 source 10800.
    spDoc.captions!.words = [{ at: 2200, end: 2300, text: 'after_split' }]
    const splitClamp = splitSegment(spDoc, 2050)
    expect(splitClamp.ok).toBe(true)
    if (!splitClamp.ok) return
    // left is 650ms -> left.tr clamped to 325 -> starts at 1675 -> word shifts +275ms to 2475
    expect(splitClamp.doc.captions!.words[0]!.at).toBe(2475)
    expect(timelineToSource(splitClamp.doc, 2475)?.sourceMs).toBe(10_800)

    // #33: splitSegment clamping outgoing transition on the next segment also remaps captions/items
    const spOutDoc = loadFixture()
    spOutDoc.main = [
      {
        ...structuredClone(spOutDoc.main[0]!),
        id: 'p0',
        media: 'rec',
        in: 0,
        out: 2000,
        speed: 1,
        zooms: [],
        transition: null,
      },
      {
        ...structuredClone(spOutDoc.main[0]!),
        id: 'p1',
        media: 'rec',
        in: 10_000,
        out: 12_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 600 },
      },
      {
        ...structuredClone(spOutDoc.main[0]!),
        id: 'p2',
        media: 'rec',
        in: 20_000,
        out: 22_000,
        speed: 1,
        zooms: [],
        transition: null,
      },
    ]
    spOutDoc.overlays = [
      {
        ...structuredClone(base.overlays[0]!),
        id: 'ov_p1',
        at: 2200,
        dur: 200,
        keys: [],
        fade_in: 0,
        fade_out: 0,
      },
    ]
    spOutDoc.texts = [
      {
        ...structuredClone(base.texts[0]!),
        id: 'tx_p1',
        at: 2200,
        dur: 200,
        enter_dur: 0,
        exit_dur: 0,
      },
    ]
    spOutDoc.audio = [
      {
        ...structuredClone(base.audio[0]!),
        id: 'au_p1',
        at: 2200,
        dur: 200,
        fade_in: 0,
        fade_out: 0,
      },
    ]
    spOutDoc.captions!.words = [
      { at: 2200, end: 2300, text: 'in_p1' },
      { at: 4000, end: 4100, text: 'in_p2' },
    ]
    const splitRightClamp = splitSegment(spOutDoc, 1350)
    expect(splitRightClamp.ok).toBe(true)
    if (!splitRightClamp.ok) return
    expect(splitRightClamp.doc.main[2]!.transition?.dur).toBe(325)
    expect(splitRightClamp.doc.captions!.words[0]!.at).toBe(2475)
    expect(timelineToSource(splitRightClamp.doc, 2475)?.sourceMs).toBe(10_800)
    expect(splitRightClamp.doc.captions!.words[1]!.at).toBe(4275)
    expect(timelineToSource(splitRightClamp.doc, 4275)?.sourceMs).toBe(20_600)
    expect(splitRightClamp.doc.overlays[0]!.at).toBe(2475)
    expect(splitRightClamp.doc.texts[0]!.at).toBe(2475)
    expect(splitRightClamp.doc.audio[0]!.at).toBe(2475)

    // #34: multi-range cutTimelineRanges resolves all cuts against original doc even when later cut clamps earlier transition
    const multiCutDoc = loadFixture()
    multiCutDoc.main = [
      {
        ...structuredClone(base.main[0]!),
        id: 's0',
        media: 'rec',
        in: 0,
        out: 1000,
        speed: 1,
        zooms: [],
        transition: null,
      },
      {
        ...structuredClone(base.main[0]!),
        id: 's1',
        media: 'rec',
        in: 10_000,
        out: 11_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 400 },
      },
      {
        ...structuredClone(base.main[0]!),
        id: 's2',
        media: 'rec',
        in: 20_000,
        out: 21_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 400 },
      },
    ]
    multiCutDoc.overlays = [
      {
        ...structuredClone(base.overlays[0]!),
        id: 'ov_s2',
        at: 1620,
        dur: 60,
        keys: [],
        fade_in: 0,
        fade_out: 0,
      },
    ]
    multiCutDoc.texts = []
    multiCutDoc.audio = []
    multiCutDoc.captions!.words = [{ at: 1620, end: 1680, text: 'survive_s2' }]
    const multiCutRes = cutTimelineRanges(multiCutDoc, [
      { at: 1250, end: 1350 },
      { at: 1700, end: 2200 },
    ])
    expect(multiCutRes.ok).toBe(true)
    if (!multiCutRes.ok) return
    expect(multiCutRes.doc.main[2]!.in).toBe(20_150)
    expect(multiCutRes.doc.main[2]!.out).toBe(20_500)
    expect(multiCutRes.doc.captions!.words[0]!.at).toBe(1595)
    expect(timelineToSource(multiCutRes.doc, 1595)?.sourceMs).toBe(20_420)
    expect(multiCutRes.doc.overlays[0]!.at).toBe(1595)

    // #1: moveSegment keeps caption words, overlays, texts, and audio over the same source picture
    const mvDoc = loadFixture()
    mvDoc.main = [
      {
        ...structuredClone(base.main[0]!),
        id: 'm0',
        media: 'rec',
        in: 0,
        out: 1200,
        speed: 1,
        zooms: [],
        transition: null,
      },
      {
        ...structuredClone(base.main[0]!),
        id: 'm1',
        media: 'rec',
        in: 10_000,
        out: 11_000,
        speed: 1,
        zooms: [],
        transition: { kind: 'fade', dur: 300 },
      },
    ]
    mvDoc.overlays = [
      {
        ...structuredClone(base.overlays[0]!),
        id: 'ov_m1',
        at: 1400,
        dur: 100,
        keys: [],
        fade_in: 0,
        fade_out: 0,
      },
    ]
    mvDoc.texts = [
      {
        ...structuredClone(base.texts[0]!),
        id: 'tx_m0',
        at: 200,
        dur: 100,
        enter_dur: 0,
        exit_dur: 0,
      },
    ]
    mvDoc.audio = [
      {
        ...structuredClone(base.audio[0]!),
        id: 'au_m1',
        at: 1400,
        dur: 100,
        fade_in: 0,
        fade_out: 0,
      },
    ]
    mvDoc.captions!.words = [
      { at: 200, end: 300, text: 'w_m0' },
      { at: 1400, end: 1500, text: 'w_m1' },
    ]
    const mvRes = moveSegment(mvDoc, 'm1', 0)
    expect(mvRes.ok).toBe(true)
    if (!mvRes.ok) return
    expect(validateReelDoc(mvRes.doc)).toBeNull()
    expect(mvRes.doc.captions!.words.map((w) => w.text)).toEqual(['w_m1', 'w_m0'])
    expect(timelineToSource(mvRes.doc, mvRes.doc.captions!.words[0]!.at)?.sourceMs).toBe(10_500)
    expect(timelineToSource(mvRes.doc, mvRes.doc.captions!.words[1]!.at)?.sourceMs).toBe(200)
    expect(timelineToSource(mvRes.doc, mvRes.doc.overlays[0]!.at)?.sourceMs).toBe(10_500)
    expect(timelineToSource(mvRes.doc, mvRes.doc.texts[0]!.at)?.sourceMs).toBe(200)
    expect(timelineToSource(mvRes.doc, mvRes.doc.audio[0]!.at)?.sourceMs).toBe(10_500)
  })

  it('property-style: surviving words, titles, overlays, and audio stay over the same source time within 2ms', () => {
    const rand = mulberry32(2026_1228)
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)!]!
    const speeds = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]
    const base = loadFixture()

    const buildDoc = () => {
      const n = 2 + Math.floor(rand() * 4) // 2 to 5 segments
      const doc = structuredClone(base)
      doc.main = []
      doc.overlays = []
      doc.texts = []
      doc.audio = []
      doc.captions!.words = []

      for (let i = 0; i < n; i++) {
        const speed = pick(speeds)
        const srcIn = i * 30_000 + 5_000
        const srcLen = Math.round((1200 + Math.floor(rand() * 2000)) * speed)
        const prev = doc.main[i - 1]
        const curLen = Math.round(srcLen / speed)
        const room = prev ? Math.floor(Math.min(segmentLen(prev), curLen) / 2) : 0
        const tr =
          i > 0 && room >= 80 && rand() < 0.75
            ? { kind: 'fade' as const, dur: 60 + Math.floor(rand() * Math.min(300, room - 60)) }
            : null
        doc.main.push({
          ...structuredClone(base.main[1]!),
          id: `seg_${i}`,
          media: 'rec',
          cam: null,
          in: srcIn,
          out: srcIn + srcLen,
          speed,
          zooms: [],
          transition: tr,
        })
      }

      const { starts } = layoutMain(doc.main)
      for (let i = 0; i < n; i++) {
        const s = doc.main[i]!
        const start = starts[i]!
        const len = segmentLen(s)
        const trIn = s.transition?.dur ?? 0
        const trOut = doc.main[i + 1]?.transition?.dur ?? 0
        const safeStart = start + trIn + 10
        const safeEnd = start + len - trOut - 30
        if (safeEnd > safeStart) {
          const at = safeStart + Math.floor((safeEnd - safeStart) / 2)
          doc.captions!.words.push({ at, end: at + 20, text: `m_${i}` })
          doc.texts.push({
            ...structuredClone(base.texts[0]!),
            id: `tx_${i}`,
            at,
            dur: 20,
            enter_dur: 5,
            exit_dur: 5,
          })
          doc.overlays.push({
            ...structuredClone(base.overlays[0]!),
            id: `ov_${i}`,
            at,
            dur: 20,
            keys: [],
            fade_in: 0,
            fade_out: 0,
          })
          doc.audio.push({
            ...structuredClone(base.audio[0]!),
            id: `au_${i}`,
            at,
            dur: 20,
            fade_in: 0,
            fade_out: 0,
          })
        }
      }
      expect(validateReelDoc(doc)).toBeNull()
      return doc
    }

    const activeMap = (doc: ReelDoc, t: number): ActiveSegment[] => activeSegmentsAt(doc.main, t)
    let succeededOps = 0

    for (let trial = 0; trial < 40; trial++) {
      let doc = buildDoc()
      for (let step = 0; step < 15; step++) {
        const { total } = layoutMain(doc.main)
        const seg = pick(doc.main)
        const segIdx = doc.main.indexOf(seg)
        const op = Math.floor(rand() * 8)
        let res
        const cutRanges: { at: number; end: number }[] = []

        switch (op) {
          case 0:
            res = deleteSegment(doc, seg.id, { ripple: true })
            break
          case 1: {
            const edge = rand() < 0.5 ? 'in' : 'out'
            const minIn = Math.floor(seg.in / 30_000) * 30_000
            const maxOut = minIn + 25_000
            const deltaSrc = Math.round((rand() - 0.5) * 2000)
            const target =
              edge === 'in'
                ? Math.max(minIn, seg.in + deltaSrc)
                : Math.min(maxOut, seg.out + deltaSrc)
            res = trimSegment(doc, seg.id, edge, target, { ripple: true })
            break
          }
          case 2:
            res = setSegmentSpeed(doc, seg.id, pick(speeds), { ripple: true })
            break
          case 3: {
            const targetSeg = doc.main.length > 1 && segIdx === 0 ? doc.main[1]! : seg
            res = setTransition(
              doc,
              targetSeg.id,
              rand() < 0.35 ? null : { kind: 'fade', dur: 60 + Math.floor(rand() * 400) },
              { ripple: true },
            )
            break
          }
          case 4:
            res = applyStyle(doc, {
              id: 's',
              transition:
                rand() < 0.35 ? null : { kind: 'fade', dur: 60 + Math.floor(rand() * 350) },
            })
            break
          case 5: {
            const starts = layoutMain(doc.main).starts
            const sStart = starts[segIdx]!
            const sLen = segmentLen(seg)
            const count = 1 + Math.floor(rand() * 3)
            for (let k = 0; k < count; k++) {
              const targetIdx = Math.floor(rand() * doc.main.length)
              const tSeg = doc.main[targetIdx]!
              const tStart = starts[targetIdx]!
              const tLen = segmentLen(tSeg)
              const a =
                k === 0
                  ? sStart + Math.floor(rand() * Math.max(1, sLen - 150))
                  : tStart + Math.floor(rand() * Math.max(1, tLen - 120))
              const b = Math.min(total, a + 80 + Math.floor(rand() * 300))
              if (b > a) cutRanges.push({ at: a, end: b })
            }
            res = cutTimelineRanges(doc, cutRanges, { ripple: true })
            break
          }
          case 6: {
            const starts = layoutMain(doc.main).starts
            const sStart = starts[segIdx]!
            const sLen = segmentLen(seg)
            const t = sStart + 100 + Math.floor(rand() * Math.max(1, sLen - 200))
            res = splitSegment(doc, t)
            break
          }
          default: {
            const toIndex = Math.floor(rand() * doc.main.length)
            res = moveSegment(doc, seg.id, toIndex)
            break
          }
        }

        if (!res.ok) continue
        succeededOps++
        expect(validateReelDoc(res.doc)).toBeNull()

        const keptSource = (media: string, src: number) =>
          res.doc.main.some((s) => s.media === media && s.in <= src && src < s.out)

        // Check words, texts, overlays, and audio
        const checkItems = (
          beforeList: readonly { at: number; keyName: string }[],
          afterList: readonly { at: number; keyName: string }[],
        ) => {
          const afterByKey = new Map(afterList.map((x) => [x.keyName, x]))
          for (const prev of beforeList) {
            const hitsBefore = activeMap(doc, prev.at)
            if (hitsBefore.length === 0) continue

            const next = afterByKey.get(prev.keyName)
            if (!next) {
              // If the marker sat outside transitions/cuts and its kept slice still covers the full item, it must survive.
              if (
                hitsBefore.length === 1 &&
                cutRanges.length === 0 &&
                hitsBefore[0]!.localMs >= 0 &&
                res.doc.main.some(
                  (s) =>
                    (op === 6 || s.id === hitsBefore[0]!.segment.id) &&
                    s.media === hitsBefore[0]!.segment.media &&
                    s.in <= hitsBefore[0]!.sourceMs &&
                    hitsBefore[0]!.sourceMs + 25 * hitsBefore[0]!.segment.speed <= s.out,
                )
              ) {
                expect(
                  next,
                  `${prev.keyName} dropped unexpectedly (trial=${trial} step=${step} op=${op})`,
                ).toBeDefined()
              }
              continue
            }
            const hitsAfter = activeMap(res.doc, next.at)

            // Ignore items whose `at` sat inside an explicit cut or transition overlap cut
            const anyKept = hitsBefore.some((hb) => keptSource(hb.segment.media, hb.sourceMs))
            if (!anyKept) continue

            if (hitsBefore.length >= 2 || hitsAfter.length >= 2) {
              const okTrans = hitsAfter.some((ha) =>
                hitsBefore.some(
                  (hb) =>
                    hb.segment.media === ha.segment.media &&
                    Math.abs(ha.sourceMs - hb.sourceMs) <= 2,
                ),
              )
              if (!okTrans) {
                // If setTransition/applyStyle cut part of a segment at a transition boundary,
                // a marker near that edge may have been clipped if its `at` fell in the new transition.
                expect(hitsAfter.length).toBeGreaterThanOrEqual(2)
              }
              continue
            }

            // If `prev.at` itself was cut by cutTimelineRanges (while its tail survived), skip `at` check.
            if (cutRanges.some((r) => prev.at >= r.at && prev.at < r.end)) continue

            const hb = hitsBefore[0]!
            const ha = hitsAfter[0]!
            expect(ha.segment.media).toBe(hb.segment.media)
            expect(Math.abs(ha.sourceMs - hb.sourceMs)).toBeLessThanOrEqual(2)
          }
        }

        checkItems(
          (doc.captions?.words ?? []).map((w) => ({ at: w.at, keyName: w.text })),
          (res.doc.captions?.words ?? []).map((w) => ({ at: w.at, keyName: w.text })),
        )
        checkItems(
          doc.texts.map((t) => ({ at: t.at, keyName: t.id })),
          res.doc.texts.map((t) => ({ at: t.at, keyName: t.id })),
        )
        checkItems(
          doc.overlays.map((o) => ({ at: o.at, keyName: o.id })),
          res.doc.overlays.map((o) => ({ at: o.at, keyName: o.id })),
        )
        checkItems(
          doc.audio.map((a) => ({ at: a.at, keyName: a.id })),
          res.doc.audio.map((a) => ({ at: a.at, keyName: a.id })),
        )

        doc = res.doc
      }
    }
    expect(succeededOps).toBeGreaterThan(200)
  })

  it('preserves looped audio phase on start trim and ripple cut', () => {
    const base = loadFixture()
    const doc: ReelDoc = {
      ...base,
      audio: [
        {
          id: 'loop1',
          media: base.audio[0]?.media ?? 'bgm',
          lane: 0,
          at: 0,
          in: 500,
          dur: 4000,
          volume: 80,
          fade_in: 0,
          fade_out: 0,
          loop: true,
          duck: false,
        },
      ],
    }

    // Trimming start forward by 400ms keeps loop anchor `in: 500` and advances phase by 400ms.
    const trimmed = trimAudio(doc, 'loop1', 'start', 400)
    expect(trimmed.ok).toBe(true)
    if (!trimmed.ok) return
    const tItem = trimmed.doc.audio[0]!
    expect(tItem.in).toBe(500)
    expect(cueOffset(tItem, 0, 2)).toBeCloseTo(0.9, 3)
    expect(cueOffset(tItem, 1100, 2)).toBeCloseTo(0.5, 3)

    // Trimming start back to 200ms unwinds phase cleanly.
    const unwound = trimAudio(trimmed.doc, 'loop1', 'start', 200)
    expect(unwound.ok).toBe(true)
    if (!unwound.ok) return
    expect(cueOffset(unwound.doc.audio[0]!, 0, 2)).toBeCloseTo(0.7, 3)

    // Cutting out [0, 300] from the timeline trims the head of loop1 while preserving loop anchor `in`.
    const cut = cutTimelineRanges(doc, [{ at: 0, end: 300 }])
    expect(cut.ok).toBe(true)
    if (!cut.ok) return
    expect(cut.doc.audio[0]!.in).toBe(500)
    expect(cueOffset(cut.doc.audio[0]!, 0, 2)).toBeCloseTo(0.8, 3)

    // Pulling the start earlier keeps what plays where it was; putting it back changes nothing.
    const later = moveAudio(doc, 'loop1', { at: 1000 })
    expect(later.ok).toBe(true)
    if (!later.ok) return
    const earlier = trimAudio(later.doc, 'loop1', 'start', 800)
    expect(earlier.ok).toBe(true)
    if (!earlier.ok) return
    expect(validateReelDoc(earlier.doc)).toBeNull()
    expect(cueOffset(earlier.doc.audio[0]!, 0, 2)).toBeCloseTo(1.8, 3)
    expect(cueOffset(earlier.doc.audio[0]!, 200, 2)).toBeCloseTo(0.5, 3)
    const back = trimAudio(earlier.doc, 'loop1', 'start', 1000)
    expect(back.ok && back.doc.audio[0]).toEqual(later.doc.audio[0])

    // Invalid loop_offset fails validation cleanly.
    expect(
      validateReelDoc({
        ...trimmed.doc,
        audio: [{ ...trimmed.doc.audio[0]!, loop_offset: 0.5 }],
      }),
    ).toBe('A sound starts past the end of its file.')
  })

  it('chain off: moving or trimming sound never changes linked video by even 1ms, and vice versa', () => {
    const base = loadFixture()
    // Ensure clean 2-segment reel where both s1 and s2 can have detached stream sounds
    const detached = detachSegmentSound(base, 's1')
    expect(detached.ok).toBe(true)
    if (!detached.ok) return
    const voice = detached.doc.audio.find((a) => a.voice && a.link === 's1')!
    expect(voice).toBeDefined()
    expect(detached.doc.main[0]!.detached).toBe(true)

    const videoSnapshot = structuredClone(detached.doc.main)

    // Owner bug check 1: chain OFF -> move sound -> video unchanged
    const movedSound = moveAudio(detached.doc, voice.id, { at: voice.at + 450 }, { chain: false })
    expect(movedSound.ok).toBe(true)
    if (!movedSound.ok) return
    expect(movedSound.doc.main).toEqual(videoSnapshot)
    expect(movedSound.doc.audio.find((a) => a.id === voice.id)!.at).toBe(voice.at + 450)

    // Owner bug check 2: chain OFF -> trim BOTH ends of sound -> video unchanged
    const trimmedStart = trimAudio(movedSound.doc, voice.id, 'start', voice.at + 750, {
      chain: false,
    })
    expect(trimmedStart.ok).toBe(true)
    if (!trimmedStart.ok) return
    expect(trimmedStart.doc.main).toEqual(videoSnapshot)

    const vAfterStart = trimmedStart.doc.audio.find((a) => a.id === voice.id)!
    const trimmedEnd = trimAudio(
      trimmedStart.doc,
      voice.id,
      'end',
      vAfterStart.at + vAfterStart.dur - 400,
      { chain: false },
    )
    expect(trimmedEnd.ok).toBe(true)
    if (!trimmedEnd.ok) return
    expect(trimmedEnd.doc.main).toEqual(videoSnapshot)

    // Reverse: chain OFF -> move & trim both ends of video segment -> sound unchanged
    const voiceBeforeVideoEdit = structuredClone(
      trimmedEnd.doc.audio.find((a) => a.id === voice.id)!,
    )
    const trimVidIn = trimSegment(trimmedEnd.doc, 's1', 'in', detached.doc.main[0]!.in + 300, {
      chain: false,
    })
    expect(trimVidIn.ok).toBe(true)
    if (!trimVidIn.ok) return
    expect(trimVidIn.doc.audio.find((a) => a.id === voice.id)).toEqual(voiceBeforeVideoEdit)

    const trimVidOut = trimSegment(trimVidIn.doc, 's1', 'out', detached.doc.main[0]!.out - 300, {
      chain: false,
    })
    expect(trimVidOut.ok).toBe(true)
    if (!trimVidOut.ok) return
    expect(trimVidOut.doc.audio.find((a) => a.id === voice.id)).toEqual(voiceBeforeVideoEdit)

    const movedVid = moveSegment(trimVidOut.doc, 's1', 1, { chain: false })
    expect(movedVid.ok).toBe(true)
    if (!movedVid.ok) return
    expect(movedVid.doc.audio.find((a) => a.id === voice.id)).toEqual(voiceBeforeVideoEdit)

    // Delete video with chain OFF keeps sound alive cleanly
    const deletedVid = deleteSegment(trimmedEnd.doc, 's1', { chain: false })
    expect(deletedVid.ok).toBe(true)
    if (!deletedVid.ok) return
    expect(deletedVid.doc.audio.some((a) => a.id === voice.id)).toBe(true)
  })

  it('D24-D26/D32: detaches with transition fades, syncs ms/frames, ripples linked items, splits, and honors chain ON', () => {
    const base = loadFixture()
    // s2 has entering transition in full.json (`fade` dur 400ms), detach s2 checks fade_in = 400ms (D32)
    const det2 = detachSegmentSound(base, 's2')
    expect(det2.ok).toBe(true)
    if (!det2.ok) return
    const v2 = det2.doc.audio.find((a) => a.voice && a.link === 's2')!
    expect(v2.fade_in).toBe(400)
    expect(det2.doc.main[1]!.detached).toBe(true)
    expect(getAudioSyncOffset(det2.doc, v2)!.outOfSync).toBe(false)
    expect(getAudioSyncOffset(det2.doc, v2)!.frames).toBe(0)

    // Chain OFF move creates sync offset in ms & frames; Put back in sync restores 0f
    const slipped = moveAudio(det2.doc, v2.id, { at: v2.at + 200 }, { chain: false })
    expect(slipped.ok).toBe(true)
    if (!slipped.ok) return
    const off = getAudioSyncOffset(slipped.doc, v2.id)!
    expect(off.outOfSync).toBe(true)
    expect(off.offsetMs).toBe(200)
    expect(off.frames).toBe(Math.round((200 * slipped.doc.canvas.fps) / 1000))

    const resynced = syncLinkedAudio(slipped.doc, v2.id)
    expect(resynced.ok).toBe(true)
    if (!resynced.ok) return
    expect(getAudioSyncOffset(resynced.doc, v2.id)!.outOfSync).toBe(false)

    // L-cut trim on start of v2 (with chain OFF) keeps sync 0f!
    const lcutStart = trimAudio(det2.doc, v2.id, 'start', v2.at + 300, { chain: false })
    expect(lcutStart.ok).toBe(true)
    if (!lcutStart.ok) return
    expect(getAudioSyncOffset(lcutStart.doc, v2.id)!.outOfSync).toBe(false)

    // Now ripple of earlier segment s1 moves linked v2 (including L-cut!) by same delta
    const oldS2Start = layoutMain(lcutStart.doc.main).starts[1]!
    const oldV2At = lcutStart.doc.audio.find((a) => a.id === v2.id)!.at
    const trimEarlier = trimSegment(lcutStart.doc, 's1', 'out', lcutStart.doc.main[0]!.out - 500, {
      ripple: true,
    })
    expect(trimEarlier.ok).toBe(true)
    if (!trimEarlier.ok) return
    const newS2Start = layoutMain(trimEarlier.doc.main).starts[1]!
    const newV2At = trimEarlier.doc.audio.find((a) => a.id === v2.id)!.at
    expect(newV2At - oldV2At).toBe(newS2Start - oldS2Start)
    expect(getAudioSyncOffset(trimEarlier.doc, v2.id)!.outOfSync).toBe(false)

    // Chain ON: moving s2 to index 0 moves linked v2 with it
    const movedBoth = moveSegment(det2.doc, 's2', 0, { chain: true })
    expect(movedBoth.ok).toBe(true)
    if (!movedBoth.ok) return
    expect(movedBoth.doc.audio.find((a) => a.id === v2.id)!.at).toBe(0)
    expect(getAudioSyncOffset(movedBoth.doc, v2.id)!.outOfSync).toBe(false)

    // Chain ON: trimming s2 out trims linked v2 dur cleanly
    const s2BeforeTrim = det2.doc.main[1]!
    const v2BeforeTrim = det2.doc.audio.find((a) => a.id === v2.id)!
    const trimmedBoth = trimSegment(det2.doc, 's2', 'out', s2BeforeTrim.out - 400, { chain: true })
    expect(trimmedBoth.ok).toBe(true)
    if (!trimmedBoth.ok) return
    expect(trimmedBoth.doc.audio.find((a) => a.id === v2.id)!.dur).toBe(
      v2BeforeTrim.dur - Math.round(400 / s2BeforeTrim.speed),
    )
    expect(getAudioSyncOffset(trimmedBoth.doc, v2.id)!.outOfSync).toBe(false)

    // Split detached segment keeps `detached` on both halves; Chain ON splits voice too
    const det1 = detachSegmentSound(base, 's1')
    expect(det1.ok).toBe(true)
    if (!det1.ok) return
    const splitBoth = splitSegment(det1.doc, 2500, { chain: true })
    expect(splitBoth.ok).toBe(true)
    if (!splitBoth.ok) return
    expect(splitBoth.doc.main[0]!.detached).toBe(true)
    expect(splitBoth.doc.main[1]!.detached).toBe(true)
    const splitVoices = splitBoth.doc.audio.filter((a) => a.voice)
    expect(splitVoices).toHaveLength(2)
    expect(splitVoices[1]!.link).toBe(splitBoth.doc.main[1]!.id)

    // Split voice item with chain OFF leaves s1 whole; unlink & relink work
    const splitVoiceOnly = splitAudio(det1.doc, splitVoices[0]!.id, 2000, { chain: false })
    expect(splitVoiceOnly.ok).toBe(true)
    if (!splitVoiceOnly.ok) return
    expect(splitVoiceOnly.doc.main).toHaveLength(base.main.length)
    const rightVoice = splitVoiceOnly.doc.audio.find((a) => a.voice && a.at === 2000)!
    expect(rightVoice).toBeDefined()
    const unlinked = unlinkAudio(splitVoiceOnly.doc, rightVoice.id)
    expect(unlinked.ok).toBe(true)
    if (!unlinked.ok) return
    expect(unlinked.doc.audio.find((a) => a.id === rightVoice.id)!.link).toBeUndefined()
    const relinked = linkAudioToSegment(unlinked.doc, rightVoice.id, 's2')
    expect(relinked.ok).toBe(true)
    if (!relinked.ok) return
    expect(relinked.doc.audio.find((a) => a.id === rightVoice.id)!.link).toBe('s2')

    // Chain ON: deleting s2 removes linked voice too
    const deletedBoth = deleteSegment(det2.doc, 's2', { chain: true })
    expect(deletedBoth.ok).toBe(true)
    if (!deletedBoth.ok) return
    expect(deletedBoth.doc.audio.some((a) => a.id === v2.id)).toBe(false)
  })

  it('D29-D31 + duplicate/paste: track props, lock check, markers, duplicate & copy/paste', () => {
    const base = loadFixture()
    // Track rename, volume, mute, lock; default props omitted cleanly
    const t1 = updateTrackProps(base, 'sound', { name: 'Stream Mic', volume: 120, locked: true })
    expect(t1.ok).toBe(true)
    if (!t1.ok) return
    expect(isTrackLocked(t1.doc, 'sound')).toBe(true)
    expect(t1.doc.tracks).toEqual([{ id: 'sound', name: 'Stream Mic', volume: 120, locked: true }])

    const tReset = updateTrackProps(t1.doc, 'sound', { name: '', volume: 100, locked: false })
    expect(tReset.ok).toBe(true)
    if (!tReset.ok) return
    expect(tReset.doc.tracks).toBeUndefined()

    // Markers CRUD
    const mkAdd = addMarker(base, { at: 1500, colour: 'navy', label: 'Drop' })
    expect(mkAdd.ok).toBe(true)
    if (!mkAdd.ok) return
    const mk = mkAdd.doc.markers![0]!
    expect(mk.colour).toBe('navy')
    const mkUpd = updateMarker(mkAdd.doc, mk.id, { at: 2100, label: 'Hook' })
    expect(mkUpd.ok).toBe(true)
    if (!mkUpd.ok) return
    expect(mkUpd.doc.markers![0]!.at).toBe(2100)
    const mkDel = deleteMarker(mkUpd.doc, mk.id)
    expect(mkDel.ok).toBe(true)
    if (!mkDel.ok) return
    expect(mkDel.doc.markers).toBeUndefined()

    // Duplicate selection and paste at playhead
    const dup = duplicateSelection(base, [{ kind: 'overlay', id: 'o1' }], { chain: true })
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    expect(dup.doc.overlays).toHaveLength(base.overlays.length + 1)

    const pasted = pasteClipboardItems(
      base,
      {
        segments: [],
        overlays: [base.overlays[0]!],
        texts: [base.texts[0]!],
        audio: [base.audio[0]!],
      },
      1000,
      { chain: false },
    )
    expect(pasted.ok).toBe(true)
    if (!pasted.ok) return
    expect(pasted.doc.overlays).toHaveLength(base.overlays.length + 1)
    expect(pasted.doc.texts).toHaveLength(base.texts.length + 1)
    expect(pasted.doc.audio).toHaveLength(base.audio.length + 1)
  })

  it('autoHighlightCaptionKeywords highlights viral words selectively, preserves user keys, and respects all-caps transcripts', () => {
    const base = loadFixture()
    expect(autoHighlightCaptionKeywords({ ...base, captions: null })).toEqual({
      ok: false,
      reason: 'No new key words found.',
    })
    expect(
      autoHighlightCaptionKeywords({
        ...base,
        captions: { ...base.captions!, words: [] },
      }),
    ).toEqual({ ok: false, reason: 'No new key words found.' })

    // Locked captions track rejects cleanly
    expect(
      autoHighlightCaptionKeywords({
        ...base,
        tracks: [{ id: 'captions', locked: true }],
      }),
    ).toEqual({ ok: false, reason: 'The captions track is locked.' })

    // Numbers, currencies, exclamations, ALL-CAPS emphasis, and hook words (capped at <=35% for 3+ word lines)
    const doc: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        max_words: 6,
        words: [
          { at: 0, end: 200, text: 'won' },
          { at: 210, end: 400, text: '1v5' },
          { at: 410, end: 600, text: 'for' },
          { at: 610, end: 800, text: '₹500' },
          { at: 810, end: 1000, text: 'today' },
          { at: 1010, end: 1200, text: 'clutch' },
          // New line (max_words = 6): existing user key + caps + hook words
          { at: 1210, end: 1400, text: 'my', key: true },
          { at: 1410, end: 1600, text: 'GOAT' },
          { at: 1610, end: 1800, text: 'play' },
          { at: 1810, end: 2000, text: 'insane' },
          { at: 2010, end: 2200, text: 'ace' },
          { at: 2210, end: 2400, text: 'shot' },
        ],
      },
    }
    const res = autoHighlightCaptionKeywords(doc)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const flagged = res.doc.captions!.words.map((w) => (w.key ? w.text : null)).filter(Boolean)
    // Line 1 (6 words -> max 2): prioritizes numeric 1v5 and ₹500 over hook word 'clutch'
    // Line 2 (6 words -> max 2, 1 existing 'my' -> +1): GOAT (score 2) picked while 'my' is preserved
    expect(flagged).toEqual(['1v5', '₹500', 'my', 'GOAT'])

    // Re-running when no new key words can be added returns no-op failure
    expect(autoHighlightCaptionKeywords(res.doc)).toEqual({
      ok: false,
      reason: 'No new key words found.',
    })

    // ALL-CAPS transcript overall does not highlight every uppercase word
    const allCapsDoc: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        max_words: 4,
        words: [
          { at: 0, end: 200, text: 'THIS' },
          { at: 210, end: 400, text: 'THING' },
          { at: 410, end: 600, text: 'IS' },
          { at: 610, end: 800, text: 'GREAT' },
        ],
      },
    }
    expect(autoHighlightCaptionKeywords(allCapsDoc)).toEqual({
      ok: false,
      reason: 'No new key words found.',
    })

    // C-03: single-letter "I"/"A" do not poison isTranscriptAllCaps; Devanagari matras (\p{M}),
    // Unicode digits (\p{N}), trailing quotes around !/?, and Hindi/Hinglish hook words work.
    const hingeDoc: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        max_words: 6,
        words: [
          { at: 0, end: 200, text: 'I' },
          { at: 210, end: 400, text: 'WON' },
          { at: 410, end: 600, text: 'bro' },
          { at: 610, end: 800, text: 'ओपी!' },
          { at: 810, end: 1000, text: '"gajab"' },
          { at: 1010, end: 1200, text: 'मज़ा' },
        ],
      },
    }
    const hingeRes = autoHighlightCaptionKeywords(hingeDoc)
    expect(hingeRes.ok).toBe(true)
    if (hingeRes.ok) {
      const picked = hingeRes.doc.captions!.words.filter((w) => w.key).map((w) => w.text)
      // 'ओपी!' triggers a prosodic sentence break: line 0 picks 'WON' (not poisoned by 'I'),
      // line 1 picks '"gajab"'.
      expect(picked).toEqual(['WON', '"gajab"'])
    }

    // Pure Hindi line preserves Devanagari matra/anusvara on 'ओपी!' and picks 'मज़ा' on line 1 after the break.
    const hindiOnlyDoc: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        max_words: 4,
        words: [
          { at: 0, end: 200, text: 'अरे' },
          { at: 210, end: 400, text: 'ओपी!' },
          { at: 410, end: 600, text: 'मज़ा' },
        ],
      },
    }
    const hiRes = autoHighlightCaptionKeywords(hindiOnlyDoc)
    expect(hiRes.ok).toBe(true)
    if (hiRes.ok) {
      const picked = hiRes.doc.captions!.words.filter((w) => w.key).map((w) => w.text)
      expect(picked).toEqual(['ओपी!', 'मज़ा'])
    }

    const unicodeDigitDoc: ReelDoc = {
      ...base,
      captions: {
        ...base.captions!,
        max_words: 4,
        words: [
          { at: 0, end: 200, text: '१v५' },
          { at: 210, end: 400, text: 'bawal' },
          { at: 410, end: 600, text: '(really?)' },
        ],
      },
    }
    const uRes = autoHighlightCaptionKeywords(unicodeDigitDoc)
    expect(uRes.ok).toBe(true)
    if (uRes.ok) {
      const picked = uRes.doc.captions!.words.filter((w) => w.key).map((w) => w.text)
      expect(picked).toEqual(['१v५'])
    }

    // C-05: U+FEFF-only caption word is rejected consistently with Rust doc.rs.
    expect(
      validateReelDoc({
        ...base,
        captions: {
          ...base.captions!,
          words: [{ at: 0, end: 200, text: '\uFEFF' }],
        },
      }),
    ).toBe('A caption word has no text or no time.')
  })
})
