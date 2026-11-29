import { expect, test, type Page } from '@playwright/test'
import { open, settled } from './helpers'

// The Audio panel on the vertical picture drives the vertical canvas's own mix: its faders and
// mutes are its own (they follow the main ones until set), and the main picture's stay as they
// were.

async function openStudio(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-standby-scene')
    localStorage.removeItem('fc-preview-view')
  })
  await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
  await page.getByRole('button', { name: 'Start the Studio' }).click()
  await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10_000 })
  await settled(page)
  // The Go live panel gives its room to the picture buttons.
  await page.getByRole('button', { name: 'Go live to panel: move, pop out or hide' }).click()
  await page.getByRole('menuitem', { name: 'Hide this panel' }).click()
  await settled(page)
  const audio = page.getByRole('region', { name: 'Audio' })
  await expect(audio).toBeVisible()
  return audio
}

test.describe('Audio panel, vertical picture', () => {
  test('mutes a sound for the vertical mix only, and keeps it apart from the main one', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    // The main picture first: Desktop Audio is heard.
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()

    // Turn the vertical picture on: it becomes the one the panels edit.
    await page.getByRole('button', { name: 'Vertical', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Pictures shown' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()

    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()

    // The wide picture's own mix is as it was.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toHaveCount(0)

    // And the vertical one stays muted.
    await page.getByRole('button', { name: 'Vertical picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()

    // Muting on the wide picture leaves the vertical one where it was put.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await page.getByRole('button', { name: 'Vertical picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
  })
})
