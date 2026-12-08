// The editor after the 4.1.2 hands-on (owner, 7 Dec): no design dropdown on the Look tab (41),
// Reset to default with undo (43), picking another character loads that character's own settings,
// with undo (44), and the Character grid's tiles show finished words (42).

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

test.use({ viewport: { width: 1440, height: 900 } })

const pickEvent = (page: Page, event: string) =>
  page
    .getByRole('navigation', { name: 'Alert events' })
    .getByRole('button', { name: new RegExp(`^${event}`) })
    .first()
    .click()
const who = (page: Page) => page.getByRole('radiogroup', { name: 'Character' })
const nameColour = (page: Page) => page.getByRole('textbox', { name: 'Name colour hex' })
const layout = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' }).click()

/** Sets the name colour as a streamer would: type the hex and leave the field. */
async function setNameColour(page: Page, hex: string) {
  const f = nameColour(page)
  await f.fill(hex)
  await f.blur()
  await expect(f).toHaveValue(hex)
}

test.describe('Look tab', () => {
  test('has no design dropdown or "Used by" line', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByRole('tab', { name: 'Look', selected: true })).toBeVisible()
    await expect(page.getByRole('link', { name: /Change design/ })).toHaveCount(0)
    await expect(page.getByTestId('used-by')).toHaveCount(0)
    await expect(page.getByText(/Used by \d+ events?/)).toHaveCount(0)
    // The built-in note and its row are gone; Reset lives in the header action row instead.
    await expect(page.getByTestId('built-in-note')).toHaveCount(0)
    await expect(page.getByText('Built-in. Apply saves your own copy.')).toHaveCount(0)
    await expect(
      page.getByRole('region', { name: 'Inspector' }).getByRole('button', { name: /Reset/ }),
    ).toHaveCount(0)
  })

  test('a copy still has its name field', async ({ page }) => {
    await open(page, 'designs/alerts')
    await page
      .locator('[aria-live="polite"]')
      .getByRole('article', { name: 'Sparky cheers', exact: true })
      .getByRole('button', { name: 'Customise' })
      .click()
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Sparky cheers copy',
    )
  })
})

test.describe('Reset to default', () => {
  test('sits in the header action row left of Undo and is off while the look is at default', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const actions = page.getByTestId('alerts-header-actions')
    const reset = actions.getByRole('button', { name: 'Reset to default' })
    await expect(reset).toBeVisible()
    await expect(reset).toBeDisabled()
    await expect(reset).toHaveText('Reset')
    const order = await actions
      .locator('button')
      .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') || b.textContent?.trim()))
    expect(order).toEqual(['Reset to default', 'Undo', 'Redo', 'Discard', 'Save', 'Apply'])
  })

  test('puts the look back as the built-in made it, and Undo brings my edits back', async ({
    page,
  }) => {
    await open(page, 'alerts/tip')
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    const original = await nameColour(page).inputValue()
    await layout(page, 'Image left').click()
    await setNameColour(page, '#ff00ff')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByRole('textbox', { name: 'Headline' }).fill('{name} is a legend')
    // Reset sits in the header, so it works from any tab and resets the whole look.
    const reset = page
      .getByTestId('alerts-header-actions')
      .getByRole('button', { name: 'Reset to default' })
    await expect(reset).toBeEnabled()
    await reset.click()
    await expect(page.getByText(/Back to the settings of Sparky peeks\./)).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Headline' })).toHaveValue(
      '{name} just tipped {amount}!',
    )
    await expect(reset).toBeDisabled()
    await page.getByRole('tab', { name: 'Look' }).click()
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    await expect(nameColour(page)).toHaveValue(original)
    // One Undo gives it all back.
    await undo(page)
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
    await expect(nameColour(page)).toHaveValue('#ff00ff')
    await page.getByRole('tab', { name: 'Text' }).click()
    await expect(page.getByRole('textbox', { name: 'Headline' })).toHaveValue('{name} is a legend')
  })

  test('only resets the look on screen: another event keeps its edit', async ({ page }) => {
    await open(page, 'alerts/tip')
    await layout(page, 'Image left').click()
    await pickEvent(page, 'Follow')
    await layout(page, 'Image right').click()
    await page.getByRole('button', { name: 'Reset to default' }).click()
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    await pickEvent(page, 'Tip')
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
  })

  test('a copy resets to the character it shows', async ({ page }) => {
    await open(page, 'designs/alerts')
    await page
      .locator('[aria-live="polite"]')
      .getByRole('article', { name: 'Sparky presents', exact: true })
      .getByRole('button', { name: 'Customise' })
      .click()
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
    await layout(page, 'Image above').click()
    await page.getByRole('button', { name: 'Reset to default' }).click()
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
  })

  test('at 375px shows icon-only in the header without overflow and resets when tapped', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    const actions = page.getByTestId('alerts-header-actions')
    const reset = actions.getByRole('button', { name: 'Reset to default' })
    await expect(reset).toBeVisible()
    await expect(reset).toBeDisabled()
    // Icon-only on 375px: the "Reset" label is hidden so the action row stays on one line.
    await expect(reset.locator('span')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const rowBox = (await actions.boundingBox())!
    expect(rowBox.height).toBeLessThanOrEqual(44)
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(375)

    await page.getByRole('tab', { name: 'Look' }).click()
    await layout(page, 'Image left').click()
    await expect(reset).toBeEnabled()
    await reset.click()
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    await expect(reset).toBeDisabled()
  })
})

test.describe('Picking another character', () => {
  test('loads that character’s own colours and layout, and Undo gives mine back', async ({
    page,
  }) => {
    await open(page, 'alerts/tip')
    // Sparky peeks' tip words are Ferrocast blue; Spark burst's are the tip yellow, above.
    const peeksColour = await nameColour(page).inputValue()
    await layout(page, 'Image left').click()
    await setNameColour(page, '#ff00ff')
    await who(page)
      .getByRole('radio', { name: /Spark burst/ })
      .click()
    await expect(who(page).getByRole('radio', { name: /Spark burst/ })).toBeChecked()
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    await expect(nameColour(page)).toHaveValue('#ffd24a')
    expect(peeksColour).not.toBe('#ffd24a')
    await expect(page.getByText(/Spark burst has its own settings/)).toBeVisible()
    // A character with its own layout brings it.
    await who(page)
      .getByRole('radio', { name: /Sparky presents/ })
      .click()
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
    // Undo, twice, is back where I was.
    await undo(page)
    await undo(page)
    await expect(who(page).getByRole('radio', { name: /Sparky peeks/ })).toBeChecked()
    await expect(layout(page, 'Image left')).toHaveAttribute('aria-pressed', 'true')
    await expect(nameColour(page)).toHaveValue('#ff00ff')
  })

  test('keeps the words I wrote', async ({ page }) => {
    await open(page, 'alerts/tip')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByRole('textbox', { name: 'Headline' }).fill('{name} is a legend')
    await page.getByRole('tab', { name: 'Look' }).click()
    await who(page)
      .getByRole('radio', { name: /Spark buddy/ })
      .click()
    await page.getByRole('tab', { name: 'Text' }).click()
    await expect(page.getByRole('textbox', { name: 'Headline' })).toHaveValue('{name} is a legend')
  })

  test('clicking the character already picked changes nothing', async ({ page }) => {
    await open(page, 'alerts/tip')
    await setNameColour(page, '#ff00ff')
    await who(page)
      .getByRole('radio', { name: /Sparky peeks/ })
      .click()
    await expect(nameColour(page)).toHaveValue('#ff00ff')
  })

  test('the other tiles show the character as its own settings draw it', async ({ page }) => {
    await open(page, 'alerts/tip')
    await setNameColour(page, '#ff00ff')
    // The tiles are the alert with each character; the picked one follows my edit, the others do
    // not carry it over.
    const colours = async () =>
      who(page).evaluate((group) => {
        const out: Record<string, string[]> = {}
        for (const r of Array.from(group.querySelectorAll('[role=radio]'))) {
          const id = r.getAttribute('data-character')!
          const cols: string[] = []
          for (const d of Array.from(r.querySelectorAll('div'))) {
            for (const hl of Array.from(d.shadowRoot?.querySelectorAll('.hl') ?? []))
              cols.push(getComputedStyle(hl).color)
          }
          out[id] = cols
        }
        return out
      })
    await expect
      .poll(async () => {
        const c = await colours()
        return JSON.stringify({
          mine: c['sparky-peeks']?.[0],
          other: c['spark-burst']?.[0],
        })
      })
      .toBe(JSON.stringify({ mine: 'rgb(255, 0, 255)', other: 'rgb(255, 210, 74)' }))
  })
})

test.describe('Character grid tiles show finished words', () => {
  test('a long headline is fully in on every tile (no half-arrived letters)', async ({ page }) => {
    await open(page, 'alerts/tip')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page
      .getByRole('textbox', { name: 'Headline' })
      .fill('{name} just sent the very kindest tip, thank you so much for the support {amount}!')
    await page.getByRole('tab', { name: 'Look' }).click()
    await expect
      .poll(() =>
        who(page).evaluate((group) => {
          let letters = 0
          let unfinished = 0
          for (const r of Array.from(group.querySelectorAll('[role=radio]'))) {
            for (const d of Array.from(r.querySelectorAll('div'))) {
              for (const ch of Array.from(d.shadowRoot?.querySelectorAll('.ch') ?? [])) {
                letters++
                const cs = getComputedStyle(ch)
                if (parseFloat(cs.opacity) < 0.999 || !/^(none|0px( 0px)?)$/.test(cs.translate))
                  unfinished++
              }
            }
          }
          return letters > 200 ? unfinished : -1
        }),
      )
      .toBe(0)
  })
})
