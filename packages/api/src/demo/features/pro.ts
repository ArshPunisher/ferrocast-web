// Ferrocast Pro in the demo, matching the engine and relay (`crates/engine/src/pro.rs`,
// `crates/relay/src/billing`): not on sale (409 with the relay's hint), nothing to manage
// until Pro is restored, and Restore works with the demo's own subscription id.
// Honest by default: no Pro feature exists yet, so `features` are all off. `DemoProSetup`
// (`?pro=open|active&pro_features=on` in the dashboard) switches each part on for tests.
// Two ways to pay, like the relay: Razorpay in ₹ (India) and Dodo Payments in US$ (everywhere
// else, with Paddle kept as fallback). By default the visitor is in India with Razorpay and Dodo
// on; `country`, `legacy`, `dodo: false` and `paddle: true` show the other cases.

import {
  NO_PRO_FEATURES,
  type CheckoutGateway,
  type ProFeatures,
  type ProGateways,
  type ProGateway,
  type ProView,
} from '../../pro'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type Routed } from './host'

/** Restore with this id (any valid email) to see an active Pro in the demo. */
export const DEMO_PRO_SUBSCRIPTION = 'sub_DemoPro00001'
/** The same, for a Paddle subscription (its ids look like `sub_01…`). */
export const DEMO_PADDLE_SUBSCRIPTION = 'sub_01demopaddle00000001'
/** The same, for a Dodo Payments subscription (its ids look like `sub_01…`). */
export const DEMO_DODO_SUBSCRIPTION = 'sub_01demododo00000001'
const USD_PRICES = { currency: 'USD' as const, monthly: 1_300, yearly: 12_900 }
/** Redeem these in the demo: 14 days of free Pro, or 20% off the monthly plan. */
export const DEMO_GRANT_CODE = 'DEMO-FREE'
export const DEMO_DISCOUNT_CODE = 'DEMO-SAVE20'
const LAUNCH =
  'Ferrocast Pro launches after version 1. Everything Ferrocast does today is free, and stays free.'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** What the demo's Pro starts as (all off by default, like the real relay today). */
export interface DemoProSetup {
  /** `PRO_SALES_OPEN` on. */
  salesOpen?: boolean
  /** An active subscription (the restored demo one). */
  active?: boolean
  /** Every Pro feature built and configured on the "relay". */
  features?: boolean
  /** The checkout opened earlier was paid (Razorpay's webhook reached the "relay"). */
  paid?: boolean
  /** An owner's test grant (`comp_…`, no Razorpay): running, or ended. */
  testGrant?: 'active' | 'ended'
  /** A live sale: 30% off monthly, ending in 5 days. */
  sale?: boolean
  /** Where the visitor is: `IN` is offered ₹ first, anywhere else US$ first. Default `IN`. */
  country?: string | null
  /** An older relay: no `gateways`, INR only, and Razorpay for every checkout. */
  legacy?: boolean
  /** Dodo Payments set up on the "relay" (default on). Off: US$ falls back to Paddle or off. */
  dodo?: boolean
  /** Dodo Payments refuses checkouts and portal links (502 `dodo_unavailable`). */
  dodoDown?: boolean
  /** Paddle set up on the "relay" (default off). */
  paddle?: boolean
  /** Paddle refuses checkouts and portal links (502 `paddle_unavailable`). */
  paddleDown?: boolean
  /** Who bills the active subscription (`?pro=active&pro_gateway=dodo|paddle`). Default Razorpay. */
  gateway?: ProGateway | 'none'
  /** The active subscription's renewal payment failed (Paddle retries; grace until `access_until`). */
  pastDue?: boolean
  /** The active subscription is paused. */
  paused?: boolean
}

export class DemoPro {
  private state: ProView = {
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
    prices: { currency: 'INR', monthly: 39_900, yearly: 399_900 },
    gateway: null,
    currency: null,
    country: 'IN',
    recommended_gateway: 'razorpay',
    gateways: null,
    checked_at: Date.now(),
    stale: false,
    offline_grace_days: 7,
    launch_note: LAUNCH,
    warning: null,
    features: { ...NO_PRO_FEATURES },
    quotas: {},
  }

  private legacy = false
  private dodoOn = true
  private dodoDown = false
  private paddleOn = false
  private paddleDown = false
  private activeGateway: CheckoutGateway = 'razorpay'

  constructor(setup: DemoProSetup = {}) {
    this.setup(setup)
  }

  /** The gateways as the relay lists them (null for an older relay). */
  private gateways(): ProGateways | null {
    if (this.legacy) return null
    return {
      razorpay: {
        available: true,
        currency: 'INR',
        prices: this.state.prices,
        list_prices: this.state.list_prices ?? this.state.prices,
        sale: this.state.sale ?? null,
      },
      dodo: {
        available: this.dodoOn,
        currency: 'USD',
        env: 'test',
        prices: this.dodoOn ? { ...USD_PRICES } : null,
        list_prices: this.dodoOn ? { ...USD_PRICES } : null,
        sale: null,
      },
      paddle: {
        available: this.paddleOn,
        currency: 'USD',
        env: 'sandbox',
        client_token: 'test_demo_client_token',
        prices: this.paddleOn ? { ...USD_PRICES } : null,
        list_prices: this.paddleOn ? { ...USD_PRICES } : null,
        sale: null,
      },
    }
  }

  private recommendedForCountry(country: string | null): CheckoutGateway {
    if (country === 'IN') return 'razorpay'
    if (this.dodoOn) return 'dodo'
    if (this.paddleOn) return 'paddle'
    return 'razorpay'
  }

  /** Switches the demo's Pro state (tests, `?pro=` in the dashboard). */
  setup(s: DemoProSetup): void {
    if (s.salesOpen !== undefined) this.state.sales_open = s.salesOpen
    if (s.legacy !== undefined) this.legacy = s.legacy
    if (s.dodo !== undefined) this.dodoOn = s.dodo
    if (s.dodoDown !== undefined) this.dodoDown = s.dodoDown
    if (s.paddle !== undefined) this.paddleOn = s.paddle
    if (s.paddleDown !== undefined) this.paddleDown = s.paddleDown
    if (s.country !== undefined) this.state.country = s.country
    if (s.country !== undefined || s.dodo !== undefined || s.paddle !== undefined) {
      this.state.recommended_gateway = this.recommendedForCountry(this.state.country ?? 'IN')
    }
    if (s.gateway && s.gateway !== 'none' && s.gateway !== 'comp') this.activeGateway = s.gateway
    if (s.sale) {
      this.state.list_prices = { currency: 'INR', monthly: 39_900, yearly: 399_900 }
      this.state.prices = { currency: 'INR', monthly: 27_900, yearly: 399_900 }
      this.state.sale = {
        name: 'Diwali',
        headline: '30% off Pro monthly for Diwali',
        message: null,
        ends_at: Date.now() + 5 * 86_400_000,
        percent_off: 30,
        was: { monthly: 39_900 },
      }
    }
    if (s.features !== undefined) {
      const on = s.features
      this.state.features = Object.fromEntries(
        Object.keys(NO_PRO_FEATURES).map((k) => [k, on]),
      ) as unknown as ProFeatures
    }
    if (s.paid && this.pendingCheckout) {
      const { id, plan, gateway } = this.pendingCheckout
      this.pendingCheckout = null
      this.activate(id, plan, gateway)
    }
    if (s.testGrant) {
      const now = Date.now()
      const end = s.testGrant === 'active' ? now + 14 * 86_400_000 : now - 86_400_000
      Object.assign(this.state, {
        active: s.testGrant === 'active',
        pro: s.testGrant === 'active',
        status: s.testGrant === 'active' ? 'active' : 'cancelled',
        // The relay says "comp" for a test grant's plan.
        plan: 'comp' as unknown as null,
        subscription_id: 'comp_DemoGrant01',
        gateway: 'comp',
        currency: null,
        current_end: end,
        access_until: end,
        cancel_at_period_end: true,
        installs: 1,
      })
    }
    if (s.active)
      this.activate(
        this.activeGateway === 'dodo'
          ? DEMO_DODO_SUBSCRIPTION
          : this.activeGateway === 'paddle'
            ? DEMO_PADDLE_SUBSCRIPTION
            : DEMO_PRO_SUBSCRIPTION,
        'monthly',
        this.activeGateway,
      )
    if (s.pastDue !== undefined && this.state.active) {
      this.state.status = s.pastDue ? 'past_due' : 'active'
      const now = Date.now()
      if (s.pastDue) {
        this.state.current_end = now - 86_400_000
        this.state.access_until = now + 3 * 86_400_000
      } else {
        const end = now + (this.state.plan === 'yearly' ? 365 : 30) * 86_400_000
        this.state.current_end = end
        this.state.access_until = this.state.cancel_at_period_end ? end : end + 3 * 86_400_000
      }
    }
    if (s.paused) Object.assign(this.state, { active: false, pro: false, status: 'paused' })
    if (s.active === false)
      Object.assign(this.state, {
        active: false,
        pro: false,
        status: 'none',
        plan: null,
        subscription_id: null,
        gateway: null,
        currency: null,
        current_end: null,
        access_until: null,
        installs: 0,
      })
  }

  /** The last checkout made while on sale, until it's paid. */
  private pendingCheckout: {
    id: string
    plan: 'monthly' | 'yearly'
    gateway: CheckoutGateway
  } | null = null

  private activate(
    id: string,
    plan: 'monthly' | 'yearly' = 'monthly',
    gateway: CheckoutGateway = 'razorpay',
  ): void {
    const end = Date.now() + (plan === 'yearly' ? 365 : 30) * 86_400_000
    Object.assign(this.state, {
      active: true,
      pro: true,
      status: 'active',
      plan,
      subscription_id: id,
      gateway,
      currency: gateway === 'dodo' || gateway === 'paddle' ? 'USD' : 'INR',
      cancel_at_period_end: false,
      current_end: end,
      access_until: end + 3 * 86_400_000,
      installs: 1,
    })
  }

  private view(): ProView {
    const v = { ...this.state, checked_at: Date.now() }
    if (this.legacy) {
      // An older relay never sends the new fields.
      delete (v as Partial<ProView>).gateway
      delete (v as Partial<ProView>).currency
      delete (v as Partial<ProView>).country
      delete (v as Partial<ProView>).recommended_gateway
      delete (v as Partial<ProView>).gateways
    } else v.gateways = this.gateways()
    return clone(v)
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (seg[0] !== 'pro') return NOT_MINE
    const sub = seg[1]
    if (!sub && method === 'GET') return this.view()
    if (method !== 'POST') return NOT_MINE
    if (sub === 'refresh') return this.view()
    if (sub === 'redeem') {
      const b = requireObj(body)
      const code = typeof b.code === 'string' ? b.code.trim().toUpperCase() : ''
      if (!code) throw new HttpError(422, 'invalid_code', 'Type the code first.')
      if (code === DEMO_DISCOUNT_CODE) {
        const list = this.state.list_prices ?? this.state.prices
        const m = list?.monthly ?? 39_900
        const y = list?.yearly ?? 399_900
        const now = this.state.prices?.monthly ?? m
        const off = Math.floor((m * 0.8) / 100) * 100
        const inr = {
          monthly: { list: m, amount: Math.min(off, now), code_applies: off < now },
          yearly: { list: y, amount: this.state.prices?.yearly ?? y, code_applies: false },
        }
        const usdOff = Math.floor(USD_PRICES.monthly * 0.8)
        return {
          kind: 'discount',
          code,
          percent_off: 20,
          applies_period: 'monthly',
          prices: inr,
          ...(this.legacy
            ? {}
            : {
                by_currency: {
                  INR: { currency: 'INR' as const, prices: inr },
                  USD: {
                    currency: 'USD' as const,
                    prices: {
                      monthly: { list: USD_PRICES.monthly, amount: usdOff, code_applies: true },
                      yearly: {
                        list: USD_PRICES.yearly,
                        amount: USD_PRICES.yearly,
                        code_applies: false,
                      },
                    },
                  },
                },
              }),
        }
      }
      if (code !== DEMO_GRANT_CODE)
        throw new HttpError(
          404,
          'code_not_found',
          'That code isn’t valid.',
          'Check the spelling; codes are letters, digits and dashes.',
        )
      if (this.state.active && !this.state.subscription_id?.startsWith('comp_'))
        throw new HttpError(409, 'already_pro', 'This install already pays for Pro.')
      const until = Date.now() + 14 * 86_400_000
      Object.assign(this.state, {
        active: true,
        pro: true,
        status: 'active',
        plan: 'comp' as unknown as null,
        subscription_id: 'comp_DemoCode01',
        gateway: 'comp',
        currency: null,
        current_end: until,
        access_until: until,
        cancel_at_period_end: true,
        installs: 1,
      })
      return {
        kind: 'grant',
        status: this.view(),
        redeemed: { code, days: 14, until, extended: false },
      }
    }
    if (sub === 'checkout') {
      if (!this.state.sales_open)
        throw new HttpError(409, 'pro_not_on_sale', 'Ferrocast Pro isn’t on sale yet.', LAUNCH)
      if (this.state.active)
        throw new HttpError(
          409,
          'already_pro',
          'This install already has Pro.',
          'Press Check again in Settings › Pro to see it.',
        )
      const b = requireObj(body)
      const plan = b.plan
      if (plan !== 'monthly' && plan !== 'yearly')
        throw new HttpError(422, 'invalid_plan', 'plan: pick monthly or yearly.')
      const email = typeof b.email === 'string' ? b.email.trim() : ''
      if (!EMAIL.test(email))
        throw new HttpError(
          422,
          'invalid_email',
          'That email address doesn’t look right.',
          'Use the address where you want your receipts.',
        )
      const gw = b.gateway ?? 'razorpay'
      if (gw !== 'razorpay' && gw !== 'paddle' && gw !== 'dodo')
        throw new HttpError(
          422,
          'invalid_gateway',
          'That way of paying isn’t available.',
          'Pick one of the options shown.',
        )
      if (gw === 'dodo') {
        if (!this.dodoOn || this.dodoDown || this.legacy)
          throw new HttpError(
            502,
            'dodo_unavailable',
            'US$ checkout isn’t reachable right now.',
            'Wait a moment and try again.',
          )
        const code = typeof b.code === 'string' ? b.code.trim().toUpperCase() : ''
        if (code)
          throw new HttpError(
            422,
            'code_not_supported',
            'Discount codes aren’t supported with Dodo Payments.',
          )
        const id = `sub_01demododo${plan === 'yearly' ? 'y' : 'm'}0000001`
        this.pendingCheckout = { id, plan, gateway: 'dodo' }
        return {
          gateway: 'dodo',
          checkout_url: 'https://test.checkout.dodopayments.com/demo-checkout-01',
          subscription_id: null,
          transaction_id: null,
          plan,
          amount: USD_PRICES[plan],
          list_amount: USD_PRICES[plan],
          currency: 'USD',
        }
      }
      if (gw === 'paddle') {
        if (!this.paddleOn || this.paddleDown || this.legacy)
          throw new HttpError(
            502,
            'paddle_unavailable',
            'US$ checkout isn’t reachable right now.',
            'Wait a moment and try again.',
          )
        // Paddle makes no subscription until the payment is made: the status stays as it was.
        const id = `sub_01demopaddle${plan === 'yearly' ? 'y' : 'm'}0000001`
        this.pendingCheckout = { id, plan, gateway: 'paddle' }
        const code = typeof b.code === 'string' ? b.code.trim().toUpperCase() : ''
        const discounted = code === DEMO_DISCOUNT_CODE && plan === 'monthly'
        return {
          gateway: 'paddle',
          checkout_url: 'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_demo_01',
          subscription_id: null,
          transaction_id: 'txn_demo_01',
          plan,
          amount: discounted ? Math.floor(USD_PRICES.monthly * 0.8) : USD_PRICES[plan],
          list_amount: USD_PRICES[plan],
          ...(discounted ? { code_applied: true } : {}),
          currency: 'USD',
        }
      }
      const id = `sub_DemoCheckout${plan === 'yearly' ? 'Y' : 'M'}`
      this.pendingCheckout = { id, plan, gateway: 'razorpay' }
      this.state.status = 'created'
      const prices = this.state.prices ?? {
        currency: 'INR' as const,
        monthly: 39_900,
        yearly: 399_900,
      }
      return {
        // An older relay answers without `gateway` and `transaction_id`.
        ...(this.legacy ? {} : { gateway: 'razorpay' as const, transaction_id: null }),
        checkout_url: 'https://ferrocast.clearcraftlabs.com/pricing/',
        subscription_id: id,
        plan,
        amount: plan === 'yearly' ? prices.yearly : prices.monthly,
        currency: 'INR',
      }
    }
    if (sub === 'manage') {
      if (this.state.subscription_id?.startsWith('comp_'))
        throw new HttpError(
          409,
          'test_grant',
          'This is a test grant, so there’s nothing to manage.',
          'It ends by itself. Buy Pro in Settings › Pro to keep it after that.',
        )
      if (!this.state.subscription_id)
        throw new HttpError(
          404,
          'no_subscription',
          'This install has no Pro subscription to manage.',
          'Buy Pro, or restore it with your subscription id, in Settings › Pro.',
        )
      if (this.state.gateway === 'dodo') {
        if (this.dodoDown)
          throw new HttpError(
            502,
            'dodo_unavailable',
            'The billing portal isn’t reachable right now.',
            'Wait a moment and try again.',
          )
        return {
          gateway: 'dodo',
          url: 'https://test.customer.dodopayments.com/demo-portal',
          urls: null,
          expires_at: null,
        }
      }
      if (this.state.gateway === 'paddle') {
        if (this.paddleDown)
          throw new HttpError(
            502,
            'paddle_unavailable',
            'The billing portal isn’t reachable right now.',
            'Wait a moment and try again.',
          )
        return {
          gateway: 'paddle',
          url: 'https://customer-portal.paddle.com/cpl_demo/overview',
          urls: {
            overview: 'https://customer-portal.paddle.com/cpl_demo/overview',
            cancel: 'https://customer-portal.paddle.com/cpl_demo/cancel',
            update_payment_method: 'https://customer-portal.paddle.com/cpl_demo/payment-method',
          },
          expires_at: null,
        }
      }
      return {
        ...(this.legacy ? {} : { gateway: 'razorpay' as const, urls: null }),
        url: 'https://ferrocast.clearcraftlabs.com/pricing/',
        expires_at: Date.now() + 1_800_000,
      }
    }
    if (sub === 'cancel') {
      if (this.state.status !== 'active' && this.state.status !== 'past_due')
        throw new HttpError(404, 'no_subscription', 'This install has no Pro subscription.')
      if (this.state.cancel_at_period_end)
        throw new HttpError(409, 'already_cancelled', 'Pro is already set to end with this period.')
      this.state.cancel_at_period_end = true
      this.state.access_until =
        this.state.status === 'past_due'
          ? (this.state.access_until ?? this.state.current_end)
          : this.state.current_end
      return this.view()
    }
    if (sub === 'restore') {
      const b = requireObj(body)
      const id = typeof b.subscription_id === 'string' ? b.subscription_id.trim() : ''
      const email = typeof b.email === 'string' ? b.email.trim() : ''
      if (!/^sub_[A-Za-z0-9]+$/.test(id))
        throw new HttpError(
          422,
          'invalid_subscription',
          'That isn’t a subscription id.',
          'It starts with sub_ and is in the emails about your Pro subscription.',
        )
      if (!EMAIL.test(email))
        throw new HttpError(422, 'invalid_email', 'That email address doesn’t look right.')
      if (
        id !== DEMO_PRO_SUBSCRIPTION &&
        id !== DEMO_PADDLE_SUBSCRIPTION &&
        id !== DEMO_DODO_SUBSCRIPTION
      )
        throw new HttpError(
          404,
          'not_found',
          'We couldn’t find Ferrocast Pro with that subscription id and email.',
          'Check the id (sub_…) in the payment email, and use the email you gave at checkout.',
        )
      this.activate(
        id,
        'monthly',
        id === DEMO_DODO_SUBSCRIPTION
          ? 'dodo'
          : id === DEMO_PADDLE_SUBSCRIPTION
            ? 'paddle'
            : 'razorpay',
      )
      return this.view()
    }
    return NOT_MINE
  }
}
