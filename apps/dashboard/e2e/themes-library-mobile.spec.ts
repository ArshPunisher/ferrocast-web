// The Themes library at 375 px: nothing scrolls sideways, the genre chips are one scrolling
// row, text stays at 12 px or more, and install and the sheet work by touch-sized controls.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const grid = (page: Page) => page.locator('[aria-live="polite"]')
const card = (page: Page, name: string) => grid(page).getByRole('article', { name, exact: true })

for (const scheme of ['dark', 'light'] as const) {
  test.describe(`Themes library, 375 px, ${scheme}`, () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: scheme })

    test('fits the screen, filters, installs and opens the sheet', async ({ page }) => {
      await open(page, 'designs')
      await expect(card(page, 'Tracer Grid')).toBeVisible()
      const sideways = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      await expect.poll(sideways).toBeLessThanOrEqual(1)

      // Genre chips are one row that scrolls inside itself, search and sort sit side by side.
      const genre = page.getByRole('group', { name: 'Genre' })
      const rowBox = await genre.locator('> div').boundingBox()
      const chipBoxes = await genre
        .getByRole('button')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
      expect(new Set(chipBoxes.map((t) => Math.round(t))).size).toBe(1)
      expect(rowBox!.height).toBeLessThan(60)
      const search = await page.getByRole('searchbox', { name: 'Search themes' }).boundingBox()
      const sort = await page.getByLabel('Sort by').boundingBox()
      expect(Math.abs(search!.y - sort!.y)).toBeLessThan(8)

      await genre.getByRole('button', { name: /^Cozy/ }).scrollIntoViewIfNeeded()
      await genre.getByRole('button', { name: /^Cozy/ }).click()
      await expect(card(page, 'Porch Lantern')).toBeVisible()
      await expect(card(page, 'Tracer Grid')).toHaveCount(0)
      await genre.getByRole('button', { name: /^All/ }).click()

      // No text under 12 px in the library.
      const tiny = await page.locator('[data-testid="themes-library"]').evaluate((root) => {
        let n = 0
        for (const el of root.querySelectorAll<HTMLElement>('*')) {
          if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())) continue
          if (parseFloat(getComputedStyle(el).fontSize) < 12) n++
        }
        return n
      })
      expect(tiny).toBe(0)

      const tracer = card(page, 'Tracer Grid')
      await tracer.scrollIntoViewIfNeeded()
      await tracer.getByRole('button', { name: 'Install' }).click()
      await expect(page.getByText('Tracer Grid installed.')).toBeVisible()
      await expect(
        card(page, 'Tracer Grid').getByRole('button', { name: 'Use theme' }),
      ).toBeVisible()

      await card(page, 'Forge').scrollIntoViewIfNeeded()
      await card(page, 'Forge').getByRole('button', { name: 'Preview' }).click()
      const sheet = page.getByRole('dialog', { name: 'Forge' })
      await expect(sheet.getByRole('button', { name: 'Make it yours' })).toBeInViewport()
      await expect(sheet.getByRole('button', { name: 'Use theme' })).toBeInViewport()
      await expect.poll(sideways).toBeLessThanOrEqual(1)
    })

    test('offline and empty states fit too', async ({ page }) => {
      await open(page, 'designs')
      await page.evaluate(() =>
        (window.__ferrocastDemo as unknown as { setStoreFault(f: string): void }).setStoreFault(
          'unreachable',
        ),
      )
      await page.evaluate(() => {
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/designs'
      })
      await expect(page.getByTestId('themes-offline')).toBeVisible()
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(1)
    })

    test('pulled installed theme warning + Uninstall fit at 375 px', async ({ page }) => {
      await open(page, 'designs')
      const tracer = card(page, 'Tracer Grid')
      await tracer.scrollIntoViewIfNeeded()
      await tracer.getByRole('button', { name: 'Install' }).click()
      await expect(card(page, 'Tracer Grid').getByText('Installed', { exact: true })).toBeVisible()
      await page.evaluate(() => {
        window.__ferrocastDemo?.pullStoreItem('tracer-grid', 'Removed due to a rendering bug')
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/designs'
      })
      await expect(page.getByTestId('themes-pulled-banner')).toBeVisible()
      await expect(
        card(page, 'Tracer Grid').getByTestId('theme-pulled-warning-tracer-grid'),
      ).toBeVisible()
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(1)
      await card(page, 'Tracer Grid').getByRole('button', { name: 'Uninstall' }).click()
      await expect(page.getByTestId('themes-pulled-banner')).toHaveCount(0)
    })
  })
}
