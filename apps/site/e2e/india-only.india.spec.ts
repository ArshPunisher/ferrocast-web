// The India-only site: selling outside India is switched off (PUBLIC_FC_INTERNATIONAL=0, built
// into dist-india), so nothing says an overseas buyer can pay, no dollar price of ours is shown
// and there is no checkout page. Only the India price through Razorpay and the honest limits are
// on the site. The shipped site (dollar prices on) is tested by intl-default.spec.ts and the
// *.intl.spec.ts files.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './test'
import { builtHtmlFiles, sitemapPaths } from './pages'

const dist = join(process.cwd(), 'dist-india')
const page = (path: string) => readFileSync(join(dist, path, 'index.html'), 'utf8')
const text = (path: string) =>
  page(path)
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')

test('no page of the site names Paddle, our dollar prices or a checkout', () => {
  const bad: string[] = []
  for (const f of builtHtmlFiles(dist)) {
    const h = readFileSync(f, 'utf8')
    // What a visitor can read: no scripts or styles. A script may still hold the relay's gateway
    // key (`paddle`), which names nothing to the visitor and loads nothing.
    const seen = h
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ')
      // The one honest sentence about it, and competitors' dollar prices (facts about them).
      .replace(/Paying from outside India is not open yet/g, ' ')
      .replace(/Restream[^.]*\./g, ' ')
      .replace(/Streamlabs[^.]*US\$[^.]*\./g, ' ')
    if (/dodo|paddle/i.test(seen)) bad.push(`${f}: US$ gateway`)
    if (/US\$\s?(13|129)\b/.test(seen)) bad.push(`${f}: our US$ price`)
    if (/outside india|abroad|international/i.test(seen)) bad.push(`${f}: sells abroad`)
    if (/cdn\.paddle\.com|\/checkout\//.test(h)) bad.push(`${f}: checkout or Paddle.js`)
  }
  expect(bad).toEqual([])
})

test('there is no checkout page and it is not in the sitemap', () => {
  expect(existsSync(join(dist, 'checkout'))).toBe(false)
  expect(sitemapPaths(dist).filter((p) => p.includes('checkout'))).toEqual([])
})

test('/checkout/ is a 404, not a page that loads Paddle', async ({ request }) => {
  const r = await request.get('/checkout/?_ptxn=txn_01hxxxxxxxxxxxxxxxxxxxxxxx')
  expect(r.status()).toBe(404)
  expect(await r.text()).not.toMatch(/paddle/i)
})

test('pricing: the India price through Razorpay, the refund window, and the honest limits', () => {
  const t = text('pricing')
  for (const s of [
    '₹399',
    '₹3,999',
    'Saves ₹789',
    'Razorpay',
    '14-day',
    'up to 30 checks a day',
    '20,000 characters a month',
  ])
    expect(t, s).toContain(s)
  expect(t).not.toMatch(/US\$|Merchant of Record|Show US dollar/)
})

test('pricing: a visitor sees one region, in rupees, with no switch', async ({ page }) => {
  await page.route(/\/v1\/pro\/prices/, (route) => route.abort('connectionrefused'))
  await page.goto('/pricing/')
  await expect(page.locator('[data-region]')).toHaveCount(1)
  await expect(page.locator('[data-region="inr"]')).toBeVisible()
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  await expect(page.locator('[data-live-price="inr-yearly"]')).toHaveText('₹3,999')
  await expect(page.locator('[data-region-switch]')).toHaveCount(0)
  // Free is shown in rupees too, not in dollars.
  await expect(page.locator('.col-free .price')).toContainText('₹0')
})

test('pricing: the relay naming Dodo or Paddle or a dollar price changes nothing on the page', async ({
  page,
}) => {
  await page.route(/\/v1\/pro\/prices/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        recommended_gateway: 'dodo',
        gateways: {
          razorpay: { available: true, prices: { monthly: 39900, yearly: 399900 }, sale: null },
          dodo: { available: true, prices: { monthly: 1300, yearly: 12900 }, sale: null },
          paddle: { available: false, prices: { monthly: 1300, yearly: 12900 }, sale: null },
        },
      }),
    }),
  )
  await page.goto('/pricing/')
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
  await expect(page.locator('body')).not.toContainText('US$')
  await expect(page.locator('[data-region="inr"]')).toBeVisible()
})

test('the legal pages and the FAQ say Razorpay and India only, with the refund promise intact', () => {
  for (const p of ['terms', 'refunds', 'privacy']) {
    const t = text(p)
    expect(t, p).toContain('Razorpay')
    expect(t, p).not.toMatch(/Dodo|Paddle|Merchant of Record|US dollars/)
  }
  expect(text('terms')).toContain('Paying from outside India is not open yet')
  expect(text('refunds')).toContain('14 days')
  expect(text('faq')).toContain('Paying from outside India is not open yet')
})

test('the home page data has no dollar offer of ours in its structured data', () => {
  const html = page('')
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => m[1] ?? '',
  )
  const all = ld.join('\n')
  expect(all).toContain('"INR"')
  expect(all).not.toContain('"USD"')
})
