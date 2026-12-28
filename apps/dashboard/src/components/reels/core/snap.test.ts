import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  collectSnapTargets,
  frameAt,
  frameDuration,
  msAtFrame,
  roundToFrame,
  snapSpan,
  snapTime,
} from './snap'

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

describe('frame rounding', () => {
  it('rounds to nearest frame at 30 and 60 fps and stays idempotent', () => {
    expect(frameDuration(60)).toBeCloseTo(1000 / 60)
    expect(frameAt(1000, 60)).toBe(60)
    expect(msAtFrame(3, 60)).toBe(50)
    expect(roundToFrame(18, 60)).toBe(17)
    expect(roundToFrame(17, 60)).toBe(17)
    expect(roundToFrame(34, 30)).toBe(33)
    expect(roundToFrame(33, 30)).toBe(33)
    expect(roundToFrame(-50, 60)).toBe(0)
  })
})

describe.skipIf(!existsSync(fixturePath))('snapping to edges, playhead, words, and markers', () => {
  it('collects targets and snaps with a pixel threshold at any zoom', () => {
    const doc = loadFixture()
    const targets = collectSnapTargets(doc, {
      playheadMs: 4200,
      markers: [1250],
      excludeIds: new Set(['o1']),
    })

    // o1 edges (2000, 3500) excluded, though a1 starts at 2000 so 2000 is still an audio edge;
    // t1 ends at 2200, s2 starts at 5600, s1 ends at 6000, words at 200,600,900,1500,1900
    expect(targets.some((t) => t.kind === 'playhead' && t.time === 4200)).toBe(true)
    expect(targets.some((t) => t.kind === 'marker' && t.time === 1250)).toBe(true)
    expect(targets.some((t) => t.kind === 'word' && t.time === 900)).toBe(true)
    expect(targets.some((t) => t.kind === 'edge' && t.time === 5600)).toBe(true)

    // Zoomed out: 0.02 px/ms (20 px/s), threshold 8 px = 400 ms window
    const zoomedOut = snapTime(4550, targets, { pxPerMs: 0.02, thresholdPx: 8, fps: 60 })
    expect(zoomedOut.snapped).toBe(true)
    expect(zoomedOut.time).toBe(4200)
    expect(zoomedOut.target?.kind).toBe('playhead')

    // Zoomed in: 0.5 px/ms (500 px/s), threshold 8 px = 16 ms window -> 4550 does NOT snap to 4200
    const zoomedIn = snapTime(4550, targets, { pxPerMs: 0.5, thresholdPx: 8, fps: 60 })
    expect(zoomedIn.snapped).toBe(false)
    expect(zoomedIn.target).toBeNull()
    expect(zoomedIn.time).toBe(roundToFrame(4550, 60))

    // Snap right near marker within zoomed-in 16ms threshold
    const nearMarker = snapTime(1260, targets, { pxPerMs: 0.5, thresholdPx: 8 })
    expect(nearMarker.snapped).toBe(true)
    expect(nearMarker.time).toBe(1250)
    expect(nearMarker.target?.kind).toBe('marker')
  })

  it('snaps either start or end edge when dragging a span', () => {
    const doc = loadFixture()
    const targets = collectSnapTargets(doc, {
      playheadMs: 4200,
      excludeIds: new Set(['o1']),
    })
    // Snap right near doc.markers as well as opts.markers
    const docWithMarkers: ReelDoc = {
      ...doc,
      markers: [{ id: 'mk1', at: 1850, colour: 'orange', label: 'Hit' }],
    }
    const markerTargets = collectSnapTargets(docWithMarkers)
    const nearDocMarker = snapTime(1856, markerTargets, { pxPerMs: 0.5, thresholdPx: 8 })
    expect(nearDocMarker.snapped).toBe(true)
    expect(nearDocMarker.time).toBe(1850)
    expect(nearDocMarker.target?.kind).toBe('marker')

    // Dragging a 1500 ms overlay near at=2692 -> end=4192 is 8 ms away from playhead 4200
    const res = snapSpan(2692, 1500, targets, { pxPerMs: 0.5, thresholdPx: 8, fps: 60 })
    expect(res.snapped).toBe(true)
    expect(res.edge).toBe('end')
    expect(res.at).toBe(2700)
    expect(res.target?.time).toBe(4200)
  })
})
