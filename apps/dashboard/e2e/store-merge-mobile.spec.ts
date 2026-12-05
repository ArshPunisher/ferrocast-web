// The Store (with the designs merged in) at 375 px: nothing scrolls sideways, the kind chips are one
// scrolling row, text stays at 12 px or more, cards open their own page, and the item page's
// buttons stack full width.

import { expect, test, type Page } from '@playwright/test'
import { demo, open } from './helpers'

const grid = (page: Page) => page.locator('[aria-live="polite"]')
const card = (page: Page, name: string) => grid(page).getByRole('article', { name, exact: true })
const sideways = (page: Page) => () =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

/** Elements with their own text smaller than 12 px inside `testId`. */
const tiny = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((root) => {
    let n = 0
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())) continue
      if (el.closest('[data-overlay-preview], .fc-alert-host')) continue
      if (parseFloat(getComputedStyle(el).fontSize) < 12) n++
    }
    return n
  })

for (const scheme of ['dark', 'light'] as const) {
  test.describe(`Store, 375 px, ${scheme}`, () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: scheme })

    test('fits the screen, filters, installs and opens a page by touch', async ({ page }) => {
      await open(page, 'store')
      await expect(card(page, 'Tracer Grid')).toBeVisible()
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)

      // The kind chips are one row that scrolls inside itself.
      const chips = page.getByRole('group', { name: 'Filter by kind' })
      const tops = await chips
        .getByRole('button')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
      expect(new Set(tops).size).toBe(1)
      await chips.getByRole('button', { name: /^Alerts/ }).scrollIntoViewIfNeeded()
      await chips.getByRole('button', { name: /^Alerts/ }).click()
      await expect(card(page, 'Arcade Ticker Alert')).toBeVisible()
      await expect(card(page, 'Tracer Grid')).toHaveCount(0)
      await chips.getByRole('button', { name: /^All/ }).click()
      expect(await tiny(page, 'store-screen')).toBe(0)

      const tracer = card(page, 'Tracer Grid')
      await tracer.scrollIntoViewIfNeeded()
      await tracer.getByRole('button', { name: 'Get' }).click()
      await expect(page.getByText('Tracer Grid installed.')).toBeVisible()
      await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Use' })).toBeVisible()

      await card(page, 'Forge').scrollIntoViewIfNeeded()
      await card(page, 'Forge').getByRole('link', { name: 'Forge' }).click()
      await expect(page).toHaveURL(/#\/store\/builtin\.forge$/)
      await expect(page.getByTestId('store-item-detail')).toBeVisible()
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)
    })

    test('the item page buttons stack full width and stay in reach', async ({ page }) => {
      await open(page, 'store/builtin.forge')
      const row = page.getByTestId('item-actions')
      await expect(row.getByRole('button', { name: 'Use theme' })).toBeVisible()
      const boxes = await row.locator('> *').evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect()
          return { left: Math.round(r.left), width: Math.round(r.width) }
        }),
      )
      expect(boxes.length).toBe(3)
      // Same left edge and the same width: a column, not a ragged wrap.
      expect(new Set(boxes.map((b) => b.left)).size).toBe(1)
      expect(new Set(boxes.map((b) => b.width)).size).toBe(1)
      expect(boxes[0]!.width).toBeGreaterThan(300)
      expect(await tiny(page, 'store-item-detail')).toBe(0)
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)
    })

    test('My designs fits too', async ({ page }) => {
      await open(page, 'store/mine')
      await expect(page.getByRole('button', { name: 'Make new design' }).first()).toBeVisible()
      await expect(page.getByTestId('make-new-card')).toBeVisible()
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)
      expect(await tiny(page, 'store-screen')).toBe(0)
    })

    test('offline and empty states fit too', async ({ page }) => {
      await open(page, 'store')
      await demo(page, `(d) => d.setStoreFault('unreachable')`)
      await page.evaluate(() => {
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/store'
      })
      await expect(page.getByTestId('store-screen').getByRole('alert')).toBeVisible()
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)
      await demo(page, `(d) => d.setStoreFault('empty')`)
      await page.evaluate(() => {
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/store'
      })
      await expect(page.getByTestId('store-not-published')).toBeVisible()
      await expect.poll(sideways(page)).toBeLessThanOrEqual(1)
    })
  })
}
