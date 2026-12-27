import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { layoutSettled, noMotion, open } from './helpers'

const PRO_QUERY = 'autoplay=0&latency=0&pro=active&pro_features=on'

test.describe('Home narrow redesign', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`renders tidy actions, neutral Pro setup card, compact queue, and neutral 2-col stats at 375px (${theme})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.addInitScript(
        (t) => localStorage.setItem('fc-theme', t === 'dark' ? 'slate' : 'daylight'),
        theme,
      )
      await open(page, 'home', PRO_QUERY)
      await layoutSettled(page)

      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(0)

      // 1) Action buttons: Start show is full-width primary (white text on orange),
      //    row 2 has equal-width Test alert & Pause alerts plus 44px icon actions.
      const startBtn = page.getByRole('button', { name: 'Start show' })
      const testBtn = page.getByRole('button', { name: 'Test alert' })
      const pauseBtn = page.getByRole('button', { name: 'Pause alerts' })
      const copyBtn = page.getByRole('button', { name: 'Copy overlay URL' })
      const recapLink = page.getByRole('link', { name: 'Stream recap' })

      const [startBox, testBox, pauseBox, copyBox, recapBox] = await Promise.all([
        startBtn.boundingBox(),
        testBtn.boundingBox(),
        pauseBtn.boundingBox(),
        copyBtn.boundingBox(),
        recapLink.boundingBox(),
      ])
      expect(startBox!.width).toBeGreaterThanOrEqual(335)
      expect(Math.round(startBox!.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(testBox!.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(pauseBox!.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(copyBox!.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(recapBox!.height)).toBeGreaterThanOrEqual(44)
      expect(Math.abs(testBox!.width - pauseBox!.width)).toBeLessThanOrEqual(2)
      expect(Math.abs(testBox!.y - pauseBox!.y)).toBeLessThanOrEqual(2)
      expect(Math.abs(testBox!.y - copyBox!.y)).toBeLessThanOrEqual(2)
      expect(Math.abs(testBox!.y - recapBox!.y)).toBeLessThanOrEqual(2)

      const startStyle = await startBtn.evaluate((el) => {
        const cs = getComputedStyle(el)
        return { color: cs.color, bg: cs.backgroundColor }
      })
      expect(startStyle.color).toBe('rgb(255, 255, 255)')

      // Pause/Resume keeps equal row geometry without horizontal overflow.
      await pauseBtn.click()
      const resumeBtn = page.getByRole('button', { name: 'Resume alerts' })
      await expect(resumeBtn).toBeVisible()
      const resumeBox = (await resumeBtn.boundingBox())!
      expect(Math.abs(resumeBox.width - testBox!.width)).toBeLessThanOrEqual(2)
      expect(Math.abs(resumeBox.y - testBox!.y)).toBeLessThanOrEqual(2)
      await resumeBtn.click()
      await expect(pauseBtn).toBeVisible()

      // 2) Pro setup card: plain neutral background, 44px dismiss X, 3 full-width clickable rows.
      const welcome = page.getByTestId('pro-welcome')
      await expect(welcome).toBeVisible()
      const welcomeBg = await welcome.evaluate((el) => getComputedStyle(el).backgroundImage)
      expect(welcomeBg).toBe('none')
      const dismissBox = (await welcome.getByRole('button', { name: 'Hide this' }).boundingBox())!
      expect(Math.round(dismissBox.width)).toBeGreaterThanOrEqual(44)
      expect(Math.round(dismissBox.height)).toBeGreaterThanOrEqual(44)
      for (const label of ['Cloud bot', 'Discord roles', 'Backups']) {
        const rowBox = (await welcome.getByRole('link', { name: label }).boundingBox())!
        expect(rowBox.width).toBeGreaterThanOrEqual(320)
        expect(Math.round(rowBox.height)).toBeGreaterThanOrEqual(44)
      }

      // 3) Alert queue: compact single-row header, compact empty state, no layout jump on alert.
      const queue = page.locator('section[aria-labelledby="queue-title"]')
      const qPause = (await queue.getByRole('button', { name: 'Pause' }).boundingBox())!
      const qSkip = (await queue.getByRole('button', { name: 'Skip' }).boundingBox())!
      const qClear = (await queue
        .getByRole('button', { name: 'Clear waiting alerts' })
        .boundingBox())!
      expect(Math.round(qPause.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(qSkip.height)).toBeGreaterThanOrEqual(44)
      expect(Math.round(qClear.height)).toBeGreaterThanOrEqual(44)
      expect(Math.abs(qPause.y - qSkip.y)).toBeLessThanOrEqual(2)
      expect(Math.abs(qPause.y - qClear.y)).toBeLessThanOrEqual(2)

      await expect(queue.getByText('Nothing playing')).toBeVisible()
      await expect(
        queue.getByText('Alerts show up here while they play on your overlays.'),
      ).toBeHidden()
      const queueIdleBox = (await queue.boundingBox())!

      await testBtn.click()
      await page.getByRole('menuitem', { name: /Super Chat/ }).click()
      await expect(queue.getByText('Playing now')).toBeVisible()
      await layoutSettled(page)
      const queuePlayBox = (await queue.boundingBox())!
      expect(Math.abs(queuePlayBox.height - queueIdleBox.height)).toBeLessThanOrEqual(1)

      // 4) This stream: 2 columns, uniform neutral background across all 6 tiles.
      const streamTiles = page
        .locator('section', { has: page.getByRole('heading', { name: 'This stream' }) })
        .locator('dl > div')
      await expect(streamTiles).toHaveCount(6)
      const tileMetrics = await streamTiles.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          const bg = getComputedStyle(el).backgroundColor
          const iconColor = getComputedStyle(el.querySelector('dt svg')!).color
          return { x: Math.round(r.x), y: Math.round(r.y), bg, iconColor }
        }),
      )
      expect(tileMetrics[0]!.y).toBe(tileMetrics[1]!.y)
      expect(tileMetrics[1]!.x).toBeGreaterThan(tileMetrics[0]!.x)
      const uniqueBgs = new Set(tileMetrics.map((t) => t.bg))
      expect(uniqueBgs.size).toBe(1)
      const nonLiveIconColors = new Set(tileMetrics.slice(1).map((t) => t.iconColor))
      expect(nonLiveIconColors.size).toBe(1)

      // 5) Accessibility check in current theme at 375px.
      await noMotion(page)
      await layoutSettled(page)
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
      expect(
        axe.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`),
      ).toEqual([])
    })
  }

  test('respects prefers-reduced-motion and renders cleanly at 760px', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 760, height: 800 })
    await open(page, 'home', PRO_QUERY)
    await layoutSettled(page)

    const startBox = (await page.getByRole('button', { name: 'Start show' }).boundingBox())!
    expect(startBox.width).toBeGreaterThanOrEqual(700)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(0)
  })
})
