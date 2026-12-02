import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

// The source drawer for a sound whose "Plays in" was moved to other scenes: it is the same sound,
// so the drawer keeps all of it. Its top edge has the same line as its left one.

const shots = process.env.FC_SHOTS

function snap(page: Page, name: string) {
  if (!shots) return Promise.resolve()
  mkdirSync(shots, { recursive: true })
  return page.screenshot({ path: join(shots, name) })
}

async function openStudio(page: Page, narrow = false) {
  await page.addInitScript(() => {
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-standby-scene')
  })
  await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
  await page.getByRole('button', { name: 'Start the Studio' }).click()
  await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10_000 })
  if (narrow) {
    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Audio', { exact: true })
      .click()
  }
  const audio = page.getByRole('region', { name: 'Audio' })
  await expect(audio).toBeVisible()
  return audio
}

test.describe('the drawer of a sound that left the scene', () => {
  test('keeps the sound, its tabs, its type and where it plays', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'The desktop layout; the narrow one is checked in the top border test.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    await audio.getByRole('button', { name: 'More for Mic' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    const drawer = page.getByRole('complementary', { name: 'Mic settings' })
    await drawer.getByRole('tab', { name: 'Sound' }).click()
    // Play only in another scene than this one.
    await drawer.getByRole('radio', { name: 'Some scenes' }).click()
    const tiles = drawer.locator('button[aria-pressed][title]')
    const names = await tiles.evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''))
    const current = await page
      .getByRole('region', { name: 'Scenes' })
      .locator('[aria-current="true"]')
      .first()
      .innerText()
      .catch(() => '')
    const other = names.find((n) => n && !n.startsWith('Mute') && !current.includes(n))!
    await drawer.getByRole('button', { name: other, exact: true }).click()
    await drawer.getByRole('button', { name: /^Play only in/ }).click()
    // Gone from this scene's mixer, but the drawer is still the same sound, whole.
    await expect(audio.getByRole('button', { name: 'Mute Mic' })).toHaveCount(0)
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('tab', { name: 'Sound' })).toBeVisible()
    await expect(drawer.getByRole('tab', { name: 'Filters' })).toBeVisible()
    await expect(drawer.getByRole('tab', { name: 'Settings' })).toBeVisible()
    await expect(drawer.locator('[data-not-in-scene]')).toContainText(
      `Not in this scene · plays in ${other}`,
    )
    await snap(page, 'drawer-away-1280.png')
  })

  for (const [w, h, name] of [
    [1280, 800, 'drawer-top-border-1280.png'],
    [375, 740, 'drawer-top-border-375.png'],
  ] as const) {
    test(`the drawer has a top border like its left one at ${w} px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h })
      const audio = await openStudio(page, w < 600)
      await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
      await page.getByRole('menuitem', { name: 'Settings' }).click()
      const drawer = page.getByRole('complementary', { name: 'Desktop Audio settings' })
      await expect(drawer).toBeVisible()
      await expect
        .poll(() =>
          drawer.evaluate((el) => {
            const c = getComputedStyle(el)
            return {
              matchesLeft:
                c.borderTopWidth === c.borderLeftWidth &&
                c.borderTopStyle === c.borderLeftStyle &&
                c.borderTopColor === c.borderLeftColor,
              topWidth: c.borderTopWidth,
              top: [c.borderTopWidth, c.borderTopStyle, c.borderTopColor],
              left: [c.borderLeftWidth, c.borderLeftStyle, c.borderLeftColor],
            }
          }),
        )
        .toMatchObject({ matchesLeft: true, topWidth: '1px' })
      await snap(page, name)
    })
  }
})
