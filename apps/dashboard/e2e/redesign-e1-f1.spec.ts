import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { layoutSettled, open } from './helpers'

async function assertNoOverflow(page: Page, width: number) {
  // A window resize or the menu opening eases the page's padding over 300 ms and the top bar
  // lays out again after it: measure once all of that has arrived.
  await layoutSettled(page)
  await expect
    .poll(
      () =>
        page.evaluate((w) => {
          const doc = document.documentElement
          const topbar = document.querySelector('[data-testid="topbar"]')
          const strip = document.querySelector('ul[aria-label="Connections"]')
          const docScrollW = doc.scrollWidth
          const innerW = window.innerWidth
          const topbarScrollW = topbar ? topbar.scrollWidth : 0
          const topbarClientW = topbar ? topbar.clientWidth : 0
          const stripScrollW = strip ? strip.scrollWidth : 0
          const stripClientW = strip ? strip.clientWidth : 0
          return {
            docFitsInner: docScrollW <= innerW,
            docFitsViewport: docScrollW <= w,
            topbarRendered: topbarClientW > 0,
            topbarFits: topbarScrollW <= topbarClientW,
            stripFits: stripClientW <= 0 || stripScrollW <= stripClientW,
            docScrollW,
            innerW,
            topbarScrollW,
            topbarClientW,
            stripScrollW,
            stripClientW,
          }
        }, width),
      `overflow at ${width}px`,
    )
    .toMatchObject({
      docFitsInner: true,
      docFitsViewport: true,
      topbarRendered: true,
      topbarFits: true,
      stripFits: true,
    })

  const panic = page.getByRole('button', { name: /^Panic/ })
  await expect(panic).toBeVisible()
  await expect
    .poll(async () => {
      const panicBox = await panic.boundingBox()
      return Boolean(panicBox && panicBox.x >= 0 && panicBox.x + panicBox.width <= width + 0.5)
    })
    .toBe(true)
}

test.describe('F1 Top Bar responsive degrade and zero horizontal overflow', () => {
  for (const vp of [
    { width: 2560, height: 1080, expectedMode: 'full' },
    { width: 1440, height: 900, expectedMode: 'full' },
    { width: 1280, height: 800, expectedMode: 'full' },
    { width: 1024, height: 768, expectedMode: 'full' },
    { width: 820, height: 800, expectedMode: 'icons' },
    { width: 375, height: 812, expectedMode: 'overflow' },
  ] as const) {
    test(`fits ${vp.width}px cleanly (${vp.expectedMode}) with zero horizontal scroll`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await open(page, 'chat')
      const strip = page.getByRole('list', { name: 'Connections' })
      await expect(strip).toBeVisible()
      await expect(strip).toHaveAttribute('data-strip-mode', vp.expectedMode)
      await assertNoOverflow(page, vp.width)

      if (vp.expectedMode === 'full') {
        await expect(strip.getByRole('link', { name: /^Twitch: Connected/ })).toContainText(
          'Twitch',
        )
        await expect(page.getByTestId('connections-overflow')).toHaveCount(0)
      } else if (vp.expectedMode === 'icons') {
        await expect(strip.getByRole('link')).toHaveCount(4)
        await expect(page.getByTestId('connections-overflow')).toHaveCount(0)
      } else {
        await expect(strip.getByRole('link')).toHaveCount(1)
        await expect(page.getByTestId('connections-overflow')).toHaveText('+3')
      }
    })
  }

  test('overflow +N popover opens cleanly at 375px, supports Escape/focus return, and navigates', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    // Disconnect Kick first so the +3 trigger carries an attention state.
    await open(page, 'settings/accounts')
    const kickRow = page.locator('#settings-accounts').getByRole('listitem').filter({
      hasText: 'Kick',
    })
    await kickRow.getByRole('button', { name: 'Disconnect' }).click()
    await page
      .getByRole('dialog', { name: 'Disconnect Kick?' })
      .getByRole('button', {
        name: 'Disconnect Kick',
      })
      .click()
    await expect(page.getByText('Kick disconnected.')).toBeVisible()

    await page.goto('./?autoplay=0&latency=0#/chat')
    const trigger = page.getByTestId('connections-overflow')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-label', /3 other connections, attention needed/)
    await assertNoOverflow(page, 375)

    await trigger.click()
    const popover = page.getByTestId('connections-overflow-popover')
    await expect(popover).toBeVisible()
    await expect(popover.getByRole('link', { name: /YouTube/ })).toBeVisible()
    await expect(popover.getByRole('link', { name: /Kick/ })).toContainText('Not connected')
    await expect(popover.getByRole('link', { name: /OBS/ })).toContainText('Connected')

    await expect
      .poll(async () => {
        const popBox = await popover.boundingBox()
        return Boolean(popBox && popBox.x >= 0 && popBox.x + popBox.width <= 375)
      })
      .toBe(true)
    await assertNoOverflow(page, 375)

    // Escape closes and returns focus to +3 button.
    await page.keyboard.press('Escape')
    await expect(popover).toBeHidden()
    await expect(trigger).toBeFocused()

    // Reopen and follow a link to Settings -> Accounts.
    await trigger.click()
    await popover.getByRole('link', { name: /YouTube/ }).click()
    await expect(popover).toBeHidden()
    await expect(page).toHaveURL(/#\/settings\/accounts$/)
  })

  test('Panic stays reachable and works at 375px and 1024px with unfolded sidebar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'home')
    const panicMobile = page.getByRole('button', { name: /^Panic/ })
    await expect(panicMobile).toBeVisible()
    await panicMobile.click()
    await expect(panicMobile).toHaveAttribute('aria-pressed', 'true')
    await assertNoOverflow(page, 375)

    await page.setViewportSize({ width: 1024, height: 768 })
    await page.getByRole('button', { name: 'Show the menu' }).click()
    await assertNoOverflow(page, 1024)
  })
})

test.describe('E1 Chat + Events full-height resizable dual-pane', () => {
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
  ] as const) {
    test(`edge-to-edge full-height split and 44px headers at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await open(page, 'chat')
      await assertNoOverflow(page, vp.width)

      const chatHeader = page.getByTestId('chat-pane-header')
      const eventsHeader = page.getByTestId('events-pane-header')
      const chatPane = page.locator('section[aria-labelledby="chat-title"]')
      const eventsPane = page.getByTestId('chat-events-pane')
      const splitter = page.getByTestId('chat-events-splitter')

      await expect(chatHeader).toBeVisible()
      await expect(eventsHeader).toBeVisible()
      await expect(splitter).toBeVisible()

      await expect
        .poll(async () => {
          const chBox = await chatHeader.boundingBox()
          const ehBox = await eventsHeader.boundingBox()
          const cBox = await chatPane.boundingBox()
          const eBox = await eventsPane.boundingBox()
          const vOverflow = await page.evaluate(
            () => document.documentElement.scrollHeight - window.innerHeight,
          )
          if (!chBox || !ehBox || !cBox || !eBox) return { ready: false }
          return {
            ready: true,
            chatHeaderH44: Math.round(chBox.height) === 44,
            eventsHeaderH44: Math.round(ehBox.height) === 44,
            heightsMatch: Math.abs(cBox.height - eBox.height) <= 2,
            eventsFullHeight: eBox.height > vp.height - 140,
            eventsFullRight: eBox.x + eBox.width > vp.width - 30,
            noVOverflow: vOverflow <= 1,
            chH: chBox.height,
            ehH: ehBox.height,
            cH: cBox.height,
            eH: eBox.height,
            eRight: eBox.x + eBox.width,
            vOverflow,
          }
        })
        .toMatchObject({
          ready: true,
          chatHeaderH44: true,
          eventsHeaderH44: true,
          heightsMatch: true,
          eventsFullHeight: true,
          eventsFullRight: true,
          noVOverflow: true,
        })
    })
  }

  test('draggable splitter resizes Chat and Events, supports keyboard, and persists', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'chat')

    const splitter = page.getByTestId('chat-events-splitter')
    const eventsPane = page.getByTestId('chat-events-pane')
    const before = await eventsPane.boundingBox()
    const spBox = await splitter.boundingBox()
    expect(before && spBox).toBeTruthy()

    // Drag splitter 100px left to widen Events.
    const cx = spBox!.x + spBox!.width / 2
    const cy = spBox!.y + spBox!.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - 100, cy, { steps: 6 })
    await page.mouse.up()

    await expect
      .poll(async () => (await eventsPane.boundingBox())?.width ?? 0)
      .toBeGreaterThan(before!.width + 80)

    // Keyboard resize: Shift+ArrowRight narrows by 48px, ArrowLeft widens by 16px.
    await splitter.focus()
    const valBeforeKey = Number(await splitter.getAttribute('aria-valuenow'))
    await splitter.press('Shift+ArrowRight')
    await expect(splitter).toHaveAttribute('aria-valuenow', String(valBeforeKey - 48))
    await splitter.press('ArrowLeft')
    await expect(splitter).toHaveAttribute('aria-valuenow', String(valBeforeKey - 32))

    // Width persists across reload.
    await page.reload()
    await expect(splitter).toHaveAttribute('aria-valuenow', String(valBeforeKey - 32))

    // Double click resets to default width (352px at 1440px).
    await splitter.dblclick()
    await expect(splitter).toHaveAttribute('aria-valuenow', '352')
  })

  test('events filter and queue pause control update the live queue footer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'chat')

    const footer = page.getByTestId('events-queue-footer')
    await expect(footer).toContainText('Alert queue active')
    await expect(footer).toContainText(/\d+ waiting/)

    await page.getByRole('button', { name: 'Pause queue' }).click()
    await expect(footer).toContainText('Alert queue paused')
    await page.getByRole('button', { name: 'Resume queue' }).click()
    await expect(footer).toContainText('Alert queue active')

    const filter = page.getByLabel('Filter events')
    await filter.selectOption('rewards')
    const emptyReset = page.getByRole('button', { name: 'Show all events' })
    if (await emptyReset.isVisible()) {
      await emptyReset.click()
      await expect(filter).toHaveValue('all')
    }
  })

  test('narrow width (375px) switches Events into a tab cleanly with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'chat')
    await expect(page.getByTestId('chat-events-splitter')).toBeHidden()

    const viewTabs = page.getByRole('radiogroup', { name: 'View' })
    await expect(viewTabs).toBeVisible()
    await assertNoOverflow(page, 375)

    await viewTabs.getByText('Events', { exact: true }).click()
    const footer = page.getByTestId('events-queue-footer')
    await expect(footer).toBeVisible()
    await expect(footer).toContainText('Alert queue active')
    await assertNoOverflow(page, 375)
  })

  test('passes axe accessibility in light and dark at 1440px and 375px', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 375, height: 812 },
      ]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
        await page.setViewportSize(vp)
        await open(page, 'chat')
        if (vp.width === 375) {
          await page.getByTestId('connections-overflow').click()
          await expect(page.getByTestId('connections-overflow-popover')).toBeVisible()
        }
        const res = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(
          bad.map(
            (v) =>
              `${v.id} [${scheme}/${vp.width}]: ${v.nodes.map((n) => `${n.html} :: ${n.failureSummary ?? ''}`).join(' | ')}`,
          ),
        ).toEqual([])
      }
    }
  })
})
