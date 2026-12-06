// Settings redesign (owner's pick A, 6 Dec): menu on the left, one page on the right.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { noMotion, open, settled } from './helpers'

const SHOTS = join(homedir(), 'Documents/Projects/ferrocast/design/owner-fix-1206')
const PRO = 'autoplay=0&latency=0&account=signed_in&pro=active'

test.describe('Settings, two panes (1440x900)', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop layout')

  test('matches the mock: sizes of the menu, the page and the cards', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await noMotion(page)
    await open(page, 'settings', PRO)
    const nav = page.getByRole('navigation', { name: 'Settings sections' })
    await expect(nav.getByRole('link', { name: /Account and Pro/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(page.getByTestId('plan-card')).toBeVisible()
    await settled(page)
    const m = await page.evaluate(() => {
      const box = (el: Element | null) => {
        const r = el?.getBoundingClientRect()
        return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
      }
      const menu = document.querySelector('[data-settings-menu]')!
      const col = menu.parentElement!
      const h1 = menu.querySelector('h1')!
      const search = menu.querySelector('[role="search"] input')!
      const link = menu.querySelector('nav a')!
      const page = document.querySelector('[data-settings-page]')!
      const title = page.querySelector('h2')!
      const card = page.querySelector('ul')!
      const row = card.querySelector('li')!
      const cs = (el: Element) => getComputedStyle(el)
      return {
        col: box(col),
        menu: box(menu),
        searchH: box(search)?.h,
        linkH: box(link)?.h,
        pageLeftPad: parseFloat(cs(col.nextElementSibling!).paddingLeft),
        pageTopPad: parseFloat(cs(col.nextElementSibling!).paddingTop),
        pageMax: box(page)?.w,
        h1Size: parseFloat(cs(h1).fontSize),
        titleSize: parseFloat(cs(title).fontSize),
        cardRadius: parseFloat(cs(card).borderTopLeftRadius),
        rowMinH: box(row)?.h,
        navBg: cs(col).backgroundColor,
      }
    })
    expect(m.col?.w).toBe(280)
    expect(m.searchH).toBe(46)
    expect(m.linkH).toBe(42)
    expect(m.pageLeftPad).toBe(48)
    expect(m.pageTopPad).toBe(32)
    expect(m.pageMax).toBeLessThanOrEqual(920)
    expect(m.h1Size).toBe(30)
    expect(m.titleSize).toBe(30)
    expect(m.cardRadius).toBe(16)
    expect(m.rowMinH).toBeGreaterThanOrEqual(68)
  })

  test('platform tiles are filled brand squares with a white mark, 3:1 or better', async ({
    page,
  }) => {
    await open(page, 'settings/platforms', PRO)
    const fills = { twitch: '#9146ff', youtube: '#ff0000', kick: '#23a100', facebook: '#1877f2' }
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    for (const [p, hex] of Object.entries(fills)) {
      const tile = page.getByTestId(`tile-${p}`)
      await expect(tile).toBeVisible()
      const m = await tile.evaluate((el) => {
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return {
          w: r.width,
          h: r.height,
          radius: cs.borderTopLeftRadius,
          bg: cs.backgroundColor,
          fg: cs.color,
        }
      })
      expect([m.w, m.h, m.radius]).toEqual([28, 28, '8px'])
      const rgb = (hex2: string) =>
        `rgb(${[1, 3, 5].map((i) => parseInt(hex2.slice(i, i + 2), 16)).join(', ')})`
      expect(m.bg).toBe(rgb(hex))
      expect(m.fg).toBe('rgb(255, 255, 255)')
      expect(1.05 / (lum(hex) + 0.05)).toBeGreaterThanOrEqual(3)
    }
  })

  test('shows the Pro card for Pro and an Upgrade card for free, never both', async ({ page }) => {
    await open(page, 'settings', PRO)
    await expect(page.getByTestId('plan-card')).toContainText('Ferrocast Pro')
    await expect(page.getByTestId('upgrade-card')).toHaveCount(0)
    await expect(
      page.getByRole('navigation', { name: 'Settings sections' }).getByText('Pro', { exact: true }),
    ).toBeVisible()
    await open(page, 'settings', 'autoplay=0&latency=0&pro=open')
    await expect(page.getByTestId('upgrade-card')).toBeVisible()
    await expect(page.getByTestId('plan-card')).toHaveCount(0)
    await expect(
      page.getByTestId('upgrade-card').getByRole('button', { name: 'Upgrade' }),
    ).toBeVisible()
  })

  test('search filters the settings, Esc clears it, Ctrl+K and Cmd+K focus it', async ({
    page,
  }) => {
    await open(page, 'settings', PRO)
    const box = page.getByRole('searchbox', { name: 'Search settings' })
    await expect(box).toBeVisible()
    await page.locator('body').click({ position: { x: 700, y: 700 } })
    await page.keyboard.press('Control+k')
    await expect(box).toBeFocused()
    await page.keyboard.press('Escape')
    await page.locator('body').click({ position: { x: 700, y: 700 } })
    await page.keyboard.press('Meta+k')
    await expect(box).toBeFocused()
    await box.fill('tray')
    const results = page.getByRole('list', { name: 'Search results' })
    await expect(results.getByRole('link')).toHaveCount(1)
    await expect(results).toContainText('Keep running in the tray when the window closes')
    await expect(results).toContainText('Start and updates')
    await expect(page.getByRole('status').filter({ hasText: '1 result' })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(box).toHaveValue('')
    await expect(results).toHaveCount(0)
    await box.fill('zzzz')
    await expect(results).toContainText('Nothing matches')
    await box.fill('crash')
    await box.press('Enter')
    await expect(page).toHaveURL(/#\/settings\/data$/)
    await expect(page.getByRole('heading', { level: 2, name: 'Backups and data' })).toBeVisible()
    await expect(page.getByText('Crash reports').first()).toBeVisible()
  })

  // Review #24b: opening a result with the keyboard cleared the search and removed the focused
  // link, so focus fell to the page and the keyboard started again from the top.
  test('opening a search result with the keyboard keeps the keyboard on the page it opened', async ({
    page,
  }) => {
    await open(page, 'settings', PRO)
    const box = page.getByRole('searchbox', { name: 'Search settings' })
    await box.fill('crash')
    // (Focused directly: Safari does not Tab to links.)
    await page.getByRole('list', { name: 'Search results' }).getByRole('link').focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/settings\/data$/)
    await expect(page.getByRole('heading', { level: 2, name: 'Backups and data' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  })

  test('every menu page opens, has one h2, and its settings are on it', async ({ page }) => {
    await open(page, 'settings', PRO)
    const nav = page.getByRole('navigation', { name: 'Settings sections' })
    for (const name of [
      'Platforms',
      'Going live',
      'Voices and TTS',
      'Music',
      'Automations',
      'Discord',
      'Appearance',
      'Start and updates',
      'Other devices',
      'Backups and data',
      'Advanced',
      'Account and Pro',
    ]) {
      await nav.getByRole('link', { name: new RegExp(`^${name}`) }).click()
      await expect(page.getByRole('heading', { level: 2, name, exact: true }).first()).toBeVisible()
      await expect(page.locator('[data-settings-page] > header h2')).toHaveText(name)
    }
  })

  test('keyboard: the menu is reachable by Tab and Enter opens a page', async ({ page }) => {
    await open(page, 'settings', PRO)
    const link = page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: /^Music/ })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/settings\/music$/)
  })

  test('light and dark have no accessibility violations on the new pages', async ({ page }) => {
    await noMotion(page)
    for (const theme of ['linen', 'slate']) {
      await open(page, 'settings', PRO)
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      await settled(page)
      for (const pageId of ['account', 'platforms', 'updates', 'devices']) {
        await page.evaluate((id) => (location.hash = `#/settings/${id}`), pageId)
        await settled(page)
        const r = await new AxeBuilder({ page }).include('main').analyze()
        expect(r.violations, `${pageId} in ${theme}`).toEqual([])
      }
    }
  })
})

test.describe('The renewal date follows the locale', () => {
  test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata', viewport: { width: 1440, height: 900 } })
  test.skip(({ isMobile }) => isMobile, 'desktop layout')

  test('India reads day, month, year', async ({ page }) => {
    await open(page, 'settings', PRO)
    await expect(page.getByTestId('plan-card')).toContainText(/Renews \d{1,2} Jan 2027\./)
  })
})

// The mock (option-a.png) is 2160x1350: 1440x900 at 1.5x. Same scale here, for the side by side.
test.describe('Settings screenshot at the mock scale', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })
  test.skip(({ isMobile }) => isMobile, 'desktop layout')
  test('Ctrl+K on a phone page opens the menu with the search ready', async ({ page }) => {
    await noMotion(page)
    await open(page, 'settings/music', PRO)
    await expect(page.locator('[data-settings-page="music"]')).toBeVisible()
    await page.keyboard.press('Control+k')
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
    await expect(page.getByRole('searchbox', { name: /search settings/i })).toBeFocused()
  })

  test('screenshot for the owner (set SETTINGS_SHOT=1)', async ({ page }) => {
    test.skip(!process.env.SETTINGS_SHOT, 'only when asked')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'settings', PRO)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'daylight'))
    await expect(page.getByTestId('plan-card')).toBeVisible()
    await expect(page.getByRole('list').getByText('Twitch').first()).toBeVisible()
    await settled(page)
    await page.screenshot({ path: join(SHOTS, 'settings-account-1440.png') })
  })
})

test.describe('Settings on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 800 } })

  test('the list opens a page with a back button, and back returns to the list', async ({
    page,
  }) => {
    await noMotion(page)
    await open(page, 'settings', PRO)
    const nav = page.getByRole('navigation', { name: 'Settings sections' })
    await expect(nav).toBeVisible()
    await expect(page.locator('[data-settings-page]')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await nav.getByRole('link', { name: /^Music/ }).click()
    await expect(page.locator('[data-settings-page="music"]')).toBeFocused()
    await expect(nav).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
    await expect(
      page
        .getByRole('navigation', { name: 'Settings sections' })
        .getByRole('link', { name: /^Music/ }),
    ).toBeFocused()
    const r = await new AxeBuilder({ page }).include('main').analyze()
    expect(r.violations).toEqual([])
  })

  test('screenshot for the owner (set SETTINGS_SHOT=1)', async ({ page }) => {
    test.skip(!process.env.SETTINGS_SHOT, 'only when asked')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'settings', PRO)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'daylight'))
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
    await settled(page)
    await page.screenshot({ path: join(SHOTS, 'settings-list-375.png') })
    await page.evaluate(() => (location.hash = '#/settings/account'))
    await expect(page.getByTestId('plan-card')).toBeVisible()
    await settled(page)
    await page.screenshot({ path: join(SHOTS, 'settings-account-375.png') })
  })
})
