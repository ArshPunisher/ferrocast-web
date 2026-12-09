import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { layoutSettled, open } from './helpers'

test.describe('Community Theme Store (R37)', () => {
  test('browses, searches, filters categories, inspects creator page and local perf score', async ({
    page,
  }) => {
    await open(page, 'store', 'autoplay=0&latency=0')
    await expect(page.getByRole('heading', { name: 'Community Store', level: 1 })).toBeVisible()

    // Shows catalog items, read-only stats, and local perf pill.
    const aurora = page.getByTestId('store-card-aurora-pulse')
    await expect(aurora).toBeVisible()
    await expect(aurora.getByText(/^(Very light|Runs smoothly|Needs a strong PC)$/)).toBeVisible()
    await expect(aurora.getByText(/\/100/)).toHaveCount(0)
    await expect(aurora.getByText(/installs/)).toBeVisible()

    // Category filter & search.
    // The rail's rows carry their counts ("Alerts 1").
    const cats = page.getByRole('group', { name: 'Store categories' })
    await cats.getByRole('button', { name: /^Alerts\b/ }).click()
    await expect(page.getByTestId('store-card-arcade-ticker-alert')).toBeVisible()
    await expect(page.getByTestId('store-card-aurora-pulse')).toHaveCount(0)

    await cats.getByRole('button', { name: /^All\b/ }).click()
    await page.getByLabel('Search Community Store').fill('shader')
    await expect(page.getByTestId('store-card-soft-dimmer-shader')).toBeVisible()
    await expect(page.getByTestId('store-card-aurora-pulse')).toHaveCount(0)
    await page.getByLabel('Search Community Store').fill('')

    // Creator page navigation + back.
    await page
      .getByTestId('store-card-aurora-pulse')
      .getByRole('button', { name: /Mira Atelier/ })
      .click()
    await expect(page.getByTestId('store-creator-page')).toBeVisible()
    await expect(page.getByText('@miraatelier')).toBeVisible()
    await page.getByRole('button', { name: 'Back to Community Store' }).click()
    await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
  })

  test('the detail view speaks plain words: one performance badge, no fingerprint, link line or timings', async ({
    page,
  }, info) => {
    await open(page, 'store', 'autoplay=0&latency=0')
    await page
      .getByTestId('store-card-arcade-ticker-alert')
      .getByRole('button', { name: /Arcade Ticker Alert/ })
      .first()
      .click()
    const detail = page.getByTestId('store-item-detail')
    await expect(detail).toBeVisible()
    await expect(
      detail.getByText(
        /^(Light\. Safe while gaming\.|Runs smoothly on most PCs\.|Needs a strong PC\.)$/,
      ),
    ).toBeVisible()
    for (const gone of [
      /Fingerprint/,
      /ferrocast:\/\//,
      /\bv\d+\.\d+/,
      /CC-BY|CC0|MIT\b/,
      /local mount/,
      /nodes/,
      /Re-measure locally/,
    ]) {
      await expect(detail.getByText(gone)).toHaveCount(0)
    }
    await expect(detail.getByRole('button', { name: 'Install', exact: true })).toBeVisible()
    // Every text in the view is at least 12px.
    const small = await detail.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('*')]
        .filter(
          (n) =>
            n.childNodes.length &&
            [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()),
        )
        .filter((n) => parseFloat(getComputedStyle(n).fontSize) < 12)
        .map((n) => n.textContent?.trim().slice(0, 30)),
    )
    expect(small).toEqual([])
    await detail.getByRole('button', { name: 'Install', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({
      path: process.env.SHOT_DIR
        ? `${process.env.SHOT_DIR}/store-detail-${info.project.name}.png`
        : info.outputPath('detail.png'),
    })
  })

  test('ferrocast:// link opens confirmation dialog first, installs only on confirmation, and supports Undo/Update/Uninstall', async ({
    page,
  }) => {
    await open(page, 'store', 'autoplay=0&latency=0')
    await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()

    // Open ferrocast:// link via hash routing -> MUST ask before installing!
    await page.evaluate(() => {
      window.location.hash = `#/store?link=${encodeURIComponent('ferrocast://store/install/aurora-pulse')}`
    })
    const dlg = page.getByTestId('ferrocast-link-dialog')
    await expect(dlg).toBeVisible()
    await expect(dlg.getByText('Install “Aurora Pulse”?')).toBeVisible()
    // Cancelling installs nothing.
    await dlg.getByRole('button', { name: 'Cancel' }).click()
    await expect(dlg).toBeHidden()
    await expect(page.getByTestId('installed-row-aurora-pulse')).toHaveCount(0)

    // Reopen and test malicious ferrocast:// URI via UI input.
    await page.getByRole('button', { name: 'Open ferrocast:// link' }).click()
    await page
      .getByLabel('Ferrocast install URI')
      .fill('ferrocast://store/install/../../etc/passwd')
    await dlg.getByRole('button', { name: 'Inspect', exact: true }).click()
    await expect(dlg.getByRole('alert')).toBeVisible()

    // Valid link + Confirm & Install -> installs & enables One-click Undo.
    await page.getByLabel('Ferrocast install URI').fill('ferrocast://store/install/aurora-pulse')
    await dlg.getByRole('button', { name: 'Inspect', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Confirm & Install' })).toBeVisible()
    await page.getByRole('button', { name: 'Confirm & Install' }).click()
    await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()

    // Simulate catalog update and verify Update -> Undo -> Uninstall -> Undo cleanly.
    await page.evaluate(() => {
      window.__ferrocastDemo?.bumpStoreItemVersion('aurora-pulse', '1.3.0')
    })
    await page.getByRole('button', { name: 'Refresh catalog' }).click()
    await expect(
      page.getByTestId('store-card-aurora-pulse').getByRole('button', { name: 'Update to 1.3.0' }),
    ).toBeVisible()
    await page
      .getByTestId('store-card-aurora-pulse')
      .getByRole('button', { name: 'Update to 1.3.0' })
      .click()
    await expect(page.getByTestId('installed-row-aurora-pulse').getByText('v1.3.0')).toBeVisible()

    // One-click Undo update reverts back to v1.2.0.
    await page.getByTestId('store-undo-bar').getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByTestId('installed-row-aurora-pulse').getByText('v1.2.0')).toBeVisible()

    // The notices of the Update and Undo steps are up. Outside their cards they take no clicks:
    // the gap between two cards and the strip under the stack belong to the page.
    const cards = page.getByRole('region', { name: 'Notifications' }).getByRole('status')
    await expect(cards).not.toHaveCount(0)
    // Cards slide into place when one comes or goes (a 0.18 s layout animation that squeezes the
    // gap to a few pixels on the way, and to nothing on a slow runner). Probe a stack at rest.
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              new Promise<boolean>((done) => {
                const at = () =>
                  [
                    ...document.querySelectorAll(
                      'section[aria-label="Notifications"] [role="status"],section[aria-label="Notifications"] [role="alert"]',
                    ),
                  ]
                    .map((c) => `${Math.round(c.getBoundingClientRect().top * 10)}`)
                    .join(',')
                const before = at()
                requestAnimationFrame(() => requestAnimationFrame(() => done(at() === before)))
              }),
          ),
        { message: 'the notices have stopped moving' },
      )
      .toBe(true)
    const reach = await page.evaluate(() => {
      const section = document.querySelector('section[aria-label="Notifications"]')!
      const rects = [...section.querySelectorAll('[role="status"],[role="alert"]')]
        .map((c) => c.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
      const first = rects[0]!
      const last = rects[rects.length - 1]!
      const x = first.left + first.width / 2
      const probes = [
        ['under the stack', x, last.bottom + 3],
        ['beside the stack', first.left - 6, (first.top + last.bottom) / 2],
        ...(rects.length > 1
          ? ([['between two cards', x, (rects[0]!.bottom + rects[1]!.top) / 2]] as const)
          : []),
      ] as const
      return probes
        .filter(([, px, py]) => px > 0 && py > 0 && py < innerHeight)
        .map(([name, px, py]) => ({
          name,
          inside: !!document
            .elementsFromPoint(px, py)[0]
            ?.closest('section[aria-label="Notifications"]'),
        }))
    })
    expect(reach.length).toBeGreaterThan(0)
    for (const r of reach) expect(r.inside, `${r.name} must pass clicks through`).toBe(false)

    // Tampered/bad signature catalog error shows error while installed item remains removable.
    await page.evaluate(() => {
      window.__ferrocastDemo?.setStoreFault('bad_signature')
    })
    await page.getByRole('button', { name: 'Refresh catalog' }).click()
    await expect(page.getByText(/signature isn’t valid/)).toBeVisible()
    await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()
    // Straight to Uninstall with the notices of the steps above still on screen, as a person
    // does: the notices keep clear of the row's buttons, so the click reaches the button.
    await page
      .getByTestId('installed-row-aurora-pulse')
      .getByRole('button', { name: 'Uninstall' })
      .click()
    await expect(page.getByTestId('installed-row-aurora-pulse')).toHaveCount(0)

    // Clear fault.
    await page.evaluate(() => {
      window.__ferrocastDemo?.setStoreFault(null)
    })
  })

  test('a notice never covers the Update and Uninstall buttons of an installed row', async ({
    page,
  }) => {
    // A short window, where the stack and the end of the page share the same corner.
    await page.setViewportSize({ width: 1280, height: 380 })
    await open(page, 'store', 'autoplay=0&latency=0')
    await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
    await page.evaluate(() => {
      window.location.hash = `#/store?link=${encodeURIComponent('ferrocast://store/install/aurora-pulse')}`
    })
    await page
      .getByRole('button', { name: 'Inspect', exact: true })
      .or(page.getByRole('button', { name: 'Confirm & Install' }))
      .first()
      .waitFor()
    await page.getByRole('button', { name: 'Confirm & Install' }).click()
    // "Installed" is on screen now; bring the row's buttons into view while it still is.
    const notices = page.getByRole('region', { name: 'Notifications' }).getByRole('status')
    await expect(notices.first()).toBeVisible()
    const uninstall = page
      .getByTestId('installed-row-aurora-pulse')
      .getByRole('button', { name: 'Uninstall' })
    await uninstall.scrollIntoViewIfNeeded()
    // Park the row's buttons right where the stack sits, the corner a notice would take.
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('[data-testid="installed-row-aurora-pulse"] button')]
        .find((x) => x.textContent?.trim() === 'Uninstall')!
        .getBoundingClientRect()
      window.scrollBy(0, b.bottom - (window.innerHeight - 40))
    })
    await expect(notices.first()).toBeVisible()
    // While a notice is still showing (they last a few seconds), none of them is over the button.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const b = [
              ...document.querySelectorAll('[data-testid="installed-row-aurora-pulse"] button'),
            ]
              .find((x) => x.textContent?.trim() === 'Uninstall')!
              .getBoundingClientRect()
            const cards = [
              ...document.querySelectorAll('section[aria-label="Notifications"] [role="status"]'),
            ]
            return {
              shown: cards.length > 0,
              over: cards.some((c) => {
                const r = c.getBoundingClientRect()
                return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top
              }),
            }
          }),
        { timeout: 2500 },
      )
      .toEqual({ shown: true, over: false })
  })

  test('renders cleanly at 375px mobile width and supports keyboard + Escape close', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'store', 'autoplay=0&latency=0')
    await expect(page.getByTestId('store-card-arcade-ticker-alert')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false)

    // Detail dialog opens & closes with Escape cleanly, showing sandbox badge.
    await page
      .getByTestId('store-card-arcade-ticker-alert')
      .getByRole('button', { name: 'Preview' })
      .click()
    await expect(page.getByTestId('store-item-detail')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('store-item-detail')).toBeHidden()
  })

  test('the pack window is two sides on a desktop and stacks on a phone, keyboard only', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'store/item/arcade-ticker-alert', 'autoplay=0&latency=0')
    const detail = page.getByTestId('store-item-detail')
    await expect(detail).toBeVisible()
    // Dark picture side on the left, details on the right, 16:9 preview inside the dark side.
    const stage = await page.getByTestId('store-stage').boundingBox()
    const info = await detail.getByRole('heading', { level: 2 }).boundingBox()
    expect(stage && info && info.x > stage.x + stage.width - 1).toBe(true)
    const modal = await detail.boundingBox()
    expect(modal?.width).toBeGreaterThan(1100)
    expect(modal?.height).toBeLessThanOrEqual(780)
    // Close is a round button at the top right of the window.
    const close = detail.getByRole('button', { name: 'Close' })
    const cb = await close.boundingBox()
    expect(cb && modal && cb.x + cb.width <= modal.x + modal.width && cb.y < modal.y + 40).toBe(
      true,
    )
    // Tab never reaches the page behind: focus stays in the window (or, for one press at the end
    // of the cycle, with the browser itself).
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      const inside = await page.evaluate(
        () =>
          document.activeElement === document.body ||
          !!document.activeElement?.closest('dialog[open]'),
      )
      expect(inside).toBe(true)
    }
    // Save keeps its state, and Saved lists the pack afterwards.
    const save = detail.getByRole('button', { name: 'Save' })
    await save.click()
    await expect(detail.getByRole('button', { name: 'Save' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await page
      .getByRole('group', { name: 'Store categories' })
      .getByRole('button', { name: /^Saved\b/ })
      .click()
    await expect(page.getByTestId('store-card-arcade-ticker-alert')).toBeVisible()
    await expect(page.getByTestId('store-card-aurora-pulse')).toHaveCount(0)

    // A phone: one column, the picture first, nothing wider than the screen.
    await page.setViewportSize({ width: 375, height: 760 })
    await page.evaluate(() => {
      window.location.hash = '#/store/item/arcade-ticker-alert'
    })
    await expect(detail).toBeVisible()
    const phoneStage = await page.getByTestId('store-stage').boundingBox()
    const phoneTitle = await detail.getByRole('heading', { level: 2 }).boundingBox()
    expect(phoneStage && phoneTitle && phoneTitle.y >= phoneStage.y + phoneStage.height - 1).toBe(
      true,
    )
    expect(
      await detail.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'no sideways scroll',
    ).toBe(true)
    await expect(detail.getByRole('button', { name: 'Close' })).toBeVisible()
    await detail.getByRole('button', { name: 'Install', exact: true }).scrollIntoViewIfNeeded()
    await expect(detail.getByRole('button', { name: 'Install', exact: true })).toBeVisible()
  })

  test('store passes axe accessibility checks at 1280px and 375px', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await open(page, 'store', 'autoplay=0&latency=0')
    await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
    const desktopAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .exclude('[data-overlay-preview]')
      .analyze()
    expect(
      desktopAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])

    await page.setViewportSize({ width: 375, height: 812 })
    const mobileAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .exclude('[data-overlay-preview]')
      .analyze()
    expect(
      mobileAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])
  })

  test('an unknown creator or item says so, with a way back', async ({ page }) => {
    await open(page, 'store/creator/nobody', 'autoplay=0&latency=0')
    await expect(page.getByText('That creator isn’t in the Store.')).toBeVisible()
    await page.getByRole('link', { name: 'Back to the Store' }).click()
    await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
    await open(page, 'store/item/nothing', 'autoplay=0&latency=0')
    await expect(page.getByText(/That item isn’t in the Store/)).toBeVisible()
  })

  test.describe('what the Store screen shows stays true', () => {
    const link = (page: import('@playwright/test').Page, uri: string) =>
      page.evaluate((u) => {
        window.location.hash = `#/store?link=${encodeURIComponent(u)}`
      }, uri)

    const installViaLink = async (page: import('@playwright/test').Page, id: string) => {
      await link(page, `ferrocast://store/install/${id}`)
      await page.getByRole('button', { name: 'Confirm & Install' }).click()
      await expect(page.getByTestId(`installed-row-${id}`)).toBeVisible()
    }

    test('the search box narrows the Installed list too', async ({ page }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await installViaLink(page, 'aurora-pulse')
      await installViaLink(page, 'foundry-goal-widget')
      await page.getByRole('button', { name: /^Installed/ }).click()
      await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()
      await expect(page.getByTestId('installed-row-foundry-goal-widget')).toBeVisible()
      await page.getByLabel('Search Community Store').fill('aurora')
      await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()
      await expect(page.getByTestId('installed-row-foundry-goal-widget')).toHaveCount(0)
      await page.getByLabel('Search Community Store').fill('zzzz')
      await expect(page.getByText(/No installed items match/)).toBeVisible()
    })

    test('View details on an item link closes the link dialog', async ({ page }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await link(page, 'ferrocast://store/item/intermission-slate')
      await page.getByRole('button', { name: 'View details' }).click()
      await expect(page.getByTestId('store-item-detail')).toBeVisible()
      await expect(page.getByTestId('ferrocast-link-dialog')).toHaveCount(0)
    })

    test('a catalog that failed to reload no longer offers Uninstall for what was removed', async ({
      page,
    }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await installViaLink(page, 'aurora-pulse')
      await page.evaluate(() => window.__ferrocastDemo?.setStoreFault('bad_signature'))
      await page.getByRole('button', { name: 'Refresh catalog' }).click()
      await expect(page.getByText(/signature isn’t valid/)).toBeVisible()
      await page
        .getByTestId('installed-row-aurora-pulse')
        .getByRole('button', { name: 'Uninstall' })
        .click()
      await expect(page.getByTestId('installed-row-aurora-pulse')).toHaveCount(0)
      await page.evaluate(() => {
        window.location.hash = '#/store/item/aurora-pulse'
      })
      const detail = page.getByTestId('store-item-detail')
      await expect(detail).toBeVisible()
      await expect(detail.getByRole('button', { name: 'Uninstall' })).toHaveCount(0)
      await expect(detail.getByRole('button', { name: 'Install', exact: true })).toBeVisible()
      await page.evaluate(() => window.__ferrocastDemo?.setStoreFault(null))
    })

    test('a link result that arrives after the dialog was closed is not shown', async ({
      page,
    }) => {
      await page.clock.install()
      await open(page, 'store', 'autoplay=0&latency=350')
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
      await link(page, 'ferrocast://store/install/aurora-pulse')
      await expect(page.getByTestId('ferrocast-link-dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('ferrocast-link-dialog')).toHaveCount(0)
      await page.getByRole('button', { name: 'Open ferrocast:// link' }).click()
      await expect(page.getByTestId('ferrocast-link-dialog')).toBeVisible()
      // The lookup answers after the demo's 350 ms: run the clock well past it.
      await page.clock.runFor(1_200)
      await expect(page.getByText('Install “Aurora Pulse”?')).toHaveCount(0)
    })

    test('editing the link while it is being looked up drops the old lookup', async ({ page }) => {
      await page.clock.install()
      await open(page, 'store', 'autoplay=0&latency=350')
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
      await link(page, 'ferrocast://store/install/aurora-pulse')
      const input = page.getByLabel('Ferrocast install URI')
      await expect(input).toBeVisible()
      await input.fill('ferrocast://store/install/foundry-goal-widget')
      // The lookup answers after the demo's 350 ms: run the clock well past it.
      await page.clock.runFor(1_200)
      await expect(page.getByText('Install “Aurora Pulse”?')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Confirm & Install' })).toHaveCount(0)
    })

    test('a finished install does not close a link dialog opened meanwhile', async ({ page }) => {
      await open(page, 'store', 'autoplay=0&latency=350')
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()
      await link(page, 'ferrocast://store/install/aurora-pulse')
      await page.getByRole('button', { name: 'Confirm & Install' }).click()
      await link(page, 'ferrocast://store/install/foundry-goal-widget')
      await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()
      await expect(page.getByText('Install “Foundry Segmented Goal”?')).toBeVisible()
      await expect(page.getByTestId('ferrocast-link-dialog')).toBeVisible()
    })

    test('the color controls have their own names', async ({ page }) => {
      await open(page, 'store/item/arcade-ticker-alert', 'autoplay=0&latency=0')
      const detail = page.getByTestId('store-item-detail')
      await expect(detail).toBeVisible()
      const pickers = detail.locator('input[type="color"]')
      if ((await pickers.count()) === 0) test.skip(true, 'this item has no color field')
      await expect(pickers.first()).toHaveAccessibleName(/\S/)
      const text = detail.locator('input[type="color"] + input').first()
      const a = await pickers.first().evaluate((el) => (el as HTMLInputElement).labels?.length ?? 0)
      expect(a).toBeLessThanOrEqual(1)
      await expect(text).toHaveAccessibleName(/value/i)
    })

    test('4.2 cloud store: core deduping, slim hints, cached/offline notices, and pulled packs at 375px + axe', async ({
      page,
    }) => {
      await open(page, 'store', 'autoplay=0&latency=0')
      await expect(page.getByTestId('store-card-aurora-pulse')).toBeVisible()

      // 1) core: true items are deduped from Store cards & counts; slim preview hints still drive detail tiles.
      await page.evaluate(async () => {
        const d = window.__ferrocastDemo!
        const res = await d.fetch('/api/v1/designs', {
          headers: { authorization: 'Bearer demo-session' },
        })
        const list = (await res.json()) as { id: string }[]
        const forge = list.find((x) => x.id === 'builtin.forge')!
        d.addCoreStoreItem(forge as never)
        d.setStorePreviewHints('aurora-pulse', {
          scenes_hint: 5,
          has_alerts: true,
          omitDesign: true,
        })
      })
      await page.getByRole('button', { name: 'Refresh catalog' }).click()
      await expect(page.getByTestId('store-card-builtin.forge')).toHaveCount(0)
      await expect(
        page
          .getByRole('group', { name: 'Store categories' })
          .getByRole('button', { name: /^All\b/ }),
      ).toContainText('11')

      await page
        .getByTestId('store-card-aurora-pulse')
        .getByRole('button', { name: 'Preview' })
        .click()
      const detail = page.getByTestId('store-item-detail')
      await expect(detail.getByText('5 scenes')).toBeVisible()
      await expect(detail.getByTestId('store-get-tile').filter({ hasText: 'Alerts' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(detail).toBeHidden()

      // 2) Install -> pull -> warning banner + installed row notice + keyboard Uninstall at 375px + axe.
      await page
        .getByTestId('store-card-aurora-pulse')
        .getByRole('button', { name: 'Install' })
        .click()
      await expect(page.getByTestId('installed-row-aurora-pulse')).toBeVisible()
      await page.evaluate(() => {
        window.__ferrocastDemo?.pullStoreItem('aurora-pulse', 'Removed due to a shader bug')
      })
      await page.getByRole('button', { name: 'Refresh catalog' }).click()

      const pulledBanner = page.getByTestId('store-pulled-banner')
      await expect(pulledBanner).toBeVisible()
      await expect(pulledBanner).toContainText('Aurora Pulse')
      await expect(pulledBanner).toContainText('Removed due to a shader bug')
      const row = page.getByTestId('installed-row-aurora-pulse')
      await expect(row).toContainText('Removed from Store')
      await expect(row).toContainText('Removed due to a shader bug')

      await page.setViewportSize({ width: 375, height: 812 })
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
        )
        .toBe(false)
      await layoutSettled(page)
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .exclude('[data-overlay-preview]')
        .analyze()
      expect(
        axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      ).toEqual([])

      const uninstallBtn = pulledBanner.getByRole('button', { name: 'Uninstall Aurora Pulse' })
      await uninstallBtn.focus()
      await page.keyboard.press('Enter')
      await expect(pulledBanner).toHaveCount(0)
      await expect(page.getByTestId('installed-row-aurora-pulse')).toHaveCount(0)

      // 3) source: 'cache' shows quiet cached banner while keeping cards browsable; Try again fails cleanly.
      await page.evaluate(() => {
        window.__ferrocastDemo?.setStoreSource('cache', {
          code: 'store_unreachable',
          message: 'Offline.',
        })
      })
      await page.evaluate(() => {
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/store'
      })
      await expect(page.getByTestId('store-cached-banner')).toBeVisible()
      await expect(page.getByTestId('store-card-tracer-grid')).toBeVisible()
      await page
        .getByTestId('store-cached-banner')
        .getByRole('button', { name: 'Try again' })
        .click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page.getByTestId('store-card-tracer-grid')).toBeVisible()

      // 4) source: 'bundled' offline shows quiet day-0 offline banner (no filter mismatch).
      await page.evaluate(() => {
        window.__ferrocastDemo?.setStoreSource('bundled', {
          code: 'store_unreachable',
          message: 'Offline.',
        })
        location.hash = '#/home'
      })
      await page.evaluate(() => {
        location.hash = '#/store'
      })
      await expect(page.getByTestId('store-offline-banner')).toBeVisible()
      await expect(page.getByText('No store items match that search')).toHaveCount(0)

      await page.evaluate(() => {
        window.__ferrocastDemo?.setStoreSource('cloud', null)
      })
    })
  })
})
