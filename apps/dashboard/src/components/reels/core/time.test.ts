import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ReelDoc, Word } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  activeSegmentsAt,
  captionLineAt,
  ease,
  findSourceInTimeline,
  groupCaptionLines,
  overlayOpacityAt,
  overlayPlaceAt,
  sourceToTimeline,
  spriteFrameAt,
  timelineToSource,
  visibleItemsAt,
  wordLitAt,
  zoomAt,
} from './time'

const fixturePath = resolve(
  __dirname,
  '../../../../../../packages/api/test/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

describe('easing formulas', () => {
  it('evaluates linear, out, in_out, and hold cleanly within [0, 1]', () => {
    expect(ease('linear', -0.5)).toBe(0)
    expect(ease('linear', 0.5)).toBe(0.5)
    expect(ease('linear', 1.5)).toBe(1)

    expect(ease('out', 0)).toBe(0)
    expect(ease('out', 0.5)).toBeCloseTo(0.875)
    expect(ease('out', 1)).toBe(1)

    expect(ease('in_out', 0)).toBe(0)
    expect(ease('in_out', 0.25)).toBeCloseTo(0.15625)
    expect(ease('in_out', 0.5)).toBe(0.5)
    expect(ease('in_out', 0.75)).toBeCloseTo(0.84375)
    expect(ease('in_out', 1)).toBe(1)

    expect(ease('hold', 0)).toBe(0)
    expect(ease('hold', 0.999)).toBe(0)
    expect(ease('hold', 1)).toBe(1)
  })
})

describe.skipIf(!existsSync(fixturePath))('time mapping and evaluation on shared fixture', () => {
  it('maps timeline <-> source across speed and transitions', () => {
    const doc = loadFixture()

    // s1: [0, 6000), in=60000, out=66000, speed=1, cam.offset=120
    expect(timelineToSource(doc, 0)).toEqual({
      segmentId: 's1',
      index: 0,
      media: 'rec',
      sourceMs: 60000,
      camSourceMs: 59880,
    })
    expect(timelineToSource(doc, 2500)).toEqual({
      segmentId: 's1',
      index: 0,
      media: 'rec',
      sourceMs: 62500,
      camSourceMs: 62380,
    })

    // Transition window [5600, 6000): both s1 and s2 active
    const duringTr = activeSegmentsAt(doc.main, 5800)
    expect(duringTr).toHaveLength(2)
    expect(duringTr[0]!.segment.id).toBe('s1')
    expect(duringTr[0]!.sourceMs).toBe(65800)
    expect(duringTr[0]!.transition).toEqual({
      kind: 'slide_left',
      dur: 400,
      progress: 0.5,
      role: 'outgoing',
    })
    expect(duringTr[1]!.segment.id).toBe('s2')
    expect(duringTr[1]!.sourceMs).toBe(70400) // 70000 + (5800 - 5600) * 2
    expect(duringTr[1]!.transition).toEqual({
      kind: 'slide_left',
      dur: 400,
      progress: 0.5,
      role: 'incoming',
    })

    // s2 at speed 2: timeline 6600 -> local 1000 -> source 72000
    expect(timelineToSource(doc, 6600)).toEqual({
      segmentId: 's2',
      index: 1,
      media: 'rec',
      sourceMs: 72000,
      camSourceMs: null,
    })
    expect(sourceToTimeline(doc, 72000, 's2')).toBe(6600)
    expect(sourceToTimeline(doc, 62500)).toBe(2500)
    expect(timelineToSource(doc, 7600)).toEqual({
      segmentId: 's2',
      index: 1,
      media: 'rec',
      sourceMs: 74000,
      camSourceMs: null,
    })
    expect(timelineToSource(doc, 7601)).toBeNull()
    expect(timelineToSource(doc, -1)).toBeNull()
  })

  it('finds all timeline occurrences when the same source appears in multiple segments', () => {
    const doc = loadFixture()
    doc.main[1]!.in = 61000
    doc.main[1]!.out = 65000
    // source 62000 is at t=2000 in s1 (speed 1) and t=5600 + 500 = 6100 in s2 (speed 2)
    expect(findSourceInTimeline(doc, 'rec', 62000)).toEqual([2000, 6100])
  })

  it('evaluates zoom, overlay keyframes, fades, sprite frames, and visible items at t', () => {
    const doc = loadFixture()
    const s1 = doc.main[0]!
    expect(zoomAt(s1, 1999)).toEqual({ scale: 1, cx: 0.5, cy: 0.5, active: false })
    expect(zoomAt(s1, 2150).scale).toBeCloseTo(1 + 0.3 * 0.875)
    expect(zoomAt(s1, 2500)).toEqual({ scale: 1.3, cx: 0.5, cy: 0.6, active: true })
    expect(zoomAt(s1, 3350).scale).toBeCloseTo(1 + 0.3 * 0.125)
    expect(zoomAt(s1, 3500).active).toBe(false)

    const o1 = doc.overlays[0]!
    // Keyframes: at 0 -> y=980, scale=0.6, rot=-20 (ease 'out'); at 400 -> y=820, scale=1, rot=-8
    expect(overlayPlaceAt(o1, 0)).toEqual({ x: 860, y: 980, scale: 0.6, rotation: -20 })
    const mid = overlayPlaceAt(o1, 200)
    expect(mid.y).toBeCloseTo(980 + (820 - 980) * 0.875)
    expect(mid.scale).toBeCloseTo(0.6 + (1 - 0.6) * 0.875)
    expect(overlayPlaceAt(o1, 500)).toEqual({ x: 860, y: 820, scale: 1, rotation: -8 })

    expect(overlayOpacityAt(o1, 50)).toBeCloseTo(50)
    expect(overlayOpacityAt(o1, 200)).toBe(100)
    expect(overlayOpacityAt(o1, 1400)).toBeCloseTo(50)
    expect(spriteFrameAt(o1, 0)).toBe(0)
    expect(spriteFrameAt(o1, 500)).toBe(12)

    const vis = visibleItemsAt(doc, 2100)
    expect(vis.main).toHaveLength(1)
    expect(vis.main[0]!.zoom.active).toBe(true)
    expect(vis.overlays.map((o) => o.item.id)).toEqual(['o1', 'o2'])
    expect(vis.texts.map((x) => x.item.id)).toEqual(['t1'])
    expect(vis.audio.map((a) => a.item.id)).toEqual(['a1'])
    expect(vis.captionLine).toBeNull()
    expect(vis.litWord).toBeNull()
  })

  it('groups caption lines by max_words, prosodic pauses > 180 ms, and sentence punctuation, and lights words at t', () => {
    const words: Word[] = [
      { at: 100, end: 400, text: 'one' },
      { at: 400, end: 700, text: 'two' },
      { at: 880, end: 1180, text: 'three' }, // gap = 180 ms -> SAME line (not > 180)
      { at: 1230, end: 1500, text: 'four' }, // 4th word (max_words = 4)
      { at: 1550, end: 1800, text: 'five' }, // exceeds max_words -> new line
      { at: 1981, end: 2300, text: 'six.' }, // gap = 181 ms > 180 -> new line
      { at: 2350, end: 2600, text: 'seven' }, // after '.' -> new line
    ]
    const lines = groupCaptionLines(words, 4)
    expect(lines).toHaveLength(4)
    expect(lines[0]!.words.map((w) => w.text)).toEqual(['one', 'two', 'three', 'four'])
    expect(lines[0]!.startIndex).toBe(0)
    expect(lines[1]!.words.map((w) => w.text)).toEqual(['five'])
    expect(lines[1]!.startIndex).toBe(4)
    expect(lines[2]!.words.map((w) => w.text)).toEqual(['six.'])
    expect(lines[2]!.startIndex).toBe(5)
    expect(lines[3]!.words.map((w) => w.text)).toEqual(['seven'])
    expect(lines[3]!.startIndex).toBe(6)

    expect(wordLitAt(words, 100)?.word.text).toBe('one')
    expect(wordLitAt(words, 399)?.word.text).toBe('one')
    expect(wordLitAt(words, 400)?.word.text).toBe('two')
    // Lit through a <= 180ms gap, as the export draws it; not after a line-breaking pause or last word.
    expect(wordLitAt(words, 800)?.word.text).toBe('two')
    expect(wordLitAt(words, 1900)).toBeNull()
    expect(wordLitAt(words, 999_999)).toBeNull()

    const punctAndJoin: Word[] = [
      { at: 0, end: 200, text: 'Wait!' },
      { at: 250, end: 450, text: 'really?' },
      { at: 500, end: 700, text: 'हाँ।' },
      { at: 750, end: 950, text: 'ठीक॥' },
      { at: 1000, end: 1200, text: 'still.' },
      { at: 2000, end: 2200, text: 'joined', line: 'same' }, // overrides punct + pause
    ]
    expect(groupCaptionLines(punctAndJoin, 5).map((l) => l.words.map((w) => w.text))).toEqual([
      ['Wait!'],
      ['really?'],
      ['हाँ।'],
      ['ठीक॥'],
      ['still.', 'joined'],
    ])

    const doc = loadFixture()
    expect(captionLineAt(doc.captions, 500)?.words).toHaveLength(4)
    expect(visibleItemsAt(doc, 1000).litWord?.word.text).toBe('insane')
    doc.captions!.on = false
    expect(captionLineAt(doc.captions, 500)).toBeNull()
  })

  it('matches ass.rs line ending rules and caches array lookups without changing results', () => {
    const doc = loadFixture()
    doc.captions!.max_words = 2
    // Line 1: [100..600], Line 2: [800..1200] (200ms gap between lines -> silent in ASS)
    // Overlapping case: Line 3: [2000..2800], Line 4: [2500..2600] -> at 2700 ASS stops Line 3 at 2500
    doc.captions!.words = [
      { at: 100, end: 300, text: 'a' },
      { at: 350, end: 600, text: 'b' },
      { at: 800, end: 1000, text: 'c' },
      { at: 1050, end: 1200, text: 'd' },
      { at: 2000, end: 2400, text: 'e' },
      { at: 2450, end: 2800, text: 'f' },
      { at: 2500, end: 2600, text: 'g' },
    ]
    expect(captionLineAt(doc.captions, 700)).toBeNull()
    expect(captionLineAt(doc.captions, 850)?.words.map((w) => w.text)).toEqual(['c', 'd'])
    expect(captionLineAt(doc.captions, 2480)?.words.map((w) => w.text)).toEqual(['e', 'f'])
    expect(captionLineAt(doc.captions, 2550)?.words.map((w) => w.text)).toEqual(['g'])
    expect(captionLineAt(doc.captions, 2700)).toBeNull()

    // Cached groupCaptionLines and activeSegmentsAt return consistent results across repeated calls
    const l1 = groupCaptionLines(doc.captions!.words, 2)
    const l2 = groupCaptionLines(doc.captions!.words, 2)
    expect(l1).toBe(l2)
    expect(activeSegmentsAt(doc.main, 5800)).toEqual(activeSegmentsAt(doc.main, 5800))

    // sourceOffsetMs was dead and removed from VisibleAudio
    const vis = visibleItemsAt(doc, 2100)
    expect('sourceOffsetMs' in vis.audio[0]!).toBe(false)
  })

  it('aligns wordLitAt with grouped line boundaries, guards maxWords=NaN, and breaks lines on trailing quotes/FEFF', () => {
    // 1) Inter-line gaps after punctuation, max_words, and line:'new' must NOT stay lit;
    //    line:'same' joined gap > 180 ms MUST stay lit!
    const words: Word[] = [
      { at: 0, end: 100, text: 'Wait!' }, // punct break -> line 0 ends at 100
      { at: 150, end: 300, text: 'now' }, // line 1
      { at: 350, end: 500, text: 'two' }, // line 1 (max_words = 2) ends at 500
      { at: 550, end: 700, text: 'three' }, // line 2
      { at: 750, end: 900, text: 'four', line: 'new' }, // forced new line -> line 2 ended at 700
      { at: 1300, end: 1500, text: 'five', line: 'same' }, // 400ms gap > 180ms joined onto line 3!
    ]
    expect(wordLitAt(words, 120, 2)).toBeNull() // gap after punctuation
    expect(wordLitAt(words, 520, 2)).toBeNull() // gap after max_words
    expect(wordLitAt(words, 720, 2)).toBeNull() // gap before line: 'new'
    expect(wordLitAt(words, 1100, 2)?.word.text).toBe('four') // joined >180ms gap stays lit!

    // 2) Trailing closing quotes/brackets & U+FEFF break lines identically to ass.rs.
    const quoted: Word[] = [
      { at: 0, end: 200, text: '"Clutch!"' },
      { at: 250, end: 450, text: '(really?)' },
      { at: 500, end: 700, text: '“नमस्ते।”\uFEFF' },
      { at: 750, end: 950, text: 'done' },
    ]
    expect(groupCaptionLines(quoted, 5).map((l) => l.words.map((w) => w.text))).toEqual([
      ['"Clutch!"'],
      ['(really?)'],
      ['“नमस्ते।”\uFEFF'],
      ['done'],
    ])

    // 3) maxWords = NaN clamps to 1 instead of blowing up to 8 words ('five' stays joined via line:'same').
    expect(groupCaptionLines(words, Number.NaN)).toHaveLength(5)
    const plain: Word[] = [
      { at: 0, end: 200, text: 'one' },
      { at: 250, end: 450, text: 'two' },
      { at: 500, end: 700, text: 'three' },
    ]
    expect(groupCaptionLines(plain, Number.NaN)).toHaveLength(3)
  })
})
