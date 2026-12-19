// The site as it ships: `pnpm build` with no environment variable. Selling outside India is on
// in code (src/data/flags.ts), so the dollar prices and the 14-day refund are on the live pages a
// payment provider's website review reads, and the India price through
// Razorpay is still there. Nobody can pay from abroad yet, so the pages say that, name no seller, and
// /checkout/ loads no Paddle.js and asks no server. The state after it opens is tested by the
// *.intl.spec.ts files; the India-only site by india-only.india.spec.ts.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './test'
import { safeNext } from '../src/scripts/login'
import { INTERNATIONAL, INTL_CHECKOUT_OPEN } from '../src/data/flags'

const html = (path: string) => readFileSync(join(process.cwd(), 'dist', path, 'index.html'), 'utf8')
const text = (path: string) =>
  html(path)
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')

test('the shipped defaults: selling abroad on, international checkout not open', () => {
  // Fails if a build environment variable (or an edit to flags.ts) changes what ships.
  expect(INTERNATIONAL).toBe(true)
  expect(INTL_CHECKOUT_OPEN).toBe(false)
})

test('pricing: US$13 and US$129 plus tax, and the India rupee prices, in the HTML', () => {
  const t = text('pricing')
  for (const s of [
    'US$13',
    'US$129',
    'Plus tax',
    '₹399',
    '₹3,999',
    'Saves US$27',
    'Saves ₹789',
    'Razorpay',
    '14-day',
  ])
    expect(t, s).toContain(s)
  // No old price, and no leftover "approximately" dollar conversion of the rupee price.
  expect(t).not.toMatch(/US\$\s?(4|4\.80|5|9|48|49|79)\b|Approx\./)
  expect(t).not.toMatch(/₹\s?199\b|₹1,999/)
})

test('pricing, FAQ, terms and refunds say paying from abroad is not on yet, and who to write to', () => {
  const p = text('pricing')
  expect(p).toContain('Paying from outside India is not on yet')
  expect(p).toContain('hello@clearcraftlabs.com')
  const f = text('faq')
  expect(f).toContain('Paying from outside India is not on yet')
  expect(text('terms')).toContain('Paying from outside India is not on yet')
  expect(text('refunds')).toContain('Paying from outside India is not on yet')
  expect(text('refunds')).toContain('Within 14 days of your first payment')
  expect(f).toContain('Outside India it is US$13 a month or US$129 a year')
})

test('no page a visitor reads names a seller abroad, or says a checkout opens soon', () => {
  const root = join(process.cwd(), 'dist')
  const pages = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (f) => f.endsWith('.html') && !/^app[\\/]/.test(f),
  )
  expect(pages.length).toBeGreaterThan(10)
  const bad = pages.filter((f) => {
    const h = readFileSync(join(root, f), 'utf8')
    // Titles, descriptions, attributes and JSON-LD count; only plain scripts and styles do not.
    const seen = h.replace(
      /<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g,
      ' ',
    )
    return /paddle|merchant of record|opens soon/i.test(seen)
  })
  expect(bad).toEqual([])
})

test('pricing says tips never pass through us and Pro gives no access to streams', () => {
  const t = text('pricing')
  expect(t).toContain('never through us or our billing provider')
  expect(t).toContain('no access to anyone’s streams or channels')
})

test('Get Pro: sign-in sends the buyer on to the plans page, not just the dashboard', () => {
  expect(safeNext('/app/#/plans')).toBe('/app/#/plans')
})

test('the structured data offers Pro only where it can be bought: rupees, not US dollars yet', () => {
  const all = [...html('').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => m[1] ?? '')
    .join('\n')
  expect(all).not.toContain('"USD"')
  expect(all).toContain('"INR"')
})

test('/checkout/ says it is not on yet: no Paddle.js, no relay call, an id in the address is left alone', async ({
  page,
}) => {
  const asked: string[] = []
  page.on('request', (r) => {
    if (!/^https?:\/\/localhost[:/]/.test(r.url())) asked.push(r.url())
  })
  const ptxn = 'txn_01hxxxxxxxxxxxxxxxxxxxxxxx'
  await page.goto(`/checkout/?_ptxn=${ptxn}`)
  await expect(
    page.getByRole('heading', { name: 'Paying from outside India is not on yet' }),
  ).toBeVisible()
  await expect(
    page.locator('#main').getByRole('link', { name: 'hello@clearcraftlabs.com' }),
  ).toBeVisible()
  await expect(page.locator('#main').getByRole('link', { name: 'View Pro pricing' })).toBeVisible()
  // Only the "soon" block is shown, never an error block.
  await expect(page.locator('[data-state]:not([hidden])')).toHaveCount(1)
  await expect(page.locator('[role="alert"]:visible')).toHaveCount(0)
  expect(html('checkout')).not.toMatch(/cdn\.paddle\.com|sandbox-cdn/)
  expect(asked).toEqual([])
})

test('pricing: a visitor outside India starts on US dollars, one in India on rupees', async ({
  browser,
}) => {
  for (const [timezoneId, region, shown] of [
    ['America/New_York', 'usd', 'US$13'],
    ['Asia/Kolkata', 'inr', '₹399'],
  ] as const) {
    const ctx = await browser.newContext({ timezoneId })
    const page = await ctx.newPage()
    await page.route(/\/v1\/pro\/prices/, (route) => route.abort('connectionrefused'))
    await page.goto('/pricing/')
    await expect(page.locator(`[data-region="${region}"]`)).toBeVisible()
    await expect(page.locator(`[data-region="${region}"]`)).toContainText(shown)
    // The other region is one click away.
    const other =
      region === 'usd' ? 'In India? Show rupee prices' : 'Outside India? Show US dollar prices'
    const buy = page.locator(`[data-region="${region}"] a`)
    // Nobody can pay from abroad yet, so that button writes to us instead of opening a checkout.
    await expect(buy).toHaveText(region === 'usd' ? 'Tell me when' : 'Get Pro')
    await expect(buy).toHaveAttribute(
      'href',
      region === 'usd' ? /^mailto:/ : '/login/?next=%2Fapp%2F%23%2Fplans',
    )
    // A tick sits under its price, in the middle of its column.
    const off = await page.locator('.compare tbody td svg').evaluateAll((all) =>
      all.map((el) => {
        const a = el.getBoundingClientRect()
        const b = el.closest('td')!.getBoundingClientRect()
        return Math.abs(a.left + a.width / 2 - (b.left + b.width / 2))
      }),
    )
    expect(Math.max(...off)).toBeLessThan(1.5)
    await page.getByRole('button', { name: other }).click()
    await expect(page.locator(`[data-region="${region === 'usd' ? 'inr' : 'usd'}"]`)).toBeVisible()
    await ctx.close()
  }
})
