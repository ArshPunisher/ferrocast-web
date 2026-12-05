// The Store with the designs merged in: All designs and My designs, kind chips and search,
// real pictures on every card, a card that opens its own page, the old #/designs addresses,
// and the one row of actions. Runs the built dashboard in demo mode.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, layoutSettled, noMotion, open } from './helpers'

const grid = (page: Page) => page.locator('[aria-live="polite"]')
const card = (page: Page, name: string) => grid(page).getByRole('article', { name, exact: true })
const names = (page: Page) => grid(page).locator('article h3').allTextContents()
const chip = (page: Page, name: RegExp) =>
  page.getByRole('group', { name: 'Filter by kind' }).getByRole('button', { name })
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search designs' })

/** Leaves the Store and comes back, so it reads the catalog again. */
async function reopen(page: Page, hash = '#/store') {
  await page.evaluate(() => {
    location.hash = '#/home'
  })
  await expect(page.getByTestId('store-screen')).toHaveCount(0)
  await page.evaluate((h) => {
    location.hash = h
  }, hash)
  await expect(page.getByTestId('store-screen')).toBeVisible()
}

test.describe('the sidebar and the old addresses', () => {
  test('the sidebar has Store and no Designs', async ({ page }) => {
    await open(page, 'home')
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Store' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Designs' })).toHaveCount(0)
  })

  for (const [old, now, check] of [
    ['designs', /#\/store\?kind=theme$/, /^Themes/],
    ['designs/alerts', /#\/store\?kind=alert$/, /^Alerts/],
    ['designs/widgets', /#\/store\?kind=widget$/, /^Widgets/],
    ['designs?tab=alerts', /#\/store\?kind=alert$/, /^Alerts/],
    ['designs?orientation=vertical', /#\/store\?kind=theme&orientation=vertical$/, /^Themes/],
  ] as const) {
    test(`#/${old} opens the Store on the matching chip`, async ({ page }) => {
      await page.goto(`./?autoplay=0&latency=0#/${old}`)
      await expect(page.getByTestId('store-screen')).toBeVisible()
      await expect(page).toHaveURL(now)
      await expect(chip(page, check)).toHaveAttribute('aria-pressed', 'true')
    })
  }

  test('#/designs/mine opens My designs', async ({ page }) => {
    await page.goto('./?autoplay=0&latency=0#/designs/mine')
    await expect(page).toHaveURL(/#\/store\/mine$/)
    await expect(page.getByRole('link', { name: /^My designs/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(page.getByRole('button', { name: 'Make new design' }).first()).toBeVisible()
  })

  test('no screen links to the old Designs address any more', async ({ page }) => {
    for (const screen of ['home', 'alerts', 'overlays', 'cloud', 'settings']) {
      await open(page, screen)
      await expect(page.locator('a[href^="#/designs"]')).toHaveCount(0)
    }
  })
})

test.describe('All designs', () => {
  test('Store packs and built-ins in two sections, with counts on the chips and tabs', async ({
    page,
  }) => {
    await open(page, 'store')
    await expect(page.getByRole('heading', { name: 'Store', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: /^All designs/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(page.getByRole('heading', { name: 'In the Store', level: 2 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Built in', level: 2 })).toBeVisible()
    await expect(card(page, 'Aurora Pulse')).toBeVisible()
    await expect(card(page, 'Forge')).toBeVisible()
    // Every chip the brief names.
    for (const c of [
      /^All/,
      /^Themes/,
      /^Alerts/,
      /^Widgets/,
      /^Overlays/,
      /^Plugins/,
      /^Installed/,
      /^Built-in/,
    ])
      await expect(chip(page, c)).toBeVisible()
    await expect(card(page, 'Aurora Pulse').getByRole('button', { name: 'Get' })).toBeVisible()
    await expect(card(page, 'Forge').getByRole('button', { name: 'Use' })).toBeVisible()
    await expect(card(page, 'Forge').getByText('Built-in')).toBeVisible()
    // The tab's number is the grid's.
    const n = (await names(page)).length
    await expect(chip(page, /^All/)).toContainText(String(n))
  })

  test('every card has a real picture: no broken image, no empty box', async ({ page }) => {
    await open(page, 'store')
    await expect(card(page, 'Aurora Pulse')).toBeVisible()
    // Wait for the lazy pictures to be asked for, then read what every card drew.
    const cards = grid(page).locator('article')
    const total = await cards.count()
    expect(total).toBeGreaterThan(20)
    for (let i = 0; i < total; i++) await cards.nth(i).scrollIntoViewIfNeeded()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const bad: string[] = []
          for (const a of document.querySelectorAll('[aria-live="polite"] article')) {
            const title = a.querySelector('h3')?.textContent ?? '?'
            const thumb = a.querySelector<HTMLElement>('[data-testid="card-thumb"]')
            if (!thumb) {
              bad.push(`${title}: no thumb`)
              continue
            }
            const box = thumb.getBoundingClientRect()
            if (box.width < 100 || box.height < 50)
              bad.push(`${title}: thumb ${box.width}x${box.height}`)
            for (const img of thumb.querySelectorAll('img')) {
              if (!img.complete || img.naturalWidth === 0) bad.push(`${title}: broken <img>`)
            }
            if (thumb.children.length === 0) bad.push(`${title}: empty thumb`)
          }
          return bad
        }),
      )
      .toEqual([])
    // A Store pack with a picture shows it before it is installed.
    await expect(card(page, 'Aurora Pulse').locator('[data-thumb="picture"] img')).toBeVisible()
    // A pack whose picture will not load shows its swatch instead of a broken icon.
    await expect(
      card(page, 'Molten Studio Frame').locator('[data-testid="card-thumb"]'),
    ).not.toHaveAttribute('data-thumb', 'picture')
    // A built-in is its own design, drawn still.
    await expect(card(page, 'Forge').locator('[data-thumb="still"]')).toBeVisible()
  })

  test('a card opens the item’s own page, not a popup', async ({ page }) => {
    await open(page, 'store')
    await card(page, 'Aurora Pulse').getByRole('link', { name: 'Aurora Pulse' }).click()
    await expect(page).toHaveURL(/#\/store\/aurora-pulse$/)
    await expect(page.getByTestId('store-item-detail')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Aurora Pulse', level: 1 })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('link', { name: /Back to Store/ }).click()
    await expect(page).toHaveURL(/#\/store$/)
    // The picture opens the page too, for a mouse.
    await card(page, 'Forge').locator('[data-testid="card-thumb"]').click()
    await expect(page).toHaveURL(/#\/store\/builtin\.forge$/)
  })

  test('chips, search and Clear filters', async ({ page }) => {
    await open(page, 'store')
    await expect(card(page, 'Aurora Pulse')).toBeVisible()
    const all = (await names(page)).length
    await chip(page, /^Alerts/).click()
    await expect(chip(page, /^Alerts/)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => names(page)).toContain('Arcade Ticker Alert')
    expect(await names(page)).toContain('Molten plate')
    expect(await names(page)).not.toContain('Forge')
    await chip(page, /^Built-in/).click()
    expect(await names(page)).not.toContain('Aurora Pulse')
    await chip(page, /^All/).click()
    await search(page).fill('porch')
    await expect.poll(() => names(page)).toEqual(['Porch Lantern'])
    await search(page).fill('zzz-nothing')
    await expect(page.getByText('Nothing matches that')).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(grid(page).locator('article')).toHaveCount(all)
  })

  test('#/store?kind=theme&orientation=vertical opens on Vertical only', async ({ page }) => {
    await page.goto('./?autoplay=0&latency=0#/store?kind=theme&orientation=vertical')
    await expect.poll(() => names(page)).toEqual(['Pocket Portrait'])
    await page.getByRole('button', { name: /Vertical only/ }).click()
    await expect.poll(async () => (await names(page)).length).toBeGreaterThan(10)
  })

  test('Get, then Use / Installed; the undo bar takes it off', async ({ page }) => {
    await open(page, 'store')
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Get' }).click()
    await expect(page.getByText('Tracer Grid installed.')).toBeVisible()
    const c = card(page, 'Tracer Grid')
    await expect(c.getByText('Installed', { exact: true })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Use' })).toBeVisible()
    await expect(grid(page).getByRole('heading', { name: 'Tracer Grid', level: 3 })).toHaveCount(1)
    const bar = page.getByTestId('store-undo-bar')
    await expect(bar).toContainText('Tracer Grid')
    await bar.getByRole('button', { name: /Undo/ }).click()
    await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Get' })).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByText('Installed', { exact: true })).toHaveCount(0)
  })

  test('an update shows Update, and updating says so', async ({ page }) => {
    await open(page, 'store')
    await card(page, 'Porch Lantern').getByRole('button', { name: 'Get' }).click()
    await expect(card(page, 'Porch Lantern').getByText('Installed', { exact: true })).toBeVisible()
    await demo(page, `(d) => d.bumpStoreItemVersion('porch-lantern', '1.2.0')`)
    await reopen(page)
    const c = card(page, 'Porch Lantern')
    await expect(c.getByText('Update ready')).toBeVisible()
    await c.getByRole('button', { name: 'Update' }).click()
    await expect(page.getByText(/Updated Porch Lantern to v1\.2\.0/)).toBeVisible()
    await expect(card(page, 'Porch Lantern').getByText('Update ready')).toHaveCount(0)
  })

  test('the keyboard filters by kind, opens a page and installs', async ({ page }) => {
    await open(page, 'store')
    const alerts = chip(page, /^Alerts/)
    await alerts.focus()
    await page.keyboard.press('Space')
    await expect(alerts).toHaveAttribute('aria-pressed', 'true')
    const get = card(page, 'Arcade Ticker Alert').getByRole('button', { name: 'Get' })
    await get.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Arcade Ticker Alert installed.')).toBeVisible()
    const link = card(page, 'Molten plate').getByRole('link', { name: 'Molten plate' })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/store\/builtin\.molten-plate$/)
  })

  test('the Installed chip lists what is installed, with Uninstall that works', async ({
    page,
  }) => {
    await open(page, 'store')
    await card(page, 'Ember Hollow').getByRole('button', { name: 'Get' }).click()
    await expect(page.getByText('Ember Hollow installed.')).toBeVisible()
    await chip(page, /^Installed/).click()
    await expect.poll(() => names(page)).toEqual(['Ember Hollow'])
    const row = page.getByTestId('installed-row-ember-hollow')
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: /Uninstall/ }).click()
    await expect(page.getByText(/Ember Hollow removed/)).toBeVisible()
    await expect(page.getByTestId('installed-row-ember-hollow')).toHaveCount(0)
  })
})

test.describe('My designs', () => {
  test('a Make new design button, the "+" card first, Import, and Edit on a design of yours', async ({
    page,
  }) => {
    await open(page, 'store/mine')
    await expect(page.getByText('No designs of your own yet')).toBeVisible()
    const make = page.getByRole('button', { name: 'Make new design' })
    await expect(make.first()).toBeVisible()
    const list = page.getByRole('list', { name: 'My designs' })
    await expect(list.getByRole('listitem').first().getByTestId('make-new-card')).toBeVisible()
    await page.getByRole('button', { name: 'Import' }).click()
    await expect(page.getByRole('menuitem', { name: /Design file/ })).toBeVisible()
    await page.keyboard.press('Escape')
    // Start from scratch makes a design and opens the designer.
    await make.first().click()
    await page.getByRole('menuitem', { name: /Start from scratch/ }).click()
    await expect(page).toHaveURL(/#\/designer\//)
    await page.getByRole('link', { name: 'Back to designs' }).click()
    await expect(page).toHaveURL(/#\/store\/mine$/)
    const mine = list.getByRole('article').first()
    await expect(mine).toBeVisible()
    await expect(mine.getByRole('link', { name: /^Edit/ })).toBeVisible()
    await mine.getByRole('link', { name: /^Edit/ }).click()
    await expect(page).toHaveURL(/#\/designer\//)
  })

  test('Duplicate & customise on a built-in’s page lands in the designer and in My designs', async ({
    page,
  }) => {
    await open(page, 'store/builtin.glass-card')
    await page.getByRole('button', { name: 'Duplicate & customise' }).click()
    await expect(page).toHaveURL(/#\/designer\//)
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue('Glass card copy')
    await page.goto('./?autoplay=0&latency=0#/store/mine')
    await expect(page.getByRole('link', { name: /^My designs 1/ })).toBeVisible()
  })
})

test.describe('the item page and its one row of actions', () => {
  /** The buttons of the row all sit at the same height, none wrapped under another. */
  async function oneRow(page: Page) {
    const row = page.getByTestId('item-actions')
    await expect(row).toBeVisible()
    const boxes = await row.locator('> *').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect()
        return { top: Math.round(r.top), height: Math.round(r.height), w: Math.round(r.width) }
      }),
    )
    expect(boxes.length).toBeGreaterThan(0)
    expect(new Set(boxes.map((b) => b.top)).size, JSON.stringify(boxes)).toBe(1)
    // No label wrapped onto two lines.
    for (const b of boxes) expect(b.height).toBeLessThan(52)
    return boxes.length
  }

  test('a pack to install: the picture, About, the scenes and ONE action', async ({ page }) => {
    await open(page, 'store/aurora-pulse')
    const p = page.getByTestId('store-item-detail')
    await expect(p.getByRole('heading', { name: 'About' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'Install' })).toBeVisible()
    await expect(
      p
        .locator(
          '[data-testid="store-detail-gallery"] img, [data-testid="card-thumb"], [aria-label="Preview"] img',
        )
        .first(),
    ).toBeVisible()
    expect(await oneRow(page)).toBe(1)
  })

  test('the worst case, an installed pack with an update, keeps every button on one row', async ({
    page,
  }) => {
    await open(page, 'store/porch-lantern')
    await page.getByRole('button', { name: 'Install' }).click()
    await expect(page.getByRole('button', { name: 'Use theme' })).toBeVisible()
    await demo(page, `(d) => d.bumpStoreItemVersion('porch-lantern', '1.2.0')`)
    await reopen(page, '#/store/porch-lantern')
    const row = page.getByTestId('item-actions')
    await expect(row.getByRole('button', { name: /^Update to/ })).toBeVisible()
    for (const label of ['Uninstall', 'Make it yours', 'Duplicate & customise', 'Use theme'])
      await expect(row.getByRole('button', { name: label })).toBeVisible()
    expect(await oneRow(page)).toBe(5)
  })

  test('a built-in theme: Make it yours / Duplicate & customise / Use theme, with every scene', async ({
    page,
  }) => {
    await open(page, 'store/builtin.chai-rain')
    const row = page.getByTestId('item-actions')
    await expect(row.getByRole('button')).toHaveText([
      'Make it yours',
      'Duplicate & customise',
      'Use theme',
    ])
    expect(await oneRow(page)).toBe(3)
    const scenes = page.getByRole('tablist', { name: /scenes$/ })
    await expect(scenes.getByRole('tab').first()).toBeVisible()
    await scenes.getByRole('tab', { name: 'Alerts' }).click()
    await expect(scenes.getByRole('tab', { name: 'Alerts' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(page.getByRole('button', { name: 'Use just this alert style' })).toBeVisible()
    await row.getByRole('button', { name: 'Make it yours' }).click()
    const dialog = page.getByRole('dialog', { name: /yours/ })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('group', { name: 'Colour' })).toBeVisible()
  })

  test('Use theme opens the Use dialog and makes the overlays', async ({ page, browserName }) => {
    test.slow(browserName === 'webkit', 'animated previews, no GPU in CI')
    await open(page, 'store/builtin.forge')
    await page.getByTestId('item-actions').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Forge' })
    await dialog.getByRole('switch', { name: 'Set it up in OBS too' }).click()
    await dialog.getByRole('button', { name: 'Next' }).click()
    await dialog.getByRole('button', { name: 'Make 5 overlays' }).click()
    await expect(page.getByText(/Made 5 overlays from Forge/)).toBeVisible()
    await expect(page).toHaveURL(/#\/overlays$/)
  })

  test('Use an alert design plays your alerts and says it keeps the mark', async ({ page }) => {
    await open(page, 'store/builtin.neon-sign')
    await page.getByTestId('item-actions').getByRole('button', { name: 'Use alert' }).click()
    await expect(page.getByText(/Neon sign now plays your alerts\. It is a built-in/)).toBeVisible()
    await expect(page.getByText('Plays your alerts now')).toBeVisible()
  })

  test('a widget design is added to the overlay picked', async ({ page }) => {
    await open(page, 'store/builtin.goal-segments')
    await page.getByTestId('item-actions').getByRole('button', { name: 'Use widget' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Segment goal' })
    await expect(dialog.getByRole('button', { name: 'Add widget' })).toBeDisabled()
    await dialog.getByLabel('Add it to').selectOption({ index: 1 })
    await dialog.getByRole('button', { name: 'Add widget' }).click()
    await expect(page.getByText(/Segment goal added to/)).toBeVisible()
  })

  test('a design of yours has Edit, Delete and Duplicate on its page', async ({ page }) => {
    await open(page, 'store/builtin.glass-card')
    await page.getByRole('button', { name: 'Duplicate & customise' }).click()
    await expect(page).toHaveURL(/#\/designer\/(.+)$/)
    const id = new URL(page.url()).hash.replace('#/designer/', '')
    await page.goto(`./?autoplay=0&latency=0#/store/${id}`)
    const row = page.getByTestId('item-actions')
    await expect(row.getByRole('button', { name: 'Delete' })).toBeVisible()
    await expect(row.getByRole('link', { name: 'Edit' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Back to My designs/ })).toBeVisible()
  })

  test('an unknown item or creator says so, with a way back', async ({ page }) => {
    await open(page, 'store/no-such-thing')
    await expect(page.getByText(/isn’t in the Store/)).toBeVisible()
    await page.getByRole('link', { name: 'Back to the Store' }).click()
    await expect(page).toHaveURL(/#\/store$/)
  })
})

test.describe('states', () => {
  test('loading: skeletons while the designs arrive', async ({ page }) => {
    await open(page, 'store', 'autoplay=0&latency=900')
    await expect(page.locator('.fc-skeleton').first()).toBeVisible()
    await expect(card(page, 'Forge')).toBeVisible()
    await expect(page.locator('.fc-skeleton')).toHaveCount(0)
  })

  test('an empty Store: the built-ins and a calm line, not an error', async ({ page }) => {
    await open(page, 'store')
    await demo(page, `(d) => d.setStoreFault('empty')`)
    await reopen(page)
    await expect(page.getByTestId('store-not-published')).toBeVisible()
    await expect(page.getByTestId('store-screen').getByRole('alert')).toHaveCount(0)
    await expect(card(page, 'Forge')).toBeVisible()
    await expect(card(page, 'Aurora Pulse')).toHaveCount(0)
    await page.getByRole('button', { name: 'Browse built-in designs' }).click()
    await expect(chip(page, /^Built-in/)).toHaveAttribute('aria-pressed', 'true')
  })

  test('offline: built-ins stay, the error offers Try again, the Store comes back', async ({
    page,
  }) => {
    await open(page, 'store')
    await demo(page, `(d) => d.setStoreFault('unreachable')`)
    await reopen(page)
    await expect(page.getByTestId('store-screen').getByRole('alert')).toBeVisible()
    await expect(card(page, 'Forge')).toBeVisible()
    await expect(card(page, 'Aurora Pulse')).toHaveCount(0)
    await demo(page, `(d) => d.setStoreFault(null)`)
    await page
      .getByTestId('store-screen')
      .getByRole('button', { name: /Try again|Retry/ })
      .click()
    await expect(card(page, 'Aurora Pulse')).toBeVisible()
  })

  test('a refused install says why and leaves the card as it was', async ({ page }) => {
    await open(page, 'store')
    await demo(page, `(d) => d.setStoreFault('tampered_asset')`)
    await card(page, 'Tracer Grid').getByRole('button', { name: 'Get' }).click()
    await expect(page.getByText(/fingerprint check/)).toBeVisible()
    await expect(card(page, 'Tracer Grid').getByRole('button', { name: 'Get' })).toBeEnabled()
  })
})

test.describe('accessibility', () => {
  for (const scheme of ['dark', 'light'] as const) {
    test(`list, item page and offline have no serious problems (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await open(page, 'store')
      await noMotion(page)
      await layoutSettled(page)
      const check = async (label: string) => {
        const r = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .exclude('[data-overlay-preview]')
          // The alert designs draw their own text over their own backdrop: that is the design, not chrome.
          .exclude('.fc-alert-host')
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
      await check('list')
      await page.evaluate(() => {
        location.hash = '#/store/aurora-pulse'
      })
      await expect(page.getByTestId('store-item-detail')).toBeVisible()
      await layoutSettled(page)
      await check('item page')
      await page.evaluate(() => {
        location.hash = '#/store/mine'
      })
      await expect(page.getByRole('button', { name: 'Make new design' }).first()).toBeVisible()
      await layoutSettled(page)
      await check('my designs')
      await demo(page, `(d) => d.setStoreFault('unreachable')`)
      await reopen(page)
      await expect(page.getByTestId('store-screen').getByRole('alert')).toBeVisible()
      await layoutSettled(page)
      await check('offline')
    })
  }
})
