import { expect, type Page, test } from '@playwright/test'
import { fault, frames, layoutSettled, noMotion, open, openSidebar, tabKey } from './helpers'

async function expectBottomBarControlsUnclipped(page: Page): Promise<void> {
  const bottomBar = page.getByTestId('stage-bottom-bar')
  await expect(bottomBar).toBeVisible()

  const barMeta = await bottomBar.evaluate((bar) => {
    const vpW = window.innerWidth
    const density = bar.getAttribute('data-density')
    const barRect = bar.getBoundingClientRect()
    const workspace = bar.closest('.fc-overlay-workspace')
    const workspaceRect = workspace ? workspace.getBoundingClientRect() : barRect
    const header = workspace?.querySelector('header') ?? null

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
        if (el.classList.contains('truncate') && el.children.length === 0) return false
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
        r.left < workspaceRect.left + 3.5 ||
        r.right > workspaceRect.right - 3.5 ||
        r.top < workspaceRect.top + 3.5 ||
        r.bottom > workspaceRect.bottom - 3.5
      ) {
        problems.push(`${name}: <4px clearance inside .fc-overlay-workspace`)
      }
    }
    return {
      vpW,
      density,
      containerWidth: bar.parentElement?.getBoundingClientRect().width ?? barRect.width,
      barHeight: barRect.height,
      docOverflow: document.documentElement.scrollWidth > vpW,
      barOverflow: bar.scrollWidth > bar.clientWidth + 1,
      headerOverflow: header ? header.scrollWidth > header.clientWidth + 1 : false,
      count: controls.length,
      clippingContainers,
      problems,
    }
  })

  expect(barMeta.docOverflow).toBe(false)
  expect(barMeta.barOverflow).toBe(false)
  expect(barMeta.headerOverflow).toBe(false)
  expect(barMeta.clippingContainers).toEqual([])
  expect(barMeta.count).toBeGreaterThanOrEqual(barMeta.density === 'stacked' ? 11 : 15)
  expect(barMeta.problems).toEqual([])
}

async function setupWorstCaseBottomBar(page: Page): Promise<void> {
  const bar = page.getByTestId('stage-bottom-bar')
  await expect(bar).toBeVisible()
  await page.evaluate(async () => {
    const d = window.__ferrocastDemo!
    await d.fetch('/api/v1/queue/pause', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-session' },
    })
  })
  await bar.getByRole('button', { name: /^Select alert event/ }).click()
  await page
    .getByRole('menu', { name: 'Alert event types' })
    .getByRole('menuitemradio', { name: 'Channel points', exact: true })
    .click()
  await bar.getByRole('button', { name: /^Zoom presets/ }).click()
  await page
    .getByRole('menu', { name: 'Zoom presets' })
    .getByRole('menuitemradio', { name: '200%', exact: true })
    .click()
  const sendBtn = bar.getByRole('button', { name: /^Send(?: to stream)?$/ })
  await sendBtn.click()
  await expect(sendBtn).toContainText('1')
  await noMotion(page)
  await frames(page, 2)
}

async function stepAndAuditBottomBar(
  page: Page,
  width: number,
  height: number,
  tag: string,
  expectedDensity?: 'full' | 'compact' | 'stacked',
): Promise<'full' | 'compact' | 'stacked'> {
  await page.setViewportSize({ width, height })
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  // A resize that closes an open menu thaws the bar and re-picks its density over a few React
  // commits (close, thaw, measure). Two frames were not always enough on a loaded CI runner
  // (WebKit, 10 Dec): wait for the density the width calls for, then audit the settled bar.
  if (expectedDensity)
    await expect(page.getByTestId('stage-bottom-bar'), tag).toHaveAttribute(
      'data-density',
      expectedDensity,
    )
  const density = await auditBottomBarAtCurrentWidth(page, tag)
  if (expectedDensity) expect(density, tag).toBe(expectedDensity)
  return density
}

async function assertMeasureMatchesLiveBar(
  page: Page,
  expectedDensity: 'full' | 'compact' | 'stacked',
): Promise<{ fullW: number; compactW: number; containerW: number; vpW: number }> {
  const res = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')
    if (!bar) throw new Error('Missing stage-bottom-bar')
    const density = bar.getAttribute('data-density') as 'full' | 'compact' | 'stacked' | null
    const containerW = bar.parentElement?.getBoundingClientRect().width ?? 0
    const fullEl = document.querySelector<HTMLElement>('[data-measure-density="full"]')
    const compactEl = document.querySelector<HTMLElement>('[data-measure-density="compact"]')
    const fullW = fullEl?.getBoundingClientRect().width ?? 0
    const compactW = compactEl?.getBoundingClientRect().width ?? 0
    const barOverflow = bar.scrollWidth > bar.clientWidth
    let liveIntrinsicScrollW = bar.scrollWidth
    let liveIntrinsicRectW = bar.getBoundingClientRect().width
    let measureScrollW = 0
    let measureRectW = 0
    if (density === 'full' || density === 'compact') {
      const mEl = density === 'full' ? fullEl! : compactEl!
      measureScrollW = mEl.scrollWidth
      measureRectW = mEl.getBoundingClientRect().width
      const prevW = bar.style.width
      bar.style.width = 'max-content'
      liveIntrinsicScrollW = bar.scrollWidth
      liveIntrinsicRectW = bar.getBoundingClientRect().width
      bar.style.width = prevW
    }
    return {
      vpW: window.innerWidth,
      density,
      containerW,
      fullW,
      compactW,
      barOverflow,
      liveIntrinsicScrollW,
      liveIntrinsicRectW,
      measureScrollW,
      measureRectW,
    }
  })
  expect(res.density).toBe(expectedDensity)
  expect(res.barOverflow).toBe(false)
  if (expectedDensity !== 'stacked') {
    expect(Math.abs(res.liveIntrinsicScrollW - res.measureScrollW)).toBeLessThanOrEqual(1)
    expect(Math.abs(res.liveIntrinsicRectW - res.measureRectW)).toBeLessThanOrEqual(1)
  }
  return {
    fullW: res.fullW,
    compactW: res.compactW,
    containerW: res.containerW,
    vpW: res.vpW,
  }
}

async function auditBottomBarAtCurrentWidth(
  page: Page,
  tag: string,
): Promise<'full' | 'compact' | 'stacked'> {
  const audit = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')
    if (!bar) throw new Error('Missing stage-bottom-bar')
    const vpW = window.innerWidth
    const density = bar.getAttribute('data-density') as 'full' | 'compact' | 'stacked' | null
    const barRect = bar.getBoundingClientRect()
    const workspace = bar.closest('.fc-overlay-workspace')
    const workspaceRect = workspace ? workspace.getBoundingClientRect() : barRect
    const header = workspace?.querySelector('header') ?? null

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
        if (el.classList.contains('truncate') && el.children.length === 0) return false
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
        r.left < workspaceRect.left + 3.5 ||
        r.right > workspaceRect.right - 3.5 ||
        r.top < workspaceRect.top + 3.5 ||
        r.bottom > workspaceRect.bottom - 3.5
      ) {
        problems.push(`${name}: <4px clearance inside .fc-overlay-workspace`)
      }
    }

    const btns = [...bar.querySelectorAll<HTMLElement>('button')]
    const rows = new Set(
      btns.map((b) => {
        const r = b.getBoundingClientRect()
        return Math.round((r.top + r.bottom) / 2)
      }),
    )
    const minTap = Math.min(...btns.map((b) => b.getBoundingClientRect().height))
    const previewBtn = bar.querySelector('button[aria-label="Preview"]')
    const backdropBtn = bar.querySelector('button[aria-label^="Backdrop:"]')
    const sendBtn = [...btns].find((b) =>
      /^Send(?: to stream)?\d*$/.test(b.textContent?.trim() ?? ''),
    )
    const sendMainText = sendBtn?.querySelector('span:not(.fc-busy)')?.textContent?.trim() ?? ''
    const alertsGroup = bar.querySelector(
      '[role="group"][aria-label="Alert preview and stream actions"]',
    )
    const shortcutsBtn = bar.querySelector('button[aria-label="Stage keyboard shortcuts"]')
    const broadcastBtn = alertsGroup?.querySelector(
      'button[aria-label="About editor vs live broadcast"]',
    )
    const moreBtn = header?.querySelector('button[aria-label="More scene actions"]')
    return {
      density,
      docOverflow: document.documentElement.scrollWidth > vpW,
      barOverflow: bar.scrollWidth > bar.clientWidth + 1,
      headerOverflow: header ? header.scrollWidth > header.clientWidth + 1 : false,
      controlCount: controls.length,
      clippingContainers,
      problems,
      height: barRect.height,
      rowCount: rows.size,
      minTap,
      previewHasLabel: Boolean(previewBtn?.querySelector('span')?.textContent?.trim()),
      backdropHasLabel: Boolean(
        backdropBtn?.querySelector('span:nth-child(2)')?.textContent?.trim(),
      ),
      sendMainText,
      shortcutsVisible: Boolean(shortcutsBtn && getComputedStyle(shortcutsBtn).display !== 'none'),
      broadcastVisible: Boolean(broadcastBtn && getComputedStyle(broadcastBtn).display !== 'none'),
      shortcutsInAlerts: Boolean(
        alertsGroup?.querySelector('button[aria-label="Stage keyboard shortcuts"]'),
      ),
      moreMenuVisible: Boolean(moreBtn && getComputedStyle(moreBtn).display !== 'none'),
    }
  })

  expect(audit.docOverflow, tag).toBe(false)
  expect(audit.barOverflow, tag).toBe(false)
  expect(audit.headerOverflow, tag).toBe(false)
  expect(audit.clippingContainers, tag).toEqual([])
  expect(audit.problems, tag).toEqual([])
  expect(audit.density, tag).toMatch(/^(full|compact|stacked)$/)
  const density = audit.density!
  expect(audit.controlCount, tag).toBeGreaterThanOrEqual(density === 'stacked' ? 11 : 15)
  expect(audit.shortcutsInAlerts, tag).toBe(false)

  if (density === 'stacked') {
    expect(audit.rowCount, tag).toBe(2)
    expect(audit.minTap, tag).toBeGreaterThanOrEqual(40)
    expect(audit.shortcutsVisible, tag).toBe(false)
    expect(audit.broadcastVisible, tag).toBe(false)
    expect(audit.moreMenuVisible, tag).toBe(true)
    expect(audit.sendMainText, tag).toBe('Send')
  } else {
    expect(audit.height, tag).toBeLessThanOrEqual(50)
    expect(audit.rowCount, tag).toBe(1)
    expect(audit.shortcutsVisible, tag).toBe(true)
    expect(audit.broadcastVisible, tag).toBe(true)
    expect(audit.previewHasLabel, tag).toBe(density === 'full')
    expect(audit.backdropHasLabel, tag).toBe(density === 'full')
    expect(audit.sendMainText, tag).toBe(density === 'full' ? 'Send to stream' : 'Send')
  }
  return density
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
    await expect(
      bottomBar.getByRole('button', { name: /^Select alert event, Follow$/ }),
    ).toBeVisible()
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
    const backdropPicker = bottomBar.getByRole('button', { name: /^Backdrop:/ })
    await expect(backdropPicker).toContainText('Mixed arena')
    await expect(backdropPicker).toHaveAttribute('aria-label', 'Backdrop: Mixed arena')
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
      page.getByTestId('stage-bottom-bar').getByRole('button', { name: /^Backdrop:/ }),
    ).toContainText('Dark night')
    await expect(page.locator('[data-canvas-surface]')).toHaveAttribute(
      'data-canvas-backdrop',
      'dark',
    )
    await page
      .getByTestId('stage-bottom-bar')
      .getByRole('button', { name: /^Backdrop:/ })
      .click()
    await page
      .getByRole('menu', { name: 'Canvas backdrop' })
      .getByRole('menuitemradio', { name: 'Mixed arena' })
      .click()

    // Main scene starts in Clean glass; Scene widget theme picker switches between Clean glass / Solid minimal / Bold streamer / Default across main widgets
    const sceneThemePicker = page.getByLabel('Scene widget theme')
    await expect(sceneThemePicker).toHaveValue('builtin.clean-glass')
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
    await sceneThemePicker.selectOption('')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const shadow = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          return shadow ? shadow.querySelectorAll('[data-variant]').length : -1
        }),
      )
      .toBe(0)
    await page.getByTestId('overlay-status-bar').getByRole('button', { name: 'Discard' }).click()
    await expect(sceneThemePicker).toHaveValue('builtin.clean-glass')

    // Auto-fits canvas between dock and inspector card
    const surface = page.locator('[data-canvas-surface]')
    const fitBox = (await surface.boundingBox())!
    const dockBox = (await page.getByRole('complementary', { name: 'Layers dock' }).boundingBox())!
    const inspBox = (await page.getByRole('complementary', { name: 'Inspector' }).boundingBox())!
    expect(fitBox.x).toBeGreaterThanOrEqual(dockBox.x + dockBox.width)
    expect(fitBox.x + fitBox.width).toBeLessThanOrEqual(inspBox.x + 2)

    // Zoom menu presets, menu keyboard paths, and keyboard shortcuts (Ctrl/Cmd + +/-/0)
    const zoomMenuTrigger = bottomBar.getByRole('button', { name: /^Zoom presets/ })
    await zoomMenuTrigger.click()
    const zoomMenu = page.getByRole('menu', { name: 'Zoom presets' })
    await expect(zoomMenu.getByRole('menuitemradio', { name: /^Fit/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(zoomMenu.getByRole('menuitemradio', { name: /^Fit/ })).toBeFocused()
    await page.keyboard.press('End')
    await expect(zoomMenu.getByRole('menuitemradio', { name: '200%' })).toBeFocused()
    await page.keyboard.press('Home')
    await expect(zoomMenu.getByRole('menuitemradio', { name: /^Fit/ })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(zoomMenu.getByRole('menuitemradio', { name: '50%' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(zoomMenu.getByRole('menuitemradio', { name: /^Fit/ })).toBeFocused()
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
    const previewBtn = bottomBar.getByRole('button', { name: 'Preview', exact: true })
    await expect(previewBtn).toHaveAttribute('aria-pressed', 'true')
    await previewBtn.click()
    await expect(previewBtn).toHaveAttribute('aria-pressed', 'false')
    await bottomBar.getByRole('button', { name: /^Select alert event/ }).click()
    await page
      .getByRole('menu', { name: 'Alert event types' })
      .getByRole('menuitemradio', { name: 'Sub', exact: true })
      .click()
    await expect(bottomBar.getByRole('button', { name: 'Select alert event, Sub' })).toContainText(
      'Sub',
    )
    await page.getByRole('button', { name: 'Test', exact: true }).click()
    await expect(previewBtn).toHaveAttribute('aria-pressed', 'true')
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
    await previewBtn.click()
    await expect(previewBtn).toHaveAttribute('aria-pressed', 'false')
    await previewBtn.click()
    await expect(previewBtn).toHaveAttribute('aria-pressed', 'true')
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
      const headerButtons = [...(header?.querySelectorAll<HTMLElement>('a, button') ?? [])].filter(
        isHeaderElVisible,
      )
      const barButtons = [...(bar?.querySelectorAll<HTMLElement>('button') ?? [])].filter((el) => {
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

    // Overflow menu shows canvas size, Shortcuts & help, Discard, and Stream URL -> opens URL dialog
    const moreBtn = page.getByRole('button', { name: 'More scene actions' })
    await moreBtn.click()
    const overflowMenu = page.getByRole('menu', { name: 'Scene overflow menu' })
    await expect(overflowMenu).toBeVisible()
    await expect(overflowMenu).toContainText('1920 × 1080')
    await expect(overflowMenu.getByRole('menuitem', { name: 'Discard' })).toBeDisabled()
    await page.keyboard.press('ArrowDown')
    await expect(overflowMenu.getByRole('menuitem', { name: 'Shortcuts & help' })).toBeFocused()
    await page.keyboard.press('Enter')
    const helpDialog = page.getByRole('dialog', { name: 'Shortcuts & help' })
    await expect(helpDialog).toBeVisible()
    await expect(helpDialog).toContainText('Stage keyboard shortcuts')
    await expect(helpDialog).toContainText('Editor preview vs live stream')
    await page.keyboard.press('Escape')
    await expect(helpDialog).toHaveCount(0)
    await expect(moreBtn).toBeFocused()

    await moreBtn.click()
    await expect(overflowMenu).toBeVisible()
    await overflowMenu.getByRole('menuitem', { name: 'Stream URL' }).click()
    const urlDialog = page.getByRole('dialog', { name: 'Stream browser source URL' })
    await expect(urlDialog).toBeVisible()
    await expect(urlDialog.getByRole('button', { name: 'Copy URL' })).toBeVisible()
    await page.keyboard.press(tabKey(page))
    await expect(urlDialog.getByRole('button', { name: 'Copy URL' })).toBeFocused()
    await page.keyboard.press(tabKey(page))
    expect(await urlDialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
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

    // Mobile split test button + Send + Clear queue (WCAG 2.5.3 name 'Send' + SR queueCount on Clear queue)
    const bottomBar = page.getByTestId('stage-bottom-bar')
    await bottomBar.getByRole('button', { name: /^Select alert event/ }).click()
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
    const mobileSendBtn = bottomBar.getByRole('button', { name: 'Send', exact: true })
    const mobileSendDescId = await mobileSendBtn.getAttribute('aria-describedby')
    expect(mobileSendDescId).toBeTruthy()
    expect(
      await page.evaluate(
        (id) => document.getElementById(id!)?.textContent ?? '',
        mobileSendDescId,
      ),
    ).toContain('Send alert to stream')
    const clearQueueBtn = bottomBar.getByRole('button', { name: 'Clear queue', exact: true })
    await expect(clearQueueBtn).not.toHaveAttribute('aria-describedby')
    await mobileSendBtn.click()
    await expect(page.getByText(/Test .* sent to stream overlays/)).toBeVisible()
    expect(await clearQueueBtn.getAttribute('title')).toBeNull()
    await expect(clearQueueBtn).toHaveAttribute('aria-describedby', /.+/)
    const clearDescId = await clearQueueBtn.getAttribute('aria-describedby')
    expect(clearDescId).toBeTruthy()
    await expect
      .poll(() =>
        page.evaluate((id) => document.getElementById(id!)?.textContent ?? '', clearDescId),
      )
      .toMatch(/Clear queue \(\d+\)/)
    await clearQueueBtn.click()
    await expect(page.getByText('Waiting alerts cleared.')).toBeVisible()
    await page.evaluate(async () => {
      await window.__ferrocastDemo!.fetch('/api/v1/queue/skip', {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-session' },
      })
    })
    await expect(clearQueueBtn).not.toHaveAttribute('aria-describedby')

    // Zoom bounds and menu on compact viewport (< 25% Fit disables Zoom out)
    const zoomOutBtn = page.getByRole('button', { name: 'Zoom out' })
    const zoomInBtn = page.getByRole('button', { name: 'Zoom in' })
    await expect(zoomOutBtn).toBeDisabled()
    await zoomInBtn.click()
    await expect(page.getByTestId('stage-zoom-percent')).toHaveText('25%')
    await expect(zoomOutBtn).toBeEnabled()
    await zoomOutBtn.click()
    await bottomBar.getByRole('button', { name: /^Zoom presets/ }).click()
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

    // Dirty state at 375x812: title stays >= 45px, Save is one tap, Tab order matches visual rows
    const dirtyCanvasLayer = page.locator('[data-canvas-surface] [role="button"]').first()
    await dirtyCanvasLayer.click()
    await dirtyCanvasLayer.press('ArrowRight')
    const dirtyStatusBar = page.getByTestId('overlay-status-bar')
    await expect(dirtyStatusBar.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    await expect(dirtyStatusBar).toContainText('Unsaved')
    const dirtyMetrics = await page.evaluate(() => {
      const header = document.querySelector('.fc-overlay-workspace header')!
      const title = header.querySelector('h1')!
      const status = header.querySelector('[data-testid="overlay-status-bar"]')!
      const tRect = title.getBoundingClientRect()
      const sRect = status.getBoundingClientRect()
      const overlaps =
        tRect.left < sRect.right - 0.5 &&
        tRect.right > sRect.left + 0.5 &&
        tRect.top < sRect.bottom - 0.5 &&
        tRect.bottom > sRect.top + 0.5
      const focusables = [...header.querySelectorAll<HTMLElement>('a, button')]
      return {
        scrollW: document.documentElement.scrollWidth,
        titleW: tRect.width,
        overlaps,
        minHeaderTap: Math.min(...focusables.map((el) => el.getBoundingClientRect().height)),
        focusRects: focusables.map((el) => {
          const r = el.getBoundingClientRect()
          return {
            label: el.getAttribute('aria-label') || el.textContent?.trim() || '',
            top: Math.round(r.top),
            left: Math.round(r.left),
          }
        }),
      }
    })
    expect(dirtyMetrics.scrollW).toBeLessThanOrEqual(375)
    expect(dirtyMetrics.titleW).toBeGreaterThanOrEqual(45)
    expect(dirtyMetrics.overlaps).toBe(false)
    expect(dirtyMetrics.minHeaderTap).toBeGreaterThanOrEqual(40)
    expect(dirtyMetrics.focusRects.map((f) => f.label)).toEqual([
      'Back to overlays',
      'Save',
      'More scene actions',
      'Add to OBS',
      'Layers',
      'Inspector',
    ])
    for (let i = 1; i < dirtyMetrics.focusRects.length; i += 1) {
      const prev = dirtyMetrics.focusRects[i - 1]!
      const cur = dirtyMetrics.focusRects[i]!
      expect(
        cur.top > prev.top + 8 || (Math.abs(cur.top - prev.top) <= 8 && cur.left >= prev.left),
        `header DOM order matches visual order (${prev.label} -> ${cur.label})`,
      ).toBe(true)
    }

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

    // Unbroken saveError at 375px wraps inside header without horizontal overflow
    await page.locator('[data-canvas-surface] [role="button"]').first().click()
    await page.locator('[data-canvas-surface] [role="button"]').first().press('ArrowRight')
    const unbrokenErr =
      'https://relay.example.invalid/errors/unbroken_save_failure_token_0123456789abcdef0123456789abcdef'
    await fault(page, {
      path: '/api/v1/overlays/ov-main',
      method: 'PUT',
      status: 500,
      message: unbrokenErr,
      times: 1,
    })
    await page.getByTestId('overlay-status-bar').getByRole('button', { name: 'Save' }).click()
    const alertBanner = page.getByTestId('overlay-status-bar').getByRole('alert')
    await expect(alertBanner).toBeVisible()
    await expect(alertBanner).toContainText(unbrokenErr)
    const errMetrics = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="overlay-status-bar"]')!
      const alert = bar.querySelector('[role="alert"]')!
      return {
        scrollW: document.documentElement.scrollWidth,
        barRight: bar.getBoundingClientRect().right,
        alertRight: alert.getBoundingClientRect().right,
        alertHeight: alert.getBoundingClientRect().height,
        alertScrollW: alert.scrollWidth,
        alertClientW: alert.clientWidth,
      }
    })
    expect(errMetrics.scrollW).toBeLessThanOrEqual(375)
    expect(errMetrics.barRight).toBeLessThanOrEqual(375)
    expect(errMetrics.alertRight).toBeLessThanOrEqual(375)
    expect(errMetrics.alertScrollW).toBeLessThanOrEqual(errMetrics.alertClientW)
    expect(errMetrics.alertHeight).toBeGreaterThan(28)
    await expect(
      page.getByTestId('overlay-status-bar').getByRole('button', { name: 'Retry', exact: true }),
    ).toBeVisible()
    await expect(
      page.getByTestId('overlay-status-bar').getByRole('button', { name: 'Discard', exact: true }),
    ).toBeVisible()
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

  test('bottom bar stacked sweep (320..656): 40px taps, zero overflow, and Shortcuts & help at 640px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    // Verify Shortcuts & help dialog opens via top-bar ⋯ menu when vp >= 640 in stacked band
    await expect(page.getByTestId('stage-bottom-bar')).toHaveAttribute('data-density', 'stacked')
    const moreBtn = page.getByRole('button', { name: 'More scene actions' })
    await moreBtn.click()
    const overflowMenu = page.getByRole('menu', { name: 'Scene overflow menu' })
    await overflowMenu.getByRole('menuitem', { name: 'Shortcuts & help' }).click()
    await expect(page.getByRole('dialog', { name: 'Shortcuts & help' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(moreBtn).toBeFocused()

    for (let w = 320; w <= 656; w += 16) {
      const density = await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800`)
      if (w <= 384) expect(density, `vp=${w}`).toBe('stacked')
    }
  })

  test('bottom bar compact sweep (640..960, folded): stacked to compact transition with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    const seen = new Set<'full' | 'compact' | 'stacked'>()
    for (let w = 640; w <= 960; w += 16) {
      seen.add(await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 folded`))
    }
    expect(seen.has('stacked')).toBe(true)
    expect(seen.has('compact')).toBe(true)
  })

  test('bottom bar full transition sweep (912..1168, folded): compact to full, 1024px fit, and focus ring clearance', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)
    expect(await auditBottomBarAtCurrentWidth(page, '1024x800 fresh folded')).toBe('full')

    const seen = new Set<'full' | 'compact' | 'stacked'>()
    for (let w = 912; w <= 1168; w += 16) {
      const density = await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 folded`)
      seen.add(density)
      if (w >= 1040) expect(density, `vp=${w} folded`).toBe('full')
    }
    expect(seen.has('compact')).toBe(true)
    expect(seen.has('full')).toBe(true)

    await stepAndAuditBottomBar(page, 1024, 800, '1024x800 focus', 'full')
    const bar = page.getByTestId('stage-bottom-bar')
    await bar.getByRole('button', { name: 'Preview', exact: true }).focus()
    await expectBottomBarControlsUnclipped(page)
    await bar.getByRole('button', { name: 'About editor vs live broadcast' }).focus()
    await expectBottomBarControlsUnclipped(page)
  })

  test('bottom bar desktop wide sweep (1168..1696, folded): full layout and unclipped focus rings up to 1600+', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    for (let w = 1168; w <= 1696; w += 32) {
      await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 folded`, 'full')
    }

    for (const w of [1280, 1440, 1600]) {
      await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 focus`, 'full')
      const bar = page.getByTestId('stage-bottom-bar')
      await bar.getByRole('button', { name: 'Preview', exact: true }).focus()
      await expectBottomBarControlsUnclipped(page)
      await bar.getByRole('button', { name: 'About editor vs live broadcast' }).focus()
      await expectBottomBarControlsUnclipped(page)
    }
  })

  test('bottom bar unfolded sidebar sweep (1024..1328 & 1024x600): compact to full transition with zero overflow', async ({
    page,
  }) => {
    await openSidebar(page)
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    await stepAndAuditBottomBar(page, 1024, 600, '1024x600 unfolded', 'compact')

    const seen = new Set<'full' | 'compact' | 'stacked'>()
    for (let w = 1024; w <= 1328; w += 16) {
      const density = await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 unfolded`)
      seen.add(density)
      if (w >= 1280) expect(density, `vp=${w} unfolded`).toBe('full')
    }
    expect(seen.has('compact')).toBe(true)
    expect(seen.has('full')).toBe(true)
  })

  test('bottom bar unfolded sidebar wide sweep (1328..1600): full layout with zero overflow', async ({
    page,
  }) => {
    await openSidebar(page)
    await page.setViewportSize({ width: 1328, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    for (let w = 1328; w <= 1600; w += 16) {
      await stepAndAuditBottomBar(page, w, 800, `vp=${w}x800 unfolded`, 'full')
    }
  })

  test('bottom bar measurement width equals live scrollWidth at each density and stays overflow-free across 2px downward steps', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    const fullMeta = await assertMeasureMatchesLiveBar(page, 'full')
    await stepAndAuditBottomBar(page, 800, 800, '800x800 compact', 'compact')
    const compactMeta = await assertMeasureMatchesLiveBar(page, 'compact')
    await stepAndAuditBottomBar(page, 375, 800, '375x800 stacked', 'stacked')
    await assertMeasureMatchesLiveBar(page, 'stacked')

    // Step downward in 2px increments across the compact -> stacked threshold (using <1024px vp-to-container offset)
    const narrowDelta = Math.round(compactMeta.vpW - compactMeta.containerW)
    const compactThresholdVp = Math.ceil(compactMeta.compactW) + 4 + narrowDelta
    await stepAndAuditBottomBar(
      page,
      compactThresholdVp + 12,
      800,
      'compact threshold entry',
      'compact',
    )
    const compactSweepSeen = new Set<'full' | 'compact' | 'stacked'>()
    for (let w = compactThresholdVp + 10; w >= compactThresholdVp - 8; w -= 2) {
      compactSweepSeen.add(
        await stepAndAuditBottomBar(page, w, 800, `2px compact->stacked vp=${w}`),
      )
    }
    expect(compactSweepSeen.has('compact')).toBe(true)
    expect(compactSweepSeen.has('stacked')).toBe(true)

    // Step downward in 2px increments across the full -> compact threshold (<1024px sidebar-less band)
    const fullThresholdVp = Math.ceil(fullMeta.fullW) + 4 + narrowDelta
    await stepAndAuditBottomBar(page, fullThresholdVp + 12, 800, 'full threshold entry', 'full')
    const fullSweepSeen = new Set<'full' | 'compact' | 'stacked'>()
    for (let w = fullThresholdVp + 10; w >= fullThresholdVp - 8; w -= 2) {
      fullSweepSeen.add(await stepAndAuditBottomBar(page, w, 800, `2px full->compact vp=${w}`))
    }
    expect(fullSweepSeen.has('full')).toBe(true)
    expect(fullSweepSeen.has('compact')).toBe(true)
  })

  test('bottom bar & top bar freeze density while overlays are open and preserve focus across density transitions', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 800 })
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await setupWorstCaseBottomBar(page)

    const bar = page.getByTestId('stage-bottom-bar')
    await expect(bar).toHaveAttribute('data-density', 'stacked')

    // 1. Open StageViewSheet in stacked -> resize to compact width -> stays frozen; close -> applies compact & focuses Preview
    const viewBtn = bar.getByRole('button', { name: 'View', exact: true })
    await viewBtn.focus()
    await viewBtn.click()
    const viewDialog = page.getByRole('dialog', { name: 'View' })
    await expect(viewDialog).toBeVisible()
    await page.setViewportSize({ width: 820, height: 800 })
    await frames(page, 2)
    await expect(bar).toHaveAttribute('data-density', 'stacked')
    await viewDialog.getByRole('button', { name: 'Close View sheet' }).click()
    await expect(bar).toHaveAttribute('data-density', 'compact')
    await expect(bar.getByRole('button', { name: 'Preview', exact: true })).toBeFocused()

    // 2. Resize while StageZoomMenu is open restores focus to trigger cleanly (never body)
    const zoomBtn = bar.getByRole('button', { name: /^Zoom presets/ })
    await zoomBtn.click()
    await expect(page.getByRole('menu', { name: 'Zoom presets' })).toBeVisible()
    await stepAndAuditBottomBar(page, 640, 800, 'zoom resize close', 'stacked')
    await expect(bar.getByRole('button', { name: /^Zoom presets/ })).toBeFocused()

    // 3. Open Shortcuts & help in TopBar at 640 (stacked), resize to 820 (compact) -> stays frozen; close -> thaws to compact & focuses Stream URL
    const moreBtn = page.getByRole('button', { name: 'More scene actions' })
    await moreBtn.click()
    await page.getByRole('menuitem', { name: 'Shortcuts & help' }).click()
    const helpDialog = page.getByRole('dialog', { name: 'Shortcuts & help' })
    await expect(helpDialog).toBeVisible()
    await page.setViewportSize({ width: 820, height: 800 })
    await frames(page, 2)
    await expect(bar).toHaveAttribute('data-density', 'stacked')
    await expect(helpDialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(bar).toHaveAttribute('data-density', 'compact')
    await expect(page.getByRole('button', { name: 'Stream URL' })).toBeFocused()

    // 4. Focus inside bottom bar (Zoom in) survives compact -> stacked transition
    const zoomInBtn = bar.getByRole('button', { name: 'Zoom in' })
    await zoomInBtn.focus()
    await expect(zoomInBtn).toBeFocused()
    await stepAndAuditBottomBar(page, 640, 800, 'zoom-in focus preserve', 'stacked')
    await expect(bar.getByRole('button', { name: 'Zoom in' })).toBeFocused()
  })

  test('bottom bar re-measures on label changes and keeps help synced via context', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 688, height: 800 })
    await open(page, 'overlays/ov-main')
    const bar = page.getByTestId('stage-bottom-bar')
    await expect(bar).toBeVisible()
    await layoutSettled(page)

    // Default Follow + fit zoom + 0 queued fits compact; switching to Channel points + queued alert drops to stacked without overflow
    await auditBottomBarAtCurrentWidth(page, '688px default')
    await bar.getByRole('button', { name: /^Select alert event/ }).click()
    await page
      .getByRole('menu', { name: 'Alert event types' })
      .getByRole('menuitemradio', { name: 'Channel points', exact: true })
      .click()
    const afterClickSend = bar.getByRole('button', { name: /^Send(?: to stream)?$/ })
    await afterClickSend.click()
    await expect(page.getByText(/Test .* sent to stream overlays/)).toBeVisible()
    await layoutSettled(page)
    const afterDensity = await auditBottomBarAtCurrentWidth(page, '688px Channel points + queued')
    expect(afterDensity).toBe('stacked')
    await expect(page.getByRole('button', { name: 'More scene actions' })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Stage keyboard shortcuts' })).toHaveCount(0)
  })

  test('widget Inspector Layout | Style tabs update canvas live across every section, resize via mouse + keyboard, and fit without overflow at 375px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1500, height: 800 })
    await openSidebar(page)
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)

    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    const resizer = inspector.getByRole('separator', { name: 'Resize inspector' })
    await expect(resizer).toBeVisible()
    await expect(resizer).toHaveAttribute('aria-valuemin', '280')
    await expect(resizer).toHaveAttribute('aria-valuemax', '560')

    // Keyboard resize: Home clamps to 280px, ArrowLeft widens by 16px
    await resizer.focus()
    await page.keyboard.press('Home')
    await expect(resizer).toHaveAttribute('aria-valuenow', '280')
    expect((await inspector.boundingBox())!.width).toBeCloseTo(280, 0)

    const canvas = page.locator('[data-canvas-surface]')
    await canvas.getByRole('button', { name: /^Goal widget/ }).click()

    const tablist = inspector.getByRole('tablist', { name: 'Widget settings' })
    await expect(tablist).toBeVisible()
    const tabs = tablist.getByRole('tab')
    await expect(tabs).toHaveCount(3)
    await expect(tabs.nth(0)).toHaveText('Layout')
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.nth(1)).toHaveText('Style')
    await expect(tabs.nth(2)).toHaveText('Code')
    await expect(inspector.getByText('Position & size')).toBeVisible()

    // Switch to Style tab and check sticky footer buttons align on same height with no wrapping at 280px
    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(inspector.getByText('Position & size')).toHaveCount(0)
    await expect(inspector.getByLabel('Theme style')).toBeVisible()

    const resetBtn = inspector.getByRole('button', { name: 'Reset', exact: true })
    const applyAllBtn = inspector.getByRole('button', { name: 'Apply to all', exact: true })
    await expect(resetBtn).toBeDisabled()
    await expect(applyAllBtn).toBeVisible()

    const footerMetrics = await inspector.evaluate((el) => {
      const reset = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Reset',
      )!
      const apply = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Apply to all',
      )!
      const save = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Save as my theme',
      )
      const rBox = reset.getBoundingClientRect()
      const aBox = apply.getBoundingClientRect()
      return {
        resetH: Math.round(rBox.height),
        applyH: Math.round(aBox.height),
        saveH: save ? Math.round(save.getBoundingClientRect().height) : Math.round(rBox.height),
        sameRow: Math.abs(rBox.top - aBox.top) <= 2,
        noOverflow: el.scrollWidth <= el.clientWidth + 1,
      }
    })
    expect(footerMetrics.sameRow).toBe(true)
    expect(footerMetrics.resetH).toBe(footerMetrics.applyH)
    expect(footerMetrics.resetH).toBe(footerMetrics.saveH)
    expect(footerMetrics.noOverflow).toBe(true)

    // Mouse drag resize handle 100px left (widens to ~380px) + ArrowRight narrows by 16px -> 364px
    const handleBox = (await resizer.boundingBox())!
    const hx = handleBox.x + handleBox.width / 2
    const hy = handleBox.y + handleBox.height / 2
    await page.mouse.move(hx, hy)
    await page.mouse.down()
    await page.mouse.move(hx - 100, hy, { steps: 5 })
    await page.mouse.up()
    await expect(resizer).toHaveAttribute('aria-valuenow', '380')
    await resizer.focus()
    await page.keyboard.press('ArrowRight')
    await expect(resizer).toHaveAttribute('aria-valuenow', '364')

    // 1. Text section: pick Space Grotesk font -> canvas updates --t-display
    await inspector.getByRole('button', { name: 'Space Grotesk' }).click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const goalEl = sr?.querySelector<HTMLElement>('.fc-w-goal')
          return goalEl?.style.getPropertyValue('--t-display') ?? ''
        }),
      )
      .toContain('Space Grotesk')

    // 2. Colours section: change Accent (bar) -> canvas updates --t-accent
    await inspector.getByRole('button', { name: /Accent \(bar\)/ }).click()
    const popover = page.getByRole('dialog', { name: 'Accent (bar) colour' })
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: 'Select colour #10b981' }).click()
    await popover.getByRole('button', { name: 'Close colour picker' }).click()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const goalEl = sr?.querySelector<HTMLElement>('.fc-w-goal')
          return goalEl?.style.getPropertyValue('--t-accent') ?? ''
        }),
      )
      .toBe('#10b981')

    // 3. Box section: expand and set Corner roundness to 24px -> canvas updates --w-radius
    await inspector.getByRole('button', { name: 'Box', exact: true }).click()
    const radiusNum = inspector.getByRole('spinbutton', { name: 'Corner roundness value' })
    await radiusNum.fill('24')
    await radiusNum.press('Enter')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const goalEl = sr?.querySelector<HTMLElement>('.fc-w-goal')
          return goalEl?.style.getPropertyValue('--w-radius') ?? ''
        }),
      )
      .toBe('24px')

    // 4. Bar section (Goal only): expand and set Bar height to 24px -> canvas updates .fc-goal-bar height
    await inspector.getByRole('button', { name: 'Bar', exact: true }).click()
    const barHeightNum = inspector.getByRole('spinbutton', { name: 'Bar height value' })
    await barHeightNum.fill('24')
    await barHeightNum.press('Enter')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const goalEl = sr?.querySelector<HTMLElement>('.fc-w-goal')
          return goalEl?.style.getPropertyValue('--w-bar-h') ?? ''
        }),
      )
      .toBe('24px')

    // 5. Motion section: set Enter to slide_up and click Preview motion -> canvas sets data-enter
    await inspector.getByRole('button', { name: 'Motion', exact: true }).click()
    await inspector.getByLabel('Enter').selectOption('slide_up')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const goalEl = sr?.querySelector<HTMLElement>('.fc-w-goal')
          return goalEl?.dataset.enter ?? ''
        }),
      )
      .toBe('slide_up')
    await inspector.getByRole('button', { name: 'Preview motion' }).click()

    // Mobile 375px bottom-sheet Inspector: Layout | Style tabs fit with zero overflow, >=40px targets, no separator handle
    await page.setViewportSize({ width: 375, height: 812 })
    await layoutSettled(page)

    const inspBtn = page.getByRole('button', { name: 'Inspector', exact: true })
    await inspBtn.click()
    const drawer = page.getByRole('dialog', { name: 'Inspector' })
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('separator', { name: 'Resize inspector' })).toHaveCount(0)
    const drawerTabs = drawer.getByRole('tablist', { name: 'Widget settings' })
    await drawerTabs.getByRole('tab', { name: 'Style' }).click()
    await expect(drawer.getByLabel('Theme style')).toBeVisible()

    const mobileAudit = await drawer.evaluate((el) => {
      const tabEls = [...el.querySelectorAll<HTMLElement>('[role="tab"]')]
      const minTabH = Math.min(...tabEls.map((t) => t.getBoundingClientRect().height))
      const swatches = [...el.querySelectorAll<HTMLElement>('button[aria-haspopup="dialog"]')]
      const minSwatchH = Math.min(...swatches.map((s) => s.getBoundingClientRect().height))
      return {
        docScrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        drawerScrollW: el.scrollWidth,
        drawerClientW: el.clientWidth,
        minTabH,
        minSwatchH,
      }
    })
    expect(mobileAudit.docScrollW).toBeLessThanOrEqual(mobileAudit.innerW)
    expect(mobileAudit.drawerScrollW).toBeLessThanOrEqual(mobileAudit.drawerClientW + 1)
    expect(mobileAudit.minTabH).toBeGreaterThanOrEqual(40)
    expect(mobileAudit.minSwatchH).toBeGreaterThanOrEqual(40)
  })

  test('clamps stored and resized Inspector width at 1024px without horizontal overflow, and keeps Chat outline unclipped inside box', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('ferrocast.stage.inspectorWidth', '560')
    })
    await page.setViewportSize({ width: 1024, height: 800 })
    await openSidebar(page)
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)

    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    const resizer = inspector.getByRole('separator', { name: 'Resize inspector' })
    await expect(resizer).toHaveAttribute('aria-valuemax', '280')
    await expect(resizer).toHaveAttribute('aria-valuenow', '280')
    expect((await inspector.boundingBox())!.width).toBeCloseTo(280, 0)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    // Widening to 1500px allows 560px; shrinking back to 1024px re-clamps to 280px with zero overflow
    await page.setViewportSize({ width: 1500, height: 800 })
    await layoutSettled(page)
    await expect(resizer).toHaveAttribute('aria-valuemax', '560')
    await resizer.focus()
    await page.keyboard.press('End')
    await expect(resizer).toHaveAttribute('aria-valuenow', '560')

    await page.setViewportSize({ width: 1024, height: 800 })
    await layoutSettled(page)
    await expect(resizer).toHaveAttribute('aria-valuemax', '280')
    await expect(resizer).toHaveAttribute('aria-valuenow', '280')
    expect((await inspector.boundingBox())!.width).toBeCloseTo(280, 0)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    // Verify Chat outline draws inside .fc-msg box (negative outlineOffset) in real Chromium
    const canvas = page.locator('[data-canvas-surface]')
    await canvas.getByRole('button', { name: /^Chat widget/ }).click()
    await inspector.getByRole('tab', { name: 'Style' }).click()
    await inspector.getByRole('button', { name: 'Box', exact: true }).click()
    const outlineWidthNum = inspector.getByRole('spinbutton', { name: 'Outline width value' })
    await outlineWidthNum.fill('4')
    await outlineWidthNum.press('Enter')

    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector('[data-overlay-preview] > div')?.shadowRoot
          const msg = sr?.querySelector<HTMLElement>('.fc-w-chat .fc-msg')
          if (!msg) return ''
          const cs = getComputedStyle(msg)
          return `${cs.outlineWidth}|${cs.outlineOffset}`
        }),
      )
      .toBe('4px|-4px')
  })
})
