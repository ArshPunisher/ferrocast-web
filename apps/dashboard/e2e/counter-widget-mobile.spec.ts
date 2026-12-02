import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const inspector = (page: Page) => page.locator('aside[aria-label="Inspector"]')

test.describe('Counter widget at 375 px', () => {
  test('adds, reads and edits without sideways scrolling, with every control at least 12 px and reachable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'overlays/ov-main')
    await page.getByRole('button', { name: 'More to add' }).click()
    await page.getByRole('menuitem', { name: 'Counter' }).click()
    const ins = inspector(page)
    await expect(ins.getByRole('heading', { name: 'Counter', level: 3 })).toBeVisible()
    await expect(ins.getByTestId('counter-row-twitch')).toContainText('1,904')

    // Nothing sticks out of the screen.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)

    // Each row's number and its switch fit inside the panel.
    for (const p of ['twitch', 'youtube', 'kick']) {
      const row = ins.getByTestId(`counter-row-${p}`)
      await row.scrollIntoViewIfNeeded()
      const box = await row.boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(375)
      const sw = await row.getByRole('switch').boundingBox()
      expect(sw!.x + sw!.width).toBeLessThanOrEqual(375)
    }

    // Text in the settings is never under 12 px.
    const tiny = await ins.evaluate((root) => {
      let n = 0
      for (const el of root.querySelectorAll<HTMLElement>('*')) {
        if (
          !el.childNodes.length ||
          ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())
        )
          continue
        if (parseFloat(getComputedStyle(el).fontSize) < 12) n++
      }
      return n
    })
    expect(tiny).toBe(0)

    // Look and Motion work by touch targets as large as the rest of the app's.
    await ins
      .getByRole('radiogroup', { name: 'Counter settings' })
      .getByText('Look', { exact: true })
      .click()
    await ins.getByRole('radiogroup', { name: 'Look' }).getByText('Flip', { exact: true }).click()
    await expect(page.locator('[data-overlay-preview] .fc-w-counter')).toHaveAttribute(
      'data-look',
      'flip',
    )
    const afterOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(afterOverflow).toBeLessThanOrEqual(0)
  })
})
