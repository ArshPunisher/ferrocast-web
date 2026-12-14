// The designer's Motion area (the approved motion board): recipes, the live option lists,
// feel, impact, placement and sound, Surprise me, Copy motion from another alert, the test
// amounts, the screenshot backdrop with its errors, saving, accessibility and 375 px.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { open, settled } from './helpers'

async function motionTab(page: Page): Promise<void> {
  await open(page, 'designer/builtin.sparky-peeks')
  await page.locator('#tab-motion').click()
  await expect(page.getByRole('button', { name: 'Surprise me' })).toBeVisible()
}

const trigger = (page: Page, testId: string) => page.getByTestId(`${testId}-trigger`)
const pickOption = async (page: Page, testId: string, name: RegExp | string) => {
  await trigger(page, testId).click()
  const lb = page.getByTestId(`${testId}-listbox`)
  await expect(lb).toBeVisible()
  await lb.getByRole('option', { name }).first().click()
}

test.describe('Motion area', () => {
  test('a recipe sets the motion, the timeline shows the hit, and it plays in the real renderer', async ({
    page,
  }) => {
    await motionTab(page)
    await pickOption(page, 'motion-recipe', /^Heavy hitter/)
    await expect(trigger(page, 'motion-recipe')).toContainText('Heavy hitter')
    await expect(page.getByText(/hit lands at 170 ms/)).toBeVisible()
    await expect(page.getByLabel('Timeline').getByText('Breathe')).toBeVisible()
    // Playing lives in the preview bar (Play once), not on the Motion tab.
    await expect(page.getByRole('button', { name: 'Play alert' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Play once' }).click()
    // At the hit the stage flashes, shakes and throws particles on its own canvas.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const r = [...document.querySelectorAll('.fc-design-host')]
            .map((h) => h.shadowRoot)
            .find((x) => x?.querySelector('.fa-punch'))
          return !!r?.querySelector('.fa-flash') && !!r?.querySelector('canvas.fa-fx')
        }),
      )
      .toBe(true)
  })

  test('picking an entrance, an idle loop and a spot, then saving, keeps them', async ({
    page,
  }) => {
    await motionTab(page)
    await pickOption(page, 'motion-in', /^Bolt strike/)
    await expect(trigger(page, 'motion-in')).toContainText('Bolt strike')
    await pickOption(page, 'motion-idle', /^Jelly/)
    await page.getByRole('button', { name: 'Bottom right' }).click()
    await expect(page.getByRole('button', { name: 'Bottom right' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // A built-in saves as your own copy, and the copy opens.
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    await page.locator('#tab-motion').click()
    await expect(trigger(page, 'motion-in')).toContainText('Bolt strike')
    await expect(trigger(page, 'motion-idle')).toContainText('Jelly')
    await expect(page.getByRole('button', { name: 'Bottom right' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('the simple 1.0 entrances are still there and keep their own timing edges', async ({
    page,
  }) => {
    await motionTab(page)
    await pickOption(page, 'motion-in', /^Fade/)
    await expect(trigger(page, 'motion-in')).toContainText('Fade')
    await expect(page.getByRole('slider', { name: 'Entrance length' })).toBeVisible()
    await pickOption(page, 'motion-in', /^Slam/)
    // The motion designer's entrances take their length from Feel instead.
    await expect(page.getByRole('slider', { name: 'Entrance length' })).toHaveCount(0)
  })

  test('Surprise me picks a new combination and drops the recipe', async ({ page }) => {
    await motionTab(page)
    await pickOption(page, 'motion-recipe', /^Heavy hitter/)
    await page.getByRole('button', { name: 'Surprise me' }).click()
    await expect(trigger(page, 'motion-recipe')).toContainText('Custom')
  })

  test('motion dropdown supports keyboard, groups, ARIA selection, closes on pick, and card controls match Look', async ({
    page,
  }) => {
    await motionTab(page)
    const inTrigger = trigger(page, 'motion-in')
    await inTrigger.focus()
    await page.keyboard.press('ArrowDown')
    const lb = page.getByTestId('motion-in-listbox')
    await expect(lb).toBeVisible()
    await expect(lb).toHaveAttribute('role', 'listbox')
    await expect(lb.getByRole('group', { name: 'Motion' })).toBeVisible()
    await expect(lb.getByRole('group', { name: 'Simple' })).toBeVisible()
    await expect(lb.locator('[data-motion-option="none"]')).toHaveAttribute('aria-selected', 'true')

    // Type-ahead + Enter picks Elastic drop, closes listbox back to trigger, and updates aria-selected.
    await page.keyboard.type('el')
    await page.keyboard.press('Enter')
    await expect(lb).toBeHidden()
    await expect(inTrigger).toContainText('Elastic drop')
    await expect(inTrigger).toBeFocused()

    await page.keyboard.press('ArrowDown')
    await expect(lb.locator('[data-motion-option="elastic"]')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await page.keyboard.press('Escape')
    await expect(lb).toBeHidden()
    await expect(inTrigger).toBeFocused()

    // Segmented Comes in from + 3x3 Where it sits + unified Preview over drop zone + card titles.
    const dir = page.getByRole('radiogroup', { name: 'Comes in from' })
    await expect(dir.getByRole('radio', { name: 'Auto' })).toBeChecked()
    await dir.locator('label[title="Left"]').click()
    await expect(dir.getByRole('radio', { name: 'Left' })).toBeChecked()
    await expect(
      page.locator('[data-shot-upload].fc-drop-box select[aria-label="Preview backdrop"]'),
    ).toBeVisible()
    await expect(
      page
        .locator('[data-shot-upload].fc-drop-box')
        .getByRole('button', { name: 'Your screenshot' }),
    ).toBeVisible()
  })

  test('copies the motion from another alert', async ({ page }) => {
    await motionTab(page)
    const copy = page.getByLabel('Copy motion from another alert')
    await expect.poll(() => copy.locator('option').nth(1).getAttribute('value')).toBeTruthy()
    const first = (await copy.locator('option').nth(1).getAttribute('value'))!
    await copy.selectOption(first)
    await expect(page.getByText(/Copied the motion from your/)).toBeVisible()
  })

  test('feel presets and sliders, impact switches, beat and tempo', async ({ page }) => {
    await motionTab(page)
    await page.getByRole('radio', { name: 'Punchy' }).check({ force: true })
    await expect(page.getByText('Lots')).toBeVisible()
    await page.getByRole('switch', { name: 'Screen shake' }).click()
    await page.getByRole('switch', { name: 'Land on the beat' }).click()
    // The beat moves only the motion designer's entrances; a simple one keeps its timing.
    await expect(page.getByText(/waits \d+ ms for the beat/)).toHaveCount(0)
    await pickOption(page, 'motion-in', /^Slam/)
    await expect(page.getByText(/waits \d+ ms for the beat/)).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Impact sounds' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    // Typeable Range input in Motion tab updates Bounce label and tempo
    const bounceBox = page.getByRole('textbox', { name: 'Bounce value' })
    await bounceBox.click()
    await page.keyboard.type('85')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Wild')).toBeVisible()
    const tempoBox = page.getByRole('textbox', { name: 'Music tempo value' })
    await tempoBox.click()
    await page.keyboard.type('135')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('slider', { name: 'Music tempo' })).toHaveValue('135')
  })

  test('Test amount under the preview changes the preview amount (no preset row in Motion)', async ({
    page,
  }) => {
    await motionTab(page)
    // Tip is the event with an amount; the list on the left picks it.
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    await page.locator('#tab-motion').click()
    await expect(page.getByRole('radiogroup', { name: 'Test amount' })).toHaveCount(0)
    const input = page.getByRole('spinbutton', { name: 'Test amount' })
    await input.fill('50000')
    await expect(input).toHaveValue('50000')
  })

  test('a screenshot backdrop refuses the wrong file and an oversized one, in words', async ({
    page,
  }) => {
    await motionTab(page)
    const input = page.locator('input[type=file][accept^="image/png"]')
    await input.setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hi'),
    })
    await expect(page.getByRole('alert')).toContainText('isn’t a supported image')
    await input.setInputFiles({
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    })
    await expect(page.getByRole('alert')).toContainText('under 10 MB')
  })

  for (const scheme of ['dark', 'light'] as const)
    test(`has no serious accessibility problems (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await motionTab(page)
      await settled(page)
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .include('#designer-pane')
        .analyze()
      expect(
        r.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      ).toEqual([])
    })

  test('fits a 375 px phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'designer/builtin.sparky-peeks')
    await page.locator('#tab-motion').click()
    await expect(page.getByRole('button', { name: 'Surprise me' })).toBeVisible()
    await trigger(page, 'motion-in').click()
    const sheet = page.getByTestId('motion-in-listbox')
    await expect(sheet).toBeVisible()
    const box = await sheet.boundingBox()
    expect(box!.y + box!.height).toBeGreaterThan(600)
    await sheet.getByRole('option', { name: /^Bounce/ }).click()
    await expect(trigger(page, 'motion-in')).toContainText('Bounce')
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBeLessThanOrEqual(0)
  })

  test('375 px touch tap on mobile MotionPicker backdrop does not leak click to controls behind it and passes axe', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      hasTouch: true,
    })
    const page = await context.newPage()
    try {
      await open(page, 'designer/builtin.sparky-peeks')
      await page.locator('#tab-motion').click()
      await expect(page.getByRole('button', { name: 'Surprise me' })).toBeVisible()
      await trigger(page, 'motion-in').click()
      const sheet = page.getByTestId('motion-in-listbox')
      await expect(sheet).toBeVisible()

      // Accessibility scan while mobile bottom sheet listbox is open (checks sheet header ARIA inside listbox).
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .include('[data-testid="motion-in-listbox"]')
        .analyze()
      expect(
        r.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      ).toEqual([])

      // Tap over the top bar link behind the z-[79] backdrop (above the bottom sheet).
      const homeLink = page.getByRole('link', { name: 'Ferrocast home' })
      const homeBox = (await homeLink.boundingBox())!
      const sheetBox = (await sheet.boundingBox())!
      expect(homeBox.y + homeBox.height).toBeLessThan(sheetBox.y)
      await page.touchscreen.tap(homeBox.x + homeBox.width / 2, homeBox.y + homeBox.height / 2)
      await expect(sheet).toBeHidden()
      await expect(page).toHaveURL(/#\/designer\/builtin\.sparky-peeks$/)
    } finally {
      await context.close()
    }
  })
})
