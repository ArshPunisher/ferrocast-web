// The Overlays and Store redesigns: a full-width card grid (no preset strip), and the Store's
// chips and grid with an honest "not published" state. Each at 1440, 1280 and 375 px, with no
// sideways scroll.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const SIZES = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '375', width: 375, height: 812 },
] as const

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** How many of `selector` sit on the first row of the grid. */
async function firstRow(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluateAll((els) => {
    const tops = els.map((e) => Math.round(e.getBoundingClientRect().top))
    return tops.filter((t) => Math.abs(t - (tops[0] ?? 0)) <= 2).length
  })
}

for (const size of SIZES) {
  test.describe(`at ${size.name}px`, () => {
    test.use({ viewport: { width: size.width, height: size.height } })

    test('Overlays: a full-width card grid, and no preset strip', async ({ page }) => {
      await open(page, 'overlays', 'autoplay=0&latency=0')
      await expect(page.getByRole('heading', { name: 'Overlays', level: 1 })).toBeVisible()
      await expect(page.getByText(/Quick-create from preset/i)).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'New overlay' })).toBeVisible()
      const list = page.locator('main ul').first()
      await expect(list).toBeVisible()
      // The grid uses the page's whole width, not a centred column.
      await expect
        .poll(async () => {
          const box = await list.boundingBox()
          const main = await page.locator('#main').boundingBox()
          return box && main ? box.width - main.width : Number.NEGATIVE_INFINITY
        })
        .toBeGreaterThanOrEqual(-72)
      await expect.poll(() => noSidewaysScroll(page)).toBe(true)
      await page.screenshot({ path: `../../../notes/design/redesign/built/B1-${size.name}.png` })
    })

    test('Store: kind chips and a full-width grid of cards', async ({ page }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await expect(page.getByRole('heading', { name: 'Store', level: 1 })).toBeVisible()
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
      await expect(page.getByRole('group', { name: 'Filter by kind' })).toBeVisible()
      await expect(page.getByRole('searchbox', { name: 'Search designs' })).toBeVisible()
      // No side rail any more: the grid is the whole width.
      await expect(page.getByRole('complementary', { name: /filters/i })).toHaveCount(0)
      const cards = 'main [aria-live="polite"] article'
      await page.locator(cards).first().waitFor()
      if (size.width >= 1280)
        await expect.poll(() => firstRow(page, cards)).toBeGreaterThanOrEqual(3)
      if (size.width === 375) await expect.poll(() => firstRow(page, cards)).toBe(1)
      await expect.poll(() => noSidewaysScroll(page)).toBe(true)
      await page.screenshot({ path: `../../../notes/design/redesign/built/D1-${size.name}.png` })
    })

    test('Store: a catalog that is not published says so, and the internet is not blamed', async ({
      page,
    }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
      await page.evaluate(() => window.__ferrocastDemo?.setStoreFault('not_published'))
      await page.getByRole('button', { name: 'Refresh catalog' }).click()
      const note = page.getByTestId('store-not-published')
      await expect(note).toBeVisible()
      await expect(note).toContainText('isn’t published yet')
      await expect(note).toContainText('internet connection is fine')
      await expect(page.getByText(/Check the internet/)).toHaveCount(0)
      // Nothing here promises installing from a link: that needs the catalog too.
      await expect(note).not.toContainText('ferrocast://')
      await expect(note.getByRole('button', { name: 'Check again' })).toBeVisible()
      await expect(note.getByRole('button', { name: 'Browse built-in designs' })).toBeVisible()
      await expect.poll(() => noSidewaysScroll(page)).toBe(true)
      // A real outage still says to check the connection.
      await page.evaluate(() => window.__ferrocastDemo?.setStoreFault('unreachable'))
      await note.getByRole('button', { name: 'Check again' }).click()
      await expect(page.getByRole('alert')).toContainText(/connection/i)
      await page.evaluate(() => window.__ferrocastDemo?.setStoreFault(null))
    })

    test('Store: plain words (no internal names) on the list, the pages and the link dialog', async ({
      page,
    }) => {
      const jargon = /\bp2e\b|WGSL|WASM|SHA-256/i
      await open(page, 'store', 'autoplay=0&latency=0')
      await expect(page.getByTestId('store-card-soft-dimmer-shader')).toBeVisible()
      // The list: cards and chips.
      expect(await page.locator('#main').innerText()).not.toMatch(jargon)
      await expect(
        page.getByTestId('store-card-soft-dimmer-shader').getByText('Plugin · shader'),
      ).toBeVisible()
      // An item's own page, for an alert and a shader.
      for (const id of ['arcade-ticker-alert', 'soft-dimmer-shader']) {
        await page.evaluate((i) => {
          window.location.hash = `#/store/${i}`
        }, id)
        const detail = page.getByTestId('store-item-detail')
        await expect(detail).toBeVisible()
        expect(await detail.innerText()).not.toMatch(/\bp2e\b|WGSL|WASM/i)
        await expect(detail.getByText('Verified on this PC')).toBeVisible()
      }
      // What a link says it will check.
      await page.evaluate(() => {
        window.location.hash = `#/store?link=${encodeURIComponent('ferrocast://store/install/arcade-ticker-alert')}`
      })
      const dlg = page.getByTestId('ferrocast-link-dialog')
      await expect(dlg.getByText(/Install “Arcade Ticker Alert”/)).toBeVisible()
      expect(await dlg.innerText()).not.toMatch(jargon)
      await dlg.getByRole('button', { name: 'Cancel' }).click()
      await expect(dlg).toHaveCount(0)
    })
  })
}
