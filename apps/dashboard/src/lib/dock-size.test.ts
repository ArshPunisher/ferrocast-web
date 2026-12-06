import { beforeEach, describe, expect, it } from 'vitest'
import {
  LEFT_DOCK,
  MIN_STAGE,
  RIGHT_DOCK,
  clampDock,
  clampDockPair,
  dockKeyTarget,
  readDock,
  saveDock,
} from './dock-size'

beforeEach(() => localStorage.clear())

// The page's side padding and the gaps between the columns: what room has that the stage has not
// (review #18b: MIN_STAGE was held without them, so the stage could be 76px narrower).
const EDGES = 48 + 28

describe('dock widths', () => {
  it('holds a width to its own limits', () => {
    expect(clampDock(LEFT_DOCK, 50, 300, 2000)).toBe(200)
    expect(clampDock(LEFT_DOCK, 900, 300, 2000)).toBe(360)
    expect(clampDock(RIGHT_DOCK, 400, 232, 2000)).toBe(400)
    expect(clampDock(RIGHT_DOCK, 900, 232, 2000)).toBe(520)
  })

  it('leaves the stage its room on a small window', () => {
    const w = clampDock(RIGHT_DOCK, 520, 232, 1000)
    expect(1000 - EDGES - 232 - w).toBeGreaterThanOrEqual(MIN_STAGE)
    // Never below the dock's own minimum, even when the window is too small for both.
    expect(clampDock(RIGHT_DOCK, 520, 232, 600)).toBe(300)
  })

  it('remembers a width, and ignores a stored one out of range or not a number', () => {
    expect(readDock(LEFT_DOCK)).toBe(232)
    saveDock(LEFT_DOCK, 280)
    expect(readDock(LEFT_DOCK)).toBe(280)
    localStorage.setItem(LEFT_DOCK.key, '9999')
    expect(readDock(LEFT_DOCK)).toBe(232)
    localStorage.setItem(LEFT_DOCK.key, 'abc')
    expect(readDock(LEFT_DOCK)).toBe(232)
  })

  it('maps keys: arrows move the edge, shift moves further, Home and End go to the ends', () => {
    expect(dockKeyTarget(LEFT_DOCK, 'ArrowRight', false, 232, 1)).toBe(248)
    expect(dockKeyTarget(LEFT_DOCK, 'ArrowLeft', true, 232, 1)).toBe(184)
    // The right dock grows when its handle moves left.
    expect(dockKeyTarget(RIGHT_DOCK, 'ArrowLeft', false, 332, -1)).toBe(348)
    expect(dockKeyTarget(RIGHT_DOCK, 'ArrowRight', false, 332, -1)).toBe(316)
    expect(dockKeyTarget(RIGHT_DOCK, 'Home', false, 332, -1)).toBe(300)
    expect(dockKeyTarget(RIGHT_DOCK, 'End', false, 332, -1)).toBe(520)
    expect(dockKeyTarget(RIGHT_DOCK, 'a', false, 332, -1)).toBeNull()
  })

  it('clampDockPair trims both docks proportionally when room shrinks', () => {
    // (Without the stage-share rule, which has its own tests below.)
    const { stageShare: _share, ...loose } = RIGHT_DOCK
    const [l, r] = clampDockPair(LEFT_DOCK, loose, 360, 520, 960)
    expect(960 - EDGES - l - r).toBeGreaterThanOrEqual(MIN_STAGE)
    expect(l).toBeGreaterThan(LEFT_DOCK.min)
    expect(r).toBeGreaterThan(RIGHT_DOCK.min)
    expect(clampDockPair(LEFT_DOCK, RIGHT_DOCK, 232, 332, 1400)).toEqual([232, 332])
    expect(clampDockPair(LEFT_DOCK, RIGHT_DOCK, 360, 520, 600)).toEqual([
      LEFT_DOCK.min,
      RIGHT_DOCK.min,
    ])
  })

  it('the inspector opens about 440 wide at 1440, and the stage keeps 55% of what the events column leaves', () => {
    expect(RIGHT_DOCK.def).toBe(440)
    // 1440 wide with the sidebar folded away: the room is 1380 (the editor 1332).
    expect(clampDock(RIGHT_DOCK, RIGHT_DOCK.def, 232, 1380)).toBe(440)
    // Narrower windows give some of it back, never taking the stage under 55%.
    for (const room of [1220, 1288, 1380, 1548, 1860]) {
      const w = clampDock(RIGHT_DOCK, 520, 232, room)
      const stage = room - 48 - 232 - w - 28
      if (w > RIGHT_DOCK.min) expect(stage / (room - 48 - 232)).toBeGreaterThanOrEqual(0.54)
    }
    expect(clampDock(RIGHT_DOCK, 520, 232, 1220)).toBeLessThan(440)
  })

  it('the events column has no stage share, so it is held to its own limits only', () => {
    expect(clampDock(LEFT_DOCK, 360, 440, 1332)).toBe(360)
  })
})
