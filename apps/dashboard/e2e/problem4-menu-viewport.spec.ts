import { expect, test } from '@playwright/test'
import { settled } from './helpers'

test.describe('Problem 4: Overlay Editor More-to-add menu stays inside safe viewport', () => {
  for (const vp of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
  ]) {
    test(`More to add menu stays clear of top header, Studio status bar, and mobile bottom nav (${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(vp)
      // Start Studio Engine inside the same SPA session so StudioStatusBar stays active.
      await page.addInitScript(() => {
        localStorage.setItem('fc-golive-picture', 'ferrocast')
      })
      await page.goto('./?autoplay=0&latency=0&studioEngine=1#/studio')
      const startBtn = page.getByRole('button', { name: 'Start the Studio' })
      if (await startBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
        await startBtn.click()
        await expect(page.getByRole('region', { name: 'Scenes' })).toBeVisible({ timeout: 10_000 })
      }
      await page.evaluate(() => {
        window.location.hash = '#/overlays'
      })
      await expect(page.locator('#main')).toBeVisible()

      await page.locator('a[href^="#/overlays/"]').first().click()
      await expect(page.getByTestId('stage-bottom-bar')).toBeVisible({ timeout: 10_000 })
      if (vp.width >= 640) {
        await expect(page.getByTestId('stage-size-chip')).toBeVisible()
      } else {
        await expect(page.getByRole('button', { name: 'More scene actions' })).toBeVisible()
      }

      if (vp.width < 1024) {
        await page.getByRole('button', { name: 'Layers', exact: true }).click()
        await expect(page.getByRole('dialog', { name: 'Layers' })).toBeVisible()
      }

      const addBtn = page.getByRole('button', { name: /^Add layer/ })
      await addBtn.scrollIntoViewIfNeeded()
      const btnBox = await addBtn.boundingBox()
      expect(btnBox).not.toBeNull()
      if (vp.width >= 1024 && btnBox) {
        const targetY = 384
        if (btnBox.y > targetY) {
          await page.evaluate((delta) => window.scrollBy(0, delta), btnBox.y - targetY)
        }
      }

      await addBtn.click()
      const menu = page.getByRole('dialog', { name: 'Add widget' })
      await expect(menu).toBeVisible()
      await settled(page)

      const expectInDrawer = vp.width < 1024
      await expect
        .poll(() =>
          page.evaluate((expectedDrawer) => {
            const ul = document.querySelector('[role="dialog"][aria-label="Add widget"]')
            if (!ul) return { ready: false }
            const r = ul.getBoundingClientRect()
            const layersDrawer = document.querySelector('[role="dialog"][aria-label="Layers"]')
            const inDrawer = Boolean(layersDrawer && layersDrawer.contains(ul))
            const dr = layersDrawer?.getBoundingClientRect() ?? null
            const header = document.querySelector('header')
            const headerRect =
              header && getComputedStyle(header).display !== 'none'
                ? header.getBoundingClientRect()
                : null
            const footer = document.querySelector('footer[aria-label="Studio status"]')
            const footerRect =
              footer && getComputedStyle(footer).display !== 'none'
                ? footer.getBoundingClientRect()
                : null
            const mobileNav = document.querySelector('nav[data-tab-bar]')
            const navRect =
              mobileNav && getComputedStyle(mobileNav).display !== 'none'
                ? mobileNav.getBoundingClientRect()
                : null
            const vw = document.documentElement.clientWidth
            const vh = document.documentElement.clientHeight
            const headerBottom = headerRect ? headerRect.bottom : 0
            const footerTop = footerRect ? footerRect.top : null
            const navTop = navRect ? navRect.top : null
            const drawerOk =
              !inDrawer ||
              (dr !== null &&
                r.left >= dr.left - 1 &&
                r.right <= dr.right + 1 &&
                r.top >= dr.top - 1 &&
                r.bottom <= dr.bottom + 1)
            return {
              ready: true,
              modeOk: inDrawer === expectedDrawer,
              drawerOk,
              leftOk: r.left >= 4,
              rightOk: r.right <= vw - 4,
              topOk: r.top >= headerBottom,
              bottomOk: r.bottom <= vh - 4,
              footerOk: inDrawer || footerTop === null || r.bottom <= footerTop - 4,
              navOk: inDrawer || navTop === null || r.bottom <= navTop - 4,
              rect: {
                top: r.top,
                bottom: r.bottom,
                left: r.left,
                right: r.right,
                height: r.height,
              },
              vw,
              vh,
              headerBottom,
              footerTop,
              navTop,
            }
          }, expectInDrawer),
        )
        .toMatchObject({
          ready: true,
          modeOk: true,
          drawerOk: true,
          leftOk: true,
          rightOk: true,
          topOk: true,
          bottomOk: true,
          footerOk: true,
          navOk: true,
        })
    })
  }
})
