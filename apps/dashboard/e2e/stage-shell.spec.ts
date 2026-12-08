import { expect, type Page, test } from '@playwright/test'
import { fault, layoutSettled, open, tabKey } from './helpers'

async function expectBottomBarControlsUnclipped(page: Page): Promise<void> {
  const bottomBar = page.getByTestId('stage-bottom-bar')
  await expect(bottomBar).toBeVisible()

  const audit = await bottomBar.evaluate((bar) => {
    const vpW = window.innerWidth
    const barRect = bar.getBoundingClientRect()
    const board = bar.closest('section.fc-stage-board')
    const boardRect = board ? board.getBoundingClientRect() : barRect

    const isVisible = (el: Element): boolean => {
      let cur: Element | null = el
      while (cur && cur !== bar.parentElement) {
        if (getComputedStyle(cur).display === 'none') return false
        cur = cur.parentElement
      }
      return true
    }

    const clippingContainers = [bar, ...bar.querySelectorAll('*')]
      .filter((el) => {
        if (el.classList.contains('sr-only') || !isVisible(el)) return false
        const cs = getComputedStyle(el)
        return (
          cs.overflowX === 'auto' ||
          cs.overflowX === 'scroll' ||
          (cs.overflowX === 'hidden' &&
            el.tagName !== 'SELECT' &&
            el.scrollWidth > el.clientWidth + 1)
        )
      })
      .map((el) => `${el.tagName}.${el.className}`)

    const controls = [
      ...bar.querySelectorAll<HTMLElement>('button, select, [data-testid="stage-zoom-percent"]'),
    ].filter(isVisible)

    const problems: string[] = []
    for (const c of controls) {
      const r = c.getBoundingClientRect()
      const name =
        c.getAttribute('aria-label') ||
        c.textContent?.trim() ||
        c.getAttribute('data-testid') ||
        c.tagName
      if (r.width <= 0 || r.height <= 0) {
        problems.push(`${name}: zero size`)
        continue
      }
      if (r.left < 0 || r.right > vpW + 0.5) {
        problems.push(
          `${name}: outside viewport (${r.left.toFixed(1)}..${r.right.toFixed(1)} vs ${vpW})`,
        )
      }
      if (r.left < barRect.left + 3.5 || r.right > barRect.right - 3.5) {
        problems.push(`${name}: <4px horiz clearance in bottomBar`)
      }
      if (r.top < barRect.top + 3.5 || r.bottom > barRect.bottom - 3.5) {
        problems.push(`${name}: <4px vert clearance in bottomBar`)
      }
      if (
        r.left < boardRect.left + 3.5 ||
        r.right > boardRect.right - 3.5 ||
        r.bottom > boardRect.bottom - 3.5
      ) {
        problems.push(`${name}: <4px clearance inside stage board overflow-hidden`)
      }
    }
    return {
      vpW,
      barHeight: barRect.height,
      docOverflow: document.documentElement.scrollWidth > vpW,
      barOverflow: bar.scrollWidth > bar.clientWidth + 1,
      count: controls.length,
      clippingContainers,
      problems,
    }
  })

  expect(audit.docOverflow).toBe(false)
  expect(audit.barOverflow).toBe(false)
  expect(audit.clippingContainers).toEqual([])
  expect(audit.count).toBeGreaterThanOrEqual(audit.vpW < 640 ? 11 : 15)
  expect(audit.problems).toEqual([])
}

test.describe('Stage overlay editor shell (S1)', () => {
  test('desktop 1280x800: top bar, zoom presets & keys, snap guides, 1px/10px nudge, Test vs Send to stream, empty & error states', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)

    // Shell structure & size chip
    await expect(page.getByTestId('stage-size-chip')).toHaveText('1920 × 1080')
    await expect(page.getByRole('complementary', { name: 'Layers dock' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeVisible()
    await expect(page.getByTestId('overlay-status-bar')).toContainText('Saved')

    // No backdrop-filter on any Stage chrome and no horizontal document overflow
    const hygiene = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth
      const selector = [
        '.fc-overlay-workspace [data-testid="stage-size-chip"]',
        '.fc-overlay-workspace header',
        '.fc-overlay-workspace aside',
        '.fc-overlay-workspace section[aria-label="Stage canvas board"]',
      ].join(', ')
      const backdropNodes = [...document.querySelectorAll(selector)].filter((el) => {
        const cs = getComputedStyle(el)
        return (cs.backdropFilter && cs.backdropFilter !== 'none') || false
      }).length
      return { overflow, backdropNodes }
    })
    expect(hygiene.overflow).toBe(false)
    expect(hygiene.backdropNodes).toBe(0)

    // Slim single-row header with Add to OBS as only primary CTA; tools live in bottom bar
    const header = page.locator('.fc-overlay-workspace header')
    const bottomBar = page.getByTestId('stage-bottom-bar')
    const headerBox = (await header.boundingBox())!
    expect(headerBox.height).toBeLessThanOrEqual(56)
    await expect(bottomBar).toBeVisible()
    expect(
      await header.evaluate((el) =>
        [...el.querySelectorAll('button')]
          .filter((b) => b.className.includes('bg-btn-primary'))
          .map((b) => b.textContent?.trim()),
      ),
    ).toEqual(['Add to OBS'])
    await expect(bottomBar.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect(bottomBar.getByRole('button', { name: 'Redo' })).toBeVisible()
    await expect(bottomBar.getByRole('button', { name: 'Select alert event' })).toBeVisible()
    await expect(bottomBar.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(bottomBar.getByRole('button', { name: 'Snap', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      await bottomBar
        .getByRole('button', { name: 'Grid', exact: true })
        .evaluate((el) => el.className.includes('bg-btn-soft')),
    ).toBe(false)

    // Editor-only soft mountain backdrop defaults to Mixed arena and persists in localStorage
    const backdropPicker = bottomBar.getByRole('button', { name: /^Canvas backdrop/ })
    await expect(backdropPicker).toContainText('Mixed arena')
    await expect(page.locator('[data-canvas-surface]')).toHaveAttribute(
      'data-canvas-backdrop',
      'mixed',
    )
    await backdropPicker.click()
    const backdropMenu = page.getByRole('menu', { name: 'Canvas backdrop' })
    await expect(backdropMenu).toBeVisible()
    await backdropMenu.getByRole('menuitemradio', { name: 'Dark night' }).click()
    await expect(page.locator('[data-canvas-surface]')).toHaveAttribute(
      'data-canvas-backdrop',
      'dark',
    )
    await expect(page.getByTestId('overlay-status-bar')).toContainText('Saved')
    await page.reload()
    await layoutSettled(page)
    await expect(
      page.getByTestId('stage-bottom-bar').getByRole('button', { name: /^Canvas backdrop/ }),
    ).toContainText('Dark night')
    await expect(page.locator('[data-canvas-surface]')).toHaveAttribute(
      'data-canvas-backdrop',
      'dark',
    )
    await page
      .getByTestId('stage-bottom-bar')
      .getByRole('button', { name: /^Canvas backdrop/ })
      .click()
    await page
      .getByRole('menu', { name: 'Canvas backdrop' })
      .getByRole('menuitemradio', { name: 'Mixed arena' })
      .click()

    // Default theme remains molten; Scene widget theme picker applies Clean glass / Solid minimal / Bold streamer across main widgets
    const sceneThemePicker = page.getByLabel('Scene widget theme')
    await expect(sceneThemePicker).toHaveValue('')
    await sceneThemePicker.selectOption('builtin.clean-glass')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          return shadow ? shadow.querySelectorAll('[data-variant="clean_glass"]').length : 0
        }),
      )
      .toBeGreaterThanOrEqual(5)
    await sceneThemePicker.selectOption('builtin.solid-minimal')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          return shadow ? shadow.querySelectorAll('[data-variant="solid_minimal"]').length : 0
        }),
      )
      .toBeGreaterThanOrEqual(5)
    await sceneThemePicker.selectOption('builtin.bold-streamer')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          return shadow ? shadow.querySelectorAll('[data-variant="bold_streamer"]').length : 0
        }),
      )
      .toBeGreaterThanOrEqual(5)
    await page.getByTestId('overlay-status-bar').getByRole('button', { name: 'Discard' }).click()
    await expect(sceneThemePicker).toHaveValue('')

    // Auto-fits canvas between dock and inspector card
    const surface = page.locator('[data-canvas-surface]')
    const fitBox = (await surface.boundingBox())!
    const dockBox = (await page.getByRole('complementary', { name: 'Layers dock' }).boundingBox())!
    const inspBox = (await page.getByRole('complementary', { name: 'Inspector' }).boundingBox())!
    expect(fitBox.x).toBeGreaterThanOrEqual(dockBox.x + dockBox.width)
    expect(fitBox.x + fitBox.width).toBeLessThanOrEqual(inspBox.x + 2)

    // Zoom menu presets and keyboard shortcuts (Ctrl/Cmd + +/-/0)
    const zoomMenuTrigger = bottomBar.getByRole('button', { name: 'Zoom presets' })
    await zoomMenuTrigger.click()
    const zoomMenu = page.getByRole('menu', { name: 'Zoom presets' })
    await expect(zoomMenu.getByRole('menuitemradio', { name: /^Fit/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await zoomMenu.getByRole('menuitemradio', { name: '100%' }).click()
    await expect(page.getByTestId('stage-zoom-percent')).toHaveText('100%')
    const fullBox = (await surface.boundingBox())!
    expect(Math.round(fullBox.width)).toBe(1920)
    expect(Math.round(fullBox.height)).toBe(1080)

    await page.keyboard.press('ControlOrMeta+0')
    await zoomMenuTrigger.click()
    await expect(
      page.getByRole('menu', { name: 'Zoom presets' }).getByRole('menuitemradio', { name: /^Fit/ }),
    ).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await expect(zoomMenuTrigger).toBeFocused()

    const fitZoomText = (await page.getByTestId('stage-zoom-percent').textContent()) ?? ''
    await page.keyboard.press('ControlOrMeta+=')
    const afterStepIn = (await page.getByTestId('stage-zoom-percent').textContent()) ?? ''
    expect(afterStepIn).not.toBe(fitZoomText)
    expect(Number.parseInt(afterStepIn, 10)).toBeGreaterThan(Number.parseInt(fitZoomText, 10))
    await zoomMenuTrigger.click()
    await expect(
      page.getByRole('menu', { name: 'Zoom presets' }).getByRole('menuitemradio', { name: /^Fit/ }),
    ).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+-')
    const afterStepOut = (await page.getByTestId('stage-zoom-percent').textContent()) ?? ''
    expect(Number.parseInt(afterStepOut, 10)).toBeLessThan(Number.parseInt(afterStepIn, 10))
    await page.keyboard.press('ControlOrMeta+0')

    // Keyboard nudge: 1 px on ArrowRight, 10 px on Shift+ArrowDown
    const layer = surface.getByRole('button', { name: /Goal widget/ }).first()
    // Unselected layers in Preview mode have no dotted border; empty Alerts stays hidden until hovered/selected
    expect(await layer.evaluate((el) => getComputedStyle(el).borderTopStyle !== 'dashed')).toBe(
      true,
    )
    const alertsLayer = surface.getByRole('button', { name: /Alerts widget/ }).first()
    await expect(alertsLayer.locator('[data-alerts-empty-hint]')).toHaveCSS('opacity', '0')
    await alertsLayer.hover()
    await expect(alertsLayer.locator('[data-alerts-empty-hint]')).toHaveCSS('opacity', '1')

    await layer.click()
    // Selected top-edge Goal tag sits outside widget box so it never covers Goal's title
    const goalTag = layer.locator('[data-widget-tag]').first()
    await expect(goalTag).toBeVisible()
    const gBox = (await layer.boundingBox())!
    const tBox = (await goalTag.boundingBox())!
    const overlapsGoalTitle = tBox.y >= gBox.y && tBox.y < gBox.y + gBox.height
    expect(overlapsGoalTitle).toBe(false)
    const beforeLabel = (await layer.getAttribute('aria-label')) ?? ''
    const beforeCoords = beforeLabel.match(/at (\d+), (\d+),/)
    expect(beforeCoords).not.toBeNull()
    const startX = Number(beforeCoords![1])
    const startY = Number(beforeCoords![2])

    await layer.press('ArrowRight')
    await expect(layer).toHaveAttribute('aria-label', new RegExp(`at ${startX + 1}, ${startY},`))
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(layer).toHaveAttribute('aria-label', new RegExp(`at ${startX}, ${startY},`))
    await page.getByRole('button', { name: 'Redo' }).click()
    await expect(layer).toHaveAttribute('aria-label', new RegExp(`at ${startX + 1}, ${startY},`))
    await layer.press('Shift+ArrowDown')
    await expect(layer).toHaveAttribute(
      'aria-label',
      new RegExp(`at ${startX + 1}, ${startY + 10},`),
    )

    // Drag toward canvas center displays alignment snap guides and clears on release
    const layerBox = (await layer.boundingBox())!
    const canvasBox = (await surface.boundingBox())!
    const cxStart = layerBox.x + layerBox.width / 2
    const cyStart = layerBox.y + layerBox.height / 2
    const targetCx = canvasBox.x + canvasBox.width / 2

    await page.mouse.move(cxStart, cyStart)
    await page.mouse.down()
    await page.mouse.move(targetCx, cyStart, { steps: 10 })
    await expect(page.locator('[data-snap-guide="x"]').first()).toBeVisible()
    await page.mouse.up()
    await expect(page.locator('[data-snap-guide]')).toHaveCount(0)

    // Decision 7: Split Test (in-editor shadow DOM) vs Send to stream + Clear queue icon
    await page.getByRole('button', { name: 'Preview on', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Preview off', exact: true })).toBeVisible()
    await bottomBar.getByRole('button', { name: 'Select alert event' }).click()
    await page
      .getByRole('menu', { name: 'Alert event types' })
      .getByRole('menuitemradio', { name: 'Sub', exact: true })
      .click()
    await expect(bottomBar.getByRole('button', { name: 'Select alert event' })).toContainText('Sub')
    await page.getByRole('button', { name: 'Test', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Preview on', exact: true })).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const alertHost = shadow?.querySelector('.fc-alert-host')
          return Boolean(alertHost?.shadowRoot?.querySelector('.al, .fa'))
        }),
      )
      .toBe(true)
    await expect(page.getByText(/sent to stream overlays/)).toHaveCount(0)

    // Toggling Preview off clears the test alert so toggling back on does not replay it
    await page.getByRole('button', { name: 'Preview on', exact: true }).click()
    await page.getByRole('button', { name: 'Preview off', exact: true }).click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          if (!shadow || !shadow.querySelector('.fc-ov')) return false
          return !shadow.querySelector('.fc-alert-host')
        }),
      )
      .toBe(true)

    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect(page.getByText(/Test .* sent to stream overlays/)).toBeVisible()

    await page.getByRole('button', { name: 'Clear queue', exact: true }).click()
    await expect(page.getByText('Waiting alerts cleared.')).toBeVisible()

    // Save failure with inline error + Retry
    await fault(page, {
      path: '/api/v1/overlays/ov-main',
      method: 'PUT',
      status: 500,
      message: 'Save blocked for test',
      times: 1,
    })
    const statusBar = page.getByTestId('overlay-status-bar')
    await statusBar.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(statusBar.getByRole('alert')).toBeVisible()
    await statusBar.getByRole('button', { name: 'Retry' }).click()
    await expect(statusBar).toContainText('Saved')

    // Empty overlay on ov-brb after deleting Alerts -> AddPanel (search + Enter)
    await open(page, 'overlays/ov-brb')
    await layoutSettled(page)
    await page.locator('[data-canvas-surface] [role="button"]').first().click()
    await page.keyboard.press('Delete')
    await expect(page.getByRole('region', { name: 'Empty overlay' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add your first layer' })).toBeVisible()
    await page.getByRole('button', { name: 'Add your first layer' }).click()
    const addDialog = page.getByRole('dialog', { name: 'Add widget' })
    await expect(addDialog).toBeVisible()
    const addSearch = addDialog.getByRole('combobox', { name: 'Search widgets' })
    await expect(addSearch).toBeFocused()
    await addSearch.fill('text')
    await page.keyboard.press('Enter')
    await expect(addDialog).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Empty overlay' })).toHaveCount(0)
    await expect(page.locator('[data-canvas-surface] [role="button"]')).toHaveCount(1)
    await page
      .getByTestId('overlay-status-bar')
      .getByRole('button', { name: 'Discard', exact: true })
      .click()

    // 40-layer limit on a 40-layer overlay warns and blocks inserting a 41st layer
    const fullId = await page.evaluate(async () => {
      const d = window.__ferrocastDemo!
      const widgets = Array.from({ length: 40 }, (_, i) => ({
        id: `l-cap-${i}`,
        kind: 'layer',
        x: 40,
        y: 40,
        w: 160,
        h: 48,
        config: { type: 'text', text: `Layer ${i}`, color: '#ffffff' },
      }))
      const createRes = await d.fetch('/api/v1/overlays', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer demo-session',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Cap Test 40', preset: 'blank' }),
      })
      const created = (await createRes.json()) as { id: string }
      await d.fetch(`/api/v1/overlays/${created.id}`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer demo-session',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Cap Test 40', width: 1920, height: 1080, widgets }),
      })
      window.location.hash = `#/overlays/${created.id}`
      return created.id
    })
    expect(fullId).toBeTruthy()
    await expect(page.getByRole('heading', { name: 'Cap Test 40', level: 1 })).toBeVisible()
    await layoutSettled(page)
    await page.getByRole('button', { name: /^Add layer/ }).click()
    const capDialog = page.getByRole('dialog', { name: 'Add widget' })
    await expect(capDialog).toBeVisible()
    await expect(capDialog.getByText(/40 layers/)).toBeVisible()
    const capTextOpt = capDialog.getByRole('option', { name: /^Text\b/ })
    await expect(capTextOpt).toBeVisible()
    await expect(capTextOpt).toHaveAttribute('aria-disabled', 'true')
    await expect(capTextOpt).toBeDisabled()
    await capTextOpt.click({ force: true })
    await expect(capDialog).toBeVisible()
    await expect(page.locator('[data-canvas-surface] [role="button"]')).toHaveCount(40)

    // Portrait 1080x1920 canvas auto-fits proportionally inside desktop viewport
    const portraitId = await page.evaluate(async () => {
      const d = window.__ferrocastDemo!
      const createRes = await d.fetch('/api/v1/overlays', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer demo-session',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Vertical Reel', preset: 'blank' }),
      })
      const created = (await createRes.json()) as { id: string }
      await d.fetch(`/api/v1/overlays/${created.id}`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer demo-session',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Vertical Reel', width: 1080, height: 1920, widgets: [] }),
      })
      window.location.hash = `#/overlays/${created.id}`
      return created.id
    })
    expect(portraitId).toBeTruthy()
    await expect(page.getByRole('heading', { name: 'Vertical Reel', level: 1 })).toBeVisible()
    await expect(page.getByTestId('stage-size-chip')).toHaveText('1080 × 1920')
    await layoutSettled(page)
    const portraitBox = (await page.locator('[data-canvas-surface]').boundingBox())!
    expect(portraitBox.height).toBeGreaterThan(portraitBox.width)
    expect(portraitBox.width / portraitBox.height).toBeCloseTo(1080 / 1920, 1)

    // Load failure with Retry
    await open(page, 'overlays')
    await layoutSettled(page)
    await fault(page, {
      path: '/api/v1/overlays/ov-main',
      method: 'GET',
      status: 500,
      message: 'Overlay load failed',
      times: 1,
    })
    await page.evaluate(() => {
      window.location.hash = '#/overlays/ov-main'
    })
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('stage-size-chip')).toHaveText('1920 × 1080')
  })

  test('mobile 375x812: 2-row header & bottom bar, overflow menu Stream URL, View sheet, and focus-trapped drawers', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'overlays/ov-main')
    await expect(page.locator('[data-canvas-surface]')).toBeVisible()
    await layoutSettled(page)

    // No desktop sidebars inline, canvas occupies full usable width, no horizontal overflow
    await expect(page.getByRole('complementary', { name: 'Layers dock' })).toHaveCount(0)
    await expect(page.getByRole('complementary', { name: 'Inspector' })).toHaveCount(0)
    await expect(page.getByTestId('stage-size-chip')).toBeHidden()

    const metrics = await page.evaluate(() => {
      const surface = document.querySelector('[data-canvas-surface]')
      const header = document.querySelector('.fc-overlay-workspace header')
      const bar = document.querySelector('[data-testid="stage-bottom-bar"]')
      const title = header?.querySelector('h1')
      const status = header?.querySelector('[data-testid="overlay-status-bar"]')
      const layersBtn = header?.querySelector('button[aria-controls="stage-layers-drawer"]')
      const inspBtn = header?.querySelector('button[aria-controls="stage-inspector-drawer"]')
      const isHeaderElVisible = (el: Element): boolean => {
        let cur: Element | null = el
        while (cur && cur !== header?.parentElement) {
          if (getComputedStyle(cur).display === 'none') return false
          cur = cur.parentElement
        }
        return true
      }
      const headerButtons = [
        ...(header?.querySelectorAll<HTMLElement>('a, button') ?? []),
      ].filter(isHeaderElVisible)
      const barButtons = [
        ...(bar?.querySelectorAll<HTMLElement>('button') ?? []),
      ].filter((el) => {
        let cur: HTMLElement | null = el
        while (cur && cur !== bar?.parentElement) {
          if (getComputedStyle(cur).display === 'none') return false
          cur = cur.parentElement
        }
        return true
      })
      const barRows = new Set(
        barButtons.map((b) => {
          const r = b.getBoundingClientRect()
          return Math.round((r.top + r.bottom) / 2)
        }),
      )
      const titleRect = title?.getBoundingClientRect()
      const statusRect = status?.getBoundingClientRect()
      const overlaps = (a: DOMRect | undefined, b: DOMRect | undefined) =>
        Boolean(
          a &&
          b &&
          a.left < b.right - 0.5 &&
          a.right > b.left + 0.5 &&
          a.top < b.bottom - 0.5 &&
          a.bottom > b.top + 0.5,
        )
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        canvasW: surface ? surface.getBoundingClientRect().width : 0,
        titleW: titleRect ? titleRect.width : 0,
        titleStatusOverlap: overlaps(titleRect, statusRect),
        layersH: layersBtn ? layersBtn.getBoundingClientRect().height : 0,
        inspH: inspBtn ? inspBtn.getBoundingClientRect().height : 0,
        minHeaderTap: Math.min(...headerButtons.map((el) => el.getBoundingClientRect().height)),
        minBarTap: Math.min(...barButtons.map((el) => el.getBoundingClientRect().height)),
        barRowCount: barRows.size,
      }
    })
    expect(metrics.scrollW).toBeLessThanOrEqual(375)
    expect(metrics.canvasW).toBeGreaterThan(280)
    expect(metrics.titleW).toBeGreaterThanOrEqual(45)
    expect(metrics.titleStatusOverlap).toBe(false)
    expect(metrics.layersH).toBeGreaterThanOrEqual(44)
    expect(metrics.inspH).toBeGreaterThanOrEqual(44)
    expect(metrics.minHeaderTap).toBeGreaterThanOrEqual(40)
    expect(metrics.minBarTap).toBeGreaterThanOrEqual(40)
    expect(metrics.barRowCount).toBe(2)

    // Overflow menu shows canvas size, Discard, and Stream URL -> opens URL dialog
    const moreBtn = page.getByRole('button', { name: 'More scene actions' })
    await moreBtn.click()
    const overflowMenu = page.getByRole('menu', { name: 'Scene overflow menu' })
    await expect(overflowMenu).toBeVisible()
    await expect(overflowMenu).toContainText('1920 × 1080')
    await expect(overflowMenu.getByRole('menuitem', { name: 'Discard' })).toBeDisabled()
    await overflowMenu.getByRole('menuitem', { name: 'Stream URL' }).click()
    const urlDialog = page.getByRole('dialog', { name: 'Stream browser source URL' })
    await expect(urlDialog).toBeVisible()
    await expect(urlDialog.getByRole('button', { name: 'Copy URL' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(urlDialog).toHaveCount(0)
    await expect(moreBtn).toBeFocused()

    // View bottom sheet: switches + 4 backdrop swatches, Tab trapped, Escape & Close restore focus
    const viewBtn = page.getByRole('button', { name: 'View', exact: true })
    await viewBtn.click()
    const viewDialog = page.getByRole('dialog', { name: 'View' })
    await expect(viewDialog).toBeVisible()
    await expect(viewDialog.getByRole('switch')).toHaveCount(3)
    await expect(viewDialog.getByRole('radio')).toHaveCount(4)

    const gridSwitch = viewDialog.getByRole('switch', { name: 'Grid' })
    await expect(gridSwitch).toHaveAttribute('aria-checked', 'true')
    await gridSwitch.click()
    await expect(gridSwitch).toHaveAttribute('aria-checked', 'false')

    const darkRadio = viewDialog.getByRole('radio', { name: 'Dark night' })
    const checkerRadio = viewDialog.getByRole('radio', { name: 'Checker' })
    await darkRadio.click()
    await expect(page.locator('[data-canvas-surface]')).toHaveAttribute(
      'data-canvas-backdrop',
      'dark',
    )
    await page.keyboard.press('ArrowRight')
    await expect(checkerRadio).toBeFocused()
    await expect(checkerRadio).toHaveAttribute('aria-checked', 'true')
    await viewDialog.getByRole('radio', { name: 'Mixed arena' }).click()
    await gridSwitch.click()

    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press(tabKey(page))
      const inside = await viewDialog.evaluate((el) => el.contains(document.activeElement))
      expect(inside).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(viewDialog).toHaveCount(0)
    await expect(viewBtn).toBeFocused()

    await viewBtn.click()
    await expect(viewDialog).toBeVisible()
    await viewDialog.getByRole('button', { name: 'Close View sheet' }).click()
    await expect(viewDialog).toHaveCount(0)
    await expect(viewBtn).toBeFocused()

    // Mobile split test button + Send + Clear queue
    const bottomBar = page.getByTestId('stage-bottom-bar')
    await bottomBar.getByRole('button', { name: 'Select alert event' }).click()
    await page
      .getByRole('menu', { name: 'Alert event types' })
      .getByRole('menuitemradio', { name: 'Raid' })
      .click()
    await bottomBar.getByRole('button', { name: 'Test', exact: true }).click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const alertHost = shadow?.querySelector('.fc-alert-host')
          return Boolean(alertHost?.shadowRoot?.querySelector('.al, .fa'))
        }),
      )
      .toBe(true)
    await bottomBar.getByRole('button', { name: 'Send to stream' }).click()
    await expect(page.getByText(/Test .* sent to stream overlays/)).toBeVisible()
    await bottomBar.getByRole('button', { name: 'Clear queue', exact: true }).click()
    await expect(page.getByText('Waiting alerts cleared.')).toBeVisible()

    // Zoom bounds and menu on compact viewport (< 25% Fit disables Zoom out)
    const zoomOutBtn = page.getByRole('button', { name: 'Zoom out' })
    const zoomInBtn = page.getByRole('button', { name: 'Zoom in' })
    await expect(zoomOutBtn).toBeDisabled()
    await zoomInBtn.click()
    await expect(page.getByTestId('stage-zoom-percent')).toHaveText('25%')
    await expect(zoomOutBtn).toBeEnabled()
    await zoomOutBtn.click()
    await bottomBar.getByRole('button', { name: 'Zoom presets' }).click()
    await expect(
      page.getByRole('menu', { name: 'Zoom presets' }).getByRole('menuitemradio', { name: /^Fit/ }),
    ).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')

    // Open Layers drawer -> trap Tab -> inline AddPanel -> Escape -> search+Enter insert
    const layersBtn = page.getByRole('button', { name: 'Layers', exact: true })
    const beforeCount = await page.locator('[data-canvas-surface] [role="button"]').count()
    await layersBtn.click()
    const layersDrawer = page.getByRole('dialog', { name: 'Layers' })
    await expect(layersDrawer).toBeVisible()
    const drawerBox = (await layersDrawer.boundingBox())!
    expect(drawerBox.width).toBeLessThanOrEqual(375)

    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press(tabKey(page))
      const inside = await layersDrawer.evaluate((el) => el.contains(document.activeElement))
      expect(inside).toBe(true)
    }

    const drawerAddBtn = layersDrawer.getByRole('button', { name: /^Add layer/ })
    await drawerAddBtn.click()
    const addDialog = layersDrawer.getByRole('dialog', { name: 'Add widget' })
    await expect(addDialog).toBeVisible()
    const drawerSearch = addDialog.getByRole('combobox', { name: 'Search widgets' })
    await expect(drawerSearch).toBeFocused()
    await page.keyboard.press(tabKey(page))
    expect(await addDialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(addDialog).toHaveCount(0)
    await expect(layersDrawer).toBeVisible()
    await expect(drawerAddBtn).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(layersDrawer).toHaveCount(0)
    await expect(layersBtn).toBeFocused()

    await layersBtn.click()
    await expect(layersDrawer).toBeVisible()
    await drawerAddBtn.click()
    await expect(addDialog).toBeVisible()
    await expect(drawerSearch).toBeFocused()
    await drawerSearch.fill('text')
    await page.keyboard.press('Enter')
    await expect(addDialog).toHaveCount(0)
    await expect(layersDrawer).toHaveCount(0)
    // The new layer takes keyboard focus on the canvas (not the Layers toggle) so it can be nudged at once
    await expect(
      page.locator('[data-canvas-surface] [role="button"][aria-pressed="true"]'),
    ).toBeFocused()
    await expect(page.locator('[data-canvas-surface] [role="button"]')).toHaveCount(beforeCount + 1)

    // Select a layer, open Inspector drawer, remove it -> focus stays inside drawer
    await page.locator('[data-canvas-surface] [role="button"]').first().click()
    const inspBtn = page.getByRole('button', { name: 'Inspector', exact: true })
    await inspBtn.click()
    const inspDrawer = page.getByRole('dialog', { name: 'Inspector' })
    await expect(inspDrawer).toBeVisible()
    await inspDrawer.getByRole('button', { name: /^Remove / }).click()
    await expect(inspDrawer).toBeVisible()
    expect(await inspDrawer.evaluate((el) => el.contains(document.activeElement))).toBe(true)

    await page.keyboard.press('Escape')
    await expect(inspDrawer).toHaveCount(0)
    await expect(inspBtn).toBeFocused()
  })

  test('desktop: clicking the middle of a layer row selects it and never lands on a row action (R4-1)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)

    const dock = page.getByRole('complementary', { name: 'Layers dock' })
    const rows = dock.locator('section[aria-label="Layers"] ul > li')
    await expect(rows.first()).toBeVisible()
    const count = await rows.count()
    expect(count).toBeGreaterThan(1)
    for (let i = 0; i < count; i += 1) {
      const row = rows.nth(i)
      const main = row.locator(':scope > button').first()
      const box = (await main.boundingBox())!
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      // Row actions appear on hover; the pointer must still be over the row's own button.
      const overRowButton = await page.evaluate(
        ({ px, py }) => {
          const el = document.elementFromPoint(px, py)
          const li = el?.closest('li')
          const first = li?.querySelector(':scope > button')
          return !!el && !!first && first.contains(el)
        },
        { px: x, py: y },
      )
      expect(overRowButton, `row ${i}: pointer at the row's middle is over a row action`).toBe(true)
      await page.mouse.click(x, y)
      await expect(main).toHaveAttribute('aria-pressed', 'true')
      await expect(row.getByRole('button', { name: /^(Show|Unlock) / })).toHaveCount(0)
    }
  })

  test('bottom bar keeps every control unclipped with >=4px focus clearance across 1440px (single row), 1024px (single row), 768px (2-row wrap), and 375px (2-row mobile)', async ({
    page,
  }) => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp)
      await open(page, 'overlays/ov-main')
      await layoutSettled(page)
      await expectBottomBarControlsUnclipped(page)

      const bar = page.getByTestId('stage-bottom-bar')
      const rowAudit = await bar.evaluate((el) => {
        const btns = [...el.querySelectorAll<HTMLElement>('button')].filter((b) => {
          let cur: HTMLElement | null = b
          while (cur && cur !== el.parentElement) {
            if (getComputedStyle(cur).display === 'none') return false
            cur = cur.parentElement
          }
          return true
        })
        const rows = new Set(
          btns.map((b) => {
            const r = b.getBoundingClientRect()
            return Math.round((r.top + r.bottom) / 2)
          }),
        )
        return {
          height: el.getBoundingClientRect().height,
          rowCount: rows.size,
        }
      })

      if (vp.width >= 1024) {
        expect(rowAudit.height, `${vp.width}px`).toBeLessThanOrEqual(50)
        expect(rowAudit.rowCount, `${vp.width}px`).toBe(1)
      } else {
        expect(rowAudit.rowCount, `${vp.width}px`).toBe(2)
      }

      if (vp.width >= 640) {
        const shortcutsTip = page.getByRole('button', { name: 'Stage keyboard shortcuts' })
        const broadcastTip = page.getByRole('button', { name: 'About editor vs live broadcast' })
        const alertsGroup = page.getByRole('group', { name: 'Alert preview and stream actions' })
        await expect(
          alertsGroup.getByRole('button', { name: 'About editor vs live broadcast' }),
        ).toBeVisible()
        await expect(
          alertsGroup.getByRole('button', { name: 'Stage keyboard shortcuts' }),
        ).toHaveCount(0)
        expect(await shortcutsTip.innerHTML()).not.toBe(await broadcastTip.innerHTML())
      }
    }
  })
})
