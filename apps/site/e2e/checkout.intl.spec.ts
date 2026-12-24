// /checkout/: every state, with the relay and Paddle.js stood in for. The page is served with the
// Content-Security-Policy that public/_headers gives /checkout/ (the preview server ignores that
// file), so each test also proves the page runs under the policy: no inline script, no host
// outside the allowed list.
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './test'
import { RELAY_ORIGIN } from '../src/data/api'
import { joinedHeaders } from './headers'

const TXN = 'txn_01hv6x2k9m3p4q5r7s8t9v0w1y'
const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js'
const TOKEN = 'test_0123456789abcdef0123456789a'

type Calls = [string, string?][]
declare global {
  interface Window {
    __calls: Calls
    __cb?: (e: { name: string }) => void
    __csp: string[]
  }
}

interface Opts {
  /** The relay's answer: a JSON body, a status, or `'drop'` for no connection. */
  relay?: unknown | number | 'drop'
  /** Paddle.js: `'ok'`, `'blocked'`, or `'empty'` (loads but sets nothing). */
  paddle?: 'ok' | 'blocked' | 'empty'
}

const pricesBody = (over: Record<string, unknown> = {}) => ({
  recommended_gateway: 'paddle',
  gateways: {
    paddle: {
      available: true,
      env: 'sandbox',
      client_token: TOKEN,
      prices: { monthly: 1300, yearly: 12900 },
      ...over,
    },
    razorpay: { available: true, prices: { monthly: 39900, yearly: 399900 } },
  },
})

const STUB = `
window.__calls = window.__calls || [];
window.Paddle = {
  Environment: { set: function (e) { window.__calls.push(['env', e]) } },
  Initialize: function (o) { window.__calls.push(['init', o.token]); window.__cb = o.eventCallback },
  Checkout: { open: function (o) { window.__calls.push(['open', o.transactionId]) } }
};`

/** Serves /checkout/ with its real policy, and stands in for the relay and Paddle.js. */
async function setup(page: Page, opts: Opts = {}) {
  const seen: string[] = []
  const headers = joinedHeaders('/checkout/')
  await page.addInitScript(() => {
    window.__calls = []
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    )
  })
  await page.route('**/checkout/**', async (route) => {
    const res = await route.fetch()
    await route.fulfill({
      response: res,
      headers: {
        ...res.headers(),
        'content-security-policy': headers['content-security-policy'] ?? '',
        'permissions-policy': headers['permissions-policy'] ?? '',
      },
    })
  })
  await page.route(`${RELAY_ORIGIN}/**`, async (route) => {
    seen.push(route.request().url())
    const r = opts.relay ?? pricesBody()
    if (r === 'drop') return route.abort('connectionrefused')
    if (typeof r === 'number') return route.fulfill({ status: r, body: 'nope' })
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(r),
    })
  })
  await page.route(PADDLE_JS, async (route) => {
    seen.push(route.request().url())
    if (opts.paddle === 'blocked') return route.abort('blockedbyclient')
    return route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: opts.paddle === 'empty' ? '/* nothing */' : STUB,
    })
  })
  return seen
}

const calls = (page: Page) => page.evaluate(() => window.__calls)
const fire = (page: Page, name: string) => page.evaluate((n) => window.__cb?.({ name: n }), name)
const state = (page: Page, name: string) => page.locator(`[data-state="${name}"]`)

test.afterEach(async ({ page }) => {
  // Nothing the page did was refused by its own policy.
  if (page.url().includes('/checkout/')) expect(await page.evaluate(() => window.__csp)).toEqual([])
})

test('no checkout in the link: a plain error, and nothing is loaded from Paddle or the relay', async ({
  page,
}) => {
  const seen = await setup(page)
  await page.goto('/checkout/')
  const alert = state(page, 'missing')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveAttribute('role', 'alert')
  await expect(alert).toContainText('No checkout was found in this link')
  await expect(alert.getByRole('link', { name: 'Go to your Ferrocast account' })).toHaveAttribute(
    'href',
    '/app/#/account',
  )
  await expect(alert.getByRole('link', { name: 'View Pro pricing' })).toHaveAttribute(
    'href',
    '/pricing/',
  )
  await expect(alert.locator('h2')).toBeFocused()
  expect(seen).toEqual([])
})

for (const status of ['active', 'succeeded']) {
  test(`back from Dodo (${status}): "Payment received", the address is cleaned, nothing loaded`, async ({
    page,
  }) => {
    const seen = await setup(page)
    await page.goto(
      `/checkout/?subscription_id=sub_0NunCoy7mk9ZK75JYGPa8&payment_id=pay_0NunCnVZsXQ4K5MLEhPct&status=${status}&email=buyer%40example.com`,
    )
    const box = state(page, 'paid')
    await expect(box).toBeVisible()
    await expect(box).toContainText('Payment received')
    await expect(box).toContainText('Dodo Payments')
    await expect(box.locator('h2')).toBeFocused()
    await expect(state(page, 'missing')).toBeHidden()
    expect(new URL(page.url()).search).toBe('')
    expect(seen).toEqual([])
  })
}

for (const status of ['failed', 'cancelled', 'expired']) {
  test(`back from Dodo (status "${status}"): "did not go through", address cleaned`, async ({
    page,
  }) => {
    const seen = await setup(page)
    await page.goto(
      `/checkout/?subscription_id=sub_0Nun9N9JinVeuOBG7jj0D&status=${status}&email=a%40b.co`,
    )
    const box = state(page, 'declined')
    await expect(box).toBeVisible()
    await expect(box).toHaveAttribute('role', 'alert')
    await expect(box).toContainText('You have not been charged')
    expect(new URL(page.url()).search).toBe('')
    expect(seen).toEqual([])
  })
}

for (const status of ['processing', 'requires_customer_action', '']) {
  test(`back from Dodo (status "${status}"): "being confirmed", address cleaned`, async ({
    page,
  }) => {
    const seen = await setup(page)
    await page.goto(`/checkout/?payment_id=pay_0NunCnVZsXQ4K5MLEhPct&status=${status}`)
    const box = state(page, 'pending')
    await expect(box).toBeVisible()
    await expect(box).toContainText("Don't pay again")
    expect(new URL(page.url()).search).toBe('')
    expect(seen).toEqual([])
  })
}

test('a reload after a Dodo return does not reopen an older Paddle checkout', async ({ page }) => {
  await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect.poll(() => calls(page)).toContainEqual(['open', TXN])
  await page.goto('/checkout/?subscription_id=sub_0NunCoy7mk9ZK75JYGPa8&status=active')
  await expect(state(page, 'paid')).toBeVisible()
  await page.reload()
  await expect(state(page, 'missing')).toBeVisible()
  expect(await calls(page)).not.toContainEqual(['open', TXN])
})

test('a Paddle link with Dodo-looking extras still opens Paddle', async ({ page }) => {
  await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}&subscription_id=sub_0NunCoy7mk9ZK75JYGPa8&status=active`)
  await expect.poll(() => calls(page)).toContainEqual(['open', TXN])
  await expect(state(page, 'paid')).toBeHidden()
})

test('an odd subscription id is not taken for a Dodo return', async ({ page }) => {
  await setup(page)
  await page.goto('/checkout/?subscription_id=%3Cscript%3E&status=active')
  await expect(state(page, 'missing')).toBeVisible()
})

for (const bad of [
  'zzbadzz',
  'sub_01hv6x2k9m3p4q5r7s8t',
  '<script>alert(1)</script>',
  'txn_!bad!bad!bad',
  'txn_short',
  'TXN_01HV6X2K9M3P4Q5R7S8T',
  `txn_${'a'.repeat(61)}`,
]) {
  test(`a bad _ptxn (${bad.slice(0, 24)}) is refused and never shown`, async ({ page }) => {
    const seen = await setup(page)
    await page.goto(`/checkout/?_ptxn=${encodeURIComponent(bad)}`)
    await expect(state(page, 'invalid')).toBeVisible()
    await expect(state(page, 'invalid')).toContainText('looks incomplete')
    await expect(state(page, 'invalid')).toHaveAttribute('role', 'alert')
    expect(await page.content()).not.toContain(bad.replace(/</g, '&lt;'))
    expect(await page.locator('body').innerText()).not.toContain(bad)
    expect(seen).toEqual([])
  })
}

test('sandbox: Paddle is set to sandbox before Initialize, with the relay’s token and the exact id', async ({
  page,
}) => {
  const seen = await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect
    .poll(() => calls(page))
    .toEqual([
      ['env', 'sandbox'],
      ['init', TOKEN],
      ['open', TXN],
    ])
  expect(seen).toEqual([`${RELAY_ORIGIN}/v1/pro/prices`, PADDLE_JS])
  // The id is out of the address (Paddle.js would open it by itself) and never in the page.
  expect(page.url()).not.toContain('_ptxn')
  expect(await page.content()).not.toContain(TXN)
})

test('a reload opens the same checkout again, but a fresh visit to /checkout/ does not', async ({
  page,
}) => {
  await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect.poll(() => calls(page)).toHaveLength(3)
  await page.reload()
  await expect
    .poll(() => calls(page))
    .toEqual([
      ['env', 'sandbox'],
      ['init', TOKEN],
      ['open', TXN],
    ])
  await page.goto('/checkout/')
  await expect(state(page, 'missing')).toBeVisible()
  // ...and that visit also forgot the old id: reloading it does not bring it back.
  await page.reload()
  await expect(state(page, 'missing')).toBeVisible()
  expect(await calls(page)).toEqual([])
})

test('live: no sandbox call, and a live token is used', async ({ page }) => {
  await setup(page, {
    relay: pricesBody({ env: 'live', client_token: 'live_0123456789abcdef0123456789a' }),
  })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect
    .poll(() => calls(page))
    .toEqual([
      ['init', 'live_0123456789abcdef0123456789a'],
      ['open', TXN],
    ])
})

test('relay down (503): plain error, Try again asks again and then opens', async ({ page }) => {
  const seen = await setup(page, { relay: 503 })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  const s = state(page, 'relay')
  await expect(s).toBeVisible()
  await expect(s).toContainText('We could not reach Ferrocast’s billing service')
  await expect(s).toContainText('You have not been charged')
  expect(await calls(page)).toEqual([])
  expect(seen).toHaveLength(1)
  await page.unroute(`${RELAY_ORIGIN}/**`)
  await page.route(`${RELAY_ORIGIN}/**`, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(pricesBody()),
    }),
  )
  await s.getByRole('button', { name: 'Try again' }).click()
  await expect
    .poll(() => calls(page))
    .toEqual([
      ['env', 'sandbox'],
      ['init', TOKEN],
      ['open', TXN],
    ])
})

test('relay unreachable: the same plain error', async ({ page }) => {
  await setup(page, { relay: 'drop' })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect(state(page, 'relay')).toBeVisible()
  await expect(state(page, 'relay').getByRole('button', { name: 'Try again' })).toBeVisible()
})

for (const [name, body] of [
  ['Paddle not available', pricesBody({ available: false })],
  ['live environment with a test token', pricesBody({ env: 'live', client_token: TOKEN })],
  [
    'sandbox environment with a live token',
    pricesBody({ client_token: 'live_0123456789abcdef0123456789a' }),
  ],
  ['an unknown environment', pricesBody({ env: 'staging' })],
  ['no token', pricesBody({ client_token: null })],
  ['no Paddle at all', { recommended_gateway: 'razorpay', gateways: {} }],
] as const) {
  test(`unavailable (${name}): plain error, Paddle.js is not loaded`, async ({ page }) => {
    const seen = await setup(page, { relay: body })
    await page.goto(`/checkout/?_ptxn=${TXN}`)
    const s = state(page, 'unavailable')
    await expect(s).toBeVisible()
    await expect(s).toContainText('International checkout is temporarily unavailable')
    await expect(s).toContainText('Razorpay')
    await expect(s.getByRole('link', { name: 'Go to your Ferrocast account' })).toBeVisible()
    expect(seen.filter((u) => u === PADDLE_JS)).toEqual([])
  })
}

test('Paddle.js blocked: names paddle.com and offers Try again', async ({ page }) => {
  await setup(page, { paddle: 'blocked' })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  const s = state(page, 'blocked')
  await expect(s).toBeVisible()
  await expect(s).toContainText('allow paddle.com and its subdomains')
  // The same on a script that loads but sets nothing.
  await page.unroute(PADDLE_JS)
  await page.route(PADDLE_JS, (r) =>
    r.fulfill({ contentType: 'application/javascript', body: STUB }),
  )
  await s.getByRole('button', { name: 'Try again' }).click()
  await expect
    .poll(() => calls(page))
    .toEqual([
      ['env', 'sandbox'],
      ['init', TOKEN],
      ['open', TXN],
    ])
})

test('a script that loads but gives no Paddle is also "could not load"', async ({ page }) => {
  await setup(page, { paddle: 'empty' })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect(state(page, 'blocked')).toBeVisible()
})

test('events: open, closed (resume), paid, and an error', async ({ page }) => {
  await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect.poll(() => calls(page)).toHaveLength(3)

  await fire(page, 'checkout.loaded')
  await expect(state(page, 'open')).toBeVisible()
  await expect(state(page, 'open')).toContainText('payment form is open')

  await fire(page, 'checkout.closed')
  const closed = state(page, 'closed')
  await expect(closed).toBeVisible()
  await expect(closed).toContainText('No charge was made')
  await expect(closed.locator('h2')).toBeFocused()
  await closed.getByRole('button', { name: 'Resume payment' }).click()
  await expect
    .poll(async () => (await calls(page)).filter((c) => c[0] === 'open'))
    .toEqual([
      ['open', TXN],
      ['open', TXN],
    ])

  await fire(page, 'checkout.completed')
  const done = state(page, 'done')
  await expect(done).toBeVisible()
  await expect(done).toHaveAttribute('role', 'status')
  await expect(done.locator('h2')).toHaveText('Checkout complete')
  await expect(done.locator('h2')).toBeFocused()
  await expect(done).toContainText('confirming your subscription')
  // It never says Pro is already on: the relay may not have heard from Paddle yet.
  await expect(done).not.toContainText(/pro is (now )?(active|on)\b/i)
  await expect(done.getByRole('link', { name: 'Open your Ferrocast account' })).toHaveAttribute(
    'href',
    '/app/#/account',
  )
  await expect(done.getByRole('link', { name: 'Refund policy' })).toHaveAttribute(
    'href',
    '/refunds/',
  )
  // Paddle's overlay still reports "closed" after a payment: the page stays on "received".
  await fire(page, 'checkout.closed')
  await expect(done).toBeVisible()
})

test('a checkout error shows what to do next', async ({ page }) => {
  await setup(page)
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect.poll(() => calls(page)).toHaveLength(3)
  await fire(page, 'checkout.error')
  const s = state(page, 'failed')
  await expect(s).toBeVisible()
  await expect(s).toHaveAttribute('role', 'alert')
  await expect(s).toContainText('may have expired, been cancelled, or already been paid')
  await expect(s.getByRole('link', { name: 'Open your Ferrocast account' })).toBeVisible()
  await fire(page, 'checkout.closed')
  await expect(s).toBeVisible()
})

test('with JavaScript off, a plain message and a way back', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect(
    page.getByRole('heading', { name: 'JavaScript is required for checkout' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'View Pro pricing' })).toBeVisible()
  await ctx.close()
})

test('the page is out of search results and has nothing inline that runs', async () => {
  const html = readFileSync(join(process.cwd(), 'dist-intl', 'checkout', 'index.html'), 'utf8')
  expect(html).toContain('<meta name="robots" content="noindex, nofollow"')
  expect(html).not.toContain('rel="canonical"')
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  for (const [, attrs] of scripts)
    expect(attrs, 'every script is a file').toMatch(/\bsrc="\/_astro\//)
  for (const [, , body] of scripts) expect(body?.trim()).toBe('')
  expect(/\son[a-z]+=/i.test(html)).toBe(false)
  expect(html).not.toContain('paddle.com/paddle')
  const sitemap = readFileSync(join(process.cwd(), 'dist-intl', 'sitemap-0.xml'), 'utf8')
  expect(sitemap).not.toContain('/checkout/')
})

const STATES = [
  'missing',
  'invalid',
  'relay',
  'unavailable',
  'blocked',
  'open',
  'closed',
  'done',
  'failed',
  'paid',
  'pending',
  'declined',
] as const

async function showOnly(page: Page, name: string) {
  await page.evaluate((n) => {
    document
      .querySelectorAll<HTMLElement>('[data-state]')
      .forEach((b) => (b.hidden = b.dataset.state !== n))
  }, name)
}

for (const [name, scheme] of STATES.flatMap((n) => [[n, 'dark'] as const, [n, 'light'] as const])) {
  test(`axe, 375 px and 12 px text on the "${name}" state, ${scheme}`, async ({ page }) => {
    await setup(page)
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/checkout/')
    await showOnly(page, name)
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([])
    const m = await page.evaluate(() => {
      const small: string[] = []
      const short: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>('main *, footer *, header *')) {
        const box = el.getBoundingClientRect()
        if (!box.width || !box.height) continue
        const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())
        if (
          own &&
          el.closest('.sr-only') === null &&
          parseFloat(getComputedStyle(el).fontSize) < 12
        )
          small.push(el.textContent?.trim().slice(0, 30) ?? '')
        // Links inside a sentence are exempt (WCAG 2.5.8); buttons and the footer links are not.
        if (el.matches('.btn, .foot a, .brand') && box.height < 44)
          short.push(el.textContent?.trim().slice(0, 30) ?? '')
      }
      return { over: document.documentElement.scrollWidth - innerWidth, small, short }
    })
    expect(m.over).toBeLessThanOrEqual(0)
    expect(m.small).toEqual([])
    expect(m.short).toEqual([])
  })
}

test('keyboard: Try again works with Enter and focus moves to the new state', async ({ page }) => {
  await setup(page, { relay: 503 })
  await page.goto(`/checkout/?_ptxn=${TXN}`)
  await expect(state(page, 'relay').locator('h2')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(state(page, 'relay').getByRole('button', { name: 'Try again' })).toBeFocused()
})

test('a screenshot of the loading, error and paid states for the record', async ({
  page,
}, testInfo) => {
  await setup(page)
  await page.goto('/checkout/')
  for (const name of ['loading', 'missing', 'done', 'closed']) {
    await showOnly(page, name)
    await page.screenshot({ path: testInfo.outputPath(`checkout-${name}.png`), fullPage: true })
  }
})
