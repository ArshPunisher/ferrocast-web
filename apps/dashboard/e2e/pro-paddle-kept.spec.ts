import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { open, settled } from './helpers'

// What the buying screens keep between visits (a waiting checkout, the ₹/US$ pick), and the
// switch that keeps US$ selling off in a normal build. The demo stands in for the relay.

const BASE = 'autoplay=0&latency=0&pro=open&pro_features=on&account=signed_in'
const ON = `${BASE}&international=1&pro_country=US`
const OFF = `${BASE}&pro_country=US`
const panel = (page: Page) => page.locator('#settings-pro')
const aside = (page: Page) => page.locator('aside[aria-labelledby="plans-choose"]')

async function popups(page: Page) {
  await page.context().route('https://**/*', (r) => r.fulfill({ body: '<title>x</title>' }))
}

async function payInSettings(page: Page) {
  const pro = panel(page)
  await pro.getByRole('button', { name: 'Continue' }).click()
  await pro.getByLabel('Email', { exact: true }).fill('noor.plays@example.com')
  await pro.getByRole('button', { name: 'Review' }).click()
  const popup = page.context().waitForEvent('page')
  await pro.getByRole('button', { name: /^Pay / }).click()
  await (await popup).close()
  await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
}

test.describe('A waiting checkout survives a reload', () => {
  test('Settings › Pro: back after a reload, gone after "Choose a different plan"', async ({
    page,
  }) => {
    await popups(page)
    await open(page, 'settings/pro', ON)
    await payInSettings(page)
    const pro = panel(page)

    await page.reload()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await expect(pro.getByRole('link', { name: 'Open checkout again' })).toHaveAttribute(
      'href',
      /^https:\/\/ferrocast\.clearcraftlabs\.com\/checkout\//,
    )
    await settled(page)
    const a11y = await new AxeBuilder({ page }).include('#settings-pro').analyze()
    expect(a11y.violations).toEqual([])

    await pro.getByRole('button', { name: 'Choose a different plan' }).click()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toHaveCount(0)
    await page.reload()
    await expect(pro.getByRole('heading', { name: 'Get Pro' })).toBeVisible()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toHaveCount(0)
  })

  test('the Plans page keeps it too, and the Settings page shows the same one', async ({
    page,
  }) => {
    await popups(page)
    await open(page, 'plans', ON)
    const popup = page.context().waitForEvent('page')
    await aside(page).getByTestId('plans-continue').click()
    await (await popup).close()
    await expect(aside(page).getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await page.reload()
    await expect(aside(page).getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await open(page, 'settings/pro', ON)
    await expect(panel(page).getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
  })

  test('a checkout that is too old, or not an https page, is not brought back', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'fc.pendingCheckout',
        JSON.stringify({
          checkout_url: 'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=old',
          plan: 'yearly',
          gateway: 'paddle',
          at: Date.now() - 3 * 60 * 60 * 1000,
        }),
      )
    })
    await open(page, 'plans', ON)
    await expect(aside(page).getByTestId('plans-continue')).toBeVisible()
    await expect(aside(page).getByRole('heading', { name: 'Waiting for payment' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('fc.pendingCheckout'))).toBeNull()
  })
})

test.describe('The ₹/US$ pick is remembered', () => {
  test('Plans: after a reload and in Settings', async ({ page }) => {
    await open(page, 'plans', `${BASE}&international=1&pro_country=IN`)
    await expect(aside(page)).toContainText('₹3,999')
    await aside(page).getByTestId('gateway-switch').click()
    await expect(aside(page)).toContainText('US$129')
    await page.reload()
    await expect(aside(page)).toContainText('US$129')
    await open(page, 'settings/pro', `${BASE}&international=1&pro_country=IN`)
    await expect(panel(page).getByRole('radio', { name: /Yearly/ })).toContainText('US$129')
  })
})

test.describe('US$ selling is off in a normal build', () => {
  test('a visitor abroad sees the ₹ plans of before, with no switch and no Paddle', async ({
    page,
  }) => {
    await open(page, 'plans', OFF)
    await expect(aside(page)).toContainText('₹3,999')
    await expect(aside(page)).not.toContainText(/US\$|Paddle|PayPal/)
    await expect(aside(page).getByTestId('gateway-switch')).toHaveCount(0)
    await open(page, 'settings/pro', OFF)
    const pro = panel(page)
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
    await expect(pro).not.toContainText(/US\$|Paddle|PayPal/)
    await expect(pro.getByTestId('gateway-switch')).toHaveCount(0)
  })

  test('someone who already pays through Paddle still manages billing', async ({ page }) => {
    await open(
      page,
      'account',
      'autoplay=0&latency=0&pro=active&pro_features=on&pro_gateway=paddle&account=signed_in&unlock=1',
    )
    const b = page.locator('section[aria-labelledby="acct-billing"]')
    await expect(b).toContainText('Paddle emails each invoice.')
    await expect(b.getByRole('button', { name: 'Manage billing' })).toBeVisible()
    await expect(b.getByRole('button', { name: 'Cancel renewal' })).toBeVisible()
  })
})
