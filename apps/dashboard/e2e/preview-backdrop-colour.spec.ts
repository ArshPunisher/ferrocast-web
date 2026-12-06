// The alert preview can sit on a flat colour of the streamer's choice (the A2 editor's
// "background colour"), to prove an alert reads on any colour. Remembered per person.

import { expect, test } from '@playwright/test'
import { open } from './helpers'

const DESIGN = 'designer/builtin.pixel-arcade'

test.describe('preview background colour', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop stage controls')
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test('Colour is a backdrop: type a hex, the stage takes it, and it is remembered', async ({
    page,
  }) => {
    await open(page, DESIGN)
    const stage = page.getByRole('figure', { name: /alert preview/ })
    const btn = stage.getByRole('button', { name: /^Backdrop:/ })
    await expect(stage.getByRole('textbox', { name: 'Backdrop colour', exact: true })).toHaveCount(
      0,
    )
    for (let i = 0; i < 4 && !(await btn.textContent())?.includes('Colour'); i++) await btn.click()
    await expect(btn).toContainText('Colour')
    const hex = stage.getByRole('textbox', { name: 'Backdrop colour', exact: true })
    await expect(hex).toHaveValue('#181818')
    await hex.fill('#336699')
    await hex.press('Enter')
    const bg = stage.getByTestId('backdrop-colour')
    await expect(bg).toHaveCSS('background-color', 'rgb(51, 102, 153)')
    // A word that is not a colour is refused with a message, and the stage keeps the last colour.
    await hex.fill('blue')
    await hex.press('Enter')
    await expect(page.getByRole('alert').filter({ hasText: /colour/i })).toBeVisible()
    await expect(bg).toHaveCSS('background-color', 'rgb(51, 102, 153)')
    await page.reload()
    const again = page.getByRole('figure', { name: /alert preview/ })
    const btn2 = again.getByRole('button', { name: /^Backdrop:/ })
    for (let i = 0; i < 4 && !(await btn2.textContent())?.includes('Colour'); i++)
      await btn2.click()
    await expect(again.getByTestId('backdrop-colour')).toHaveCSS(
      'background-color',
      'rgb(51, 102, 153)',
    )
  })
})
