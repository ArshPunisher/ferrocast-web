import { expect, test } from '@playwright/test'
import { layoutSettled, open } from './helpers'

test.describe('Scene widget Code tab and live sandbox preview', () => {
  test('enables custom code, edits CSS and test values with live sandbox update, flags invalid markup with fallback, and works at 375px + remote', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main', 'autoplay=0&latency=0')
    await layoutSettled(page)

    // Select the Goal widget on canvas and open the Code tab
    const canvas = page.locator('[data-canvas-surface]')
    await canvas.getByRole('button', { name: /^Goal widget/ }).click()

    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    const tablist = inspector.getByRole('tablist', { name: 'Widget settings' })
    await expect(tablist.getByRole('tab')).toHaveCount(3)
    const codeTab = tablist.getByRole('tab', { name: 'Code' })
    await codeTab.click()
    await expect(codeTab).toHaveAttribute('aria-selected', 'true')
    await expect(inspector.getByText(/No scripts/)).toBeVisible()

    // Turn on Use custom code -> sandboxed iframe mounts inside preview shadow root
    const codeSwitch = inspector.getByRole('switch', { name: /Use custom code/ })
    await expect(codeSwitch).toHaveAttribute('aria-checked', 'false')
    await codeSwitch.click()
    await expect(codeSwitch).toHaveAttribute('aria-checked', 'true')

    const customFrame = page.locator('[data-overlay-preview] iframe.fc-custom-frame').first()
    await expect(customFrame).toBeVisible()
    expect(await customFrame.getAttribute('sandbox')).toBe('allow-scripts')
    const sandboxDoc = customFrame.contentFrame()
    await expect(sandboxDoc.locator('.fc-widget-card')).toBeVisible()

    // Click variable chip to insert {remaining} into HTML and verify live text updates
    await inspector.getByRole('button', { name: 'Insert {remaining}' }).click()
    await inspector.locator('textarea').fill('<div class="fc-widget-card">Left: {remaining}</div>')

    // Adjust test preview Current slider/number -> sandbox preview reflects new derived values live
    const currentInput = inspector.getByLabel('Current value')
    await currentInput.fill('450')
    const targetInput = inspector.getByLabel('Target value')
    await targetInput.fill('500')
    await expect(sandboxDoc.locator('.fc-widget-card')).toHaveText('Left: 50')

    // Switch to CSS sub-tab and edit CSS -> computed style inside sandbox updates
    await inspector.getByRole('tab', { name: 'CSS' }).click()
    await inspector
      .locator('textarea')
      .fill(
        '.fc-widget-card { background: rgb(30, 41, 59); color: rgb(255, 255, 255); padding: 12px; }',
      )
    await expect(sandboxDoc.locator('.fc-widget-card')).toHaveCSS(
      'background-color',
      'rgb(30, 41, 59)',
    )

    // Invalid HTML displays inline error and safely falls back to the built-in Goal widget
    await inspector.getByRole('tab', { name: 'HTML' }).click()
    await inspector.locator('textarea').fill('<div>{current}<script>alert(1)</script></div>')
    await expect(inspector.getByRole('alert')).toContainText('<script>')
    await expect(page.locator('[data-overlay-preview] iframe.fc-custom-frame')).toHaveCount(0)
    await expect(page.locator('[data-overlay-preview] .fc-w-goal')).toBeVisible()

    // Fix HTML -> sandbox renders again cleanly and Save succeeds
    await inspector
      .locator('textarea')
      .fill('<div class="fc-widget-card">Saved {current}/{target}</div>')
    await expect(inspector.getByRole('alert')).toHaveCount(0)
    await expect(customFrame).toBeVisible()
    await expect(sandboxDoc.locator('.fc-widget-card')).toHaveText('Saved 450/500')

    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Overlay saved/)).toBeVisible()

    // Verify 375px mobile drawer fits Code tab with zero horizontal overflow and >=40px targets
    await page.setViewportSize({ width: 375, height: 812 })
    await layoutSettled(page)
    await page.getByRole('button', { name: 'Inspector', exact: true }).click()
    const drawer = page.getByRole('dialog', { name: 'Inspector' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('tab', { name: 'Code' }).click()
    await expect(drawer.getByRole('switch', { name: /Use custom code/ })).toBeVisible()
    await expect(drawer.getByRole('button', { name: 'Event tokens' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    const mobileAudit = await drawer.evaluate((el) => ({
      docScrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      drawerScrollW: el.scrollWidth,
      drawerClientW: el.clientWidth,
      minTabH: Math.min(
        ...[...el.querySelectorAll<HTMLElement>('[role="tab"]')].map(
          (t) => t.getBoundingClientRect().height,
        ),
      ),
      minChipH: Math.min(
        ...[...el.querySelectorAll<HTMLElement>('[data-variable-chips] button')].map(
          (b) => b.getBoundingClientRect().height,
        ),
      ),
      eventToggleH:
        [...el.querySelectorAll<HTMLElement>('button')]
          .find((b) => b.textContent?.includes('Event tokens'))
          ?.getBoundingClientRect().height ?? 0,
    }))
    expect(mobileAudit.docScrollW).toBeLessThanOrEqual(mobileAudit.innerW)
    expect(mobileAudit.drawerScrollW).toBeLessThanOrEqual(mobileAudit.drawerClientW + 1)
    expect(mobileAudit.minTabH).toBeGreaterThanOrEqual(40)
    expect(mobileAudit.minChipH).toBeGreaterThanOrEqual(40)
    expect(mobileAudit.eventToggleH).toBeGreaterThanOrEqual(40)

    // Verify phone/remote shows Code tab read-only with PC note
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(
      page,
      'overlays/ov-main',
      'autoplay=0&latency=0&remote=owner&pro=active&pro_features=on',
    )
    await layoutSettled(page)
    await page
      .locator('[data-canvas-surface]')
      .getByRole('button', { name: /^Goal widget/ })
      .click()
    const remoteInspector = page.getByRole('complementary', { name: 'Inspector' })
    await remoteInspector.getByRole('tab', { name: 'Code' }).click()
    await expect(remoteInspector.getByText('Edit custom code on your PC')).toBeVisible()
    await expect(remoteInspector.getByRole('switch', { name: /Use custom code/ })).toBeDisabled()

    expect(errors).toEqual([])
  })
})
