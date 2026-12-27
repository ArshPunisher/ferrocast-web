import { describe, expect, it } from 'vitest'
import {
  AVATAR_ASPECT,
  AVATAR_MAX_PX,
  BANNER_ASPECT,
  BANNER_MAX_HEIGHT,
  BANNER_MAX_WIDTH,
  MIN_CROP_PX,
  boxSizeBounds,
  boxToSourceRect,
  clampCropBox,
  cornerPoint,
  cropAspect,
  fitImageRect,
  initialCropBox,
  moveCropBox,
  outputSize,
  rescaleCropBox,
  resizeCropBoxFromCorner,
  scaleCropBoxAroundCenter,
  type Rect,
  type Size,
} from './crop'

function assertBoxInsideBounds(box: Rect, bounds: Rect, aspect: number) {
  expect(box.width).toBeGreaterThan(0)
  expect(box.height).toBeGreaterThan(0)
  expect(box.width / box.height).toBeCloseTo(aspect, 6)
  expect(box.x).toBeGreaterThanOrEqual(bounds.x - 1e-6)
  expect(box.y).toBeGreaterThanOrEqual(bounds.y - 1e-6)
  expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1e-6)
  expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1e-6)
}

describe('cropAspect and fitImageRect', () => {
  it('returns 1:1 for avatar and 3:1 for banner', () => {
    expect(cropAspect('avatar')).toBe(AVATAR_ASPECT)
    expect(cropAspect('avatar')).toBe(1)
    expect(cropAspect('banner')).toBe(BANNER_ASPECT)
    expect(cropAspect('banner')).toBe(3)
  })

  it('centres a wide image with object-fit: contain in the stage', () => {
    const img = { width: 2000, height: 1000 }
    const stage = { width: 800, height: 600 }
    expect(fitImageRect(img, stage)).toEqual({
      x: 0,
      y: 100,
      width: 800,
      height: 400,
    })
  })

  it('centres a tall portrait image with object-fit: contain in the stage', () => {
    const img = { width: 1000, height: 2500 }
    const stage = { width: 800, height: 500 }
    expect(fitImageRect(img, stage)).toEqual({
      x: 300,
      y: 0,
      width: 200,
      height: 500,
    })
  })

  it('scales small source images up to fit contain bounds in the stage', () => {
    const img = { width: 4, height: 4 }
    const stage = { width: 800, height: 600 }
    expect(fitImageRect(img, stage)).toEqual({
      x: 100,
      y: 0,
      width: 600,
      height: 600,
    })
  })

  it('returns zero rect for non-positive or non-finite inputs', () => {
    expect(fitImageRect({ width: 0, height: 100 }, { width: 800, height: 600 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    })
    expect(fitImageRect({ width: 100, height: 100 }, { width: Number.NaN, height: 600 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    })
  })
})

describe('initialCropBox and boxSizeBounds', () => {
  it('opens with the largest centred 1:1 square inside a wide picture', () => {
    const bounds = fitImageRect({ width: 1600, height: 800 }, { width: 800, height: 600 })
    // bounds: x=0, y=100, w=800, h=400
    expect(initialCropBox(bounds, 1)).toEqual({
      x: 200,
      y: 100,
      width: 400,
      height: 400,
    })
  })

  it('opens with the largest centred 3:1 rectangle inside a square picture', () => {
    const bounds = fitImageRect({ width: 1200, height: 1200 }, { width: 900, height: 600 })
    // bounds: x=150, y=0, w=600, h=600
    expect(initialCropBox(bounds, 3)).toEqual({
      x: 150,
      y: 200,
      width: 600,
      height: 200,
    })
  })

  it('opens with the largest centred 3:1 rectangle inside an extra-wide 6:1 picture', () => {
    const bounds = fitImageRect({ width: 3000, height: 500 }, { width: 900, height: 600 })
    // bounds: x=0, y=225, w=900, h=150 -> max 3:1 is 450x150
    expect(initialCropBox(bounds, 3)).toEqual({
      x: 225,
      y: 225,
      width: 450,
      height: 150,
    })
  })

  it('enforces 64px min side length or clamps to picture limit when picture is narrower', () => {
    const normal = { x: 0, y: 0, width: 600, height: 400 }
    expect(boxSizeBounds(normal, 1)).toEqual({
      minW: MIN_CROP_PX,
      minH: MIN_CROP_PX,
      maxW: 400,
      maxH: 400,
    })
    expect(boxSizeBounds(normal, 3)).toEqual({
      minW: MIN_CROP_PX * 3,
      minH: MIN_CROP_PX,
      maxW: 600,
      maxH: 200,
    })

    // Super thin image (height 40px < 64px): picture limit wins over 64px floor.
    const thin = { x: 0, y: 280, width: 800, height: 40 }
    expect(boxSizeBounds(thin, 1)).toEqual({
      minW: 40,
      minH: 40,
      maxW: 40,
      maxH: 40,
    })
    expect(boxSizeBounds(thin, 3)).toEqual({
      minW: 120,
      minH: 40,
      maxW: 120,
      maxH: 40,
    })
  })
})

describe('clampCropBox and moveCropBox', () => {
  it('clamps boxes that exceed image bounds, violate ratio, or shrink below minimum', () => {
    const bounds = { x: 100, y: 50, width: 500, height: 400 }
    const tooSmall = clampCropBox({ x: 0, y: 0, width: 10, height: 10 }, bounds, 1)
    expect(tooSmall).toEqual({ x: 100, y: 50, width: 64, height: 64 })

    const tooBig = clampCropBox({ x: 300, y: 300, width: 900, height: 100 }, bounds, 3)
    expect(tooBig.width).toBeCloseTo(500, 6)
    expect(tooBig.height).toBeCloseTo(500 / 3, 6)
    assertBoxInsideBounds(tooBig, bounds, 3)
  })

  it('recovers gracefully from non-finite values', () => {
    const bounds = { x: 50, y: 20, width: 400, height: 400 }
    expect(
      clampCropBox(
        { x: Number.NaN, y: Infinity, width: -10, height: Number.NaN },
        bounds,
        1,
      ),
    ).toEqual(initialCropBox(bounds, 1))
  })

  it('moves inside the image bounds without changing size or leaving the picture', () => {
    const bounds = { x: 50, y: 40, width: 600, height: 300 }
    const box = { x: 150, y: 100, width: 300, height: 100 }
    expect(moveCropBox(box, { x: 35, y: -25 }, bounds, 3)).toEqual({
      x: 185,
      y: 75,
      width: 300,
      height: 100,
    })

    // Clamps to right/bottom wall without shrinking.
    expect(moveCropBox(box, { x: 9999, y: 9999 }, bounds, 3)).toEqual({
      x: 350,
      y: 240,
      width: 300,
      height: 100,
    })

    // Clamps to left/top wall.
    expect(moveCropBox(box, { x: -9999, y: -9999 }, bounds, 3)).toEqual({
      x: 50,
      y: 40,
      width: 300,
      height: 100,
    })
  })
})

describe('resizeCropBoxFromCorner', () => {
  const bounds: Rect = { x: 40, y: 20, width: 600, height: 400 }
  const start: Rect = { x: 140, y: 120, width: 200, height: 200 }

  it('keeps the opposite corner fixed for all four corners (1:1 avatar)', () => {
    // NW dragged inward by +40, +40 -> SE (340, 320) stays fixed.
    const nw = resizeCropBoxFromCorner(start, 'nw', { x: 180, y: 160 }, bounds, 1)
    expect(nw).toEqual({ x: 180, y: 160, width: 160, height: 160 })
    expect(nw.x + nw.width).toBeCloseTo(start.x + start.width, 6)
    expect(nw.y + nw.height).toBeCloseTo(start.y + start.height, 6)

    // NE dragged outward by +50, -50 -> SW (140, 320) stays fixed.
    const ne = resizeCropBoxFromCorner(start, 'ne', { x: 390, y: 70 }, bounds, 1)
    expect(ne).toEqual({ x: 140, y: 70, width: 250, height: 250 })
    expect(ne.x).toBeCloseTo(start.x, 6)
    expect(ne.y + ne.height).toBeCloseTo(start.y + start.height, 6)

    // SW dragged inward by +30, -30 -> NE (340, 120) stays fixed.
    const sw = resizeCropBoxFromCorner(start, 'sw', { x: 170, y: 290 }, bounds, 1)
    expect(sw).toEqual({ x: 170, y: 120, width: 170, height: 170 })
    expect(sw.x + sw.width).toBeCloseTo(start.x + start.width, 6)
    expect(sw.y).toBeCloseTo(start.y, 6)

    // SE dragged outward by +60, +60 -> NW (140, 120) stays fixed.
    const se = resizeCropBoxFromCorner(start, 'se', { x: 400, y: 380 }, bounds, 1)
    expect(se).toEqual({ x: 140, y: 120, width: 260, height: 260 })
    expect(se.x).toBeCloseTo(start.x, 6)
    expect(se.y).toBeCloseTo(start.y, 6)
  })

  it('locks 3:1 aspect ratio and anchors opposite corner for banner resize', () => {
    const bannerStart: Rect = { x: 100, y: 100, width: 300, height: 100 }
    // Drag SE outward along 3:1 diagonal to (490, 230) -> width 390, height 130, NW stays (100, 100).
    const grown = resizeCropBoxFromCorner(bannerStart, 'se', { x: 490, y: 230 }, bounds, 3)
    expect(grown.x).toBeCloseTo(100, 6)
    expect(grown.y).toBeCloseTo(100, 6)
    expect(grown.width).toBeCloseTo(390, 6)
    expect(grown.height).toBeCloseTo(130, 6)

    // Drag NW inward to min size (past SE) -> clamps to 192x64 with SE (400, 200) fixed.
    const shrunk = resizeCropBoxFromCorner(bannerStart, 'nw', { x: 999, y: 999 }, bounds, 3)
    expect(shrunk.width).toBeCloseTo(192, 6)
    expect(shrunk.height).toBeCloseTo(64, 6)
    expect(shrunk.x + shrunk.width).toBeCloseTo(400, 6)
    expect(shrunk.y + shrunk.height).toBeCloseTo(200, 6)
  })

  it('never leaves picture bounds or drops below 64px even when dragged far outside or across', () => {
    // NW dragged way outside top-left of bounds: anchor SE (340, 320) stays fixed;
    // available width from 340 to 40 is 300, available height from 320 to 20 is 300 -> max 300x300.
    const outNw = resizeCropBoxFromCorner(start, 'nw', { x: -500, y: -500 }, bounds, 1)
    expect(outNw).toEqual({ x: 40, y: 20, width: 300, height: 300 })
    assertBoxInsideBounds(outNw, bounds, 1)

    // SE dragged past anchor NW (140, 120): clamps at 64x64 with NW fixed.
    const pastSe = resizeCropBoxFromCorner(start, 'se', { x: 0, y: 0 }, bounds, 1)
    expect(pastSe).toEqual({ x: 140, y: 120, width: 64, height: 64 })
    assertBoxInsideBounds(pastSe, bounds, 1)

    // Non-finite pointer leaves the clamped box untouched.
    expect(resizeCropBoxFromCorner(start, 'se', { x: Number.NaN, y: 200 }, bounds, 1)).toEqual(
      start,
    )
  })

  it('computes all four corner coordinates via cornerPoint', () => {
    expect(cornerPoint(start, 'nw')).toEqual({ x: 140, y: 120 })
    expect(cornerPoint(start, 'ne')).toEqual({ x: 340, y: 120 })
    expect(cornerPoint(start, 'sw')).toEqual({ x: 140, y: 320 })
    expect(cornerPoint(start, 'se')).toEqual({ x: 340, y: 320 })
  })
})

describe('scaleCropBoxAroundCenter and rescaleCropBox', () => {
  it('grows and shrinks symmetrically around the box centre when room allows', () => {
    const bounds = { x: 0, y: 0, width: 600, height: 600 }
    const box = { x: 200, y: 200, width: 200, height: 200 }
    const shrunk = scaleCropBoxAroundCenter(box, 0.5, bounds, 1)
    expect(shrunk).toEqual({ x: 250, y: 250, width: 100, height: 100 })

    const grown = scaleCropBoxAroundCenter(shrunk, 2, bounds, 1)
    expect(grown).toEqual(box)
  })

  it('clamps to min and max size and shifts inward if growing against an edge', () => {
    const bounds = { x: 0, y: 0, width: 600, height: 400 }
    const nearRight = { x: 450, y: 150, width: 150, height: 150 }

    const grown = scaleCropBoxAroundCenter(nearRight, 2, bounds, 1)
    expect(grown.width).toBeCloseTo(300, 6)
    expect(grown.x + grown.width).toBeLessThanOrEqual(600)
    assertBoxInsideBounds(grown, bounds, 1)

    const atMin = scaleCropBoxAroundCenter(nearRight, 0.01, bounds, 1)
    expect(atMin.width).toBe(64)
    expect(atMin.height).toBe(64)
    // Centre stays (525, 225) -> x = 525 - 32 = 493, y = 225 - 32 = 193.
    expect(atMin.x).toBeCloseTo(493, 6)
    expect(atMin.y).toBeCloseTo(193, 6)

    const atMax = scaleCropBoxAroundCenter(nearRight, 50, bounds, 1)
    expect(atMax.width).toBe(400)
    expect(atMax.height).toBe(400)
    assertBoxInsideBounds(atMax, bounds, 1)

    expect(scaleCropBoxAroundCenter(nearRight, -1, bounds, 1)).toEqual(nearRight)
    expect(scaleCropBoxAroundCenter(nearRight, Number.NaN, bounds, 1)).toEqual(nearRight)
  })

  it('preserves source crop across responsive stage resizes', () => {
    const img: Size = { width: 2400, height: 1600 }
    const desktopBounds = fitImageRect(img, { width: 880, height: 580 })
    const mobileBounds = fitImageRect(img, { width: 343, height: 480 })
    const start = moveCropBox(
      scaleCropBoxAroundCenter(initialCropBox(desktopBounds, 1), 0.5, desktopBounds, 1),
      { x: 60, y: -40 },
      desktopBounds,
      1,
    )
    const resized = rescaleCropBox(start, desktopBounds, mobileBounds, 1)

    const r1 = boxToSourceRect(start, desktopBounds, img, 1)
    const r2 = boxToSourceRect(resized, mobileBounds, img, 1)
    expect(r2.sx).toBeCloseTo(r1.sx, 4)
    expect(r2.sy).toBeCloseTo(r1.sy, 4)
    expect(r2.sw).toBeCloseTo(r1.sw, 4)
    expect(r2.sh).toBeCloseTo(r1.sh, 4)
  })
})

describe('boxToSourceRect and outputSize', () => {
  it('maps initial centred avatar box on a wide image to exact centre square source pixels', () => {
    const img = { width: 1200, height: 600 }
    const bounds = fitImageRect(img, { width: 600, height: 600 }) // x:0, y:150, w:600, h:300
    const box = initialCropBox(bounds, 1) // x:150, y:150, w:300, h:300
    expect(boxToSourceRect(box, bounds, img, 1)).toEqual({
      sx: 300,
      sy: 0,
      sw: 600,
      sh: 600,
    })
  })

  it('maps resized 3:1 banner box back to exact source rectangle', () => {
    const img = { width: 3000, height: 1500 }
    const bounds = fitImageRect(img, { width: 600, height: 600 }) // x:0, y:150, w:600, h:300
    const box = { x: 150, y: 250, width: 300, height: 100 }
    const rect = boxToSourceRect(box, bounds, img, 3)
    expect(rect.sx).toBeCloseTo(750, 6)
    expect(rect.sy).toBeCloseTo(500, 6)
    expect(rect.sw).toBeCloseTo(1500, 6)
    expect(rect.sh).toBeCloseTo(500, 6)
  })

  it('never exceeds image bounds on odd float stage sizes', () => {
    const img = { width: 1920, height: 1080 }
    const bounds = fitImageRect(img, { width: 375, height: 553 })
    const box = moveCropBox(
      scaleCropBoxAroundCenter(initialCropBox(bounds, 3), 0.65, bounds, 3),
      { x: 9999, y: 9999 },
      bounds,
      3,
    )
    const r = boxToSourceRect(box, bounds, img, 3)
    expect(r.sx).toBeGreaterThanOrEqual(0)
    expect(r.sy).toBeGreaterThanOrEqual(0)
    expect(r.sx + r.sw).toBeLessThanOrEqual(img.width)
    expect(r.sy + r.sh).toBeLessThanOrEqual(img.height)
  })

  it('caps avatar at 1024x1024 and never upscales smaller crops', () => {
    expect(outputSize('avatar', { sw: 2500, sh: 2500 })).toEqual({
      width: AVATAR_MAX_PX,
      height: AVATAR_MAX_PX,
    })
    expect(outputSize('avatar', { sw: 1024, sh: 1024 })).toEqual({ width: 1024, height: 1024 })
    expect(outputSize('avatar', { sw: 420, sh: 420 })).toEqual({ width: 420, height: 420 })
    expect(outputSize('avatar', { sw: 419.999999999, sh: 420 })).toEqual({
      width: 420,
      height: 420,
    })
    expect(outputSize('avatar', { sw: 4, sh: 4 })).toEqual({ width: 4, height: 4 })
  })

  it('caps banner at 2400x800 and preserves 3:1 without upscaling source pixels', () => {
    expect(outputSize('banner', { sw: 3600, sh: 1200 })).toEqual({
      width: BANNER_MAX_WIDTH,
      height: BANNER_MAX_HEIGHT,
    })
    expect(outputSize('banner', { sw: 1500, sh: 500 })).toEqual({ width: 1500, height: 500 })
    expect(outputSize('banner', { sw: 1000, sh: 333.3333 })).toEqual({ width: 999, height: 333 })
    expect(outputSize('banner', { sw: 2399.9999999, sh: 800 })).toEqual({
      width: 2400,
      height: 800,
    })
    expect(outputSize('banner', { sw: 4, sh: 4 / 3 })).toEqual({ width: 3, height: 1 })
  })
})
