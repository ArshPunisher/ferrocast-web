// The Themes library: Store themes, built-ins and yours in one grid of real thumbnails, with
// genre pills, search, sort, Install / Update / Installed / Undo, "Make it yours" on the sheet,
// and calm empty and offline states. Runs the built dashboard in demo mode.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, layoutSettled, noMotion, open } from './helpers'

const grid = (page: Page) => page.locator('[aria-live="polite"]')
const card = (page: Page, name: string) => grid(page).getByRole('article', { name, exact: true })
const names = (page: Page) => grid(page).locator('> article h3').allTextContents()
const genre = (page: Page) => page.getByRole('group', { name: 'Genre' })

/** Leaves the Themes tab and comes back, so the library reads the Store again. */
async function reopen(page: Page) {
  await page.evaluate(() => {
    location.hash = '#/home'
  })
  await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toHaveCount(0)
  await page.evaluate(() => {
    location.hash = '#/designs'
  })
  await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible()
}

test.describe('Themes library', () => {
  test('one grid of real thumbnails: Store packs, built-ins and Mine, nothing plays until you hover', async ({
    page,
  }) => {
    await open(page, 'designs')
    await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: /^Themes \d+/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(card(page, 'Tracer Grid')).toBeVisible()
    await expect(card(page, 'Forge')).toBeVisible()
    // 42 built-ins and 7 Store themes in the demo; the tab's number is the library's.
    await expect(grid(page).locator('> article')).toHaveCount(49)
    await expect(page.getByRole('link', { name: /^Themes 49/ })).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Install' })).toBeVisible()
    await expect(card(page, 'Forge').getByRole('button', { name: 'Use theme' })).toBeVisible()
    await expect(card(page, 'Forge').getByText('Built-in')).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByText('3,120 installs')).toBeVisible()
    // Real thumbnails, not gradients: a built-in is its own first scene drawn still, a Store
    // pack in the demo (no pictures to serve) the same from its preview design. Nothing plays.
    await expect(grid(page).locator('[data-testid="theme-poster"]')).toHaveCount(0)
    await expect(card(page, 'Forge').locator('[data-overlay-preview]')).toHaveCount(1)
    // Built-ins come first, so the Store card starts below the fold; its picture loads lazily.
    await card(page, 'Tracer Grid').scrollIntoViewIfNeeded()
    await expect(card(page, 'Tracer Grid').locator('[data-overlay-preview]')).toHaveCount(1)
    await expect(grid(page).locator('[data-live="true"]')).toHaveCount(0)
  })

  test('only the installed card under the pointer plays its scene', async ({ page }) => {
    await open(page, 'designs')
    const playing = grid(page).locator('[data-live="true"]')
    await card(page, 'Forge').hover()
    await expect(playing).toHaveCount(1)
    await expect(card(page, 'Forge').locator('[data-live="true"]')).toHaveCount(1)
    // A Store pack that isn't installed shows its picture and doesn't play.
    await card(page, 'Tracer Grid').hover()
    await expect(playing).toHaveCount(0)
    await card(page, 'Forge').hover()
    await expect(playing).toHaveCount(1)
    await page.mouse.move(2, 2)
    await expect(playing).toHaveCount(0)
  })

  test('genre pills, search and sort', async ({ page }) => {
    await open(page, 'designs')
    await genre(page)
      .getByRole('button', { name: /^Racing/ })
      .click()
    await expect.poll(() => names(page)).toContain('Apex Lane')
    expect(await names(page)).toContain('Pit wall')
    expect(await names(page)).not.toContain('Forge')
    await expect(genre(page).getByRole('button', { name: /^Racing/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Vertical holds only themes with a vertical layout: one demo pack, no built-in.
    await genre(page)
      .getByRole('button', { name: /^Vertical/ })
      .click()
    await expect.poll(() => names(page)).toEqual(['Pocket Portrait'])
    await genre(page).getByRole('button', { name: /^All/ }).click()
    // Search the name, then something only a Store tag says.
    const search = page.getByRole('searchbox', { name: 'Search themes' })
    await search.fill('porch')
    await expect.poll(() => names(page)).toEqual(['Porch Lantern'])
    await search.fill('zzz-nothing')
    await expect(page.getByText('Nothing matches these filters')).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(grid(page).locator('> article')).toHaveCount(49)
    // Sort: Featured is first; Most used is there because the Store gives install counts.
    const sort = page.getByLabel('Sort by')
    await expect(sort.locator('option')).toHaveText(['Featured', 'Most used', 'Newest', 'Name'])
    await sort.selectOption({ label: 'Most used' })
    await expect
      .poll(async () => (await names(page)).slice(0, 3))
      .toEqual(['Tracer Grid', 'Aurora Pulse', 'Porch Lantern'])
    await sort.selectOption({ label: 'Name' })
    await expect.poll(async () => (await names(page))[0]).toBe('Apex Lane')
  })

  test('#/designs?orientation=vertical opens on Vertical', async ({ page }) => {
    await page.goto('./?autoplay=0&latency=0#/designs?orientation=vertical')
    await expect(genre(page).getByRole('button', { name: /^Vertical/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect.poll(() => names(page)).toEqual(['Pocket Portrait'])
  })

  test('Install, then Use theme / Installed / Undo; Undo takes it off', async ({ page }) => {
    await open(page, 'designs')
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Install' }).click()
    await expect(page.getByText('Tracer Grid installed.')).toBeVisible()
    const c = card(page, 'Tracer Grid')
    await expect(c.getByText('Installed', { exact: true })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Use theme' })).toBeVisible()
    // One card, not also one under Mine.
    await expect(grid(page).getByRole('heading', { name: 'Tracer Grid', level: 3 })).toHaveCount(1)
    await expect(page.getByTestId('themes-undo-bar')).toContainText('Tracer Grid')
    await c.getByRole('button', { name: /^Undo/ }).click()
    await expect(page.getByText(/Undid install for Tracer Grid/)).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Install' })).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByText('Installed', { exact: true })).toHaveCount(0)
  })

  test('an update shows Update, and updating says so', async ({ page }) => {
    await open(page, 'designs')
    await card(page, 'Porch Lantern').getByRole('button', { name: 'Install' }).click()
    await expect(card(page, 'Porch Lantern').getByText('Installed', { exact: true })).toBeVisible()
    await demo(page, `(d) => d.bumpStoreItemVersion('porch-lantern', '1.2.0')`)
    await reopen(page)
    const c = card(page, 'Porch Lantern')
    await expect(c.getByText('Update', { exact: true })).toBeVisible()
    await c.getByRole('button', { name: 'Update to 1.2.0' }).click()
    await expect(page.getByText(/Updated Porch Lantern to v1\.2\.0/)).toBeVisible()
    await expect(card(page, 'Porch Lantern').getByText('Update', { exact: true })).toHaveCount(0)
  })

  test('the sheet previews a pack before installing, then offers Make it yours', async ({
    page,
  }) => {
    await open(page, 'designs')
    await card(page, 'Ember Hollow').getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Ember Hollow' })
    await expect(sheet.getByRole('button', { name: 'Install' })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Make it yours' })).toHaveCount(0)
    await sheet.getByRole('button', { name: 'Install' }).click()
    await expect(sheet.getByRole('button', { name: 'Use theme' })).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Uninstall' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Make it yours' }).click()
    await expect(page.getByRole('dialog', { name: 'Make Ember Hollow yours' })).toBeVisible()
  })

  test('Make it yours is on a built-in theme’s sheet, next to Use theme', async ({ page }) => {
    await open(page, 'designs')
    await card(page, 'Forge').getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Forge' })
    await expect(sheet.getByRole('button', { name: 'Use theme' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Make it yours' }).click()
    const dialog = page.getByRole('dialog', { name: 'Make Forge yours' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('group', { name: 'Colour' })).toBeVisible()
  })

  test('the keyboard installs a pack and filters by genre', async ({ page }) => {
    await open(page, 'designs')
    const racing = genre(page).getByRole('button', { name: /^Racing/ })
    await racing.focus()
    await page.keyboard.press('Space')
    await expect(racing).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => names(page)).toContain('Apex Lane')
    const install = card(page, 'Apex Lane').getByRole('button', { name: 'Install' })
    await install.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Apex Lane installed.')).toBeVisible()
  })
})

test.describe('Themes library states', () => {
  test('loading: skeletons while the designs arrive', async ({ page }) => {
    await open(page, 'designs', 'autoplay=0&latency=900')
    await expect(page.locator('.fc-skeleton').first()).toBeVisible()
    await expect(card(page, 'Forge')).toBeVisible()
    await expect(page.locator('.fc-skeleton')).toHaveCount(0)
  })

  test('an empty Store: the built-ins and a short line that more arrives without an update', async ({
    page,
  }) => {
    await open(page, 'designs')
    await demo(page, `(d) => d.setStoreFault('empty')`)
    await reopen(page)
    await expect(page.getByTestId('themes-store-empty')).toHaveText(
      'More themes arrive here without an app update.',
    )
    await expect(grid(page).locator('> article')).toHaveCount(42)
    await expect(page.getByTestId('themes-offline')).toHaveCount(0)
    // No install counts from the Store, so no "Most used".
    await expect(page.getByLabel('Sort by').locator('option')).toHaveText([
      'Featured',
      'Newest',
      'Name',
    ])
  })

  test('a catalog nobody published yet reads as empty, not as an error', async ({ page }) => {
    await open(page, 'designs')
    await demo(page, `(d) => d.setStoreFault('not_published')`)
    await reopen(page)
    await expect(page.getByTestId('themes-store-empty')).toBeVisible()
    await expect(page.getByTestId('themes-offline')).toHaveCount(0)
  })

  test('offline: built-ins stay, a quiet bar offers Try again and the Store comes back', async ({
    page,
  }) => {
    await open(page, 'designs')
    await demo(page, `(d) => d.setStoreFault('unreachable')`)
    await reopen(page)
    const bar = page.getByTestId('themes-offline')
    await expect(bar).toContainText('can’t be reached')
    await expect(grid(page).locator('> article')).toHaveCount(42)
    await expect(page.getByTestId('themes-store-empty')).toHaveCount(0)
    await demo(page, `(d) => d.setStoreFault(null)`)
    await bar.getByRole('button', { name: 'Try again' }).click()
    await expect(bar).toHaveCount(0)
    await expect(card(page, 'Tracer Grid')).toBeVisible()
  })

  test('a refused install says why and leaves the card as it was', async ({ page }) => {
    await open(page, 'designs')
    await demo(page, `(d) => d.setStoreFault('tampered_asset')`)
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Install' }).click()
    await expect(page.getByText(/fingerprint check/)).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Install' })).toBeEnabled()
  })
})

test.describe('Themes library accessibility', () => {
  for (const scheme of ['dark', 'light'] as const) {
    test(`grid, empty Store and the sheet have no serious problems (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await open(page, 'designs')
      await noMotion(page)
      await layoutSettled(page)
      const check = async (label: string) => {
        const r = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .exclude('[data-overlay-preview]')
          .analyze()
        const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(
          bad.map(
            (v) =>
              `${label} ${v.id}: ${v.nodes
                .map((n) => n.target.join(' '))
                .slice(0, 3)
                .join(' | ')}`,
          ),
        ).toEqual([])
      }
      await check('grid')
      await card(page, 'Tracer Grid').getByRole('button', { name: 'Preview' }).click()
      await expect(page.getByRole('dialog', { name: 'Tracer Grid' })).toBeVisible()
      await layoutSettled(page)
      await check('sheet')
      await page.keyboard.press('Escape')
      await demo(page, `(d) => d.setStoreFault('unreachable')`)
      await reopen(page)
      await expect(page.getByTestId('themes-offline')).toBeVisible()
      await layoutSettled(page)
      await check('offline')
    })
  }

  test('4.2 cloud store: dedupes core items, shows hints, cached notice, and pulled warning + keyboard Uninstall', async ({
    page,
  }) => {
    await open(page, 'designs')
    await expect(card(page, 'Tracer Grid')).toBeVisible()

    // Inject core item + slim hints (omitting preview.design).
    await page.evaluate(async () => {
      const d = window.__ferrocastDemo!
      const res = await d.fetch('/api/v1/designs', {
        headers: { authorization: 'Bearer demo-session' },
      })
      const list = (await res.json()) as { id: string }[]
      const forge = list.find((x) => x.id === 'builtin.forge')!
      d.addCoreStoreItem(forge as never)
      d.setStorePreviewHints('tracer-grid', {
        scenes_hint: 5,
        has_alerts: true,
        omitDesign: true,
      })
    })
    await reopen(page)
    await expect(
      grid(page).getByRole('heading', { name: 'Forge', exact: true, level: 3 }),
    ).toHaveCount(1)
    await expect(card(page, 'Tracer Grid')).toContainText('5 scenes + alerts')

    // Previewing an uninstalled slim theme (preview.design omitted) opens StoreDetailModal and does not freeze hover previews.
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Preview' }).click()
    const detail = page.getByTestId('store-item-detail')
    await expect(detail).toBeVisible()
    await expect(detail.getByText('5 scenes')).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Install', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await card(page, 'Forge').hover()
    await expect(card(page, 'Forge').locator('[data-live="true"]')).toHaveCount(1)
    await page.mouse.move(2, 2)

    // Install, pull, verify warning banner + card + Preview sheet + keyboard Uninstall.
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Install' }).click()
    await expect(card(page, 'Tracer Grid').getByText('Installed', { exact: true })).toBeVisible()
    await demo(page, `(d) => d.pullStoreItem('tracer-grid', 'Removed due to a rendering bug')`)
    await reopen(page)

    const banner = page.getByTestId('themes-pulled-banner')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText('Tracer Grid')
    await expect(banner).toContainText('Removed due to a rendering bug')
    const c = card(page, 'Tracer Grid')
    await expect(c.getByText('Removed', { exact: true })).toBeVisible()
    await expect(c.getByTestId('theme-pulled-warning-tracer-grid')).toContainText(
      'Removed due to a rendering bug',
    )
    await expect(c.getByRole('button', { name: 'Use theme' })).toHaveCount(0)

    await c.getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Tracer Grid' })
    await expect(sheet.getByTestId('theme-sheet-warning')).toContainText(
      'Removed due to a rendering bug',
    )
    await expect(sheet.getByRole('button', { name: 'Use theme' })).toHaveCount(0)
    const sheetUninstall = sheet.getByRole('button', { name: 'Uninstall' })
    await sheetUninstall.focus()
    await page.keyboard.press('Enter')
    await expect(sheet).toBeHidden()
    await expect(banner).toHaveCount(0)
    await expect(card(page, 'Tracer Grid')).toHaveCount(0)

    // Cached fallback notice keeps cached themes visible and recovers on Try again.
    await page.evaluate(() => {
      window.__ferrocastDemo?.setStoreSource('cache', {
        code: 'store_unreachable',
        message: 'Offline.',
      })
    })
    await reopen(page)
    const offlineBar = page.getByTestId('themes-offline')
    await expect(offlineBar).toContainText('cached Store themes')
    await expect(card(page, 'Aurora Pulse')).toBeVisible()

    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('[data-overlay-preview]')
      .analyze()
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      [],
    )

    await page.evaluate(() => {
      window.__ferrocastDemo?.setStoreSource('cloud', null)
    })
    await offlineBar.getByRole('button', { name: 'Try again' }).click()
    await expect(offlineBar).toHaveCount(0)
  })
})
