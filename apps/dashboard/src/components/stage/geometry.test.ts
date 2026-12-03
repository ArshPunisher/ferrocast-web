import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_PRESETS,
  canStepZoom,
  fitCanvasSize,
  nudgeLayerRect,
  parseZoomShortcut,
  resizeLayerRect,
  resolveCanvasMetrics,
  snapDragRect,
  snapThresholdForScale,
  stepZoom,
} from './geometry'

describe('stage geometry', () => {
  describe('fitCanvasSize', () => {
    it('fits a 16:9 landscape canvas inside wider available space while keeping aspect ratio', () => {
      const fit = fitCanvasSize(1200, 600, 1920, 1080, 20)
      // usable: 1160 x 560, height is limiting (560 / 1080 < 1160 / 1920)
      expect(fit.height).toBe(560)
      expect(fit.width).toBe(Math.round(1920 * (560 / 1080)))
      expect(fit.scale).toBeCloseTo(560 / 1080, 5)
    })

    it('fits a 9:16 portrait canvas inside wide space using height limit', () => {
      const fit = fitCanvasSize(900, 640, 1080, 1920, 20)
      // usable: 860 x 600
      expect(fit.height).toBe(600)
      expect(fit.width).toBe(Math.round(1080 * (600 / 1920)))
    })

    it('shrinks a landscape canvas inside a narrow 375px mobile container', () => {
      const fit = fitCanvasSize(355, 500, 1920, 1080, 16)
      // usable width: 323
      expect(fit.width).toBe(323)
      expect(fit.height).toBe(Math.round(1080 * (323 / 1920)))
    })

    it('returns zeroes for invalid or collapsed container dimensions', () => {
      expect(fitCanvasSize(0, 500, 1920, 1080)).toEqual({ width: 0, height: 0, scale: 0 })
      expect(fitCanvasSize(500, 0, 1920, 1080)).toEqual({ width: 0, height: 0, scale: 0 })
      expect(fitCanvasSize(500, 500, 0, 1080)).toEqual({ width: 0, height: 0, scale: 0 })
      expect(fitCanvasSize(-10, 400, 1920, 1080)).toEqual({ width: 0, height: 0, scale: 0 })
    })

    it('never produces negative usable space when padding exceeds container size', () => {
      const fit = fitCanvasSize(24, 24, 1920, 1080, 20)
      expect(fit.width).toBeGreaterThan(0)
      expect(fit.height).toBeGreaterThan(0)
    })
  })

  describe('resolveCanvasMetrics and zoom presets/stepping', () => {
    it('supports fit, 50%, 100%, and 200% zoom modes', () => {
      expect(ZOOM_PRESETS).toEqual(['fit', 0.5, 1, 2])

      const fit = resolveCanvasMetrics(800, 500, 1920, 1080, 'fit', 16)
      expect(fit.displayWidth).toBeLessThan(800)
      expect(fit.scale).toBe(fit.fitScale)

      const fifty = resolveCanvasMetrics(800, 500, 1920, 1080, 0.5, 16)
      expect(fifty.displayWidth).toBe(960)
      expect(fifty.displayHeight).toBe(540)
      expect(fifty.percent).toBe(50)

      const hundred = resolveCanvasMetrics(800, 500, 1920, 1080, 1, 16)
      expect(hundred.displayWidth).toBe(1920)
      expect(hundred.displayHeight).toBe(1080)
      expect(hundred.percent).toBe(100)

      const twoHundred = resolveCanvasMetrics(800, 500, 1920, 1080, 2, 16)
      expect(twoHundred.displayWidth).toBe(3840)
      expect(twoHundred.displayHeight).toBe(2160)
      expect(twoHundred.percent).toBe(200)
    })

    it('steps continuously from fit scale and clamps at bounds', () => {
      // Fit at ~0.38 -> next step up is 0.5, next step down is 0.33
      expect(stepZoom('fit', 'in', 0.38)).toBe(0.5)
      expect(stepZoom('fit', 'out', 0.38)).toBe(0.33)
      expect(stepZoom(0.5, 'in', 0.38)).toBe(0.67)
      expect(stepZoom(1, 'in', 0.38)).toBe(1.25)
      expect(stepZoom(MAX_ZOOM, 'in', 0.38)).toBe(MAX_ZOOM)
      expect(stepZoom(MIN_ZOOM, 'out', 0.38)).toBe(MIN_ZOOM)
      expect(canStepZoom(MAX_ZOOM, 'in', 0.38)).toBe(false)
      expect(canStepZoom(MIN_ZOOM, 'out', 0.38)).toBe(false)
      expect(canStepZoom(0.5, 'out', 0.38)).toBe(true)

      // Fit below MIN_ZOOM (e.g. 375 px phone or 4K overlay): zooming out stays in 'fit'
      // instead of jumping up to 25%, while zooming in steps cleanly to 25%.
      expect(stepZoom('fit', 'out', 0.16)).toBe('fit')
      expect(stepZoom('fit', 'out', 0.25)).toBe('fit')
      expect(canStepZoom('fit', 'out', 0.16)).toBe(false)
      expect(canStepZoom('fit', 'out', 0.25)).toBe(false)
      expect(stepZoom('fit', 'in', 0.16)).toBe(MIN_ZOOM)
      expect(canStepZoom('fit', 'in', 0.16)).toBe(true)
      expect(stepZoom(MIN_ZOOM, 'out', 0.16)).toBe('fit')
      expect(canStepZoom(MIN_ZOOM, 'out', 0.16)).toBe(true)

      // Fit above MAX_ZOOM (tiny overlay): zooming in stays in 'fit'.
      expect(stepZoom('fit', 'in', 3.5)).toBe('fit')
      expect(canStepZoom('fit', 'in', 3.5)).toBe(false)
    })

    it('parses Ctrl/Cmd +/-/0 zoom keyboard shortcuts', () => {
      expect(
        parseZoomShortcut({
          key: '=',
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        }),
      ).toBe('in')
      expect(
        parseZoomShortcut({
          key: '+',
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          shiftKey: true,
        }),
      ).toBe('in')
      expect(
        parseZoomShortcut({
          key: '-',
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        }),
      ).toBe('out')
      expect(
        parseZoomShortcut({
          key: '0',
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          shiftKey: false,
        }),
      ).toBe('fit')
      expect(
        parseZoomShortcut({
          key: '0',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        }),
      ).toBeNull()
      expect(
        parseZoomShortcut({
          key: '=',
          ctrlKey: true,
          metaKey: false,
          altKey: true,
          shiftKey: false,
        }),
      ).toBeNull()
    })

    it('scales snap threshold inversely with zoom while keeping sensible clamps', () => {
      expect(snapThresholdForScale(1)).toBe(8)
      expect(snapThresholdForScale(0.25)).toBe(24)
      expect(snapThresholdForScale(2)).toBe(4)
    })
  })

  describe('snapDragRect', () => {
    const bounds = { width: 1920, height: 1080 }
    const anchorTarget = {
      id: 'anchor',
      rect: { x: 200, y: 120, w: 400, h: 160 },
      visible: true,
    }

    it('snaps moving widget center to canvas center lines and emits guide coordinates', () => {
      const snapped = snapDragRect({ x: 856, y: 486, w: 200, h: 100 }, bounds, [anchorTarget], {
        threshold: 8,
      })
      // Canvas center is (960, 540), so centered widget is at (860, 490)
      expect(snapped.x).toBe(860)
      expect(snapped.y).toBe(490)
      expect(snapped.guidesX).toContain(960)
      expect(snapped.guidesY).toContain(540)
    })

    it('snaps edges and centers to other visible layers', () => {
      // Anchor X edges/center: 200, 400 (center), 600 (right)
      // Anchor Y edges/center: 120, 200 (center), 280 (bottom)
      const leftToRight = snapDragRect({ x: 604, y: 277, w: 120, h: 80 }, bounds, [anchorTarget], {
        threshold: 8,
      })
      expect(leftToRight.x).toBe(600)
      expect(leftToRight.y).toBe(280)
      expect(leftToRight.guidesX).toEqual([600])
      expect(leftToRight.guidesY).toEqual([280])

      // Moving widget center aligned to anchor center (x+w/2 = 400 => x = 350)
      const centerToCenter = snapDragRect(
        { x: 353, y: 420, w: 100, h: 80 },
        bounds,
        [anchorTarget],
        {
          threshold: 8,
        },
      )
      expect(centerToCenter.x).toBe(350)
      expect(centerToCenter.guidesX).toEqual([400])
      expect(centerToCenter.guidesY).toEqual([])
    })

    it('ignores hidden layers and respects threshold + canvas bounds', () => {
      const hidden = { ...anchorTarget, visible: false }
      const res = snapDragRect({ x: 604, y: 277, w: 120, h: 80 }, bounds, [hidden], {
        threshold: 8,
      })
      expect(res.x).toBe(604)
      expect(res.y).toBe(277)
      expect(res.guidesX).toEqual([])
      expect(res.guidesY).toEqual([])
    })

    it('snaps to outer canvas edges and picks closest snap when multiple are within threshold', () => {
      const nearOrigin = snapDragRect({ x: 4, y: 5, w: 120, h: 80 }, bounds, [], { threshold: 8 })
      expect(nearOrigin.x).toBe(0)
      expect(nearOrigin.y).toBe(0)
      expect(nearOrigin.guidesX).toEqual([0])
      expect(nearOrigin.guidesY).toEqual([0])
    })
  })

  describe('nudgeLayerRect and resizeLayerRect', () => {
    const bounds = { width: 1920, height: 1080 }

    it('nudges by 1 px normally and 10 px when Shift is held, clamped inside bounds', () => {
      const base = { x: 100, y: 100, w: 200, h: 100 }
      expect(nudgeLayerRect(base, bounds, 'ArrowRight', false)).toEqual({ ...base, x: 101 })
      expect(nudgeLayerRect(base, bounds, 'ArrowRight', true)).toEqual({ ...base, x: 110 })
      expect(nudgeLayerRect(base, bounds, 'ArrowLeft', false)).toEqual({ ...base, x: 99 })
      expect(nudgeLayerRect(base, bounds, 'ArrowUp', true)).toEqual({ ...base, y: 90 })
      expect(nudgeLayerRect(base, bounds, 'ArrowDown', false)).toEqual({ ...base, y: 101 })

      // Clamp at top-left and bottom-right boundaries
      expect(nudgeLayerRect({ x: 2, y: 3, w: 100, h: 80 }, bounds, 'ArrowLeft', true)?.x).toBe(0)
      expect(
        nudgeLayerRect({ x: 1815, y: 975, w: 100, h: 100 }, bounds, 'ArrowRight', true)?.x,
      ).toBe(1820)
      expect(
        nudgeLayerRect({ x: 1815, y: 975, w: 100, h: 100 }, bounds, 'ArrowDown', true)?.y,
      ).toBe(980)
      expect(nudgeLayerRect(base, bounds, 'Enter', false)).toBeNull()
    })

    it('resizes by 1 px or 10 px with minimum and canvas bounds enforced', () => {
      const base = { x: 1800, y: 900, w: 100, h: 80 }
      expect(resizeLayerRect(base, bounds, 'ArrowRight', false)).toEqual({ ...base, w: 101 })
      expect(resizeLayerRect(base, bounds, 'ArrowRight', true)).toEqual({ ...base, w: 110 })
      expect(resizeLayerRect({ x: 0, y: 0, w: 42, h: 35 }, bounds, 'ArrowLeft', true)?.w).toBe(40)
      expect(resizeLayerRect({ x: 0, y: 0, w: 42, h: 35 }, bounds, 'ArrowUp', true)?.h).toBe(32)
    })
  })
})
