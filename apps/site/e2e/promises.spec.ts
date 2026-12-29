// What the site promises about Pro must match what the code does (notes/subscription/PLAN.md §1, §3):
// the phone dashboard is free, there is no custom tip address, YouTube from the cloud has a stated
// limit, the AI and voice limits are given, and one contact address is used. Worked out from the
// built HTML.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './test'
import { COMPANY } from '../src/data/company'

const page = (path: string) => readFileSync(join(process.cwd(), 'dist', path, 'index.html'), 'utf8')
const text = (path: string) =>
  page(path)
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')

/** The Pro details of the pricing page, and what comes before them (the table and Free). */
const columns = (html: string) => {
  const i = html.indexOf('class="plan-pro')
  expect(i).toBeGreaterThan(0)
  return { free: html.slice(0, i), pro: html.slice(i) }
}

test('pricing: the phone dashboard is in Free, not Pro, and no tip address is promised', () => {
  const { free, pro } = columns(page('pricing'))
  const strip = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  expect(strip(pro)).not.toContain('Dashboard from anywhere')
  expect(strip(pro)).not.toMatch(/your dashboard on your phone|invite your mods/i)
  expect(strip(free)).toContain('Your dashboard on your phone')
  for (const p of ['pricing', 'terms', 'faq', 'features/tips', 'features/bot']) {
    let t: string
    try {
      t = text(p)
    } catch {
      continue
    }
    expect(t, p).not.toMatch(/own tip address|tip address is coming|custom tip addresses/i)
  }
})

test('the cloud bot is not sold as 24/7, and YouTube from the cloud states its limit', () => {
  for (const p of ['pricing', 'terms', 'faq']) {
    expect(text(p), p).not.toMatch(/24\/7 cloud bot/i)
  }
  expect(text('pricing')).not.toContain('YouTube included')
  for (const p of ['pricing', 'terms']) {
    const t = text(p)
    expect(t, p).toContain('about 5 live hours in total')
    expect(t, p).toContain('about 20 minutes of live chat')
    expect(t, p).toContain('midnight Pacific time')
  }
})

test('the AI and voice limits are the code’s: 30, 20, 3 and 15 a day, 20,000 characters a month', () => {
  const t = text('pricing')
  expect(t).toContain('up to 30 checks a day')
  expect(t).toContain('up to 20 a day')
  expect(t).toContain('up to 3 a day')
  expect(t).toContain('20,000 characters a month and up to 300 a line')
  const terms = text('terms')
  expect(terms).toContain('30 moderation checks, 20 smart replies, 3 recaps and 15 title ideas')
  expect(terms).toContain('20,000 characters a month')
})

test('privacy, terms and contact use one address', () => {
  expect(COMPANY.privacyEmail).toBe(COMPANY.email)
  expect(COMPANY.grievanceOfficer.email).toBe(COMPANY.email)
  for (const p of ['privacy', 'terms', 'refunds', 'contact']) {
    const html = page(p)
    expect(html, p).not.toMatch(/privacy@clearcraftlabs|support@clearcraftlabs/)
    expect(html, p).toContain(COMPANY.email)
  }
})
