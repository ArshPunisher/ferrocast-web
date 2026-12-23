// What the buying screens remember between visits, in this browser only: which way to pay the
// streamer picked (₹ or US$), and a checkout that was opened but not paid yet, so closing the
// tab or reloading does not lose the "Waiting for payment" screen.
//
// The checkout address is kept (it is the link the person already has, no secrets, no email) and
// is checked again as an https page when read back.

import { sanitizeBillingUrl, type CheckoutGateway, type ProPlan } from '@ferrocast/api'
import { relayOrigin } from './account-status'

const GATEWAY_KEY = 'fc.payGateway'
const PENDING_KEY = 'fc.pendingCheckout'

/** How long an unpaid checkout is still waited for (a checkout link goes stale after a while). */
export const PENDING_TTL_MS = 2 * 60 * 60 * 1000

/** `localStorage`, or nothing where the browser blocks it. */
function store(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isCheckoutGateway(v: unknown): v is CheckoutGateway {
  return v === 'razorpay' || v === 'paddle' || v === 'dodo'
}

export function loadGateway(): CheckoutGateway | null {
  try {
    const v = store()?.getItem(GATEWAY_KEY)
    return isCheckoutGateway(v) ? v : null
  } catch {
    return null
  }
}

export function saveGateway(g: CheckoutGateway): void {
  try {
    store()?.setItem(GATEWAY_KEY, g)
  } catch {
    /* A full or blocked store only means the choice is not remembered. */
  }
}

export interface PendingCheckout {
  checkout_url: string
  plan: ProPlan
  gateway: CheckoutGateway | null
  /** When it was opened (ms). */
  at: number
}

export function savePending(p: Omit<PendingCheckout, 'at'>): void {
  try {
    store()?.setItem(PENDING_KEY, JSON.stringify({ ...p, at: Date.now() }))
  } catch {
    /* Not remembered; the screen still works until it is closed. */
  }
}

export function clearPending(): void {
  try {
    store()?.removeItem(PENDING_KEY)
  } catch {
    /* Nothing to clear where the store is blocked. */
  }
}

/** The unpaid checkout, if one is still fresh and its address is a safe https page. */
export function loadPending(now = Date.now(), relayBase = relayOrigin()): PendingCheckout | null {
  try {
    const raw = store()?.getItem(PENDING_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<PendingCheckout> | null
    const url =
      typeof v?.checkout_url === 'string' ? sanitizeBillingUrl(v.checkout_url, relayBase) : null
    const fresh = typeof v?.at === 'number' && now - v.at >= 0 && now - v.at < PENDING_TTL_MS
    if (!url || !fresh || (v?.plan !== 'monthly' && v?.plan !== 'yearly')) {
      clearPending()
      return null
    }
    const gateway = isCheckoutGateway(v.gateway) ? v.gateway : null
    return { checkout_url: url, plan: v.plan, gateway, at: v.at! }
  } catch {
    clearPending()
    return null
  }
}
