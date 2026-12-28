import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { layoutMain, segmentLen, type ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { sameJson } from '../../../lib/json-equal'
import {
  beginHistoryGroup,
  canRedo,
  canUndo,
  createHistory,
  endHistoryGroup,
  MAX_HISTORY_STEPS,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
} from './history'
import {
  addOverlay,
  deleteSegment,
  moveSegment,
  setSegmentSpeed,
  setSegmentVolume,
  setTransition,
  splitSegment,
} from './ops'
import { cutPauses } from './silence'
import { validateReelDoc } from './validate'

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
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

describe('history stack', () => {
  it('coalesces a drag group into one undo step regardless of duration', () => {
    let h = createHistory(0)
    h = beginHistoryGroup(h, 'drag-1')
    h = pushHistory(h, 10)
    h = pushHistory(h, 25)
    h = pushHistory(h, 40)
    h = endHistoryGroup(h)

    expect(h.present).toBe(40)
    expect(h.past).toEqual([0])
    expect(canUndo(h)).toBe(true)

    h = undoHistory(h)
    expect(h.present).toBe(0)
    expect(canUndo(h)).toBe(false)
    expect(canRedo(h)).toBe(true)

    h = redoHistory(h)
    expect(h.present).toBe(40)

    // Dragging back to start value cancels the redundant step
    h = beginHistoryGroup(h, 'drag-2')
    h = pushHistory(h, 55)
    h = pushHistory(h, 40)
    h = endHistoryGroup(h)
    expect(h.past).toEqual([0])
  })

  it('caps history at 200 steps and supports burst merge + reset', () => {
    let h = createHistory(0)
    for (let i = 1; i <= 250; i++) {
      h = pushHistory(h, i)
    }
    expect(h.past).toHaveLength(MAX_HISTORY_STEPS)
    expect(h.past[0]).toBe(50)
    expect(h.present).toBe(250)

    // Burst merge within 600 ms
    h = pushHistory(h, 251, { merge: true, now: 1000 })
    h = pushHistory(h, 252, { merge: true, now: 1200 })
    expect(h.past[h.past.length - 1]).toBe(250)
    expect(h.present).toBe(252)

    // Past burst creates new step
    h = pushHistory(h, 253, { merge: true, now: 2000 })
    expect(h.past[h.past.length - 1]).toBe(252)

    h = resetHistory(999)
    expect(h.present).toBe(999)
    expect(canUndo(h)).toBe(false)
    expect(canRedo(h)).toBe(false)
  })

  it('does not merge subsequent discrete edits into an ad-hoc opts.group step', () => {
    let h = createHistory('start')
    h = pushHistory(h, 'crop-1', { group: 'crop' })
    h = pushHistory(h, 'crop-2', { group: 'crop' })
    h = pushHistory(h, 'after-discrete')

    expect(h.past).toEqual(['start', 'crop-2'])
    expect(h.present).toBe('after-discrete')

    h = undoHistory(h)
    expect(h.present).toBe('crop-2')
    h = undoHistory(h)
    expect(h.present).toBe('start')
  })
})

describe.skipIf(!existsSync(fixturePath))('property-style undo/redo invariants', () => {
  it('undoing random edit sequences returns to the exact same ReelDoc step by step', () => {
    const rand = mulberry32(99_2026)
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)!]!

    for (let trial = 0; trial < 10; trial++) {
      const initial = loadFixture()
      let h = createHistory(initial)
      const snapshots: ReelDoc[] = [initial]

      for (let step = 0; step < 25; step++) {
        const doc = h.present
        const { total } = layoutMain(doc.main)
        const seg = pick(doc.main)
        const choice = Math.floor(rand() * 8)
        let res
        switch (choice) {
          case 0:
            res = splitSegment(doc, Math.floor(rand() * total))
            break
          case 1:
            res = moveSegment(doc, seg.id, Math.floor(rand() * doc.main.length))
            break
          case 2:
            res = deleteSegment(doc, seg.id, { ripple: rand() < 0.7 })
            break
          case 3:
            res = setSegmentSpeed(doc, seg.id, 0.5 + rand() * 3)
            break
          case 4:
            res = setSegmentVolume(doc, seg.id, Math.round(rand() * 200))
            break
          case 5:
            res = setTransition(
              doc,
              seg.id,
              rand() < 0.4 ? null : { kind: 'fade', dur: Math.floor(rand() * segmentLen(seg)) },
            )
            break
          case 6:
            res = cutPauses(doc, { marginMs: 100, minPauseMs: 400 })
            break
          default:
            res = addOverlay(doc, {
              media: 'logo',
              lane: 1,
              at: Math.floor(rand() * total),
              dur: 400,
              w: 100,
              h: 100,
              place: { x: 500, y: 500, scale: 1, rotation: 0 },
              opacity: 100,
              sprite: null,
              keys: [],
              fade_in: 50,
              fade_out: 50,
            })
            break
        }

        if (res.ok) {
          expect(validateReelDoc(res.doc)).toBeNull()
          const prev = h.present
          h = pushHistory(h, res.doc)
          if (!sameJson(res.doc, prev)) {
            snapshots.push(res.doc)
          }
        }
      }

      const finalDoc = h.present
      for (let i = snapshots.length - 2; i >= 0; i--) {
        h = undoHistory(h)
        expect(sameJson(h.present, snapshots[i]!)).toBe(true)
      }
      expect(canUndo(h)).toBe(false)
      expect(sameJson(h.present, initial)).toBe(true)

      while (canRedo(h)) {
        h = redoHistory(h)
      }
      expect(sameJson(h.present, finalDoc)).toBe(true)
    }
  })
})
