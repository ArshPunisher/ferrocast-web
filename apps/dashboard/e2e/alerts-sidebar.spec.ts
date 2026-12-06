// The Alerts editor sits beside the sidebar (folding it to the icon rail for room). Ported from
// alerts-editor-2 (the sidebar tests) to the A2 editor.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const navW = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue('--fc-nav-w'))
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('fc-nav-folded'))
/** `fc-nav-folded`: '1' folded, '0' open (the app's own key). */
const withNav = (page: Page, v: '0' | '1') =>
  page.addInitScript((val) => localStorage.setItem('fc-nav-folded', val), v)
const go = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash)
const toggle = (page: Page) => page.getByRole('button', { name: /^(Show|Hide) the menu$/ }).click()

test.describe('the sidebar and the Alerts editor', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('an open sidebar folds on Alerts and comes back on any other page', async ({ page }) => {
    await withNav(page, '0')
    await open(page, 'home')
    await expect.poll(() => navW(page)).toBe('15rem')
    await go(page, '#/alerts')
    await expect(page.getByTestId('alerts-editor')).toBeVisible()
    await expect.poll(() => navW(page)).toBe('60px')
    // The sidebar is still there, beside the stage, not under it.
    await expect
      .poll(async () => {
        const side = await page.locator('aside').first().boundingBox()
        const ed = await page.getByTestId('alerts-editor').boundingBox()
        return Boolean(side && ed && ed.x >= side.x + side.width - 1)
      })
      .toBe(true)
    await go(page, '#/chat')
    await expect.poll(() => navW(page)).toBe('15rem')
    // The person's choice was never changed.
    expect(await stored(page)).toBe('0')
  })

  test('the person can open it on Alerts and it stays open until they leave', async ({ page }) => {
    await withNav(page, '0')
    await open(page, 'alerts')
    await expect.poll(() => navW(page)).toBe('60px')
    await toggle(page)
    await expect.poll(() => navW(page)).toBe('15rem')
    // Switching to another rule (still Alerts) does not fold it again.
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    await expect(page.getByRole('figure', { name: 'Tip alert preview' })).toBeVisible()
    await expect.poll(() => navW(page)).toBe('15rem')
    expect(await stored(page)).toBe('0')
    await go(page, '#/home')
    await expect.poll(() => navW(page)).toBe('15rem')
  })

  test('a sidebar the person keeps folded is never touched', async ({ page }) => {
    await withNav(page, '1')
    await open(page, 'home')
    await expect.poll(() => navW(page)).toBe('60px')
    await go(page, '#/alerts')
    await expect.poll(() => navW(page)).toBe('60px')
    // Opened by hand on Alerts, it folds back on leaving (that is what they had).
    await toggle(page)
    await expect.poll(() => navW(page)).toBe('15rem')
    await go(page, '#/home')
    await expect.poll(() => navW(page)).toBe('60px')
    expect(await stored(page)).toBe('1')
  })

  test('on another page the toggle is the choice, and it is remembered', async ({ page }) => {
    await withNav(page, '0')
    await open(page, 'home')
    await toggle(page)
    await expect.poll(() => navW(page)).toBe('60px')
    expect(await stored(page)).toBe('1')
    await go(page, '#/alerts')
    await go(page, '#/home')
    await expect.poll(() => navW(page)).toBe('60px')
  })
})
