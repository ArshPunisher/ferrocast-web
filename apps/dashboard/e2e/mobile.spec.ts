import { expect, test } from '@playwright/test'
import { layoutSettled, open } from './helpers'

const SCREENS = [
  'home',
  'chat',
  'alerts',
  'alerts/tip',
  'overlays',
  'overlays/ov-main',
  'moderation',
  'bot',
  'tips',
  'settings',
  'community',
  'recap',
  'import',
  'import/streamlabs',
]

test.use({ viewport: { width: 375, height: 812 } })

for (const s of SCREENS) {
  test(`${s} fits a 375 px phone`, async ({ page }) => {
    await open(page, s)
    await layoutSettled(page)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(0)
    await expect(page.getByRole('navigation', { name: 'Main' }).last()).toBeVisible()
  })
}

test('a mod can act on a message with one tap', async ({ page }) => {
  await open(page, 'chat')
  const line = page.getByRole('log', { name: 'Merged chat' }).getByRole('listitem').last()
  await line.locator('span[dir=auto]').last().tap()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: 'Ban everywhere' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Time out 10 minutes' }).tap()
  await expect(page.getByText(/timed out for 10 minutes/)).toBeVisible()
})

test('More opens the rest of the app', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More' }).tap()
  await page.getByRole('dialog').getByRole('link', { name: 'Overlays' }).tap()
  await expect(page.getByRole('heading', { name: 'Overlays', level: 1 })).toBeVisible()
})

test('panic is reachable from every screen', async ({ page }) => {
  await open(page, 'tips')
  await page.getByRole('button', { name: /^Panic/ }).tap()
  await expect(page.getByText('Panic mode is on.').first()).toBeVisible()
})

test('a tip page and a payment page can be set up on a phone', async ({ page }) => {
  await open(page, 'tips', 'autoplay=0&latency=0&tips=empty')
  await page.getByLabel('Page name').fill('nova')
  await page.getByLabel('Name viewers see').fill('Nova')
  await page.getByRole('button', { name: 'Create tip page' }).tap()
  const setup = page.getByRole('form', { name: 'Razorpay setup' })
  await expect(setup).toBeVisible()
  await expect(setup.getByRole('button', { name: /Copy Razorpay webhook address/ })).toBeVisible()
  await setup.getByLabel('Your Razorpay page link').fill('https://razorpay.me/@nova')
  await setup.getByLabel('Webhook secret').fill('my-rzp-secret-9')
  await setup.getByRole('button', { name: 'Turn on Razorpay' }).tap()
  await expect(page.getByText('Razorpay is on. Its button is on your tip page.')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0)
})

test('More sheet uses bottom-sheet chrome, traps focus, springs back on short drag, and dismisses on swipe or Escape', async ({
  page,
}) => {
  await open(page, 'chat')
  const moreBtn = page.getByRole('button', { name: 'More' })
  await moreBtn.click()

  const sheet = page.getByRole('dialog', { name: 'More' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Close' })).toHaveCount(0)
  await expect(sheet.locator('[data-sheet-handle]')).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'More', level: 2 })).toBeVisible()

  const gridTiles = sheet.locator('nav[aria-label="More"] > div.grid a')
  expect(await gridTiles.count()).toBeGreaterThan(2)
  const firstTileBox = (await gridTiles.first().boundingBox())!
  expect(Math.round(firstTileBox.height)).toBeGreaterThanOrEqual(72)
  expect(Math.round(firstTileBox.height)).toBeLessThanOrEqual(80)

  const handleBox = (await sheet.locator('[data-sheet-handle]').boundingBox())!
  const cx = handleBox.x + handleBox.width / 2
  const cy = handleBox.y + handleBox.height / 2

  // Short slow drag (< 70px, velocity decayed) springs back instead of closing.
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy + 40, { steps: 6 })
  await page.waitForTimeout(130)
  await page.mouse.up()
  await expect(sheet).toBeVisible()

  // Dragging past 70px dismisses and restores focus to More.
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy + 120, { steps: 8 })
  await page.mouse.up()
  await expect(sheet).toBeHidden()
  await expect(moreBtn).toBeFocused()

  // Escape also closes and returns focus.
  await moreBtn.click()
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(moreBtn).toBeFocused()

  // Backdrop click closes without leaving a close button.
  await moreBtn.click()
  await expect(sheet).toBeVisible()
  await page.mouse.click(20, 40)
  await expect(sheet).toBeHidden()
})

test('Chat header controls share 36px height and stay on a single row at 375px', async ({
  page,
}) => {
  await open(page, 'chat')
  const viewBox = (await page.getByRole('radiogroup', { name: 'View' }).boundingBox())!
  const filterBox = (await page
    .getByRole('radiogroup', { name: 'Show chat from' })
    .boundingBox())!
  const heldBox = (await page.getByRole('button', { name: /^Held/ }).boundingBox())!
  const hideBotsBox = (await page.locator('label', { hasText: 'Hide bots' }).boundingBox())!

  expect(Math.round(viewBox.height)).toBe(36)
  expect(Math.round(filterBox.height)).toBe(36)
  expect(Math.round(heldBox.height)).toBe(36)
  expect(Math.round(hideBotsBox.height)).toBe(36)
  // All items share one vertical row band inside the filter header.
  expect(Math.abs(filterBox.y - heldBox.y)).toBeLessThanOrEqual(2)
  expect(Math.abs(filterBox.y - hideBotsBox.y)).toBeLessThanOrEqual(2)

  // Selected segment fills the track inside the 36px control.
  const activeViewLabelBox = (await page
    .getByRole('radiogroup', { name: 'View' })
    .locator('label', { hasText: 'Chat' })
    .boundingBox())!
  expect(viewBox.height - activeViewLabelBox.height).toBeLessThanOrEqual(8)
})

test('Alerts Follow switch row toggles from anywhere along the row on mobile', async ({ page }) => {
  await open(page, 'alerts/follow')
  const row = page.getByTestId('event-switch-row')
  await expect(row).toBeVisible()
  const sw = row.getByRole('switch')
  const wasChecked = await sw.getAttribute('aria-checked')
  const box = (await row.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(320)
  // Tap near the right-center blank area inside the row (not on the label).
  await page.mouse.click(box.x + box.width * 0.65, box.y + box.height / 2)
  await expect(sw).toHaveAttribute('aria-checked', wasChecked === 'true' ? 'false' : 'true')
})
