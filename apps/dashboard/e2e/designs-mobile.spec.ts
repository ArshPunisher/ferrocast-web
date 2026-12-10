// Designs at phone width (375 px) in both themes: nothing scrolls sideways, the designer's
// inspector becomes a bottom sheet, Send to stream stays in reach.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

async function noSideScroll(page: Page): Promise<void> {
  await expect
    .poll(
      () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      'nothing scrolls sideways',
    )
    .toBeLessThanOrEqual(1)
}

for (const scheme of ['dark', 'light'] as const) {
  test.describe(`375 px, ${scheme}`, () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: scheme })

    test('gallery', async ({ page }) => {
      await open(page, 'designs')
      await expect(page.getByRole('article').first()).toBeVisible()
      await noSideScroll(page)
      await page
        .getByRole('group', { name: 'Genre' })
        .getByRole('button', { name: /^Cozy/ })
        .click()
      await expect(page.getByRole('article').first()).toBeVisible()
    })

    test('designer: the inspector is a bottom sheet, and Send to stream stays in reach', async ({
      page,
    }) => {
      await open(page, 'designer/builtin.sparky-cheers')
      await noSideScroll(page)
      await expect(page.getByRole('button', { name: 'Send to stream' })).toBeVisible()
      await page.getByRole('tab', { name: 'Text' }).click()
      await expect(page.getByRole('textbox', { name: 'Headline' })).toBeVisible()
      await page.getByRole('tab', { name: 'Text' }).click()
      await expect(page.getByRole('textbox', { name: 'Headline' })).toBeHidden()
    })
  })
}
