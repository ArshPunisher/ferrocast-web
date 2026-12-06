// The editor's alert preview is the real overlay drawn at real size (1920x1080). Real size only
// ever shrinks the scene; Fit frames the alert's card large, and where it magnifies it lays the
// scene out at the larger size (CSS zoom) instead of stretching a small picture, which is what
// looked blurry in the dev app (6 Dec).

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
    test(`draws the alert in its real 800 x 360 box (${w}px)`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h })
      await open(page, 'designer/builtin.sparky-peeks')
      await expect.poll(() => alertScale(page)).not.toBeNull()
      const s = (await alertScale(page))!
      // The alert box is what OBS gives it on a 1080p scene: 800 x 360.
      expect(s.hostW).toBe(800)
      expect(s.hostH).toBe(360)
      expect(s.scale).toBeGreaterThan(0.1)
    })
  }

  test('Zoomed (the default), Fit and Real size frame the alert three ways, and it is remembered', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'designer/builtin.sparky-peeks')
    await expect.poll(() => alertScale(page)).not.toBeNull()
    const stage = page.locator('figure[aria-label$="alert preview"]')
    const share = async () =>
      stage.evaluate((fig) => {
        const f = fig.getBoundingClientRect()
        const find = (root: ParentNode): HTMLElement | null => {
          for (const n of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
            if (n.classList.contains('fa')) return n
            if (n.shadowRoot) {
              const hit = find(n.shadowRoot)
              if (hit) return hit
            }
          }
          return null
        }
        const c = find(fig)?.getBoundingClientRect()
        return c ? Math.max(c.width / f.width, c.height / f.height) : 0
      })
    const choose = async (name: RegExp) => {
      await page.getByRole('button', { name: 'More backdrops' }).first().click()
      await page.getByRole('group', { name: 'Preview size' }).getByRole('button', { name }).click()
      await page.keyboard.press('Escape')
    }
    // Zoomed: the alert is about 55% of the preview (and labelled so).
    await expect.poll(share).toBeGreaterThanOrEqual(0.45)
    await expect.poll(share).toBeLessThan(0.65)
    await expect(page.getByTestId('zoom-label')).toBeVisible()
    const zoomed = (await alertScale(page))!.scale
    // Fit: as large as the stage allows (at least 60%).
    await choose(/^Fit/)
    await expect.poll(share).toBeGreaterThanOrEqual(0.6)
    // Real size: the whole scene, only ever shrunk, so the card is a small part of the preview.
    await choose(/^Real size/)
    await expect.poll(async () => (await alertScale(page))!.scale).toBeLessThan(zoomed * 0.8)
    expect((await alertScale(page))!.scale).toBeLessThanOrEqual(0.8 + 0.001)
    await expect.poll(share).toBeLessThan(0.45)
    await expect(page.getByTestId('zoom-label')).toHaveCount(0)
    // The choice is remembered.
    await page.reload()
    await expect.poll(share).toBeLessThan(0.45)
  })

  test('Fit puts the alert card in the middle of the preview, not off to a side', async ({
    page,
  }) => {
    // Reduced motion: the entrances only fade, so the card's place is its resting place.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'designer/builtin.sparky-peeks')
    await page.getByRole('button', { name: 'More backdrops' }).first().click()
    await page
      .getByRole('group', { name: 'Preview size' })
      .getByRole('button', { name: /^Fit/ })
      .click()
    await page.keyboard.press('Escape')
    const stage = page.locator('figure[aria-label$="alert preview"]')
    await expect
      .poll(async () =>
        stage.evaluate((fig) => {
          const f = fig.getBoundingClientRect()
          const find = (root: ParentNode): HTMLElement | null => {
            for (const n of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
              if (n.classList.contains('fa')) return n
              if (n.shadowRoot) {
                const hit = find(n.shadowRoot)
                if (hit) return hit
              }
            }
            return null
          }
          const c = find(fig)?.getBoundingClientRect()
          if (!c) return null
          const x = (c.left + c.width / 2 - f.left) / f.width
          const y = (c.top + c.height / 2 - f.top) / f.height
          const inside =
            c.left >= f.left && c.right <= f.right && c.top >= f.top && c.bottom <= f.bottom
          return inside && Math.abs(x - 0.5) < 0.08 && Math.abs(y - 0.5) < 0.08
        }),
      )
      .toBe(true)
  })
})
