// Pricing: US dollars outside India (Paddle.com), rupees in India (Razorpay). Both are in the
// page's HTML, so a reviewer, a crawler or a visitor without JavaScript sees them all; the
// switch only hides one, and the relay (`GET /v1/pro/prices`) can pick the region and show a sale.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './test'
import { RELAY_ORIGIN } from '../src/data/api'

const gw = (over: Record<string, unknown> = {}) => ({
  available: true,
  prices: { monthly: 1300, yearly: 12900 },
  sale: null,
  ...over,
})

async function relay(page: Page, body: unknown | number | 'drop') {
  await page.route(`${RELAY_ORIGIN}/v1/pro/prices`, (route) => {
    if (body === 'drop') return route.abort('connectionrefused')
    if (typeof body === 'number') return route.fulfill({ status: body, body: 'no' })
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(body),
    })
  })
}

const usd = (page: Page) => page.locator('[data-region="usd"]')
const inr = (page: Page) => page.locator('[data-region="inr"]')
const toggle = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Billing region and currency' }).getByRole('button', { name })

test('the built HTML has both prices, both gateways, the refund window and no old price', () => {
  const html = readFileSync(join(process.cwd(), 'dist-intl', 'pricing', 'index.html'), 'utf8')
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  for (const s of [
    'US$13',
    'US$129',
    '₹399',
    '₹3,999',
    'Paddle.com',
    'Razorpay',
    'Merchant of Record',
    '14-day',
    'Plus tax',
    'Saves US$27',
    'Saves ₹789',
  ])
    expect(text, s).toContain(s)
  expect(text).not.toMatch(/₹\s?199\b|₹1,999|US\$5\b|US\$49|7-day|7 days of/)
  expect(text).not.toMatch(/Approx\./)
})

test('without JavaScript both regions show, one under the other, and the buttons stay hidden', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto('/pricing/')
  await expect(usd(page)).toBeVisible()
  await expect(inr(page)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Billing region and currency' })).toBeHidden()
  await expect(usd(page)).toContainText('US$13')
  await expect(inr(page)).toContainText('₹3,999')
  await ctx.close()
})

test('relay down: US dollars first, Paddle named, the switch still works, a plain note', async ({
  page,
}) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await expect(toggle(page, 'Outside India (US$)')).toHaveAttribute('aria-pressed', 'true')
  await expect(toggle(page, 'India (₹)')).toHaveAttribute('aria-pressed', 'false')
  await expect(usd(page)).toBeVisible()
  await expect(inr(page)).toBeHidden()
  await expect(page.locator('[data-live-price="usd-monthly"]')).toHaveText('US$13')
  await expect(page.locator('[data-live-price="usd-yearly"]')).toHaveText('US$129')
  await expect(usd(page)).toContainText('Paddle.com')
  await expect(usd(page)).toContainText('Local VAT, GST or sales tax is added before you pay')
  await expect(page.getByText('Showing standard prices.')).toBeVisible()

  await toggle(page, 'India (₹)').click()
  await expect(toggle(page, 'India (₹)')).toHaveAttribute('aria-pressed', 'true')
  await expect(inr(page)).toBeVisible()
  await expect(usd(page)).toBeHidden()
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  await expect(page.locator('[data-live-price="inr-yearly"]')).toHaveText('₹3,999')
  await expect(inr(page)).toContainText('Razorpay')
  await expect(inr(page)).toContainText('TransformX')
  await expect(page.locator('[data-region-status]')).toHaveText(
    'Showing India pricing in rupees, billed through Razorpay.',
  )
  await toggle(page, 'Outside India (US$)').click()
  await expect(page.locator('[data-region-status]')).toHaveText(
    'Showing international pricing in US dollars, billed through Paddle.com.',
  )
})

test('the relay never answers: the page still shows prices at once', async ({ page }) => {
  await relay(page, 'drop')
  await page.goto('/pricing/')
  await expect(page.locator('[data-live-price="usd-monthly"]')).toBeVisible()
  await expect(page.getByText('Showing standard prices.')).toBeVisible()
})

test('the relay suggests India: rupees open first, from the relay’s own numbers', async ({
  page,
}) => {
  await relay(page, {
    recommended_gateway: 'razorpay',
    gateways: { razorpay: gw({ prices: { monthly: 39900, yearly: 399900 } }), paddle: gw() },
  })
  await page.goto('/pricing/')
  await expect(toggle(page, 'India (₹)')).toHaveAttribute('aria-pressed', 'true')
  await expect(inr(page)).toBeVisible()
  await expect(usd(page)).toBeHidden()
  await toggle(page, 'Outside India (US$)').click()
  await expect(usd(page)).toBeVisible()
})

test('a sale on one gateway shows the old price struck out, and only on that region', async ({
  page,
}) => {
  await relay(page, {
    recommended_gateway: 'paddle',
    gateways: {
      paddle: gw({
        prices: { monthly: 1000, yearly: 9900 },
        sale: { headline: 'Launch week', ends_at: null, was: { monthly: 1300, yearly: 12900 } },
      }),
      razorpay: gw({ prices: { monthly: 39900, yearly: 399900 } }),
    },
  })
  await page.goto('/pricing/')
  await expect(page.locator('[data-live-price="usd-monthly"]')).toHaveText('US$10')
  await expect(page.locator('[data-live-price="usd-yearly"]')).toHaveText('US$99')
  const was = page.locator('[data-live-was="usd-monthly"]')
  await expect(was).toBeVisible()
  await expect(was).toContainText('Usually')
  await expect(was).toContainText('US$13')
  await expect(page.locator('[data-live-chip]')).toBeVisible()
  await expect(page.locator('[data-live-sale]')).toContainText('Launch week')
  // The savings line is for the usual price only.
  await expect(usd(page).locator('[data-static-only]')).toBeHidden()
  await toggle(page, 'India (₹)').click()
  await expect(page.locator('[data-live-chip]')).toBeHidden()
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})

test('a visitor’s own choice is not undone when the relay answers late', async ({ page }) => {
  let release: () => void = () => {}
  const gate = new Promise<void>((r) => (release = r))
  await page.route(`${RELAY_ORIGIN}/v1/pro/prices`, async (route) => {
    await gate
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        recommended_gateway: 'razorpay',
        gateways: { razorpay: gw(), paddle: gw() },
      }),
    })
  })
  await page.goto('/pricing/')
  await toggle(page, 'India (₹)').click()
  await toggle(page, 'Outside India (US$)').click()
  const answered = page.waitForResponse(`${RELAY_ORIGIN}/v1/pro/prices`)
  release()
  await answered
  // The page has read and applied the answer once it has drawn another frame.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
  await expect(page.locator('[data-live-failed]')).toBeHidden()
  await expect(usd(page)).toBeVisible()
  await expect(toggle(page, 'Outside India (US$)')).toHaveAttribute('aria-pressed', 'true')
})

test('keyboard: the switch is reachable and Space or Enter changes the region', async ({
  page,
}) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await toggle(page, 'India (₹)').focus()
  await page.keyboard.press('Enter')
  await expect(inr(page)).toBeVisible()
  await toggle(page, 'Outside India (US$)').focus()
  await page.keyboard.press('Space')
  await expect(usd(page)).toBeVisible()
})

test('Pro says where to buy, and keeps its promise about tips', async ({ page }) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await expect(page.locator('.plan-pro')).toContainText(
    'Buy Pro in the Ferrocast app: Settings › Pro',
  )
  await expect(page.locator('.plan-pro')).toContainText(
    'Tips themselves never pass through Ferrocast or our billing provider',
  )
  await expect(page.getByRole('link', { name: 'Paddle.com' }).first()).toHaveAttribute(
    'href',
    'https://www.paddle.com/legal/checkout-buyer-terms',
  )
})

test('at 375 px nothing scrolls sideways in either region and text stays 12 px or more', async ({
  page,
}) => {
  await relay(page, 503)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/pricing/')
  for (const name of ['Outside India (US$)', 'India (₹)']) {
    await toggle(page, name).click()
    const m = await page.evaluate(() => {
      const small: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>('.plan *')) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height || el.closest('.sr-only')) continue
        const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())
        if (own && parseFloat(getComputedStyle(el).fontSize) < 12)
          small.push(el.textContent?.trim().slice(0, 30) ?? '')
      }
      return { over: document.documentElement.scrollWidth - innerWidth, small }
    })
    expect(m.over, name).toBeLessThanOrEqual(0)
    expect(m.small, name).toEqual([])
    const box = await toggle(page, name).boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
  }
})

test('with international checkout open, no page says it opens soon, and /checkout/ is armed', () => {
  const read = (p: string) =>
    readFileSync(join(process.cwd(), 'dist-intl', p, 'index.html'), 'utf8')
      .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
  expect(read('pricing')).not.toContain('opens soon')
  expect(read('faq')).not.toContain('opens soon')
  const checkout = readFileSync(join(process.cwd(), 'dist-intl', 'checkout', 'index.html'), 'utf8')
  expect(checkout).toContain('data-open="1"')
})
