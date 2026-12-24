import { afterEach, describe, expect, it } from 'vitest'
import { NO_PRO_FEATURES, proApi, proPanelState, rupeesFromPaise, type ProView } from '../src/pro'
import { DemoEngine, DEMO_TOKEN } from '../src/demo'
import { FerroClient } from '../src/client'

describe('rupeesFromPaise', () => {
  it('shows whole rupees without paise', () => {
    expect(rupeesFromPaise(19900)).toBe('₹199')
    expect(rupeesFromPaise(199900)).toBe('₹1,999')
  })

  it('keeps paise when the price is not a whole rupee', () => {
    expect(rupeesFromPaise(19950)).toBe('₹199.50')
  })
})

const view = (over: Partial<ProView> = {}): ProView => ({
  active: false,
  pro: false,
  status: 'none',
  plan: null,
  subscription_id: null,
  current_end: null,
  access_until: null,
  cancel_at_period_end: false,
  refunded: false,
  installs: 0,
  sales_open: false,
  prices: null,
  checked_at: 0,
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

describe('proPanelState', () => {
  it('hides Pro panels while Pro is off sale and this install has none', () => {
    expect(proPanelState(view())).toBe('hidden')
    expect(proPanelState(null), 'still loading').toBe('hidden')
  })

  it('shows one calm line when Pro is on sale, the feature when Pro', () => {
    expect(proPanelState(view({ sales_open: true }))).toBe('locked')
    expect(proPanelState(view({ active: true }))).toBe('open')
    expect(proPanelState(view({ active: true, sales_open: true }))).toBe('open')
  })

  it('hides a feature this relay does not have, even for Pro', () => {
    const pro = view({ active: true })
    expect(proPanelState(pro, 'history')).toBe('hidden')
    const withHistory = view({ active: true, features: { ...NO_PRO_FEATURES, history: true } })
    expect(proPanelState(withHistory, 'history')).toBe('open')
    expect(proPanelState(withHistory, 'tts')).toBe('hidden')
  })

  it('uses active (offline grace included), not what the relay last said', () => {
    expect(proPanelState(view({ pro: true, active: false }))).toBe('hidden')
  })
})

describe('demo Pro', () => {
  let engine: DemoEngine | null = null
  afterEach(() => {
    engine?.dispose()
    engine = null
  })
  const status = (e: DemoEngine) =>
    proApi(new FerroClient({ base: e.base, token: DEMO_TOKEN, fetch: e.fetch })).status()

  it('is honest by default: off sale, not Pro, no features, no quotas', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const p = await status(engine)
    expect(p.sales_open).toBe(false)
    expect(p.active).toBe(false)
    expect(p.features).toEqual(NO_PRO_FEATURES)
    expect(p.quotas).toEqual({})
  })

  it('can be put on sale, made active and given features for tests', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, pro: { salesOpen: true } })
    expect((await status(engine)).sales_open).toBe(true)
    engine.setPro({ active: true, features: true })
    const p = await status(engine)
    expect(p.active).toBe(true)
    expect(p.subscription_id).toBe('sub_DemoPro00001')
    expect(Object.values(p.features).every(Boolean)).toBe(true)
    engine.setPro({ active: false, features: false })
    const off = await status(engine)
    expect(off.active).toBe(false)
    expect(off.features).toEqual(NO_PRO_FEATURES)
  })
})

describe('demo Pro: two ways to pay', () => {
  let engine: DemoEngine | null = null
  afterEach(() => {
    engine?.dispose()
    engine = null
  })
  const api = (e: DemoEngine) =>
    proApi(new FerroClient({ base: e.base, token: DEMO_TOKEN, fetch: e.fetch }))

  it('offers ₹ first in India and US$ elsewhere (Dodo default, Paddle unavailable), with the INR top level unchanged', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, pro: { salesOpen: true } })
    const india = await api(engine).status()
    expect(india.prices).toEqual({ currency: 'INR', monthly: 39_900, yearly: 399_900 })
    expect(india.recommended_gateway).toBe('razorpay')
    expect(india.gateways?.dodo?.prices).toEqual({
      currency: 'USD',
      monthly: 1_300,
      yearly: 12_900,
    })
    expect(india.gateways?.paddle?.available).toBe(false)
    engine.setPro({ country: 'US' })
    const abroad = await api(engine).status()
    expect(abroad.recommended_gateway).toBe('dodo')
    expect(abroad.prices?.currency, 'older apps still read ₹').toBe('INR')

    // Falls back to Paddle when Dodo is off and Paddle is on, then Razorpay when neither is on.
    engine.setPro({ dodo: false, paddle: true })
    expect((await api(engine).status()).recommended_gateway).toBe('paddle')
    engine.setPro({ paddle: false })
    expect((await api(engine).status()).recommended_gateway).toBe('razorpay')
  })

  it('an older relay has no gateways and no new fields', async () => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { salesOpen: true, legacy: true },
    })
    const p = await api(engine).status()
    expect(p.gateways).toBeUndefined()
    expect(p.recommended_gateway).toBeUndefined()
    expect(p.gateway).toBeUndefined()
  })

  it('a Dodo checkout has no subscription yet, uses *.dodopayments.com, and rejects discount codes with code_not_supported', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, pro: { salesOpen: true } })
    const a = api(engine)
    await expect(
      a.checkout('monthly', 'me@example.com', 'DEMO-SAVE20', 'dodo'),
    ).rejects.toMatchObject({ status: 422, code: 'code_not_supported' })
    const r = await a.checkout('yearly', 'me@example.com', undefined, 'dodo')
    expect(r).toMatchObject({
      gateway: 'dodo',
      subscription_id: null,
      currency: 'USD',
      amount: 12_900,
    })
    expect(new URL(r.checkout_url).hostname).toMatch(/\.dodopayments\.com$/)
    expect((await a.status()).status).toBe('none')
    engine.setPro({ paid: true })
    const p = await a.status()
    expect(p).toMatchObject({ active: true, gateway: 'dodo', currency: 'USD' })
  })

  it('a Paddle checkout has no subscription yet and leaves the status alone until paid', async () => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { salesOpen: true, dodo: false, paddle: true },
    })
    const a = api(engine)
    const r = await a.checkout('yearly', 'me@example.com', undefined, 'paddle')
    expect(r).toMatchObject({
      gateway: 'paddle',
      subscription_id: null,
      transaction_id: 'txn_demo_01',
      currency: 'USD',
      amount: 12_900,
    })
    expect((await a.status()).status).toBe('none')
    engine.setPro({ paid: true })
    const p = await a.status()
    expect(p).toMatchObject({ active: true, gateway: 'paddle', currency: 'USD' })
  })

  it('a Paddle checkout with the demo code charges the discounted US$ price it quoted', async () => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { salesOpen: true, dodo: false, paddle: true },
    })
    const a = api(engine)
    const quote = await a.redeem('demo-save20')
    if (quote.kind !== 'discount') throw new Error('expected a discount')
    const usd = quote.by_currency?.USD?.prices.monthly.amount
    expect(usd).toBe(1_040)
    const r = await a.checkout('monthly', 'me@example.com', 'DEMO-SAVE20', 'paddle')
    expect(r.amount).toBe(usd)
    expect(r).toMatchObject({ code_applied: true, list_amount: 1_300 })
    const plain = await a.checkout('monthly', 'me@example.com', undefined, 'paddle')
    expect(plain.amount).toBe(1_300)
    const yearly = await a.checkout('yearly', 'me@example.com', 'DEMO-SAVE20', 'paddle')
    expect(yearly.amount).toBe(12_900)
  })

  it('without a gateway the checkout is Razorpay, as for every older app', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, pro: { salesOpen: true } })
    const a = api(engine)
    const r = await a.checkout('monthly', 'me@example.com')
    expect(r).toMatchObject({ gateway: 'razorpay', currency: 'INR', amount: 39_900 })
    expect((await a.status()).status).toBe('created')
  })

  it('refuses an unknown gateway, and Dodo or Paddle when down or off', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, pro: { salesOpen: true } })
    const a = api(engine)
    await expect(
      a.checkout('yearly', 'me@example.com', undefined, 'stripe' as never),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_gateway' })
    engine.setPro({ dodoDown: true })
    await expect(a.checkout('yearly', 'me@example.com', undefined, 'dodo')).rejects.toMatchObject({
      status: 502,
      code: 'dodo_unavailable',
    })
    engine.setPro({ paddle: true, paddleDown: true })
    await expect(a.checkout('yearly', 'me@example.com', undefined, 'paddle')).rejects.toMatchObject(
      { status: 502, code: 'paddle_unavailable' },
    )
  })

  it('manage gives Dodo or Paddle portal URLs, or Razorpay’s own page with an expiry', async () => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { salesOpen: true, active: true, gateway: 'dodo' },
    })
    const dodo = await api(engine).manage()
    expect(dodo.gateway).toBe('dodo')
    expect(dodo.expires_at).toBeNull()
    expect(new URL(dodo.url).hostname).toMatch(/\.dodopayments\.com$/)
    engine.setPro({ active: false })
    engine.setPro({ active: true, gateway: 'paddle' })
    const paddle = await api(engine).manage()
    expect(paddle.gateway).toBe('paddle')
    expect(paddle.expires_at).toBeNull()
    expect(paddle.urls?.update_payment_method).toMatch(/^https:\/\//)
    engine.setPro({ active: false })
    engine.setPro({ active: true, gateway: 'razorpay' })
    const rzp = await api(engine).manage()
    expect(rzp.gateway).toBe('razorpay')
    expect(rzp.expires_at).toBeGreaterThan(Date.now())
  })

  it('past due can still be stopped, and restore takes any gateway sub_ id', async () => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { active: true, gateway: 'dodo' },
    })
    engine.setPro({ pastDue: true })
    const a = api(engine)
    const pastDueStatus = await a.status()
    expect(pastDueStatus.status).toBe('past_due')
    expect(pastDueStatus.current_end!).toBeLessThan(Date.now())
    expect(pastDueStatus.access_until!).toBeGreaterThan(Date.now())
    expect((await a.cancel()).cancel_at_period_end).toBe(true)

    engine.setPro({ pastDue: false })
    const cleared = await a.status()
    expect(cleared.status).toBe('active')
    expect(cleared.gateway).toBe('dodo')
    expect(cleared.plan).toBe('monthly')
    expect(cleared.cancel_at_period_end).toBe(true)
    expect(cleared.current_end!).toBeGreaterThan(Date.now())
    expect(cleared.access_until!).toBeGreaterThan(Date.now())

    engine.setPro({ active: false })
    const vDodo = await a.restore('sub_01demododo00000001', 'me@example.com')
    expect(vDodo).toMatchObject({ active: true, gateway: 'dodo' })

    engine.setPro({ active: false })
    const v = await a.restore('sub_01demopaddle00000001', 'me@example.com')
    expect(v).toMatchObject({ active: true, gateway: 'paddle' })
  })
})
