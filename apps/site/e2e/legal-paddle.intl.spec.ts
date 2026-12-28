// With selling outside India on (built into dist-intl): the legal pages Dodo Payments'
// review reads: Merchant of Record, the 14-day refund, who gets payment data. Worked out from
// the built HTML, so they pass without a browser.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './test'
import { COMPANY, DODO, PRO, REFUND_DAYS, SAVES, usd } from '../src/data/company'

const page = (path: string) =>
  readFileSync(join(process.cwd(), 'dist-intl', path, 'index.html'), 'utf8')
const text = (path: string) =>
  page(path)
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')

test('the prices are the owner’s: ₹399 and ₹3,999, US$13 and US$129', () => {
  expect([PRO.monthlyInr, PRO.yearlyInr, PRO.monthlyUsd, PRO.yearlyUsd]).toEqual([
    399, 3999, 13, 129,
  ])
  expect(SAVES).toEqual({ inr: 789, usd: 27 })
  expect(usd(10.75)).toBe('US$10.75')
  expect(REFUND_DAYS).toBe(14)
})

test('terms: Dodo Payments is the Merchant of Record, with Dodo buyer terms linked', () => {
  const t = text('terms')
  expect(t).toContain('our order process is conducted by our online reseller Dodo Payments')
  expect(t).toContain(
    'Dodo Payments is the seller of record and Merchant of Record for all international orders',
  )
  expect(t).toContain(
    'Dodo Payments charges your card, handles sales tax, issues receipts and invoices',
  )
  expect(t).toContain('handles customer service inquiries about payment and billing')
  expect(t).toContain('Your card statement shows DODOPAY and our name')
  expect(page('terms')).toContain(`href="${DODO.buyerTerms}"`)
  expect(t).toContain(DODO.supportEmail)
  expect(t).toContain('US$13 a month or US$129 a year')
  expect(t).toContain('₹399 a month or ₹3,999 a year')
  expect(t).toContain('Automatic renewal and cancelling')
  // The existing company facts stay as they were.
  for (const f of [
    COMPANY.legalName,
    COMPANY.proprietor,
    COMPANY.udyam,
    COMPANY.address.street,
    COMPANY.address.postalCode,
  ])
    expect(t, f).toContain(f)
  expect(t).toContain(COMPANY.legalUpdated)
})

test('refunds: 14 days for both gateways, and nothing says 7 days any more', () => {
  const t = text('refunds')
  expect(t).toContain('Within 14 days of your first payment')
  expect(t).toContain('in India or abroad')
  expect(t).toContain('Dodo Payments is the Merchant of Record')
  expect(t).toContain('Razorpay')
  expect(t).toContain('Manage billing')
  expect(t).toContain('Cancel renewal')
  expect(t).toContain(COMPANY.billingEmail)
  expect(t).not.toMatch(/\b7 days\b/)
  expect(page('refunds')).toContain(`href="${DODO.buyerTerms}"`)
})

test('privacy: Dodo Payments is named as its own controller, with its policy and no third-party scripts', () => {
  const t = text('privacy')
  expect(t).toContain('independent data controller')
  expect(t).toContain('Dodo Payments')
  expect(page('privacy')).toContain(`href="${DODO.privacy}"`)
  expect(t).toContain(
    'This website has no analytics, no tracking cookies and no third-party scripts',
  )
  expect(t).toContain('reads the country code that Cloudflare adds to your request')
  expect(t).toContain('never receive or keep your card or UPI details')
  expect(t).toContain('Dodo Payments customer, subscription and payment ids')
  expect(t).toContain('Billing records are kept for 8 years')
})

test('no old price or window is left anywhere in the site’s source or built pages', () => {
  const files: string[] = []
  const walk = (dir: string, ok: (f: string) => boolean) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) {
        if (e === 'app' && dir.endsWith('dist')) continue
        walk(p, ok)
      } else if (ok(p)) files.push(p)
    }
  }
  walk(join(process.cwd(), 'src'), (f) => /\.(astro|ts)$/.test(f) && !/\.json$/.test(f))
  walk(join(process.cwd(), 'dist'), (f) => f.endsWith('.html'))
  walk(join(process.cwd(), 'dist-intl'), (f) => f.endsWith('.html'))
  const stale =
    /₹\s?199\b|₹\s?1,999|₹\s?1999|US\$\s?5\b|US\$\s?49\b|US\$\s?9\b|US\$\s?79\b|within 7 days|Within 7 days|7-day refund|Approx\. US/
  const hits = files.filter((f) => stale.test(readFileSync(f, 'utf8')))
  expect(hits).toEqual([])
})

test('sentences that name Dodo Payments keep a space after the full stop and no Paddle appears', () => {
  for (const p of ['terms', 'refunds', 'privacy', 'pricing']) {
    expect(text(p), p).not.toMatch(/\.Dodo|\.Razorpay|\.Merchant/)
    expect(text(p), p).not.toMatch(/Paddle/i)
  }
})
