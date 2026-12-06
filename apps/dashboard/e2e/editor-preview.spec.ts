// The editor's alert preview is the real overlay drawn at real size (1920x1080) and only ever
// shrunk, never magnified. A picture blown up from a smaller raster is what looked blurry in
// the dev app (6 Dec): sharp text needs a scale of 1 or less.

import { expect, test } from '@playwright/test'
import { open } from './helpers'

/** How big the alert's canvas is drawn on screen compared with its own layout size. */
async function alertScale(page: import('@playwright/test').Page) {
  return page.locator('figure[aria-label$="alert preview"]').evaluate((fig) => {
    const find = (root: ParentNode): HTMLElement | null => {
      for (const n of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
        if (n.classList.contains('fa-stage')) return n
        if (n.shadowRoot) {
          const hit = find(n.shadowRoot)
          if (hit) return hit
        }
      }
      return null
    }
    const stage = find(fig)
    if (!stage) return null
    const host = (stage.getRootNode() as ShadowRoot).host as HTMLElement
    return {
      scale: stage.getBoundingClientRect().width / stage.offsetWidth,
      hostW: host.offsetWidth,
      hostH: host.offsetHeight,
    }
  })
}

test.describe('editor preview', () => {
  for (const [w, h] of [
    [1440, 900],
    [375, 800],
  ] as const) {
    test(`draws the alert at real size and only shrinks it (${w}px)`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h })
      await open(page, 'designer/builtin.quest-scroll')
      await expect.poll(() => alertScale(page)).not.toBeNull()
      const s = (await alertScale(page))!
      // The alert box is what OBS gives it on a 1080p scene: 800 x 360.
      expect(s.hostW).toBe(800)
      expect(s.hostH).toBe(360)
      // Real size or smaller: the 800 x 450 canvas fits the box at 0.8, the scene shrinks it more.
      expect(s.scale).toBeLessThanOrEqual(0.8 + 0.001)
      expect(s.scale).toBeGreaterThan(0.1)
    })
  }
})
