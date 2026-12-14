// The Alerts editor's two side columns (events, inspector) can be dragged wider or narrower.
// Ported from alerts-editor-2 (the dock tests) to the A2 editor.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const num = async (loc: ReturnType<Page['getByRole']>) =>
  Number(await loc.getAttribute('aria-valuenow'))

for (const [width, height] of [
  [1280, 800],
  [1440, 900],
] as const) {
  test.describe(`resizing the columns at ${width}x${height}`, () => {
    test.skip(({ isMobile }) => isMobile, 'desktop layout')
    test.use({ viewport: { width, height } })

    test('the mouse resizes both columns, within limits, and the stage keeps 16:9 with no scroll', async ({
      page,
    }) => {
      await open(page, 'alerts/follow')
      const left = page.getByRole('separator', { name: 'Resize the events column' })
      const right = page.getByRole('separator', { name: 'Resize the inspector column' })
      await expect(left).toHaveAttribute('aria-valuemin', '200')
      await expect(left).toHaveAttribute('aria-valuemax', '360')
      await expect(right).toHaveAttribute('aria-valuemin', '300')
      // ResizeHandle exposes the live reachable ceiling (capped by the 55% stage share) rather
      // than static spec max 520; End key test below already allows <= 520.
      await expect(right).toHaveAttribute('aria-valuemax', width === 1280 ? '395' : '467')
      const w0 = await num(left)
      const lb = (await left.boundingBox())!
      await page.mouse.move(lb.x + lb.width / 2, lb.y + 200)
      await page.mouse.down()
      await page.mouse.move(lb.x + lb.width / 2 + 60, lb.y + 200, { steps: 5 })
      await page.mouse.up()
      await expect(left).toHaveAttribute('aria-valuenow', String(w0 + 60))
      // The events column really is that wide.
      const events = await page.getByRole('navigation', { name: 'Alert events' }).boundingBox()
      expect(Math.abs((events?.width ?? 0) - (w0 + 60))).toBeLessThanOrEqual(2)
      // Far past the limit: held at the maximum.
      const lb2 = (await left.boundingBox())!
      await page.mouse.move(lb2.x + lb2.width / 2, lb2.y + 200)
      await page.mouse.down()
      await page.mouse.move(lb2.x + 600, lb2.y + 200, { steps: 5 })
      await page.mouse.up()
      await expect.poll(() => num(left)).toBeLessThanOrEqual(360)
      // The inspector grows when its edge is dragged left and narrows when dragged right. It
      // starts from its least, so the room the wide events column leaves is never the limit.
      await right.focus()
      await page.keyboard.press('Home')
      await expect(right).toHaveAttribute('aria-valuenow', '300')
      const rb = (await right.boundingBox())!
      await page.mouse.move(rb.x + rb.width / 2, rb.y + 200)
      await page.mouse.down()
      await page.mouse.move(rb.x + rb.width / 2 - 30, rb.y + 200, { steps: 5 })
      await page.mouse.up()
      await expect(right).toHaveAttribute('aria-valuenow', '330')
      const rb2 = (await right.boundingBox())!
      await page.mouse.move(rb2.x + rb2.width / 2, rb2.y + 200)
      await page.mouse.down()
      await page.mouse.move(rb2.x + rb2.width / 2 + 10, rb2.y + 200, { steps: 5 })
      await page.mouse.up()
      await expect(right).toHaveAttribute('aria-valuenow', '320')
      await expect.poll(() => noSideScroll(page)).toBe(true)
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
        .toBeLessThanOrEqual(0)
    })

    test('the keyboard resizes: arrows, Shift, Home, End; double-click resets; it is remembered', async ({
      page,
    }) => {
      await open(page, 'alerts/follow')
      const right = page.getByRole('separator', { name: 'Resize the inspector column' })
      const def = await num(right)
      await right.focus()
      await page.keyboard.press('ArrowRight')
      await expect(right).toHaveAttribute('aria-valuenow', String(def - 16))
      await page.keyboard.press('Shift+ArrowRight')
      await expect(right).toHaveAttribute('aria-valuenow', String(def - 64))
      await page.keyboard.press('Shift+ArrowLeft')
      await expect(right).toHaveAttribute('aria-valuenow', String(def - 16))
      await page.keyboard.press('End')
      await expect.poll(() => num(right)).toBeLessThanOrEqual(520)
      await page.keyboard.press('Home')
      await expect(right).toHaveAttribute('aria-valuenow', '300')
      // Remembered after a reload; double-click gives the usual width back.
      await page.reload()
      const again = page.getByRole('separator', { name: 'Resize the inspector column' })
      await expect(again).toHaveAttribute('aria-valuenow', '300')
      await again.dblclick()
      await expect(again).toHaveAttribute('aria-valuenow', String(def))
      const left = page.getByRole('separator', { name: 'Resize the events column' })
      await left.focus()
      await page.keyboard.press('Home')
      await expect(left).toHaveAttribute('aria-valuenow', '200')
      await expect.poll(() => noSideScroll(page)).toBe(true)
    })
  })
}

test.describe('the inspector opens wide enough for the Character tiles', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout')

  test('about 440 wide at 1440, and the preview keeps 55% of what the events column leaves', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    const right = page.getByRole('separator', { name: 'Resize the inspector column' })
    await expect(right).toHaveAttribute('aria-valuenow', /^(43\d|44\d)$/)
    const m = await page.evaluate(() => {
      const w = (s: string) => document.querySelector(s)!.getBoundingClientRect().width
      return {
        editor: w('[data-testid="alerts-editor"]'),
        left: w('aside[aria-label="Events"]'),
        inspector: w('section[aria-label="Inspector"]'),
        stage: w('[data-testid="alerts-editor"] > div:nth-child(2)'),
      }
    })
    expect(Math.abs(m.inspector - 440)).toBeLessThanOrEqual(4)
    expect(m.stage / (m.editor - m.left)).toBeGreaterThanOrEqual(0.54)
    // The 3-column Character tiles are not cramped: each is at least 115 px wide at 440 px panel width.
    const tile = await page
      .getByRole('radiogroup', { name: 'Character' })
      .getByRole('radio')
      .first()
      .boundingBox()
    expect(tile?.width ?? 0).toBeGreaterThanOrEqual(115)
  })

  test('at 1280 it gives some back, so the preview still keeps its share', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'alerts/follow')
    await expect(page.getByTestId('alerts-editor')).toBeVisible()
    const m = await page.evaluate(() => {
      const w = (s: string) => document.querySelector(s)!.getBoundingClientRect().width
      return {
        editor: w('[data-testid="alerts-editor"]'),
        left: w('aside[aria-label="Events"]'),
        inspector: w('section[aria-label="Inspector"]'),
        stage: w('[data-testid="alerts-editor"] > div:nth-child(2)'),
      }
    })
    expect(m.inspector).toBeLessThan(440)
    expect(m.inspector).toBeGreaterThanOrEqual(300)
    expect(m.stage / (m.editor - m.left)).toBeGreaterThanOrEqual(0.54)
  })
})

test.describe('the columns at other sizes', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout')

  test('below 1280px there are no handles (the layout stacks)', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 })
    await open(page, 'alerts/follow')
    await expect(page.getByTestId('alerts-editor')).toBeVisible()
    await expect(page.getByRole('separator', { name: /Resize the/ })).toHaveCount(0)
  })

  test('on a phone there is no handle (the inspector is a bottom sheet)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await expect(page.getByTestId('alerts-editor')).toBeVisible()
    await expect(page.getByRole('separator', { name: /Resize the/ })).toHaveCount(0)
  })
})

// Review #18a: a squeeze (a narrower window) is not the person's choice; the saved width has to
// come back when the room does.
test.describe('the inspector column after the window is narrowed and widened', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout')
  test('goes back to the width it had', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    const right = page.getByRole('separator', { name: 'Resize the inspector column' })
    const before = await num(right)
    expect(before).toBeGreaterThanOrEqual(430)
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect.poll(() => num(right)).toBeLessThan(before)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect.poll(() => num(right)).toBe(before)
  })
})
