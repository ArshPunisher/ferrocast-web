import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { fault, open, settled } from './helpers'

test.describe('Clean up my mic tile (U7)', () => {
  test('renders as one compact bordered tile with button on right at desktop, even Voice segments, and done status in tile', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fc-golive-picture', 'ferrocast')
      localStorage.removeItem('fc-studio-standby-scene')
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10000 })

    await page
      .getByRole('region', { name: /Sources in/ })
      .getByRole('button', { name: 'Mic', exact: true })
      .click()
    await page.getByRole('button', { name: 'Settings of Mic' }).click()
    const drawer = page.getByRole('complementary', { name: 'Mic settings' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('tab', { name: 'Sound' }).click()

    const tile = page.getByTestId('clean-mic-tile')
    await expect(tile).toBeVisible()
    const btn = tile.getByRole('button', { name: /Clean up my mic/ })
    await expect(btn).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const card = document.querySelector(
            '[data-testid="clean-mic-tile"]',
          ) as HTMLElement | null
          if (!card) return { ready: false }
          const button = Array.from(card.querySelectorAll('button')).find((b) =>
            /Clean up my mic/.test(b.textContent ?? ''),
          )
          const hint = card.querySelector('[aria-live="polite"]') as HTMLElement | null
          const voice = card.querySelector('[role="radiogroup"][aria-label="Voice"]')
          const opts = voice ? Array.from(voice.querySelectorAll('label')) : []
          if (!button || !hint || opts.length !== 3) return { ready: false }
          const cs = getComputedStyle(card)
          const cR = card.getBoundingClientRect()
          const bR = button.getBoundingClientRect()
          const hR = hint.getBoundingClientRect()
          const widths = opts.map((o) => o.getBoundingClientRect().width)
          const border = parseFloat(cs.borderTopWidth)
          const radius = parseFloat(cs.borderTopLeftRadius)
          const btnOnRight = bR.left > hR.left + 20 && bR.right >= cR.right - 24
          const sameBand = Math.abs(bR.top - hR.top) < 40
          const segSpread = Math.max(...widths) - Math.min(...widths)
          return {
            ready: true,
            borderOk: border >= 1,
            radiusOk: radius >= 10,
            btnOnRight,
            sameBand,
            segSpreadOk: segSpread <= 2,
            border,
            radius,
            segSpread,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        borderOk: true,
        radiusOk: true,
        btnOnRight: true,
        sameBand: true,
        segSpreadOk: true,
      })

    await btn.click()
    await expect(tile.getByText('Mic cleaned up')).toBeVisible()

    const lightAxe = await new AxeBuilder({ page })
      .include('[data-testid="clean-mic-tile"]')
      .analyze()
    expect(lightAxe.violations).toEqual([])
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'slate'))
    await settled(page)
    const darkAxe = await new AxeBuilder({ page })
      .include('[data-testid="clean-mic-tile"]')
      .analyze()
    expect(darkAxe.violations).toEqual([])
  })

  test('stacks Clean up my mic under text cleanly at 375px with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'home', 'firstrun&autoplay=0&latency=0')
    await page.getByText('Import from OBS Studio', { exact: true }).click()
    await page.getByRole('button', { name: /Import “Main Streaming Setup”/ }).click()
    await page.getByRole('button', { name: 'Continue to camera and mic check' }).click()
    await expect(page.getByRole('heading', { name: 'Camera and mic check' })).toBeVisible()
    const tile = page.getByTestId('clean-mic-tile')
    await expect(tile).toBeVisible()
    const btn = tile.getByRole('button', { name: /Clean up my mic/ })
    await expect(btn).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const card = document.querySelector(
            '[data-testid="clean-mic-tile"]',
          ) as HTMLElement | null
          if (!card) return { ready: false }
          const button = Array.from(card.querySelectorAll('button')).find((b) =>
            /Clean up my mic/.test(b.textContent ?? ''),
          )
          const hint = card.querySelector('[aria-live="polite"]') as HTMLElement | null
          if (!button || !hint) return { ready: false }
          return {
            ready: true,
            btnBelowHint:
              button.getBoundingClientRect().top >= hint.getBoundingClientRect().bottom - 1,
            noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
          }
        }),
      )
      .toMatchObject({ ready: true, btnBelowHint: true, noOverflow: true })
  })

  test('fits Voice segmented control ("Clear podcast") inside 375px SourcePanel without clipping or overflow', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fc-golive-picture', 'ferrocast')
      localStorage.removeItem('fc-studio-standby-scene')
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10000 })

    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Sources', { exact: true })
      .click()
    await page
      .getByRole('region', { name: /Sources in/ })
      .getByRole('button', { name: 'Mic', exact: true })
      .click()
    await page.getByRole('button', { name: 'Settings of Mic' }).click()
    const drawer = page.getByRole('complementary', { name: 'Mic settings' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('tab', { name: 'Sound' }).click()

    const tile = page.getByTestId('clean-mic-tile')
    await expect(tile).toBeVisible()

    const checkVoiceSeg = async (vp: { width: number; height: number }) => {
      await page.setViewportSize(vp)
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const voice = document.querySelector('[role="radiogroup"][aria-label="Voice"]')
              const drawerEl = document.querySelector('[aria-label="Mic settings"]')
              if (!voice || !drawerEl) return { ready: false }
              const gR = voice.getBoundingClientRect()
              const dR = drawerEl.getBoundingClientRect()
              const opts = Array.from(voice.querySelectorAll('label')).map((el) => {
                const r = el.getBoundingClientRect()
                return {
                  text: el.textContent?.trim() ?? '',
                  scrollW: Math.ceil(el.scrollWidth),
                  clientW: Math.floor(el.clientWidth),
                  left: r.left,
                  right: r.right,
                  width: r.width,
                  height: r.height,
                }
              })
              const clippedOpts = opts.filter((o) => o.scrollW > o.clientW + 1).map((o) => o.text)
              const overlappingOpts: string[] = []
              for (let i = 1; i < opts.length; i++) {
                if (opts[i]!.left < opts[i - 1]!.right - 1) overlappingOpts.push(opts[i]!.text)
              }
              const widths = opts.map((o) => o.width)
              const spread = widths.length ? Math.max(...widths) - Math.min(...widths) : 999
              return {
                ready: true,
                pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
                groupInsideDrawer: gR.left >= dR.left - 1 && gR.right <= dR.right + 1,
                groupNoScroll: voice.scrollWidth <= voice.clientWidth + 1,
                optCount: opts.length,
                clippedOpts,
                overlappingOpts,
                equalWidths: spread <= 2,
                spread,
              }
            }),
          `Voice segmented fit at ${vp.width}px`,
        )
        .toMatchObject({
          ready: true,
          pageOverflow: false,
          groupInsideDrawer: true,
          groupNoScroll: true,
          optCount: 3,
          clippedOpts: [],
          overlappingOpts: [],
          equalWidths: true,
        })
    }

    await checkVoiceSeg({ width: 375, height: 812 })
    await checkVoiceSeg({ width: 320, height: 812 })
  })

  test('wraps filter read error message with a compact Try again button that fits 375px and recovers on retry', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fc-golive-picture', 'ferrocast')
      localStorage.removeItem('fc-studio-standby-scene')
    })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10000 })

    await fault(page, {
      method: 'GET',
      path: '/api/v1/studio/engine/sources/Mic/filters',
      status: 500,
      code: 'engine_error',
      message: 'Failed to read filters',
    })

    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Sources', { exact: true })
      .click()
    await page
      .getByRole('region', { name: /Sources in/ })
      .getByRole('button', { name: 'Mic', exact: true })
      .click()
    await page.getByRole('button', { name: 'Settings of Mic' }).click()
    const drawer = page.getByRole('complementary', { name: 'Mic settings' })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('tab', { name: 'Sound' }).click()

    const tile = page.getByTestId('clean-mic-tile')
    await expect(tile).toBeVisible()
    await expect(tile.getByText('Couldn’t read your mic’s filters.')).toBeVisible()
    const retryBtn = tile.getByRole('button', { name: 'Try again', exact: true })
    await expect(retryBtn).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const card = document.querySelector(
            '[data-testid="clean-mic-tile"]',
          ) as HTMLElement | null
          if (!card) return { ready: false }
          const btn = Array.from(card.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Try again',
          )
          if (!btn) return { ready: false }
          const cR = card.getBoundingClientRect()
          const bR = btn.getBoundingClientRect()
          return {
            ready: true,
            pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
            btnFitsTile: bR.left >= cR.left - 1 && bR.right <= cR.right + 1,
            btnNoScroll: btn.scrollWidth <= btn.clientWidth + 1,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        pageOverflow: false,
        btnFitsTile: true,
        btnNoScroll: true,
      })

    await page.evaluate(() => window.__ferrocastDemo?.clearFaults())
    await retryBtn.click()
    await expect(tile.getByRole('button', { name: /Clean up my mic/ })).toBeVisible()
  })
})
