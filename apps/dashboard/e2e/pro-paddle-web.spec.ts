import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type Route } from '@playwright/test'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { settled } from './helpers'

// Plans and Account on the web host (the dashboard served by the relay), in a real browser.
// The relay is faked at the network: `window.__FERROCAST__.remote` is set the way the host
// sets it, and every `/v1/…` and `/r/v1/…` call is answered here, so the pages run their real
// web path (session cookie + CSRF, `/r/v1/pro/checkout`, `manage-link`, `cancel`).

const INR = { currency: 'INR', monthly: 39_900, yearly: 399_900 }
const USD = { currency: 'USD', monthly: 1_300, yearly: 12_900 }
const PRICES = {
  sales_open: true,
  prices: INR,
  country: 'US',
  recommended_gateway: 'dodo',
  gateways: {
    razorpay: { available: true, currency: 'INR', prices: INR },
    dodo: { available: true, currency: 'USD', prices: USD },
    paddle: { available: false, currency: 'USD', prices: USD },
  },
}
const ACCOUNT = {
  account: {
    id: 'ac_1',
    email: 'noor@example.com',
    name: 'Noor',
    avatar_url: null,
    created_at: 0,
    providers: ['email'],
  },
  csrf_token: 'csrf1',
  pcs: 1,
  stale: false,
  error: null,
  session: { id: 'se_1', kind: 'web', label: 'Chrome', expires_at: Date.now() + 86_400_000 },
}
const FREE = { ...ACCOUNT, plan: 'free', pro: null }
const PAID = {
  ...ACCOUNT,
  plan: 'pro',
  pro: {
    active: true,
    source: 'subscription',
    plan: 'yearly',
    status: 'active',
    subscription_id: 'sub_01webdodo',
    current_end: Date.now() + 100 * 86_400_000,
    access_until: Date.now() + 103 * 86_400_000,
    renews: true,
    cancel_at_period_end: false,
    gateway: 'dodo',
    currency: 'USD',
  },
}
const PAID_PADDLE = {
  ...PAID,
  pro: {
    ...PAID.pro,
    subscription_id: 'sub_01webpaddle',
    gateway: 'paddle',
  },
}

interface Call {
  method: string
  path: string
  body: Record<string, unknown> | null
  csrf: string | null
}

/** The web host's relay, answered here. `account` can change while the page runs. */
async function relay(
  page: Page,
  state: { account: object; prices?: object },
): Promise<{ calls: Call[] }> {
  const calls: Call[] = []
  const engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
  page.on('close', () => engine.dispose())
  await page.addInitScript(() => {
    window.__FERROCAST__ = { api: `${location.origin}/r`, remote: true }
    // A device token, as after opening the PC once; the pages under test never use it.
    localStorage.setItem(
      'fc-remote',
      JSON.stringify({ api: `${location.origin}/r`, token: 'fcr_dv_1.s' }),
    )
  })
  await page.route('**/r/**', (route) => answer(route))
  await page.route('**/v1/account**', (route) => answer(route))
  await page.route('**/v1/pro/prices', (route) => answer(route))
  const answer = async (route: Route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const raw = req.postData()
    calls.push({
      method: req.method(),
      path,
      body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
      csrf: req.headers()['x-csrf-token'] ?? null,
    })
    const json = (b: unknown, status = 200) => route.fulfill({ status, json: b })
    if (path === '/v1/account') return json(state.account)
    if (path === '/v1/account/sessions') return json({ sessions: [] })
    if (path === '/v1/pro/prices') return json(state.prices ?? PRICES)
    if (path === '/r/v1/pro/checkout') {
      const gw = (req.postDataJSON() as { gateway?: string }).gateway ?? 'razorpay'
      return json({
        gateway: gw,
        checkout_url:
          gw === 'dodo'
            ? 'https://checkout.dodopayments.com/session_web_1'
            : gw === 'paddle'
              ? 'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_web_1'
              : 'https://rzp.io/l/web_1',
        subscription_id: null,
        transaction_id: gw === 'paddle' ? 'txn_web_1' : null,
        plan: 'yearly',
        amount: gw === 'razorpay' ? 399_900 : 12_900,
        currency: gw === 'razorpay' ? 'INR' : 'USD',
      })
    }
    if (path === '/r/v1/pro/manage-link') {
      const proGw = (state.account as { pro?: { gateway?: string } }).pro?.gateway
      if (proGw === 'paddle')
        return json({
          gateway: 'paddle',
          url: 'https://customer-portal.paddle.com/x/overview',
          urls: {
            overview: 'https://customer-portal.paddle.com/x/overview',
            cancel: null,
            update_payment_method: 'https://customer-portal.paddle.com/x/payment-method',
          },
          expires_at: null,
        })
      return json({
        gateway: 'dodo',
        url: 'https://customer.dodopayments.com/x/overview',
        urls: null,
        expires_at: null,
      })
    }
    if (path === '/r/v1/pro/cancel') {
      const pro = { ...(PAID.pro as object), cancel_at_period_end: true, renews: false }
      state.account = { ...PAID, pro }
      return json(pro)
    }
    if (path === '/r/v1/pcs') return json({ pcs: [] })
    if (path === '/r/v1/ticket') return json({ ticket: 't', expires_at: Date.now() + 60_000 })
    if (path.startsWith('/r/api/v1/')) {
      // The streaming PC behind the relay: the demo engine answers as it would.
      const r = await engine.fetch(`${engine.base}${path.slice(2)}${new URL(req.url()).search}`, {
        method: req.method(),
        headers: { Authorization: `Bearer ${DEMO_TOKEN}`, 'Content-Type': 'application/json' },
        ...(raw ? { body: raw } : {}),
      })
      return route.fulfill({
        status: r.status,
        contentType: 'application/json',
        body: await r.text(),
      })
    }
    if (path === '/r/v1/me')
      return json({
        device_id: 'dv_1',
        name: 'Noor',
        role: 'owner',
        expires_at: Date.now() + 86_400_000,
        pc_online: true,
      })
    return json({ error: { code: 'not_found', message: 'Not here.', hint: null } }, 404)
  }
  return { calls }
}

async function popups(page: Page) {
  await page.context().route('https://**/*', (r) => r.fulfill({ body: '<title>x</title>' }))
}

test.describe('Plans on the web host', () => {
  test('US$ first for a visitor abroad: the real web calls, with the session and CSRF', async ({
    page,
    context,
  }) => {
    await popups(page)
    const { calls } = await relay(page, { account: FREE })
    await page.goto('./#/plans')
    const aside = page.locator('aside[aria-labelledby="plans-choose"]')
    await expect(aside).toContainText('US$129')
    await expect(aside).toContainText('Billed in US$ through Dodo Payments')
    await expect(aside.getByText('Have a code?')).toHaveCount(0)
    await expect(aside).not.toContainText(/Razorpay|Paddle|₹\d/)
    const popup = context.waitForEvent('page')
    await aside.getByTestId('plans-continue').click()
    const opened = await popup
    expect(opened.url()).toBe('https://checkout.dodopayments.com/session_web_1')
    await opened.close()
    await expect(aside.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    const checkout = calls.find((c) => c.path === '/r/v1/pro/checkout')!
    expect(checkout.method).toBe('POST')
    expect(checkout.body).toMatchObject({ plan: 'yearly', gateway: 'dodo' })
    expect(checkout.csrf).toBe('csrf1')
    // The real web page keeps the waiting screen through a reload.
    await page.reload()
    await expect(aside.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await settled(page)
    const a11y = await new AxeBuilder({ page }).include('aside').analyze()
    expect(a11y.violations).toEqual([])
  })
  test('Check payment status shows a real error on 503 and Try again within 3 s retries', async ({
    page,
    context,
  }) => {
    await popups(page)
    await page.addInitScript(() => localStorage.setItem('fc.international', '1'))
    const state = { account: FREE as object }
    await relay(page, state)
    await page.goto('./?international=1#/plans')
    const aside = page.locator('aside[aria-labelledby="plans-choose"]')
    const popup = context.waitForEvent('page')
    await aside.getByTestId('plans-continue').click()
    await (await popup).close()
    await expect(aside.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()

    let failAccount = true
    await page.route('**/v1/account', (r) => {
      if (failAccount) {
        return r.fulfill({
          status: 503,
          json: { error: { code: 'billing_unavailable', message: 'Down.', hint: null } },
        })
      }
      return r.fulfill({ status: 200, json: state.account })
    })
    await aside.getByRole('button', { name: 'Check payment status' }).click()
    await expect(aside.getByRole('alert')).toContainText('Billing is offline for now.')
    await expect(aside).not.toContainText('Payment hasn’t come through yet')

    failAccount = false
    await aside.getByRole('button', { name: 'Try again' }).click()
    await expect(aside).toContainText('Payment hasn’t come through yet')
    await expect(aside.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('Plans on the web host: the switch and what is remembered', () => {
  test('the ₹/US$ pick stays after a reload', async ({ page }) => {
    await relay(page, { account: FREE })
    await page.goto('./#/plans')
    const aside = page.locator('aside[aria-labelledby="plans-choose"]')
    await expect(aside).toContainText('US$129')
    await aside.getByTestId('gateway-switch').click()
    await expect(aside).toContainText('₹3,999')
    await page.reload()
    await expect(aside).toContainText('₹3,999')
    await expect(aside).toContainText('Billed in INR through Razorpay')
    await expect(aside.getByTestId('gateway-switch')).toHaveText(
      'Outside India? Pay in US$ (cards & wallets)',
    )
  })

  test('when no US$ gateway is set up on the relay: ₹ only and no switch', async ({
    page,
    context,
  }) => {
    await popups(page)
    const { calls } = await relay(page, {
      account: FREE,
      prices: {
        sales_open: true,
        prices: INR,
        country: 'US',
        recommended_gateway: 'razorpay',
        gateways: {
          razorpay: { available: true, currency: 'INR', prices: INR },
          dodo: { available: false, currency: 'USD', prices: USD },
          paddle: { available: false, currency: 'USD', prices: USD },
        },
      },
    })
    await page.goto('./#/plans')
    const aside = page.locator('aside[aria-labelledby="plans-choose"]')
    await expect(aside).toContainText('₹3,999')
    await expect(aside).not.toContainText(/US\$|Dodo|Paddle/)
    await expect(aside.getByTestId('gateway-switch')).toHaveCount(0)
    const popup = context.waitForEvent('page')
    await aside.getByTestId('plans-continue').click()
    await (await popup).close()
    await expect(aside.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    const checkout = calls.find((c) => c.path === '/r/v1/pro/checkout')!
    expect(checkout.body).toEqual({ plan: 'yearly', gateway: 'razorpay' })
  })
})

test.describe('Account billing on the web host', () => {
  const bill = (page: Page) => page.locator('section[aria-labelledby="acct-billing"]')

  test('a Dodo customer can manage and cancel renewal', async ({ page, context }) => {
    await popups(page)
    const { calls } = await relay(page, { account: PAID })
    await page.goto('./#/account')
    const b = bill(page)
    await expect(b).toContainText(
      'Dodo Payments emails each receipt. Update your card or cancel in the billing portal.',
    )
    const popup = context.waitForEvent('page')
    await b.getByRole('button', { name: 'Manage billing' }).click()
    const p = await popup
    expect(p.url()).toBe('https://customer.dodopayments.com/x/overview')
    await p.close()
    const manage = calls.find((c) => c.path === '/r/v1/pro/manage-link')!
    expect(manage.method).toBe('POST')
    expect(manage.csrf).toBe('csrf1')

    await b.getByRole('button', { name: 'Cancel renewal' }).click()
    const dlg = page.getByRole('dialog', { name: 'Stop renewing Pro?' })
    await dlg.getByRole('button', { name: 'Stop renewing' }).click()
    await expect(b.getByTestId('renewal-stopped')).toContainText(
      'Renewal stopped. Pro stays on until',
    )
    expect(calls.some((c) => c.path === '/r/v1/pro/cancel' && c.method === 'POST')).toBe(true)
    await settled(page)
    const a11y = await new AxeBuilder({ page })
      .include('section[aria-labelledby="acct-billing"]')
      .analyze()
    expect(a11y.violations).toEqual([])
  })

  test('a legacy Paddle customer still manages billing with Paddle wording', async ({
    page,
    context,
  }) => {
    await popups(page)
    await relay(page, { account: PAID_PADDLE })
    await page.goto('./#/account')
    const b = bill(page)
    await expect(b).toContainText('Paddle emails each invoice.')
    const popup = context.waitForEvent('page')
    await b.getByRole('button', { name: 'Manage billing' }).click()
    const p = await popup
    expect(p.url()).toBe('https://customer-portal.paddle.com/x/overview')
    await p.close()
  })

  test('a session that has ended says how to sign back in', async ({ page }) => {
    await relay(page, { account: PAID })
    await page.route('**/r/v1/pro/manage-link', (r) =>
      r.fulfill({
        status: 401,
        json: { error: { code: 'unauthorized', message: 'Sign in again.', hint: null } },
      }),
    )
    await page.goto('./#/account')
    const b = bill(page)
    await b.getByRole('button', { name: 'Manage billing' }).click()
    await expect(b.getByRole('alert')).toContainText('Your sign-in has ended.')
    await expect(b.getByRole('alert')).toContainText('Sign in again, then try once more.')
    await expect(b.getByRole('alert')).not.toContainText('Ferrocast app')
  })

  test('past due on web uses access_until instead of expired current_end, and paused keeps Manage billing', async ({
    page,
  }) => {
    const past = Date.UTC(2025, 0, 10, 12)
    const grace = Date.UTC(2027, 5, 20, 12)
    const state = {
      account: {
        ...PAID,
        pro: {
          ...PAID.pro,
          status: 'past_due',
          current_end: past,
          access_until: grace,
          renews: true,
        },
      },
    }
    await relay(page, state)
    await page.goto('./#/account')
    const b = bill(page)
    await expect(b.getByTestId('past-due')).toContainText('2027')
    await expect(b).not.toContainText('Renews')
    await expect(b).not.toContainText('2025')
    await expect(b).toContainText('2027')

    state.account = {
      ...PAID,
      plan: 'free',
      pro: {
        ...PAID.pro,
        active: false,
        status: 'paused',
        current_end: past,
        access_until: past,
        renews: false,
      },
    }
    await page.reload()
    await expect(b.getByTestId('paused-plan')).toContainText('Pro is paused.')
    await expect(b).not.toContainText('Renews')
    await expect(b.getByRole('button', { name: 'Manage billing' })).toBeVisible()
  })
})
