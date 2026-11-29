import { expect, test, type Locator, type Page } from '@playwright/test'
import { open, settled } from './helpers'

// "Everywhere" is per picture (3.8.3): a sound added as Everywhere on the wide picture plays in
// the wide picture only, one added on the vertical picture in the vertical one only, and taking
// one off a picture leaves the other with it. Run against the demo engine.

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
  await page.getByRole('button', { name: 'Go live to panel: move, pop out or hide' }).click()
  await page.getByRole('menuitem', { name: 'Hide this panel' }).click()
  await settled(page)
  const audio = page.getByRole('region', { name: 'Audio' })
  await expect(audio).toBeVisible()
  // The vertical picture on, and both pictures shown, so each side can be switched to.
  await page.getByRole('button', { name: 'Vertical', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Pictures shown' })).toBeVisible()
  return audio
}

const wide = (page: Page) => page.getByRole('button', { name: 'Wide picture only' })
const tall = (page: Page) => page.getByRole('button', { name: 'Vertical picture only' })

/** Adds a mic as an Everywhere sound on the picture the panels edit now. */
async function addEverywhere(page: Page, audio: Locator, name: string) {
  await audio.getByRole('button', { name: 'Add sound' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /MacBook Pro Microphone/ }).click()
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name)
  const every = dialog.getByRole('switch', { name: 'Every scene' })
  await every.check()
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

const mute = (audio: Locator, name: string) => audio.getByRole('button', { name: `Mute ${name}` })

test.describe('Everywhere, one picture at a time', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
  })

  test('a sound added Everywhere on the vertical picture plays there only, and a wide one the other way round', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    await addEverywhere(page, audio, 'Tall mic')
    await expect(mute(audio, 'Tall mic')).toBeVisible()
    await expect(audio.getByText('Everywhere').first()).toBeVisible()
    await wide(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()
    await expect(mute(audio, 'Tall mic')).toHaveCount(0)

    await addEverywhere(page, audio, 'Wide mic')
    await expect(mute(audio, 'Wide mic')).toBeVisible()
    await tall(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()
    await expect(mute(audio, 'Tall mic')).toBeVisible()
    await expect(mute(audio, 'Wide mic')).toHaveCount(0)
  })

  test('removing a sound on the vertical side leaves the wide picture with it, and the other way round', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    // Desktop Audio plays on both pictures (as every collection from before did).
    await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('Remove Desktop Audio from the vertical picture?')
    await expect(dialog).toContainText('the main picture keeps it')
    await dialog.getByRole('button', { name: 'Remove' }).click()
    await expect(mute(audio, 'Desktop Audio')).toHaveCount(0)
    await wide(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()

    // Now the last picture: nothing else plays it, so the confirm says it is deleted.
    await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    await expect(dialog).toContainText('Remove Desktop Audio from the main picture?')
    await expect(dialog).toContainText('Nothing else uses it, so it is deleted')
    await dialog.getByRole('button', { name: 'Remove' }).click()
    await expect(mute(audio, 'Desktop Audio')).toHaveCount(0)
    await tall(page).click()
    await expect(mute(audio, 'Desktop Audio')).toHaveCount(0)
  })

  test('the drawer has a Plays in for each picture: Not on vertical takes it off that picture only', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    const drawer = page.getByRole('complementary', { name: 'Desktop Audio settings' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('tab', { name: 'Sound' }).click()
    const main = drawer.locator('[data-plays-in="main"]')
    const vertical = drawer.locator('[data-plays-in="vertical"]')
    await expect(main.getByRole('radio', { name: 'Every scene' })).toBeChecked()
    await expect(vertical.getByRole('radio', { name: 'Every scene' })).toBeChecked()
    await vertical.getByRole('radio', { name: 'Not on vertical' }).click()
    await expect(vertical.getByRole('radio', { name: 'Not on vertical' })).toBeChecked()
    // The wide picture still plays it, and it cannot be taken off the last picture from here.
    await expect(main.getByRole('radio', { name: 'Not on main' })).toBeDisabled()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(mute(audio, 'Desktop Audio')).toHaveCount(0)
    await wide(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()
    // And back: Every scene on the vertical picture plays it there again.
    await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await drawer.getByRole('tab', { name: 'Sound' }).click()
    await drawer
      .locator('[data-plays-in="vertical"]')
      .getByRole('radio', { name: 'Every scene' })
      .click()
    await page.getByRole('button', { name: 'Done' }).click()
    await tall(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()
  })

  test('the drawer’s Remove names the picture and keeps the other one', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    await audio.getByRole('button', { name: 'More for Desktop Audio' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    const drawer = page.getByRole('complementary', { name: 'Desktop Audio settings' })
    const remove = drawer.getByRole('button', { name: 'Remove from vertical' })
    await remove.click()
    await expect(drawer.getByRole('button', { name: 'Sure? Remove from vertical' })).toBeVisible()
    await drawer.getByRole('button', { name: 'Sure? Remove from vertical' }).click()
    await expect(drawer).toHaveCount(0)
    await expect(mute(audio, 'Desktop Audio')).toHaveCount(0)
    await wide(page).click()
    await expect(mute(audio, 'Desktop Audio')).toBeVisible()
  })
})
