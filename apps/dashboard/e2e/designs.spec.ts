// Designs: the gallery, both designer views, branding rules, Use, export and import, the
// asset-pack importer and the layout editor's new layers. Runs the built dashboard in demo
// mode with the real built-in catalogue.

import { expect, test, type Page } from '@playwright/test'
import { open, tabKey } from './helpers'

/** Elements inside any open shadow root (the overlay renderer draws alerts there). */
async function deepCount(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const walk = (root: Document | ShadowRoot): number => {
      let n = root.querySelectorAll(sel).length
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) n += walk(el.shadowRoot)
      return n
    }
    return walk(document)
  }, selector)
}

async function deepText(page: Page, selector: string): Promise<string> {
  return page.evaluate((sel) => {
    const out: string[] = []
    const walk = (root: Document | ShadowRoot) => {
      for (const el of root.querySelectorAll(sel)) out.push(el.textContent ?? '')
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot)
    }
    walk(document)
    return out.join('\n')
  }, selector)
}

/** A card in the tab's grid (Themes also has a Featured row with the same names). */
const tile = (page: Page, name: string) =>
  page.locator('[aria-live="polite"]').getByRole('article', { name, exact: true })

test.describe('smoke', () => {
  test(
    'the app boots, the gallery loads, a built-in alert renders',
    { tag: '@smoke' },
    async ({ page }) => {
      await open(page, 'designs/alerts')
      await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible()
      await expect(page.getByRole('link', { name: /Alerts 8/ })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await expect(tile(page, 'Sparky peeks')).toBeVisible()
      await expect.poll(() => deepCount(page, '.fa')).toBeGreaterThan(0)
    },
  )

  test(
    'a test alert from the designer reaches the overlays',
    { tag: '@smoke' },
    async ({ page }) => {
      await open(page, 'designer/builtin.sparky-peeks')
      await page.getByRole('button', { name: 'Send to stream' }).first().click()
      await expect(page.getByText(/Alert sent to stream/)).toBeVisible()
    },
  )
})

test.describe('gallery', () => {
  test('tabs, style chips, the motion menu, search and clearing', async ({ page }) => {
    await open(page, 'designs')
    const grid = page.locator('[aria-live="polite"] > article')
    // Themes first: the library, one grid of the 42 built-ins and the Store's 7 demo packs.
    await expect(page.getByRole('heading', { name: 'All themes' })).toBeVisible()
    await expect(grid).toHaveCount(49)
    await expect(tile(page, 'Floodlight')).toContainText('5 scenes + alerts')
    // The 25 Oct motion themes carry the three extra break screens.
    await expect(tile(page, 'Night Drive')).toContainText('8 scenes + alerts')
    await page.getByRole('link', { name: /^Widgets \d+/ }).click()
    await expect(page).toHaveURL(/#\/designs\/widgets$/)
    // Widget designs, plus the small scene designs (rotators, countdowns, now playing).
    await expect(grid).toHaveCount(50)
    await expect(tile(page, 'Ring countdown')).toBeVisible()
    await page.getByRole('link', { name: /^Alerts \d+/ }).click()
    await expect(grid).toHaveCount(8)
    const styles = page.getByRole('group', { name: 'Style' })
    await styles.getByRole('button', { name: 'Bold' }).click()
    await expect(tile(page, 'Spark burst')).toBeVisible()
    await expect(tile(page, 'Sparky peeks')).toHaveCount(0)
    // The motion choice is a segmented control: its label is what is pressed.
    const motion = page.getByRole('radiogroup', { name: 'Motion' })
    await motion.getByText('Lively', { exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Lively' })).toBeChecked()
    await expect.poll(() => grid.count()).toBeGreaterThan(0)
    // Every built-in design is free: no Pro marks and no free-only filter.
    await expect(page.getByRole('button', { name: 'Free only' })).toHaveCount(0)
    await expect(grid.getByText('Pro', { exact: true })).toHaveCount(0)
    await styles.getByRole('button', { name: 'Minimal' }).click()
    await motion.getByText('Calm', { exact: true }).click()
    await page.getByRole('searchbox', { name: 'Search alerts' }).fill('zzz-nothing')
    await expect(page.getByText('Nothing matches these filters')).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(grid).toHaveCount(8)
    await page.getByRole('searchbox', { name: 'Search alerts' }).fill('presents')
    await expect(grid).toHaveCount(1)
    await page.getByRole('link', { name: /My designs/ }).click()
    await expect(page).toHaveURL(/#\/designs\/mine$/)
    await expect(page.getByText('No designs of your own yet')).toBeVisible()
  })

  test('a scene tab pressed while the thumbnails are still arriving is still a click', async ({
    page,
  }) => {
    // The sheet draws its thumbnails one a frame, after 240 ms. Chromium sends no click when
    // the node a press began on is gone by release, so the placeholder must not be that node.
    // Timers are held once the page is up (they cannot run late or early on a busy machine):
    // the press lands while every tab is a placeholder, then the thumbnails arrive, then the
    // button is released.
    await page.clock.install()
    await open(page, 'designs')
    const forge = tile(page, 'Forge').getByRole('button', { name: 'Preview' })
    await expect(forge).toBeVisible()
    await page.clock.pauseAt(new Date(Date.now() + 5_000))
    await forge.click()
    const sheet = page.getByRole('dialog', { name: 'Forge' })
    const tab = sheet.getByRole('tab', { name: 'Ending' })
    await expect(tab).toBeVisible()
    expect(await tab.locator('[data-overlay-preview]').count()).toBe(0)
    const box = (await tab.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
    await page.mouse.down()
    await page.clock.runFor(1_000)
    await expect(tab.locator('[data-overlay-preview]')).toHaveCount(1)
    await page.mouse.up()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  })

  test('a theme opens with every scene and its alert, and Use theme sets it up', async ({
    page,
  }) => {
    await open(page, 'designs')
    await tile(page, 'Chai & rain').getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Chai & rain' })
    const scenes = sheet.getByRole('tablist', { name: 'Chai & rain scenes' })
    const names = ['Starting soon', 'In game', 'Just chatting', 'Be right back', 'Ending', 'Alerts']
    for (const [i, name] of names.entries())
      await expect(scenes.getByRole('tab').nth(i)).toHaveAccessibleName(name)
    await scenes.getByRole('tab', { name: 'Alerts' }).click()
    await expect(scenes.getByRole('tab', { name: 'Alerts' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect.poll(() => deepCount(page, '.fa')).toBeGreaterThan(0)
    // The rain and the looping alert keep CI's Linux WebKit from ever reporting the footer as
    // "stable" (it doesn't move: the stage has a fixed aspect ratio), so the click skips that
    // wait. The next line still proves the button works.
    await sheet.getByRole('button', { name: 'Use theme' }).click({ force: true })
    await expect(page.getByRole('dialog', { name: 'Use Chai & rain' })).toBeVisible()
  })

  test('"Preview as" switches the event every alert tile plays', async ({ page }) => {
    await open(page, 'designs/alerts')
    await page
      .getByRole('group', { name: 'Preview as' })
      .getByRole('button', { name: 'Raid' })
      .click()
    await expect.poll(() => deepText(page, '.fa-title')).toMatch(/raid|viewers/i)
  })

  test('Apply in the editor makes the copy play your alerts', async ({ page }) => {
    await open(page, 'designs/alerts')
    await tile(page, 'Sparky cheers').getByRole('button', { name: 'Customise' }).click()
    await page.getByRole('button', { name: 'Apply' }).click()
    await expect(page.getByText(/Sparky cheers copy now plays your alerts\./)).toBeVisible()
  })

  test('Customise makes an unbranded copy that opens in the designer', async ({ page }) => {
    await open(page, 'designs/alerts')
    await expect.poll(() => deepCount(page, '.fa')).toBeGreaterThan(0)
    await tile(page, 'Sparky presents').getByRole('button', { name: 'Customise' }).click()
    await expect(page).toHaveURL(/#\/designer\/d/)
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Sparky presents copy',
    )
    await expect.poll(() => deepCount(page, '.fa')).toBeGreaterThan(0)
    expect(await deepCount(page, '.fa-spark, .al-spikes'), 'the copy has no Ferrocast mark').toBe(0)
  })

  test('Customise on a character alert keeps the character, editable', async ({ page }) => {
    await open(page, 'designs/alerts')
    await tile(page, 'Sparky peeks').getByRole('button', { name: 'Customise' }).click()
    await expect(page).toHaveURL(/#\/designer\/d/)
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Sparky peeks copy',
    )
    // Sparky is still drawn on the stage (not the tip icon on a plain "Text only" alert).
    await expect.poll(() => deepCount(page, '.fa-graphic')).toBeGreaterThan(0)
    // The Look tab shows it as the picture, and it can be swapped for another character.
    const picture = page.getByRole('radiogroup', { name: 'Image source' })
    await expect(picture.getByRole('radio', { name: 'Character' })).toBeChecked()
    // A grid of the eight characters, each a real thumbnail of the alert with it.
    const who = page.getByRole('radiogroup', { name: 'Character' })
    await expect(who.getByRole('radio')).toHaveCount(8)
    await expect(who.getByRole('radio', { name: /Sparky peeks/ })).toBeChecked()
    await who.getByRole('radio', { name: /Spark buddy/ }).click()
    await expect(who.getByRole('radio', { name: /Spark buddy/ })).toBeChecked()
    await expect.poll(() => deepCount(page, '.fa-graphic')).toBeGreaterThan(0)
    // It saves, and the motion tab is open to edit as for any design.
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await expect(picture.getByRole('radio', { name: 'Character' })).toBeChecked()
    // Choosing the event icon instead is allowed: the character goes.
    await picture.getByRole('radio', { name: 'Event icon' }).click()
    await expect.poll(() => deepCount(page, '.fa-graphic')).toBe(0)
    await expect(page.getByRole('radiogroup', { name: 'Character' })).toHaveCount(0)
  })

  test('using a theme makes one overlay per scene', async ({ page, browserName }) => {
    // The gallery behind the dialog plays every theme's preview; Linux WebKit in CI draws
    // without a GPU (a frame every few seconds there), so it gets the slow test's time.
    test.slow(browserName === 'webkit', 'animated previews under a dialog, no GPU in CI')
    await open(page, 'designs')
    await tile(page, 'Forge').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Forge' })
    // Without OBS: today's Use, one overlay per scene.
    await dialog.getByRole('switch', { name: 'Set it up in OBS too' }).click()
    await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(dialog.getByRole('switch', { name: 'Also use its alert style' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Make 5 overlays' }).click()
    await expect(page.getByText(/Made 5 overlays from Forge/)).toBeVisible()
    await expect(page).toHaveURL(/#\/overlays$/)
    await expect(page.getByText('Starting soon (Forge)')).toBeVisible()
  })

  test('a widget design is added to the overlay picked', async ({ page }) => {
    await open(page, 'designs/widgets')
    await tile(page, 'Segment goal').getByRole('button', { name: 'Use' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Segment goal' })
    await expect(dialog.getByRole('button', { name: 'Add widget' })).toBeDisabled()
    await dialog.getByLabel('Add it to').selectOption({ index: 1 })
    await dialog.getByRole('button', { name: 'Add widget' }).click()
    await expect(page.getByText(/Segment goal added to/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Goal widget at/ }).last()).toBeVisible()
  })
})

test.describe('designer', () => {
  test('Customise opens the one editor; a headline edit saves', async ({ page }) => {
    await open(page, 'designs/alerts')
    await tile(page, 'Sparky peeks').getByRole('button', { name: 'Customise' }).click()
    await expect(page.getByRole('tablist', { name: 'Inspector sections' })).toBeVisible()
    // There is no Stage/Guided switch any more.
    await expect(page.getByRole('radio', { name: 'Guided' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByRole('textbox', { name: 'Headline' }).fill('{name} is a legend')
    await expect.poll(() => deepText(page, '.fa-title')).toMatch(/is a legend/)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Design saved.')).toBeVisible()
  })

  test('undo and redo with the keyboard and the buttons', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    // A motion pick is a change (the frame styles are gone: they were not worth a picker).
    await page.locator('#tab-motion').click()
    const entrance = page.getByTestId('motion-in-trigger')
    await entrance.click()
    await page
      .getByTestId('motion-in-listbox')
      .getByRole('option', { name: /^Bolt strike/ })
      .click()
    await expect(entrance).toContainText('Bolt strike')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(entrance).not.toContainText('Bolt strike')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(entrance).toContainText('Bolt strike')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(entrance).not.toContainText('Bolt strike')
    // A built-in with edits saves as your own copy.
    await page.getByRole('button', { name: 'Redo' }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/your own copy without Ferrocast branding/)).toBeVisible()
    await expect(page).toHaveURL(/#\/designer\/d/)
  })

  test('the timeline edges are sliders that change the timing', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    const length = page.getByRole('slider', { name: 'Alert length' })
    await expect(length).toHaveAttribute('aria-valuenow', '8000')
    await length.focus()
    await page.keyboard.press('ArrowRight')
    await expect(length).toHaveAttribute('aria-valuenow', '8500')
    await expect(page.getByText('8.5 s total')).toBeVisible()
    const delay = page.getByRole('slider', { name: 'Text delay' })
    await expect(delay).toHaveAttribute('aria-valuenow', '760')
    await delay.focus()
    await page.keyboard.press('Shift+ArrowRight')
    await expect(delay).not.toHaveAttribute('aria-valuenow', '760')
  })

  test('variations: add one with a condition (more in alerts-editor-ported)', async ({ page }) => {
    await open(page, 'alerts')
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    await page.getByLabel('Amount', { exact: true }).fill('2500')
    await expect(page.getByRole('tabpanel').getByText('Amount ≥ 2,500')).toBeVisible()
    // The events list shows the same look and its condition.
    await expect(
      page.getByRole('navigation', { name: 'Alert events' }).getByText('Amount ≥ 2,500'),
    ).toBeVisible()
  })

  test('leaving with unsaved changes asks first', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.locator('#tab-motion').click()
    await page.getByTestId('motion-in-trigger').click()
    await page
      .getByTestId('motion-in-listbox')
      .getByRole('option', { name: /^Bolt strike/ })
      .click()
    await page.getByRole('link', { name: 'Designs', exact: true }).first().click()
    const ask = page.getByRole('dialog', { name: 'Save your design first?' })
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: 'Discard' }).click()
    await expect(page).toHaveURL(/#\/designs(\/alerts)?$/)
  })
})

test.describe('theme designer', () => {
  test('an edited built-in theme saves as an unbranded copy; its mark can’t be moved', async ({
    page,
  }) => {
    await open(page, 'designer/builtin.forge')
    const mark = page.getByRole('button', { name: /^Ferrocast mark layer at/ })
    await mark.focus()
    const before = await mark.getAttribute('aria-label')
    await page.keyboard.press('ArrowRight')
    await expect(mark).toHaveAttribute('aria-label', before ?? '')
    const label = page.getByRole('button', { name: /^Label widget at/ })
    await label.focus()
    await page.keyboard.press('ArrowRight')
    await page.getByRole('button', { name: 'Save my copy' }).click()
    await expect(
      page.getByText(/Saved as Forge, your own copy without Ferrocast branding/),
    ).toBeVisible()
    await expect(page).toHaveURL(/#\/designer\/d/)
    await expect(page.getByRole('button', { name: /^Ferrocast mark layer at/ })).toHaveCount(0)
  })
})

test.describe('design files', () => {
  test('export then import makes a new design of your own', async ({ page }) => {
    await open(page, 'designs/alerts')
    await tile(page, 'Sparky peeks').getByRole('button', { name: 'Customise' }).click()
    await expect(page).toHaveURL(/#\/designer\/d/)
    // Go there inside the app: demo designs live in memory, so a page load (which WebKit may
    // make of page.goto) would drop the copy just made.
    await page.evaluate(() => {
      location.hash = '#/designs/mine'
    })
    await expect(page).toHaveURL(/#\/designs\/mine$/)
    await expect(tile(page, 'Sparky peeks copy')).toBeVisible()
    const download = page.waitForEvent('download')
    await tile(page, 'Sparky peeks copy')
      .getByRole('button', { name: /More for/ })
      .click()
    await page.getByRole('menuitem', { name: 'Export or share' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('Sparky-peeks-copy.ferrodesign')
    const path = await file.path()
    await page.getByRole('button', { name: 'Import' }).click()
    await page.getByRole('menuitem', { name: /Design file/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Import a design file' })
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'Sparky-peeks-copy.ferrodesign',
      mimeType: 'application/zip',
      buffer: await (await import('node:fs/promises')).readFile(path),
    })
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(page.getByText(/Imported Sparky peeks copy to My designs/)).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(2)
  })

  test('a file that isn’t a design file gets a clear reason', async ({ page }) => {
    await open(page, 'designs')
    await page.getByRole('button', { name: 'Import' }).click()
    await page.getByRole('menuitem', { name: /Design file/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Import a design file' })
    await dialog
      .locator('input[type=file]')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
    await expect(dialog.getByRole('alert')).toHaveText(/isn’t a \.ferrodesign file/)
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'fake.ferrodesign',
      mimeType: 'application/zip',
      buffer: Buffer.from('not a zip'),
    })
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText(
      /isn't a \.ferrodesign\. Pick a \.ferrodesign file exported from Ferrocast/,
    )
  })
})

test.describe('asset pack importer', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  const MP3 = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0])

  test('matches files to alerts by name, lets you fix them, builds a design', async ({ page }) => {
    await open(page, 'designs')
    await page.getByRole('button', { name: 'Import' }).click()
    await page.getByRole('menuitem', { name: /Asset pack/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Import an asset pack' })
    await dialog.locator('input[type=file]').setInputFiles([
      { name: 'follow.png', mimeType: 'image/png', buffer: PNG },
      { name: 'follow.mp3', mimeType: 'audio/mpeg', buffer: MP3 },
      { name: 'donation.png', mimeType: 'image/png', buffer: PNG },
      { name: 'panel_about.png', mimeType: 'image/png', buffer: PNG },
      { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') },
    ])
    await expect(
      dialog.getByRole('combobox', { name: 'Use follow.png and follow.mp3 as' }),
    ).toHaveValue('follow')
    await expect(dialog.getByRole('combobox', { name: 'Use donation.png as' })).toHaveValue('tip')
    await expect(dialog.getByRole('combobox', { name: 'Use panel_about.png as' })).toHaveValue(
      'library',
    )
    await expect(dialog.getByText('1 left out')).toBeVisible()
    await dialog.getByRole('combobox', { name: 'Use panel_about.png as' }).selectOption('raid')
    await dialog.getByRole('button', { name: 'Build alerts' }).click()
    await expect(page.getByText(/Built .*: 3 alerts from 4 files/)).toBeVisible()
    await expect(page).toHaveURL(/#\/designer\/d/)
    await expect.poll(() => deepCount(page, '.fa-media img')).toBeGreaterThan(0)
  })
})

test.describe('layout editor layers', () => {
  test('add a text layer, hide and lock it, undo', async ({ page }) => {
    await open(page, 'overlays/ov-brb')
    await page.getByRole('button', { name: /^Add layer/ }).click()
    await page
      .getByRole('dialog', { name: 'Add widget' })
      .getByRole('option', { name: /^Text\b/ })
      .click()
    const layer = page.getByRole('button', { name: /^Text: Your text here layer at/ })
    await expect(layer).toBeVisible()
    // Row actions show on hover or focus.
    const row = page
      .getByRole('list', { name: 'Layers, top first' })
      .getByRole('listitem')
      .filter({ hasText: 'Text: Your text here' })
    await row.hover()
    await page.getByRole('button', { name: 'Hide Text: Your text here' }).click()
    await row.hover()
    await expect(layer).toHaveAccessibleName(/Hidden on stream/)
    await page.getByRole('button', { name: 'Lock Text: Your text here' }).click()
    await expect(layer).toHaveAccessibleName(/Locked/)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(layer).not.toHaveAccessibleName(/Locked/)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Overlay saved. Your stream updates by itself.')).toBeVisible()
  })

  test('align buttons move the selected layer to the canvas edges', async ({ page }) => {
    await open(page, 'overlays/ov-brb')
    const w = page.getByRole('button', { name: /Alerts widget at/ })
    await w.focus()
    await page.getByRole('button', { name: 'Align left' }).click()
    await expect(w).toHaveAccessibleName(/at 0, /)
    await page.getByRole('button', { name: 'Align bottom' }).click()
    await expect(w).toHaveAccessibleName(/at 0, \d+, 800 by \d+/)
  })

  test('an overlay from a built-in keeps its mark layer', async ({ page, browserName }) => {
    // The gallery behind the dialog plays every theme's preview; Linux WebKit in CI draws
    // without a GPU (a frame every few seconds there), so it gets the slow test's time.
    test.slow(browserName === 'webkit', 'animated previews under a dialog, no GPU in CI')
    await open(page, 'designs')
    await tile(page, 'Arcade night').getByRole('button', { name: 'Use' }).click()
    const use = page.getByRole('dialog', { name: 'Use Arcade night' })
    await use.getByRole('switch', { name: 'Set it up in OBS too' }).click()
    await use.getByRole('button', { name: 'Next' }).click()
    await use.getByRole('button', { name: 'Make 5 overlays' }).click()
    await page.getByRole('link', { name: 'Edit In game (Arcade night)' }).click()
    await expect(page.getByText(/keeps a small Ferrocast mark/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Hide Ferrocast mark' })).toHaveCount(0)
  })
})

test.describe('Designs cards, keyboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  // Review #24c: the card's focus ring was drawn outside the card, whose overflow is hidden, so a
  // keyboard user saw nothing on the focused card.
  test('a design card shows a focus ring inside the card, where it is not clipped', async ({
    page,
  }) => {
    await open(page, 'designs/widgets')
    const link = page.locator('article h3 a').first()
    await link.focus()
    await expect(link).toBeFocused()
    const shadow = await link.evaluate((a) => getComputedStyle(a, '::after').boxShadow)
    expect(shadow).not.toBe('none')
    expect(shadow, 'an outer ring is clipped by the card').toContain('inset')
  })

  test('an alert card’s one button shows its focus ring inside the card too', async ({ page }) => {
    await open(page, 'designs/alerts')
    const button = page
      .locator('article')
      .first()
      .getByRole('button', { name: /^Customise/ })
    // The card's control covers the whole card; its ring is drawn inside it.
    await page.keyboard.press(tabKey(page))
    // Reach the card's button by keyboard (the Tab order is: filters, then each card).
    for (let i = 0; i < 60 && !(await button.evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press(tabKey(page))
    await expect(button).toBeFocused()
    const shadow = await button.evaluate((b) => getComputedStyle(b).boxShadow)
    expect(shadow).not.toBe('none')
    expect(shadow, 'an outer ring is clipped by the card').toContain('inset')
  })
})
