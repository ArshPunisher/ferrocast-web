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

test.describe('preview corner buttons', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop stage controls')

  // Colour of the text against the pill behind it, as the eye gets them (WCAG ratio).
  for (const theme of ['slate', 'daylight']) {
    test(`are readable on the dark stage (${theme}): 4.5:1 or better`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await open(page, DESIGN)
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const stage = page.getByRole('figure', { name: /alert preview/ })
      const names = [/^Backdrop:/, /^Preview size:/, /preview( sound)?$/i, /^Replay$/]
      for (const name of names) {
        const b = stage.getByRole('button', { name })
        await expect(b).toBeVisible()
        const ratio = await b.evaluate((el) => {
          const lum = (c: string) => {
            const m = c.match(/[\d.]+/g)!.map(Number)
            const [r, g, bl] = m.slice(0, 3).map((v) => {
              const x = v / 255
              return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
            })
            return { l: 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!, a: m[3] ?? 1 }
          }
          const cs = getComputedStyle(el)
          const fg = lum(cs.color)
          const bg = lum(cs.backgroundColor)
          if (bg.a < 1) return 0 // a see-through pill reads as whatever is behind it
          const [hi, lo] = fg.l > bg.l ? [fg.l, bg.l] : [bg.l, fg.l]
          return (hi + 0.05) / (lo + 0.05)
        })
        expect(ratio, `${String(name)} in ${theme}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
