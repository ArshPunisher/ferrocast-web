// The editor after the 4.1.2 hands-on (owner, 7 Dec): no design dropdown on the Look tab (41),
// Reset to default with undo (43), picking another character loads that character's own settings,
// with undo (44), and the Character grid's tiles show finished words (42).

import { expect, test, type Page } from '@playwright/test'
import { layoutSettled, open, tabKey } from './helpers'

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

  test('at 375px shows the compact header without overflow and discards in place', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await expect(page.getByText('Live: your alerts use this design')).toHaveCount(0)
    await expect(page.getByTestId('crumb')).toHaveText('All platforms · Follow')

    const actions = page.getByTestId('alerts-header-actions')
    const undoBtn = actions.getByRole('button', { name: 'Undo' })
    const redoBtn = actions.getByRole('button', { name: 'Redo' })
    const discard = actions.getByRole('button', { name: 'Discard' })
    const save = actions.getByRole('button', { name: 'Save' })
    await expect(undoBtn).toBeVisible()
    await expect(redoBtn).toBeVisible()
    await expect(discard).toBeDisabled()
    await expect(save).toBeVisible()
    await expect(actions.getByRole('button', { name: 'Reset to default' })).toHaveCount(0)

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const undoBox = (await undoBtn.boundingBox())!
    const redoBox = (await redoBtn.boundingBox())!
    const saveBox = (await save.boundingBox())!
    expect(Math.round(undoBox.width)).toBe(40)
    expect(Math.round(undoBox.height)).toBe(40)
    expect(Math.round(redoBox.width)).toBe(40)
    expect(Math.round(redoBox.height)).toBe(40)
    expect(Math.round(saveBox.height)).toBe(40)
    const rowBox = (await actions.boundingBox())!
    expect(rowBox.height).toBeLessThanOrEqual(44)
    expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(375)

    await page.getByRole('tab', { name: 'Look' }).click()
    await layout(page, 'Image left').click()
    await expect(discard).toBeEnabled()
    const dirtySaveBox = (await save.boundingBox())!
    expect(Math.abs(dirtySaveBox.y - saveBox.y)).toBeLessThanOrEqual(1)

    await discard.click()
    await expect(layout(page, 'Image above')).toHaveAttribute('aria-pressed', 'true')
    await expect(discard).toBeDisabled()
    await expect(save).toBeVisible()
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
    await who(page)
      .getByRole('radio', { name: /Spark buddy/ })
      .click()
    await setNameColour(page, '#ff00ff')
    // The tiles draw each character without alert words; the picked Spark character follows my
    // Name colour edit, while the others keep their own settings.
    const fills = async () =>
      who(page).evaluate((group) => {
        const out: Record<string, string | null> = {}
        for (const r of Array.from(group.querySelectorAll('[role=radio]'))) {
          const id = r.getAttribute('data-character')!
          const host = r.querySelector('.fc-design-host')
          const top = host?.shadowRoot?.querySelector('.mk-top')
          out[id] = top ? getComputedStyle(top).fill : null
        }
        return out
      })
    await expect
      .poll(async () => {
        const f = await fills()
        return JSON.stringify({
          mine: f['spark-buddy'],
          other: f['spark-burst'],
        })
      })
      .toBe(JSON.stringify({ mine: 'rgb(255, 0, 255)', other: 'rgb(255, 210, 74)' }))
  })
})

test.describe('Character grid tiles show settled characters without alert words', () => {
  test('a long headline settles on the stage while character tiles keep only the character drawing', async ({
    page,
  }) => {
    await open(page, 'alerts/tip')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page
      .getByRole('textbox', { name: 'Headline' })
      .fill('{name} just sent the very kindest tip, thank you so much for the support {amount}!')
    await page.getByRole('tab', { name: 'Look' }).click()
    await expect
      .poll(() =>
        who(page).evaluate((group) => {
          const radios = Array.from(group.querySelectorAll('[role=radio]'))
          return (
            radios.length === 8 &&
            radios.every((r) => {
              const sr = r.querySelector('.fc-design-host')?.shadowRoot
              const g = sr?.querySelector<HTMLElement>('.fa-graphic')
              const titleText = sr?.querySelector('.fa-title')?.textContent?.trim() ?? ''
              return (
                Boolean(g) && parseFloat(getComputedStyle(g!).opacity) > 0.99 && titleText === ''
              )
            })
          )
        }),
      )
      .toBe(true)
  })
})

test.describe('Resizable side drawers', () => {
  test('drags both handles within bounds, preserves stage share and >= 380px centre preview, and remembers widths', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const leftHandle = page.getByRole('separator', { name: 'Resize the events column' })
    const rightHandle = page.getByRole('separator', { name: 'Resize the inspector column' })
    const events = page.getByRole('complementary', { name: 'Events' })
    const preview = page.getByRole('region', { name: 'Preview' })
    const inspector = page.getByRole('region', { name: 'Inspector' })

    await expect(leftHandle).toBeVisible()
    await expect(rightHandle).toBeVisible()
    await expect(leftHandle).toHaveAttribute('aria-orientation', 'vertical')
    await expect(leftHandle).toHaveAttribute('aria-valuemin', '200')
    await expect(leftHandle).toHaveAttribute('aria-valuemax', '360')
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '232')
    await expect(rightHandle).toHaveAttribute('aria-valuemin', '300')
    await expect(rightHandle).toHaveAttribute('aria-valuemax', '467')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '440')

    // Drag left handle right by 80px -> 312px (right adjusts to 431 to preserve 55% stage share).
    const lb = (await leftHandle.boundingBox())!
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2)
    await page.mouse.down()
    await page.mouse.move(lb.x + lb.width / 2 + 80, lb.y + lb.height / 2, { steps: 6 })
    await page.mouse.up()
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '312')
    expect(Math.round((await events.boundingBox())!.width)).toBe(312)

    // Drag right handle right by 100px -> narrows from 431 to 331, then left by 90px -> widens to 421.
    const rb = (await rightHandle.boundingBox())!
    await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2)
    await page.mouse.down()
    await page.mouse.move(rb.x + rb.width / 2 + 100, rb.y + rb.height / 2, { steps: 6 })
    await page.mouse.up()
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '331')

    const rb2 = (await rightHandle.boundingBox())!
    await page.mouse.move(rb2.x + rb2.width / 2, rb2.y + rb2.height / 2)
    await page.mouse.down()
    await page.mouse.move(rb2.x + rb2.width / 2 - 90, rb2.y + rb2.height / 2, { steps: 6 })
    await page.mouse.up()
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '421')
    expect(Math.round((await inspector.boundingBox())!.width)).toBe(421)

    // Centre preview stays >= 380px and no horizontal overflow.
    expect((await preview.boundingBox())!.width).toBeGreaterThanOrEqual(380)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    // Persists across reload.
    await page.reload()
    await expect(page.getByRole('separator', { name: 'Resize the events column' })).toHaveAttribute(
      'aria-valuenow',
      '312',
    )
    await expect(
      page.getByRole('separator', { name: 'Resize the inspector column' }),
    ).toHaveAttribute('aria-valuenow', '421')
  })

  test('keyboard resizes both handles, re-clamps at 1280 without losing saved width on drag, and restores at 1440', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const leftHandle = page.getByRole('separator', { name: 'Resize the events column' })
    const rightHandle = page.getByRole('separator', { name: 'Resize the inspector column' })

    // Left handle keyboard arrows + 48px Shift step.
    await leftHandle.focus()
    await page.keyboard.press('ArrowRight')
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '248')
    await page.keyboard.press('Shift+ArrowRight')
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '296')
    await page.keyboard.press('ArrowLeft')
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '280')

    // Right handle keyboard Home/ArrowLeft/Shift+ArrowLeft/End.
    await rightHandle.focus()
    await page.keyboard.press('Home')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '300')
    await page.keyboard.press('ArrowLeft')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '316')
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '364')
    await page.keyboard.press('End')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '445')

    // Shrink to 1280x800: inspector re-clamps to 373 to keep 55% stage share and zero horizontal overflow.
    await page.setViewportSize({ width: 1280, height: 800 })
    await layoutSettled(page)
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '373')
    await expect(leftHandle).toHaveAttribute('aria-valuemax', '360')
    const preview = page.getByRole('region', { name: 'Preview' })
    await expect
      .poll(async () => Math.round((await preview.boundingBox())!.width))
      .toBeGreaterThanOrEqual(380)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    // Dragging the squeezed right handle wider must not overwrite the larger saved 445 width.
    const rb = (await rightHandle.boundingBox())!
    await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2)
    await page.mouse.down()
    await page.mouse.move(rb.x + rb.width / 2 - 40, rb.y + rb.height / 2, { steps: 5 })
    await page.mouse.up()
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '373')
    expect(await page.evaluate(() => localStorage.getItem('fc-alerts-dock-right'))).toBe('445')

    // Widening back to 1440x900 restores the saved widths (280 and 445).
    await page.setViewportSize({ width: 1440, height: 900 })
    await layoutSettled(page)
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '280')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '445')

    // Double-click resets to defaults (232 and 440).
    await leftHandle.dblclick()
    await rightHandle.dblclick()
    await expect(leftHandle).toHaveAttribute('aria-valuenow', '232')
    await expect(rightHandle).toHaveAttribute('aria-valuenow', '440')
  })

  test('has no horizontal overflow at 1024px/1280px/1440px and hides handles on stacked/mobile (<1280px) layouts', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fc-alerts-dock-left', '360')
      localStorage.setItem('fc-alerts-dock-right', '520')
    })

    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [1024, 768],
      [375, 812],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page, 'alerts/follow')
      await layoutSettled(page)
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      )
      expect(noOverflow, `horizontal overflow at ${width}x${height}`).toBe(true)
      if (width < 1280) {
        await expect(page.getByRole('separator', { name: /Resize the/ })).toHaveCount(0)
      } else {
        await expect(page.getByRole('separator', { name: /Resize the/ })).toHaveCount(2)
      }
    }
  })

  test('PreviewBar selected and unselected backdrop swatches show distinct focus-visible rings', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const bar = page.getByTestId('preview-bar')
    const selected = bar.getByRole('button', { name: 'Backdrop Mixed arena' })
    const unselected = bar.getByRole('button', { name: 'Backdrop white' })
    await selected.click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')

    const before = await selected.evaluate((el) => {
      const cs = getComputedStyle(el)
      return { outlineOffset: cs.outlineOffset, boxShadow: cs.boxShadow }
    })

    // Move keyboard focus onto the selected swatch via Shift+Tab from its neighbour.
    await unselected.focus()
    await page.keyboard.press(`Shift+${tabKey(page)}`)
    await expect(selected).toBeFocused()

    const focusedSelected = await selected.evaluate((el) => {
      const cs = getComputedStyle(el)
      return {
        focusVisible: el.matches(':focus-visible'),
        outlineOffset: cs.outlineOffset,
        boxShadow: cs.boxShadow,
      }
    })
    expect(focusedSelected.focusVisible).toBe(true)
    expect(focusedSelected.outlineOffset).toBe('4px')
    expect(focusedSelected.boxShadow).not.toBe('none')
    expect(focusedSelected.boxShadow).not.toBe(before.boxShadow)

    // Move keyboard focus onto the unselected swatch via Tab.
    await page.keyboard.press(tabKey(page))
    await expect(unselected).toBeFocused()
    const focusedUnselected = await unselected.evaluate((el) => {
      const cs = getComputedStyle(el)
      return {
        focusVisible: el.matches(':focus-visible'),
        boxShadow: cs.boxShadow,
      }
    })
    expect(focusedUnselected.focusVisible).toBe(true)
    expect(focusedUnselected.boxShadow).not.toBe('none')
  })
})
