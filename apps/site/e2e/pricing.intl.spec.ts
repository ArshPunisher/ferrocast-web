// Pricing: US dollars outside India (Dodo Payments), rupees in India (Razorpay). Both are in the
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
const toInr = (page: Page) => page.getByRole('button', { name: 'In India? Show rupee prices' })
const toUsd = (page: Page) =>
  page.getByRole('button', { name: 'Outside India? Show US dollar prices' })
const yearly = (page: Page) => page.getByRole('button', { name: 'Yearly' })

test('the built HTML has both prices, both gateways, the refund window and no old price', () => {
  const html = readFileSync(join(process.cwd(), 'dist-intl', 'pricing', 'index.html'), 'utf8')
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  for (const s of [
    'US$13',
    'US$129',
    '₹399',
    '₹3,999',
    'Dodo Payments',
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
  for (const k of ['usd-monthly', 'usd-yearly', 'inr-monthly', 'inr-yearly'])
    await expect(page.locator(`[data-live-price="${k}"]`)).toBeVisible()
  await expect(page.locator('[data-region-switch]')).toBeHidden()
  await expect(page.getByRole('group', { name: 'Billing period' })).toBeHidden()
  await expect(usd(page)).toContainText('US$13')
  await expect(inr(page)).toContainText('₹3,999')
  await ctx.close()
})

test('relay down: US dollars first, Dodo Payments named, the switch still works, a plain note', async ({
  page,
}) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await expect(toInr(page)).toBeVisible()
  await expect(usd(page)).toBeVisible()
  await expect(inr(page)).toBeHidden()
  await expect(page.locator('[data-live-price="usd-monthly"]')).toHaveText('US$13')
  await expect(page.locator('[data-live-price="usd-yearly"]')).toHaveText('US$129')
  await expect(page.locator('.paying')).toContainText('Dodo Payments')
  await expect(page.locator('.paying')).toContainText(
    'Local VAT, GST or sales tax is added before you pay',
  )
  await expect(page.getByText('Showing standard prices.')).toBeVisible()

  await toInr(page).click()
  await expect(inr(page)).toBeVisible()
  await expect(usd(page)).toBeHidden()
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  await expect(page.locator('[data-live-price="inr-yearly"]')).toHaveText('₹3,999')
  await expect(page.locator('.paying')).toContainText('Razorpay')
  await expect(page.locator('.paying')).toContainText('TransformX')
  await expect(page.locator('[data-region-status]')).toHaveText(
    'Showing India pricing in rupees, billed through Razorpay.',
  )
  await toUsd(page).click()
  await expect(page.locator('[data-region-status]')).toHaveText(
    'Showing international pricing in US dollars, billed through Dodo Payments.',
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
    gateways: {
      razorpay: gw({ prices: { monthly: 39900, yearly: 399900 } }),
      dodo: gw(),
      paddle: gw({ available: false }),
    },
  })
  await page.goto('/pricing/')
  await expect(inr(page)).toBeVisible()
  await expect(usd(page)).toBeHidden()
  await toUsd(page).click()
  await expect(usd(page)).toBeVisible()
})

test('a sale on one gateway shows the old price struck out, and only on that region', async ({
  page,
}) => {
  await relay(page, {
    recommended_gateway: 'dodo',
    gateways: {
      dodo: gw({
        prices: { monthly: 1000, yearly: 9900 },
        sale: { headline: 'Launch week', ends_at: null, was: { monthly: 1300, yearly: 12900 } },
      }),
      paddle: gw({ available: false }),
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
  await yearly(page).click()
  await expect(page.locator('[data-live-price="usd-yearly"]')).toBeVisible()
  await expect(page.locator('[data-live-sale]')).toContainText('Launch week')
  // The savings line is for the usual price only.
  await expect(usd(page).locator('[data-static-only]')).toBeHidden()
  await toInr(page).click()
  await expect(page.locator('[data-live-chip]')).toBeHidden()
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})

test('US$ prices fall back to gateways.paddle when gateways.dodo is unavailable', async ({
  page,
}) => {
  await relay(page, {
    recommended_gateway: 'paddle',
    gateways: {
      dodo: gw({ available: false }),
      paddle: gw({ prices: { monthly: 1400, yearly: 13900 } }),
      razorpay: gw({ prices: { monthly: 39900, yearly: 399900 } }),
    },
  })
  await page.goto('/pricing/')
  await expect(usd(page)).toBeVisible()
  await expect(page.locator('[data-live-price="usd-monthly"]')).toHaveText('US$14')
  await expect(page.locator('[data-live-price="usd-yearly"]')).toHaveText('US$139')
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
        gateways: { razorpay: gw(), dodo: gw(), paddle: gw({ available: false }) },
      }),
    })
  })
  await page.goto('/pricing/')
  await toInr(page).click()
  await toUsd(page).click()
  const answered = page.waitForResponse(`${RELAY_ORIGIN}/v1/pro/prices`)
  release()
  await answered
  // The page has read and applied the answer once it has drawn another frame.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
  await expect(page.locator('[data-live-failed]')).toBeHidden()
  await expect(usd(page)).toBeVisible()
})

test('keyboard: the switch is reachable and Space or Enter changes the region', async ({
  page,
}) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await toInr(page).focus()
  await page.keyboard.press('Enter')
  await expect(inr(page)).toBeVisible()
  // The same button turns into the way back, so the keyboard keeps its place.
  await expect(toUsd(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(usd(page)).toBeVisible()
  await yearly(page).focus()
  await page.keyboard.press('Enter')
  await expect(yearly(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-live-price="usd-yearly"]')).toBeVisible()
  await expect(page.locator('[data-live-price="usd-monthly"]')).toBeHidden()
  await expect(usd(page)).toContainText('Saves US$27')
})

test('Pro says where to buy, and keeps its promise about tips', async ({ page }) => {
  await relay(page, 503)
  await page.goto('/pricing/')
  await expect(usd(page).getByRole('link', { name: 'Get Pro' })).toHaveAttribute(
    'href',
    '/login/?next=%2Fapp%2F%23%2Fplans',
  )
  await expect(
    page.getByText('Viewer tips go straight to the streamer, never through us'),
  ).toBeVisible()
  await page.getByText('Limits and details').click()
  await expect(page.locator('.paying')).toContainText('in the Ferrocast app under Settings › Pro')
  await expect(
    page.locator('.paying').getByRole('link', { name: 'Dodo Payments' }),
  ).toHaveAttribute('href', 'https://dodopayments.com/legal/buyer-terms')
})

test('at 375 px nothing scrolls sideways in either region and text stays 12 px or more', async ({
  page,
}) => {
  await relay(page, 503)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/pricing/')
  await page.getByText('Limits and details').click()
  for (const [name, next] of [
    ['dollars', toInr],
    ['rupees', toUsd],
  ] as const) {
    const m = await page.evaluate(() => {
      const small: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>('.plans *')) {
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
    const box = await next(page).boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    await next(page).click()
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
