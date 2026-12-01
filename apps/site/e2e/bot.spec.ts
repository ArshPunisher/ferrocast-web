import { expect, test } from './test'

// Sparky on the Download page: decorative, eyes follow the cursor, moods react.
const pupil = (page: import('@playwright/test').Page) =>
  page.locator('[data-bot] .pupil').first().getAttribute('transform')

test('Sparky is decorative and his eyes follow the cursor', async ({ page }) => {
  await page.goto('/download/')
  const svg = page.locator('.head [data-bot] svg')
  await expect(svg).toHaveAttribute('aria-hidden', 'true')
  const box = (await svg.boundingBox())!
  const x = (t: string | null) => Number(/translate\(([-\d.]+)/.exec(t ?? '')?.[1])
  // The eyes ease toward the cursor: they have arrived when the pupil stops short of the edge.
  await page.mouse.move(box.x - 300, box.y + box.height * 0.4)
  await expect.poll(async () => x(await pupil(page))).toBeLessThan(-3)
  await page.mouse.move(Math.min(box.x + box.width + 120, 1430), box.y + box.height * 0.4)
  await expect.poll(async () => x(await pupil(page))).toBeGreaterThan(3)
})

test('Sparky gets excited over a download, and giggles when clicked', async ({ page }) => {
  await page.goto('/download/')
  const svg = page.locator('.head [data-bot] svg')
  // The first download on the page (the beta section, near the top, so Sparky stays in view).
  await page.locator('[data-bot-excite]').first().hover()
  await expect(svg).toHaveAttribute('data-mood', 'excited')
  await page.mouse.move(5, 600)
  await expect(svg).not.toHaveAttribute('data-mood', 'excited')
  await svg.click()
  await expect(svg).toHaveAttribute('data-mood', 'giggle')
  // keyboard focus on a download link counts too
  await page.locator('.notify-actions a').first().focus()
  await expect(svg).toHaveAttribute('data-mood', 'excited')
})

test('the 3D icon and its pause button are gone from the Download page', async ({ page }) => {
  await page.goto('/download/')
  await expect(page.locator('[data-station], .st-pause')).toHaveCount(0)
})
