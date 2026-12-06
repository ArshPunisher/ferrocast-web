// The Alerts page has no top status row on a computer (owner, 6 Dec: "3 of 3 connected" and
// Panic crowded the editor). Panic stays reachable: its shortcut still works there, and every
// other page keeps the row.

import { expect, test } from '@playwright/test'
import { open } from './helpers'

test.describe('Alerts page top row', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout')

  test('is gone on Alerts, Panic still works by its shortcut, other pages keep it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts')
    await expect(page.getByRole('heading', { name: 'Alerts', exact: true }).first()).toBeVisible()
    await expect(page.getByTestId('topbar')).toBeHidden()
    await expect(page.getByRole('button', { name: /^Panic/ })).toBeHidden()
    await page.keyboard.press('Control+Alt+Shift+KeyP')
    await expect(page.getByText('Panic mode is on.').first()).toBeVisible()
    await page.keyboard.press('Control+Alt+Shift+KeyP')
    await expect(page.getByText('Panic mode is off.').first()).toBeVisible()
    await page.evaluate(() => (location.hash = '#/home'))
    await expect(page.getByTestId('topbar')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Panic/ })).toBeVisible()
  })
})
