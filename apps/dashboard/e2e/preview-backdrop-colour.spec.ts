// The alert preview can sit on a flat colour of the streamer's choice (the A2 editor's
// "background colour"), to prove an alert reads on any colour. Remembered per person.

import { expect, test } from '@playwright/test'
import { open } from './helpers'

const DESIGN = 'alerts/follow'

test.describe('preview background colour', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop stage controls')
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test('the rainbow dot opens a colour field: type a hex, the stage takes it, and it is remembered', async ({
    page,
  }) => {
    await open(page, DESIGN)
    const bar = page.getByTestId('preview-bar')
    await bar.getByRole('button', { name: 'More backdrops' }).click()
    const hex = page.getByRole('textbox', { name: 'Backdrop colour', exact: true })
    // A first visit starts on white, as in the owner's mock-up.
    await expect(hex).toHaveValue('#ffffff')
    await hex.fill('#336699')
    await hex.press('Enter')
    const bg = page.getByRole('region', { name: 'Preview' }).getByTestId('backdrop-colour')
    await expect(bg).toHaveCSS('background-color', 'rgb(51, 102, 153)')
    // A word that is not a colour is refused with a message, and the stage keeps the last colour.
    await hex.fill('blue')
    await hex.press('Enter')
    await expect(page.getByRole('alert').filter({ hasText: /colour/i })).toBeVisible()
    await expect(bg).toHaveCSS('background-color', 'rgb(51, 102, 153)')
    await page.reload()
    await expect(
      page.getByRole('region', { name: 'Preview' }).getByTestId('backdrop-colour'),
    ).toHaveCSS('background-color', 'rgb(51, 102, 153)')
  })

  test('a word typed and left (no Enter) is refused too; Escape puts focus back on the dot', async ({
    page,
  }) => {
    await open(page, DESIGN)
    const bar = page.getByTestId('preview-bar')
    const more = bar.getByRole('button', { name: 'More backdrops' })
    await more.click()
    const hex = page.getByRole('textbox', { name: 'Backdrop colour', exact: true })
    await hex.fill('#gggggg')
    await hex.blur()
    await expect(page.getByRole('alert').filter({ hasText: /colour/i })).toBeVisible()
    await hex.focus()
    await page.keyboard.press('Escape')
    await expect(hex).toHaveCount(0)
    await expect(more).toBeFocused()
  })

  test('a dot picks its colour at once', async ({ page }) => {
    await open(page, DESIGN)
    await page.getByTestId('preview-bar').getByRole('button', { name: 'More backdrops' }).click()
    await page
      .getByRole('group', { name: 'More backdrops' })
      .getByRole('button', { name: 'Backdrop green' })
      .click()
    await expect(
      page.getByRole('region', { name: 'Preview' }).getByTestId('backdrop-colour'),
    ).toHaveCSS('background-color', 'rgb(0, 177, 64)')
  })
})

test.describe('preview corner buttons', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop stage controls')

  // Colour of the text against the pill behind it, as the eye gets them (WCAG ratio).
  for (const theme of ['slate', 'daylight']) {
    test(`are readable on any backdrop (${theme}): 4.5:1 or better`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await open(page, DESIGN)
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const stage = page.getByRole('figure', { name: /alert preview/ })
      // The pills sit on the picture, which can be any colour: Replay and the Live badge.
      const pills = [stage.getByRole('button', { name: 'Replay' }), stage.getByTestId('live-badge')]
      for (const b of pills) {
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
        expect(ratio, `${theme}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
