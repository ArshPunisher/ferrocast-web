// The site as it ships: `pnpm build` with no environment variable. Selling outside India via
// Dodo Payments is on by default in src/data/flags.ts (`INTERNATIONAL` and `INTL_CHECKOUT_OPEN`),
// so both US dollar prices and India rupee prices (Razorpay) are live, Dodo Payments is named as
// the Merchant of Record across pricing/FAQ/legal pages, and the India-only site is tested by
// india-only.india.spec.ts.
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

test('the shipped defaults: selling abroad and international checkout are both on', () => {
  // Fails if a build environment variable (or an edit to flags.ts) changes what ships.
  expect(INTERNATIONAL).toBe(true)
  expect(INTL_CHECKOUT_OPEN).toBe(true)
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

test('pricing, FAQ, terms, refunds and privacy name Dodo Payments and no page says not on yet', () => {
  const p = text('pricing')
  expect(p).toContain('Dodo Payments')
  expect(p).toContain('Merchant of Record')
  expect(p).toContain('hello@clearcraftlabs.com')
  const f = text('faq')
  expect(f).toContain('Dodo Payments')
  expect(f).toContain('Merchant of Record')
  expect(f).toContain('Outside India it is US$13 a month or US$129 a year')
  expect(text('terms')).toContain('Dodo Payments')
  expect(text('terms')).toContain('Merchant of Record')
  expect(text('refunds')).toContain('Dodo Payments')
  expect(text('refunds')).toContain('Within 14 days of your first payment')
  expect(text('privacy')).toContain('Dodo Payments')
})

test('no visitor page names Paddle, or says checkout is not on yet / opens soon', () => {
  const root = join(process.cwd(), 'dist')
  const pages = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (f) => f.endsWith('.html') && !/^(app|checkout)[\\/]/.test(f),
  )
  expect(pages.length).toBeGreaterThan(10)
  const bad = pages.filter((f) => {
    const h = readFileSync(join(root, f), 'utf8')
    // Titles, descriptions, attributes and JSON-LD count; only plain scripts and styles do not.
    const seen = h.replace(
      /<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g,
      ' ',
    )
    return /paddle|opens soon|not on yet|not open yet/i.test(seen)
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

test('the structured data offers Pro in both rupees and US dollars', () => {
  const all = [...html('').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => m[1] ?? '')
    .join('\n')
  expect(all).toContain('"USD"')
  expect(all).toContain('"INR"')
})

test('/checkout/ fallback page is armed when international checkout is on', () => {
  expect(html('checkout')).toContain('data-open="1"')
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
    await expect(buy).toHaveText('Get Pro')
    await expect(buy).toHaveAttribute('href', '/login/?next=%2Fapp%2F%23%2Fplans')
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
