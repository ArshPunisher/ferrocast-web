// Ferrocast Pro in Settings › Pro (API.md §4 "Ferrocast Pro"). The engine asks the relay;
// Razorpay takes the money on its own page. Pro is never needed for anything free.

import type { FerroClient } from './client'
import { ApiError, describeError, hasServerHint } from './errors'

export type ProPlan = 'monthly' | 'yearly'

/** Which Pro features the relay has, built and configured (API.md §9). All false until each ships. */
export interface ProFeatures {
  cloud_bot: boolean
  remote: boolean
  tts: boolean
  discord: boolean
  backups: boolean
  tip_brand: boolean
  history: boolean
  weekly_email: boolean
  /** The tip page on the streamer's own subdomain (Cloudflare for SaaS on the relay). */
  tip_domain: boolean
  /** Paid menu items on the tip page and the viewer request inbox. */
  tip_menu: boolean
  /** A friend runs the show from a browser (producer-seat.ts). */
  producer_seat: boolean
  /** The Creator Page sections on the tip link. */
  creator_page: boolean
  /** Smart moderation, smart replies and the written recap (a free-tier model is set up). */
  smart: boolean
}
export type ProFeature = keyof ProFeatures

export const NO_PRO_FEATURES: ProFeatures = {
  cloud_bot: false,
  remote: false,
  tts: false,
  discord: false,
  backups: false,
  tip_brand: false,
  history: false,
  weekly_email: false,
  tip_domain: false,
  tip_menu: false,
  producer_seat: false,
  creator_page: false,
  smart: false,
}

/** One of the subscription's usage counters (API.md §9). */
export interface ProQuota {
  used: number
  limit: number
  /** UTC calendar periods. */
  period: 'day' | 'month'
  /** When it starts again (ms). */
  reset_at: number
}

export interface ProView {
  /** Pro right now, offline grace included. Use this, not `pro`. */
  active: boolean
  pro: boolean
  status:
    | 'none'
    | 'created'
    | 'authenticated'
    | 'active'
    | 'pending'
    | 'halted'
    | 'past_due'
    | 'paused'
    | 'cancelled'
    | 'completed'
    | 'expired'
  plan: ProPlan | null
  subscription_id: string | null
  current_end: number | null
  access_until: number | null
  cancel_at_period_end: boolean
  refunded: boolean
  installs: number
  sales_open: boolean
  /** Paise, as a buyer pays them now (a live sale applied). Always INR, so an app from before
   *  Paddle never shows dollars as rupees; read `gateways` for the rest (`resolveGatewayOffer`). */
  prices: { currency: 'INR'; monthly: number; yearly: number } | null
  /** Paise without the sale. Missing from older relays. */
  list_prices?: { currency: 'INR'; monthly: number; yearly: number } | null
  /** The live sale, if one is on. Missing from older relays. */
  sale?: ProSale | null
  /** Who bills this subscription; null without one or from an older engine. */
  gateway?: ProGateway | null
  /** What this subscription is billed in. */
  currency?: ProCurrency | null
  /** Two letters, from the request; only used to suggest a gateway. */
  country?: string | null
  recommended_gateway?: CheckoutGateway | null
  /** Each way to pay and its prices. Missing or null from an older engine or relay. */
  gateways?: ProGateways | null
  checked_at: number
  stale: boolean
  offline_grace_days: number
  launch_note: string
  warning: string | null
  features: ProFeatures
  /** By counter name; empty without a subscription. */
  quotas: Record<string, ProQuota>
}

/**
 * How a Pro feature's panel shows (API.md §9): hidden unless the feature is on this relay
 * and Pro is active or on sale; one calm line when it's only on sale; the feature when Pro.
 * `feature` left out: only the Pro and sale state count.
 */
export function proPanelState(
  p: ProView | null,
  feature?: ProFeature,
): 'hidden' | 'locked' | 'open' {
  if (!p) return 'hidden'
  // An answer without `features` (an older engine, a cut reply) hides the extra: a missing Pro
  // feature must never take the screen around it down.
  const has = p.features as ProFeatures | undefined
  if (feature && !has?.[feature]) return 'hidden'
  if (p.active) return 'open'
  return p.sales_open ? 'locked' : 'hidden'
}

/** A timed sale on Pro (the relay's `sale`). */
export interface ProSale {
  name: string
  headline: string
  message: string | null
  /** When it ends (ms), or null until stopped. */
  ends_at: number | null
  percent_off: number
  /** The price before the sale, for the plans it lowers (paise). */
  was: Partial<Record<ProPlan, number>>
}

/** Who bills a subscription (`comp` is a test grant: nothing to pay or manage). */
export type ProGateway = 'razorpay' | 'paddle' | 'dodo' | 'comp'
/** A way to pay a new subscription. */
export type CheckoutGateway = 'razorpay' | 'paddle' | 'dodo'
export type ProCurrency = 'INR' | 'USD'

/** Minor units: paise for INR, cents for USD (USD before tax). */
export interface ProPrices {
  currency: ProCurrency
  monthly: number
  yearly: number
}

export interface GatewayOffer {
  available: boolean
  currency: ProCurrency
  prices: ProPrices | null
  list_prices?: ProPrices | null
  sale?: ProSale | null
  /** Paddle or Dodo environment. */
  env?: 'sandbox' | 'live' | 'test' | 'test_mode' | 'live_mode' | null
  client_token?: string | null
}
export interface ProGateways {
  razorpay?: GatewayOffer | null
  paddle?: GatewayOffer | null
  dodo?: GatewayOffer | null
}

/** `GET /v1/pro/prices` (no sign-in): the INR top level every older app reads, and the rest. */
export interface ProPricesResponse {
  sales_open?: boolean
  prices: { currency: 'INR'; monthly: number; yearly: number } | null
  list_prices?: { currency: 'INR'; monthly: number; yearly: number } | null
  sale?: ProSale | null
  country?: string | null
  recommended_gateway?: CheckoutGateway | null
  gateways?: ProGateways | null
}

export interface ProCheckout {
  checkout_url: string
  /** Null for Dodo and Paddle until the payment is made. */
  subscription_id: string | null
  /** Paddle's `txn_…`; null for Razorpay and Dodo. */
  transaction_id?: string | null
  plan: ProPlan
  /** What is charged each period (paise or cents). */
  amount: number
  list_amount?: number
  currency: ProCurrency
  gateway?: CheckoutGateway
  /** The discount code was used (false when the sale was already cheaper). */
  code_applied?: boolean
}

/** Where Manage billing goes (`POST /pro/manage`, `POST /r/v1/pro/manage-link`). */
export interface ProManageLink {
  url: string
  gateway?: CheckoutGateway | null
  /** Paddle's portal pages; `overview` is null unless the signed-in account bought it. */
  urls?: {
    overview?: string | null
    cancel?: string | null
    update_payment_method?: string | null
  } | null
  /** When the link stops working (ms); null for Dodo and Paddle. */
  expires_at: number | null
  /** Dodo emailed the link to the buyer instead (`url` is null): the caller isn't signed in
   *  with the email that paid. */
  emailed?: boolean
}

export interface DiscountPrice {
  list: number
  amount: number
  code_applies: boolean
}

/** What redeeming a code did: free Pro (grant) or a price to pass to checkout (discount). */
export type ProRedeem =
  | {
      kind: 'grant'
      status: ProView
      redeemed: { code: string; days: number; until: number; extended: boolean }
    }
  | {
      kind: 'discount'
      code: string
      percent_off: number
      applies_period: ProPlan | null
      prices: Record<ProPlan, DiscountPrice>
      /** The same prices in each currency (INR is `prices` above); missing from older relays. */
      by_currency?: Partial<
        Record<ProCurrency, { currency: ProCurrency; prices: Record<ProPlan, DiscountPrice> }>
      > | null
    }

/** Pro's routes on a dashboard client. */
export function proApi(c: FerroClient) {
  return {
    status: () => c.request<ProView>('GET', '/api/v1/pro'),
    refresh: () => c.request<ProView>('POST', '/api/v1/pro/refresh', {}),
    /** `gateway` left out: the relay uses Razorpay (every engine from before Paddle too). */
    checkout: (plan: ProPlan, email: string, code?: string, gateway?: CheckoutGateway) =>
      c.request<ProCheckout>('POST', '/api/v1/pro/checkout', {
        plan,
        email,
        ...(code ? { code } : {}),
        ...(gateway ? { gateway } : {}),
      }),
    redeem: (code: string) => c.request<ProRedeem>('POST', '/api/v1/pro/redeem', { code }),
    manage: () => c.request<ProManageLink>('POST', '/api/v1/pro/manage', {}),
    cancel: () => c.request<ProView>('POST', '/api/v1/pro/cancel', {}),
    restore: (subscription_id: string, email: string) =>
      c.request<ProView>('POST', '/api/v1/pro/restore', { subscription_id, email }),
  }
}

/** "₹199" from paise, or "₹199.50" when it isn't a whole rupee. */
export function rupeesFromPaise(paise: number): string {
  const whole = paise % 100 === 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(paise / 100)
}

/** "US$13", "US$10.40" from cents; "₹399" from paise. "US$" so it is never read as CAD or AUD. */
export function formatProPrice(minor: number, currency: ProCurrency | string = 'INR'): string {
  if (currency === 'INR') return rupeesFromPaise(minor)
  const whole = minor % 100 === 0
  const n = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(minor / 100)
  return currency === 'USD' ? `US$${n}` : `${currency} ${n}`
}

/** What a screen shows and sends for one way to pay (see `resolveGatewayOffer`). */
export interface ResolvedOffer {
  /** What to send as `gateway`; null means leave it out (an older engine or relay). */
  gateway: CheckoutGateway | null
  currency: ProCurrency
  prices: ProPrices | null
  list_prices: ProPrices | null
  sale: ProSale | null
  /** Both ways to pay are on: offer the one calm switch. */
  canSwitch: boolean
  alternate: CheckoutGateway | null
  /** No `gateways` in the answer: it is the INR top level, as before Paddle. */
  legacy: boolean
}

export interface ProPricingSource {
  prices?: ProPrices | null
  list_prices?: ProPrices | null
  sale?: ProSale | null
  recommended_gateway?: CheckoutGateway | null
  gateways?: ProGateways | null
}

/**
 * Which way to pay and which prices to show. `selected` (the streamer's switch) wins when it
 * is available, then the relay's `recommended_gateway`, then Dodo, then Paddle, then Razorpay.
 */
export function resolveGatewayOffer(
  src: ProPricingSource,
  selected?: CheckoutGateway | null,
): ResolvedOffer {
  const g = src.gateways
  if (!g)
    return {
      gateway: null,
      currency: 'INR',
      prices: src.prices ?? null,
      list_prices: src.list_prices ?? null,
      sale: src.sale ?? null,
      canSwitch: false,
      alternate: null,
      legacy: true,
    }
  const ready = (k: CheckoutGateway) => !!g[k]?.available && !!g[k]?.prices
  const order: (CheckoutGateway | null | undefined)[] = [
    selected,
    src.recommended_gateway,
    'dodo',
    'paddle',
    'razorpay',
  ]
  const pick = order.find((k): k is CheckoutGateway => !!k && ready(k)) ?? null
  const usdGateway: CheckoutGateway | null = ready('dodo')
    ? 'dodo'
    : ready('paddle')
      ? 'paddle'
      : null
  const canSwitch = ready('razorpay') && usdGateway !== null
  const offer = pick ? g[pick] : null
  return {
    gateway: pick,
    currency: offer?.currency ?? (pick === 'dodo' || pick === 'paddle' ? 'USD' : 'INR'),
    prices: offer?.prices ?? null,
    list_prices: offer?.list_prices ?? null,
    sale: offer?.sale ?? null,
    canSwitch,
    alternate: canSwitch && pick ? (pick === 'razorpay' ? usdGateway : 'razorpay') : null,
    legacy: false,
  }
}

const BILLING_HOSTS = new Set([
  'ferrocast.clearcraftlabs.com',
  'ferrocast-relay.clearcraftlabs.com',
  'api.clearcraftlabs.com',
  'rzp.io',
])

function allowedBillingHost(u: URL, base: URL | null): boolean {
  if (base && u.origin === base.origin) return true
  if (u.port) return false
  const h = u.hostname.toLowerCase()
  return (
    BILLING_HOSTS.has(h) ||
    h.endsWith('.razorpay.com') ||
    h.endsWith('.paddle.com') ||
    h.endsWith('.dodopayments.com')
  )
}

/**
 * A billing page address that is safe to open: `https:` only, no password in it, pinned to
 * Ferrocast, Razorpay, Dodo Payments or Paddle hosts (or `relayBase` origin), and a relative path
 * like `/pro/manage/<token>` made whole against `relayBase`. Anything else is null.
 */
export function sanitizeBillingUrl(
  raw: string | null | undefined,
  relayBase?: string,
): string | null {
  if (!raw) return null
  try {
    const rel = raw.startsWith('/') && !raw.startsWith('//')
    let base: URL | null = null
    if (relayBase) {
      try {
        const b = new URL(relayBase)
        if (b.protocol === 'https:' && !b.username && !b.password) base = b
      } catch {
        base = null
      }
    }
    if (rel && !base) return null
    const u = rel ? new URL(raw, base!) : new URL(raw)
    // Backslashes and control chars in `raw` can resolve `new URL('/\\evil', base)` to another origin.
    if (rel && u.origin !== base!.origin) return null
    if (u.protocol !== 'https:' || u.username || u.password) return null
    return allowedBillingHost(u, base) ? u.href : null
  } catch {
    return null
  }
}

/** Razorpay's ids and Paddle's both start with `sub_`; the gateway is never guessed from it. */
export function isSubscriptionId(v: string): boolean {
  return /^sub_[A-Za-z0-9]+$/.test(v.trim())
}

/**
 * Plain words for a billing failure: what went wrong, and what to do. When the relay sent
 * its own hint those words are kept (it knows the details), except for the Restore codes,
 * whose relay hint names one gateway. Otherwise the code gets words from the table below.
 * The other way to pay is named only when that one is really available.
 */
export function describeProError(
  err: unknown,
  ctx: { alternate?: CheckoutGateway | null; restore?: boolean } = {},
): { message: string; hint: string } {
  const alt =
    ctx.alternate === 'dodo' || ctx.alternate === 'paddle'
      ? ' Or pay in US$ instead.'
      : ctx.alternate === 'razorpay'
        ? ' Or pay in ₹ instead.'
        : ''
  if (!(err instanceof ApiError)) {
    const d = describeError(err)
    return { message: d.message, hint: d.hint ?? 'Try again in a moment.' }
  }
  const T = (message: string, hint: string) => ({ message, hint })
  const unavailable =
    err.code === 'razorpay_unavailable' ||
    err.code === 'paddle_unavailable' ||
    err.code === 'dodo_unavailable'
  const skipServerHint =
    err.code === 'invalid_subscription' || (!!ctx.restore && err.code === 'not_found')
  if (hasServerHint(err) && err.hint && !skipServerHint) {
    const hint = unavailable
      ? `${/[.!?]$/.test(err.hint.trim()) ? err.hint : `${err.hint}.`}${alt}`
      : err.hint
    return { message: err.message, hint }
  }
  switch (err.code) {
    case 'pro_not_on_sale':
      return T(
        'Pro isn’t on sale yet.',
        'Everything you use today is free. Check back after the next release.',
      )
    case 'already_pro':
      return T('You already have Pro.', 'Press Check again to see it, or open Manage billing.')
    case 'already_cancelled':
      return T(
        'Renewal is already stopped.',
        'Nothing more to do. Pro lasts until the end of this period.',
      )
    case 'not_cancellable':
      return T(
        'This can’t be stopped from here right now.',
        'Open Manage billing to change it, or press Check again first.',
      )
    case 'test_grant':
      return T('Test Pro has no billing.', 'There is nothing to manage or stop here.')
    case 'no_subscription':
      return T(
        'No Pro subscription was found.',
        'Press Check again, or move Pro here with your subscription id if you paid on another PC.',
      )
    case 'not_found':
      if (!ctx.restore) break
      return T(
        'We couldn’t find Ferrocast Pro with that subscription id and email.',
        'Check the sub_ id in your receipt, and use the exact email you gave at checkout.',
      )
    case 'invalid_plan':
      return T('That plan isn’t available.', 'Pick Monthly or Yearly and try again.')
    case 'invalid_email':
      return T(
        'That email address doesn’t look right.',
        'Use a full address, like name@example.com.',
      )
    case 'invalid_subscription':
      return T(
        'That subscription id doesn’t look right.',
        'Paste the whole id that starts with sub_ from your receipt.',
      )
    case 'invalid_gateway':
      return T(
        'That way of paying isn’t available here.',
        'Reload this page and pick one of the options shown.',
      )
    case 'code_not_supported':
      return T(
        'Discount codes aren’t available for this payment method.',
        'Pay without a code, or pay in ₹ to use a code.',
      )
    case 'rate_limited':
      return T('Too many tries in a short time.', 'Wait a few minutes, then try again.')
    case 'razorpay_unavailable':
      return T('Paying in ₹ isn’t reachable right now.', `Wait a moment and try again.${alt}`)
    case 'dodo_unavailable':
    case 'paddle_unavailable':
      return T('Paying in US$ isn’t reachable right now.', `Wait a moment and try again.${alt}`)
    case 'billing_unavailable':
    case 'billing_misconfigured':
      return T('Billing is offline for now.', 'Try again later. Ferrocast keeps working as before.')
    case 'relay_unrecognised':
      return T(
        'This app’s billing link needs a reset.',
        'Press Check again, or restart the app, then try once more.',
      )
    case 'relay_unreachable':
      return T(
        'Couldn’t reach Ferrocast billing.',
        'Check your internet connection, then try again.',
      )
    case 'unsafe_billing_link':
      return T(
        'Couldn’t open a secure billing page.',
        'Press Check again and try once more. If it keeps happening, tell support.',
      )
  }
  if (err.status === 401 || err.status === 403)
    return T('Your sign-in has ended.', 'Sign in again, then try once more.')
  if (err.status === 502 || err.status === 503)
    return T('Billing couldn’t be reached right now.', `Wait a moment and try again.${alt}`)
  const d = describeError(err)
  return { message: d.message, hint: d.hint ?? 'Try again in a moment.' }
}
