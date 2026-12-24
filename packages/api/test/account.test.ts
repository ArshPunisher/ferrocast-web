import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  accountIsPro,
  accountName,
  accountPlanLine,
  sessionLine,
  webAccountApi,
  type AccountView,
} from '../src/account'
import { FerroClient } from '../src/client'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

afterEach(() => {
  vi.useRealTimers()
})

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

describe('account words', () => {
  const pro: AccountView = {
    state: 'signed_in',
    account: {
      id: 'ac_1',
      email: 'kabir@x.com',
      name: null,
      avatar_url: null,
      created_at: 0,
      providers: ['email'],
    },
    pro: {
      active: true,
      plan: 'yearly',
      source: 'subscription',
      status: 'active',
      subscription_id: 's',
      current_end: 1,
      access_until: 1,
      renews: true,
      cancel_at_period_end: false,
    },
  }
  it('names the plan and the person', () => {
    expect(accountIsPro(pro)).toBe(true)
    expect(accountPlanLine(pro)).toBe('Pro, yearly')
    expect(accountPlanLine({ state: 'signed_in' })).toBe('Free plan')
    expect(accountIsPro({ ...pro, state: 'signed_out' })).toBe(false)
    expect(accountName(pro.account)).toBe('kabir')
    expect(accountName({ name: '  Kabir Sethi ', email: 'k@x.com' })).toBe('Kabir Sethi')
    expect(sessionLine({ kind: 'app', label: 'Studio PC' })).toBe('Ferrocast app, Studio PC')
    expect(sessionLine({ kind: 'web', label: '' })).toBe('Web browser')
  })
})

describe('webAccountApi', () => {
  it('reads the cookie session and sends its CSRF token on writes', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = []
    const api = webAccountApi('https://remote.example', async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/v1/account'))
        return json(200, { account: { email: 'a@b.c' }, csrf_token: 'tok' })
      return json(204, undefined)
    })
    const v = await api.status()
    expect(v.state).toBe('signed_in')
    expect('csrf_token' in v).toBe(false)
    expect(api.csrfToken()).toBe('tok')
    await api.signOut(true)
    const out = calls[1]
    expect(out?.url).toBe('https://remote.example/v1/account/logout')
    expect((out?.init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('tok')
    expect(out?.init?.body).toBe('{"everywhere":true}')
    expect(out?.init?.credentials).toBe('include')
  })

  it('maps 401, a disabled account and a relay without accounts', async () => {
    const answer = (status: number, code: string) =>
      webAccountApi('https://r.x', async () =>
        json(status, { error: { code, message: 'm', hint: 'h' } }),
      )
    expect((await answer(401, 'signed_out').status()).state).toBe('signed_out')
    const d = await answer(403, 'account_disabled').status()
    expect(d.state).toBe('disabled')
    expect(d.error?.message).toBe('m')
    expect((await answer(404, 'not_found').status()).state).toBe('off')
    await expect(answer(503, 'storage').status()).rejects.toMatchObject({ status: 503 })
  })

  it('sends people to the relay’s sign-in page, back to /app/', async () => {
    const api = webAccountApi('https://remote.example/', async () => json(200, {}))
    expect((await api.signIn()).url).toBe('https://remote.example/login/?next=%2Fapp%2F')
  })
})

describe('webAccountApi billing', () => {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  const make = (answer: unknown, status = 200) =>
    webAccountApi('https://relay.example', async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/v1/account')) return json(200, { csrf_token: 'tok' })
      return json(status, answer)
    })

  it('prices() reads GET /v1/pro/prices and keeps the gateways', async () => {
    calls.length = 0
    const api = make({
      prices: { currency: 'INR', monthly: 39900, yearly: 399900 },
      recommended_gateway: 'dodo',
      gateways: {
        dodo: { available: true, currency: 'USD', prices: null },
        paddle: { available: false, currency: 'USD', prices: null },
      },
    })
    const r = await api.prices()
    expect(calls[0]?.url).toBe('https://relay.example/v1/pro/prices')
    expect(calls[0]?.init?.method).toBe('GET')
    expect(r.recommended_gateway).toBe('dodo')
    expect(r.gateways?.dodo?.available).toBe(true)
    expect(r.gateways?.paddle?.available).toBe(false)
  })

  it('checkout sends the plan, and the code and gateway only when given, with the CSRF token', async () => {
    calls.length = 0
    const api = make({ checkout_url: 'https://x.test/c', subscription_id: null })
    await api.status()
    await api.checkout('yearly', undefined, 'dodo')
    await api.checkout('monthly')
    const [, a, b] = calls
    expect(a?.url).toBe('https://relay.example/r/v1/pro/checkout')
    expect(JSON.parse(String(a?.init?.body))).toEqual({
      plan: 'yearly',
      gateway: 'dodo',
    })
    expect((a?.init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('tok')
    expect(JSON.parse(String(b?.init?.body))).toEqual({ plan: 'monthly' })
  })

  it('manage() posts to manage-link and makes the Razorpay path a whole https address', async () => {
    calls.length = 0
    const api = make({ gateway: 'razorpay', url: '/pro/manage/abc', expires_at: 1, urls: null })
    const r = await api.manage()
    expect(calls[0]?.url).toBe('https://relay.example/r/v1/pro/manage-link')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(r.url).toBe('https://relay.example/pro/manage/abc')
  })

  it('manage() keeps Dodo and Paddle portal pages and drops any that are not https', async () => {
    const dodoApi = make({
      gateway: 'dodo',
      url: 'https://customer.dodopayments.com/portal/123',
      expires_at: null,
      urls: null,
    })
    const dodo = await dodoApi.manage()
    expect(dodo.url).toBe('https://customer.dodopayments.com/portal/123')
    expect(dodo.urls).toBeNull()

    const api = make({
      gateway: 'paddle',
      url: 'https://customer-portal.paddle.com/a',
      expires_at: null,
      urls: {
        overview: null,
        cancel: 'javascript:alert(1)',
        update_payment_method: 'https://customer-portal.paddle.com/u',
      },
    })
    const r = await api.manage()
    expect(r.urls).toEqual({
      overview: null,
      cancel: null,
      update_payment_method: 'https://customer-portal.paddle.com/u',
    })
  })

  it('manage() refuses a page that is not https, with a plain error', async () => {
    const api = make({ url: 'http://evil.example/x', expires_at: null })
    await expect(api.manage()).rejects.toMatchObject({ code: 'unsafe_billing_link' })
  })

  it('cancel() posts to /r/v1/pro/cancel', async () => {
    calls.length = 0
    const api = make({ status: 'active', cancel_at_period_end: true })
    const v = await api.cancel()
    expect(calls[0]?.url).toBe('https://relay.example/r/v1/pro/cancel')
    expect(v.cancel_at_period_end).toBe(true)
  })
})

describe('demo account', () => {
  it('signs in through the "browser", lists devices, signs out', async () => {
    const e = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const c = new FerroClient({ base: 'http://127.0.0.1:47820', token: DEMO_TOKEN, fetch: e.fetch })
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_out')
    await expect(c.request('GET', '/api/v1/pro/account/sessions')).rejects.toMatchObject({
      status: 401,
    })
    e.setAccount('signed_in')
    const v = await c.request<AccountView>('GET', '/api/v1/pro/account')
    expect(v.state).toBe('signed_in')
    expect(v.plan).toBe('free')
    const s = await c.request<{ sessions: { id: string }[] }>('GET', '/api/v1/pro/account/sessions')
    expect(s.sessions).toHaveLength(3)
    await c.request('DELETE', '/api/v1/pro/account/sessions/se_phone')
    await expect(
      c.request('DELETE', '/api/v1/pro/account/sessions/se_phone'),
    ).rejects.toMatchObject({ status: 404 })
    await expect(c.request('POST', '/api/v1/pro/account/sign-in', {})).rejects.toMatchObject({
      status: 409,
    })
    await c.request('POST', '/api/v1/pro/account/sign-out', { everywhere: false })
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_out')
    e.dispose()
  })

  it('keeps waiting for the browser as long as it is told to, and Cancel ends the wait', async () => {
    // A test that cancels the wait must not race the demo's own 1.2 s answer.
    const e = new DemoEngine({ autoplay: false, latencyMs: 0, signInMs: 60_000 })
    const c = new FerroClient({ base: 'http://127.0.0.1:47820', token: DEMO_TOKEN, fetch: e.fetch })
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await new Promise((r) => setTimeout(r, 1500))
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('pending')
    await c.request('POST', '/api/v1/pro/account/sign-in/cancel', {})
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_out')
    e.dispose()
  })

  it('manual sign-in mode holds pending until setAccount("signed_in") is called', async () => {
    vi.useFakeTimers()
    const e = new DemoEngine({ autoplay: false, latencyMs: 0, accountSignIn: 'manual' })
    const c = new FerroClient({ base: 'http://127.0.0.1:47820', token: DEMO_TOKEN, fetch: e.fetch })
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await vi.advanceTimersByTimeAsync(10_000)
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('pending')
    e.setAccount('signed_in')
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_in')
    e.dispose()
  })

  it('cancelling or resetting sign-in cancels and versions the old auto-complete timer', async () => {
    vi.useFakeTimers()
    const e = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const c = new FerroClient({ base: 'http://127.0.0.1:47820', token: DEMO_TOKEN, fetch: e.fetch })

    // Cancel at 1000 ms, start a fresh sign-in immediately: at 1500 ms the old 1200 ms timer must not fire.
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await vi.advanceTimersByTimeAsync(1000)
    await c.request('POST', '/api/v1/pro/account/sign-in/cancel', {})
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_out')
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await vi.advanceTimersByTimeAsync(500)
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('pending')
    await vi.advanceTimersByTimeAsync(800)
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_in')

    // Same across setup() reset:
    e.setAccount('signed_out')
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await vi.advanceTimersByTimeAsync(1000)
    e.setAccount('signed_out')
    await c.request('POST', '/api/v1/pro/account/sign-in', {})
    await vi.advanceTimersByTimeAsync(500)
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('pending')
    await vi.advanceTimersByTimeAsync(800)
    expect((await c.request<AccountView>('GET', '/api/v1/pro/account')).state).toBe('signed_in')
    e.dispose()
  })
})
