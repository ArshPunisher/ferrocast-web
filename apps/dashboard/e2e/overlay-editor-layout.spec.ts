import { expect, test } from '@playwright/test'
import { demo, open, openSidebar, settled } from './helpers'

test.describe('Overlay editor layout, single scroller, Unsaved bar and steady canvas', () => {
  for (const vp of [
    { width: 1280, height: 700 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    test(`desktop ${vp.width}x${vp.height} fills viewport with no outer page scrollbar`, async ({
      page,
    }) => {
      await page.setViewportSize(vp)
      await open(page, 'overlays/ov-main')
      await settled(page)

      const canvas = page.locator('[role="group"][aria-label$="layout, 1920 by 1080"]')
      await expect(canvas).toBeVisible()

      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight))
        .toBeLessThanOrEqual(1)
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(1)
      if (vp.height >= 1000) {
        await expect
          .poll(async () => (await canvas.boundingBox())?.height ?? 0)
          .toBeGreaterThan(550)
      }
      await expect
        .poll(async () => {
          const b = await canvas.boundingBox()
          return b && b.height ? b.width / b.height : 0
        })
        .toBeCloseTo(16 / 9, 1)
    })
  }

  test('desktop 1440x900 with 12 layers and selected Text layer has strictly one inspector scrollbar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'overlays/ov-main')
    await settled(page)

    const textBtn = page.getByRole('toolbar', { name: 'Canvas' }).getByRole('button', {
      name: 'Text',
      exact: true,
    })
    for (let i = 0; i < 6; i++) {
      await textBtn.click()
    }
    await settled(page)

    const layersRegion = page
      .locator('aside[aria-label="Inspector"]')
      .getByRole('region', { name: 'Layers' })
    await expect(layersRegion).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const aside = document.querySelector('aside[aria-label="Inspector"]')
          const list = aside?.querySelector('ul[aria-label="Layers, top first"]')
          if (!aside || !list) return { ready: false }
          const listStyle = getComputedStyle(list)
          const asideStyle = getComputedStyle(aside)
          const scrollableDescendants = [...aside.querySelectorAll('*')].filter((el) => {
            const s = getComputedStyle(el)
            return (
              (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
              el.scrollHeight > el.clientHeight + 1
            )
          })
          return {
            ready: true,
            asideOverflowY: asideStyle.overflowY,
            listOverflowY: listStyle.overflowY,
            listFits: list.scrollHeight <= list.clientHeight + 1,
            scrollableDescendants: scrollableDescendants.length,
            docFits: document.documentElement.scrollHeight <= window.innerHeight + 1,
            listScrollH: list.scrollHeight,
            listClientH: list.clientHeight,
            docScrollH: document.documentElement.scrollHeight,
            innerH: window.innerHeight,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        asideOverflowY: 'auto',
        listOverflowY: 'visible',
        listFits: true,
        scrollableDescendants: 0,
        docFits: true,
      })
  })

  test('canvas keeps steady size and Unsaved bar stays anchored with 0 px jump on inspector edits', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await settled(page)

    const canvas = page.locator('[role="group"][aria-label$="layout, 1920 by 1080"]')
    const toolbar = page.getByRole('toolbar', { name: 'Canvas' })
    const statusBar = page.getByTestId('overlay-status-bar')
    await expect(canvas).toBeVisible()
    await expect(statusBar).toBeVisible()
    await expect(statusBar).toContainText('Saved')

    const beforeCanvas = (await canvas.boundingBox())!
    const beforeBar = (await statusBar.boundingBox())!

    const assertSteady = async () => {
      await expect
        .poll(async () => {
          const curCanvas = await canvas.boundingBox()
          const curBar = await statusBar.boundingBox()
          const doc = await page.evaluate(() => ({
            scrollH: document.documentElement.scrollHeight,
            innerH: window.innerHeight,
          }))
          if (!curCanvas || !curBar) return { ready: false }
          return {
            ready: true,
            widthDiffOk: Math.abs(curCanvas.width - beforeCanvas.width) <= 1,
            heightDiffOk: Math.abs(curCanvas.height - beforeCanvas.height) <= 1,
            xDiffOk: Math.abs(curCanvas.x - beforeCanvas.x) <= 1,
            yDiffOk: Math.abs(curCanvas.y - beforeCanvas.y) <= 1,
            barHeightDiffOk: Math.abs(curBar.height - beforeBar.height) <= 1,
            docScrollOk: doc.scrollH <= doc.innerH + 1,
            curCanvas,
            beforeCanvas,
            curBarHeight: curBar.height,
            beforeBarHeight: beforeBar.height,
            doc,
          }
        })
        .toMatchObject({
          ready: true,
          widthDiffOk: true,
          heightDiffOk: true,
          xDiffOk: true,
          yDiffOk: true,
          barHeightDiffOk: true,
          docScrollOk: true,
        })
    }

    // Add a Text layer (first edit brings up Unsaved layout bar).
    await toolbar.getByRole('button', { name: 'Text', exact: true }).click()
    await expect(
      page.getByText('Unsaved layout. Your stream keeps the old one until you save.'),
    ).toBeVisible()
    await assertSteady()

    await expect
      .poll(async () => {
        const toolbarBox = await toolbar.boundingBox()
        const barBox = await statusBar.boundingBox()
        if (!toolbarBox || !barBox) return false
        const gap = barBox.y - (toolbarBox.y + toolbarBox.height)
        return gap >= 0 && gap <= 24
      })
      .toBe(true)

    // Toggle Effect (reveals Second colour) and Count down (reveals 5 countdown inputs).
    await page.getByLabel('Effect').selectOption('neon')
    await expect(page.getByLabel('Second colour', { exact: true })).toBeVisible()
    await assertSteady()

    await page.getByLabel('Count down (minutes)').fill('2')
    await expect(page.getByLabel('Timer look')).toBeVisible()
    await assertSteady()

    await page.getByLabel('Text', { exact: true }).fill('Live soon')
    await assertSteady()

    // Switch selection to Goal widget.
    await page
      .getByRole('button', { name: /Goal widget/ })
      .first()
      .click()
    await assertSteady()

    // Discard returns to Saved cleanly without moving canvas or status bar.
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(statusBar).toContainText('Saved')
    await assertSteady()
  })

  test('engine notices appear as toasts without a top banner wrapper so desktop 1280x700 stays free of outer scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 700 })
    await open(page, 'overlays/ov-main')
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'test-banner', level: 'warn', message: 'Studio encoder warning for layout check.' } })`,
    )
    const notifications = page.getByRole('region', { name: 'Notifications' })
    await expect(
      notifications.getByRole('status').getByText('Studio encoder warning for layout check.'),
    ).toBeVisible()
    await expect(page.locator('[data-banners-wrap="true"]')).toHaveCount(0)

    await expect
      .poll(() =>
        page.evaluate(() =>
          parseInt(
            getComputedStyle(document.documentElement).getPropertyValue('--fc-banners') || '0',
            10,
          ),
        ),
      )
      .toBe(0)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight))
      .toBeLessThanOrEqual(1)
  })

  for (const vp of [
    { width: 768, height: 1024 },
    { width: 375, height: 812 },
  ]) {
    test(`responsive flow at ${vp.width}x${vp.height} has no horizontal overflow or nested scrollbars`, async ({
      page,
    }) => {
      await page.setViewportSize(vp)
      await open(page, 'overlays/ov-main')
      await settled(page)

      const canvas = page.locator('[role="group"][aria-label$="layout, 1920 by 1080"]')
      await expect(canvas).toBeVisible()
      await expect.poll(async () => (await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(150)

      await page
        .getByRole('toolbar', { name: 'Canvas' })
        .getByRole('button', {
          name: 'Text',
          exact: true,
        })
        .click()
      const unsaved = page.getByText(
        'Unsaved layout. Your stream keeps the old one until you save.',
      )
      await expect(unsaved).toBeVisible()

      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
        )
        .toBe(false)

      if (vp.width === 375) {
        await expect
          .poll(async () => {
            const barBox = await page.getByTestId('overlay-status-bar').boundingBox()
            const tabBox = await page.locator('[data-tab-bar]').boundingBox()
            if (!barBox || !tabBox) return Number.POSITIVE_INFINITY
            return barBox.y + barBox.height - tabBox.y
          })
          .toBeLessThanOrEqual(1)
      }
    })
  }

  test('short height 1280x500 drops viewport lock cleanly so canvas stays full-width and readable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 500 })
    await open(page, 'overlays/ov-main')
    await settled(page)
    const canvas = page.locator('[role="group"][aria-label$="layout, 1920 by 1080"]')
    await expect(canvas).toBeVisible()
    await expect.poll(async () => (await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(280)

    // Select a widget so the inspector mini-header renders, then jump to Layers and scroll.
    await page
      .getByRole('button', { name: /Goal widget/ })
      .first()
      .click()
    const jumpBtn = page.locator('aside[aria-label="Inspector"] button', {
      hasText: /^Layers \(/,
    })
    await jumpBtn.click()
    await expect
      .poll(async () => {
        const headerBox = await page.locator('header').first().boundingBox()
        const layersHeadingBox = await page
          .locator('aside[aria-label="Inspector"]')
          .getByRole('heading', { name: 'Layers', level: 2 })
          .boundingBox()
        if (!headerBox || !layersHeadingBox) return Number.NEGATIVE_INFINITY
        return layersHeadingBox.y - (headerBox.y + headerBox.height)
      })
      .toBeGreaterThanOrEqual(-1)
    await expect(page.locator('.fc-overlay-inspector-head')).toHaveCSS('position', 'static')
  })

  for (const vp of [
    { width: 1024, height: 600 },
    { width: 1024, height: 640 },
  ]) {
    test(`unfolded sidebar at ${vp.width}x${vp.height} with brand mark note and notice toast keeps Save and Discard visible and clickable`, async ({
      page,
    }) => {
      await openSidebar(page)
      await page.setViewportSize(vp)
      await open(page, 'overlays')
      await settled(page)

      // Create an overlay from a built-in design in the live DemoEngine so the brandLocked notice is shown too.
      const createdId = await page.evaluate(async () => {
        const d = window.__ferrocastDemo!
        const res = await d.fetch('/api/v1/designs/builtin.forge/use', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer demo-session',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        })
        const json = (await res.json()) as { overlays?: { id: string }[] }
        const id = json.overlays?.[0]?.id ?? ''
        if (id) location.hash = `#/overlays/${id}`
        return id
      })
      expect(createdId).toBeTruthy()
      await expect(page.getByText(/Made from a built-in design/)).toBeVisible()
      await demo(
        page,
        `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'narrow-banner', level: 'warn', message: 'Encoder warning for narrow desktop check.' } })`,
      )
      await expect(
        page
          .getByRole('region', { name: 'Notifications' })
          .getByText('Encoder warning for narrow desktop check.'),
      ).toBeVisible()
      await expect(page.locator('[data-banners-wrap="true"]')).toHaveCount(0)

      await page
        .getByRole('toolbar', { name: 'Canvas' })
        .getByRole('button', { name: 'Text', exact: true })
        .click()

      const statusBar = page.getByTestId('overlay-status-bar')
      const saveBtn = statusBar.getByRole('button', { name: 'Save', exact: true })
      const discardBtn = statusBar.getByRole('button', { name: 'Discard', exact: true })
      await expect(saveBtn).toBeVisible()
      await expect(discardBtn).toBeVisible()

      await discardBtn.scrollIntoViewIfNeeded()
      await expect
        .poll(async () => (await discardBtn.boundingBox())?.height ?? 0)
        .toBeGreaterThan(20)
      await expect
        .poll(async () => {
          const box = await discardBtn.boundingBox()
          return box ? box.y + box.height : Number.POSITIVE_INFINITY
        })
        .toBeLessThanOrEqual(vp.height)
      await discardBtn.click()
      await expect(statusBar).toContainText('Saved')
    })
  }

  test('clicking Discard while a toast is active succeeds at 1280x800 and 1024x600 unfolded sidebar', async ({
    page,
  }) => {
    for (const cfg of [
      { width: 1280, height: 800, sidebar: false },
      { width: 1024, height: 600, sidebar: true },
    ]) {
      if (cfg.sidebar) await openSidebar(page)
      await page.setViewportSize({ width: cfg.width, height: cfg.height })
      await open(page, 'overlays/ov-main')
      await settled(page)

      await page
        .getByRole('toolbar', { name: 'Canvas' })
        .getByRole('button', { name: 'Text', exact: true })
        .click()

      const statusBar = page.getByTestId('overlay-status-bar')
      await statusBar.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Overlay saved. Your stream updates by itself.')).toBeVisible()

      // Immediately undo so Save/Discard return while the save toast is still on screen.
      await page.keyboard.press('ControlOrMeta+z')
      const discardBtn = statusBar.getByRole('button', { name: 'Discard', exact: true })
      await expect(discardBtn).toBeVisible()

      const toastEls = page.locator('section[aria-label="Notifications"] [role="status"]')
      await expect(toastEls.last()).toBeVisible()
      await expect
        .poll(async () => {
          const toastBox = await toastEls.last().boundingBox()
          const discardBox = await discardBtn.boundingBox()
          if (!toastBox || !discardBox) return false
          const insetBottomRight =
            toastBox.x + toastBox.width > cfg.width / 2 &&
            toastBox.x + toastBox.width <= cfg.width - 8
          return insetBottomRight && toastBox.y + toastBox.height - discardBox.y <= 1
        })
        .toBe(true)

      await discardBtn.click()
      await expect(statusBar).toContainText('Saved')
    }
  })

  test('SceneDesigner keeps working cleanly at 1280x800 and 375x812', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp)
      await open(page, 'designer/builtin.forge')
      await settled(page)
      await expect(page.getByRole('tablist', { name: 'Scenes' })).toBeVisible()
      await expect(page.locator('aside[aria-label="Inspector"]')).toBeVisible()
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
        )
        .toBe(false)
    }
  })
})
