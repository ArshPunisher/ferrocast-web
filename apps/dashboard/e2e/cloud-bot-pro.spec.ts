import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { open } from './helpers'

// The cloud bot is Pro only (ferrocast docs/CLOUD.md §6), on the demo engine in cloud mode
// (`?web=cloud`): a free account sees the locked Bot page and the way to Pro; Pro sees the editor.
const FREE = 'autoplay=0&latency=0&web=cloud'
const PRO = `${FREE}&pro=active`

test.describe('Cloud bot is Pro only', () => {
  test('a free cloud account sees the locked page and a link to the plans', async ({ page }) => {
    await open(page, 'bot', FREE)
    const locked = page.getByTestId('cloud-bot-locked')
    await expect(page.getByRole('heading', { name: 'The cloud bot is part of Pro' })).toBeVisible()
    await expect(locked).toContainText('Anything you saved is kept')
    await expect(locked).toContainText('keeps its own bot')
    // No editor, no switch, no raw error.
    await expect(page.getByRole('heading', { name: 'Commands' })).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Bot on' })).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    const plans = locked.getByRole('link', { name: 'See Pro plans' })
    await expect(plans).toHaveAttribute('href', '#/plans')
    await plans.click()
    await expect(page).toHaveURL(/#\/plans$/)
  })

  for (const theme of ['light', 'dark']) {
    test(`the locked page passes axe in the ${theme} theme`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('fc-theme', t), theme)
      await open(page, 'bot', FREE)
      await expect(page.getByTestId('cloud-bot-locked')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      const r = await new AxeBuilder({ page }).include('#main').analyze()
      expect(r.violations.map((v) => v.id)).toEqual([])
    })
  }

  test('the upgrade link works from the keyboard', async ({ page }) => {
    await open(page, 'bot', FREE)
    const plans = page.getByRole('link', { name: 'See Pro plans' })
    await plans.focus()
    await expect(plans).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/plans$/)
  })

  test('an account with Pro sees the commands and the cloud switch', async ({ page }) => {
    await open(page, 'bot', PRO)
    await expect(page.getByRole('heading', { name: 'Commands' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Run the bot in the cloud' })).toBeVisible()
    await expect(page.getByTestId('cloud-bot-locked')).toHaveCount(0)
    const sw = page.getByRole('switch', { name: 'Bot on' })
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  test('the PC dashboard keeps its own bot free', async ({ page }) => {
    await open(page, 'bot', 'autoplay=0&latency=0')
    await expect(page.getByRole('heading', { name: 'Commands' })).toBeVisible()
    await expect(page.getByTestId('cloud-bot-locked')).toHaveCount(0)
  })

  test('fits a 375 px phone, locked and unlocked', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    for (const q of [FREE, PRO]) {
      await open(page, 'bot', q)
      await expect(
        q === FREE
          ? page.getByTestId('cloud-bot-locked')
          : page.getByRole('heading', { name: 'Run the bot in the cloud' }),
      ).toBeVisible()
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
        .toBe(false)
    }
    // The link is a finger-size target.
    await open(page, 'bot', FREE)
    const box = await page.getByRole('link', { name: 'See Pro plans' }).boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
  })
})
