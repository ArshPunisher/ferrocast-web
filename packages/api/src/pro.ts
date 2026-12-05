// Ferrocast Pro in Settings › Pro (API.md §4 "Ferrocast Pro"). The engine asks the relay;
// Razorpay takes the money on its own page. Pro is never needed for anything free.

import type { FerroClient } from './client'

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
  if (feature && !p.features[feature]) return 'hidden'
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
export type ProGateway = 'razorpay' | 'paddle' | 'comp'
/** A way to pay a new subscription. */
export type CheckoutGateway = 'razorpay' | 'paddle'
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
  /** Paddle only. */
  env?: 'sandbox' | 'live' | null
  client_token?: string | null
}
export interface ProGateways {
  razorpay?: GatewayOffer | null
  paddle?: GatewayOffer | null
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
  /** Null for Paddle until the payment is made. */
  subscription_id: string | null
  /** Paddle's `txn_…`; null for Razorpay. */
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
  /** When the link stops working (ms); null for Paddle's. */
  expires_at: number | null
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

interface PricingSource {
  prices?: ProPrices | null
  list_prices?: ProPrices | null
  sale?: ProSale | null
  recommended_gateway?: CheckoutGateway | null
  gateways?: ProGateways | null
}

/**
 * Which way to pay and which prices to show. `selected` (the streamer's switch) wins when it
 * is available, then the relay's `recommended_gateway`, then Paddle, then Razorpay.
 */
export function resolveGatewayOffer(
  src: PricingSource,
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
    'paddle',
    'razorpay',
  ]
  const pick = order.find((k): k is CheckoutGateway => !!k && ready(k)) ?? null
  const canSwitch = ready('razorpay') && ready('paddle')
  const offer = pick ? g[pick] : null
  return {
    gateway: pick,
    currency: offer?.currency ?? (pick === 'paddle' ? 'USD' : 'INR'),
    prices: offer?.prices ?? null,
    list_prices: offer?.list_prices ?? null,
    sale: offer?.sale ?? null,
    canSwitch,
    alternate: canSwitch && pick ? (pick === 'paddle' ? 'razorpay' : 'paddle') : null,
    legacy: false,
  }
}

/**
 * A billing page address that is safe to open: `https:` only, no password in it, and a path
 * like `/pro/manage/<token>` made whole against the relay's own address. Anything else is null.
 */
export function sanitizeBillingUrl(
  raw: string | null | undefined,
  relayBase?: string,
): string | null {
  if (!raw) return null
  try {
    const rel = raw.startsWith('/') && !raw.startsWith('//')
    if (rel && !relayBase) return null
    const u = rel ? new URL(raw, relayBase) : new URL(raw)
    if (rel && new URL(relayBase!).protocol !== 'https:') return null
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null
  } catch {
    return null
  }
}

/** Razorpay's ids and Paddle's both start with `sub_`; the gateway is never guessed from it. */
export function isSubscriptionId(v: string): boolean {
  return /^sub_[A-Za-z0-9]{6,}$/.test(v.trim())
}
