// Pro Paid Menu (PAID-MENU.md) and Viewer Request inbox: shared types, validation rules
// matching the relay & engine, provider availability checks, and HTTP client helpers.

import type { FerroClient } from './client'
import { currencyDigits } from './tip-brand'
import { cleanTipText } from './tips'
import type { TipSettings } from './types'

export type TipMenuKind = 'ask' | 'sound'

export interface TipMenuPages {
  razorpay: string | null
  stripe: string | null
}

export interface TipMenuItem {
  code: string
  kind: TipMenuKind
  title: string
  /** Fixed price in the currency's smallest minor unit (e.g. paise, cents, whole JPY). */
  amount: number
  currency: string
  ask: string | null
  on: boolean
  sound: string | null
}

export interface TipMenuItemInput {
  code?: string
  kind: TipMenuKind
  title: string
  amount: number
  currency: string
  ask?: string | null
  on: boolean
  sound?: string | null
}

export interface TipMenuSaveInput {
  pages: TipMenuPages
  items: TipMenuItemInput[]
}

export interface TipMenuView {
  pages: TipMenuPages
  updated_at: number | null
  items: TipMenuItem[]
}

export type TipRequestState = 'open' | 'done'

export type TipRequestRefundState = 'none' | 'partial' | 'refunded' | 'disputed'

export interface TipRequest {
  provider: string
  payment_id: string
  code: string
  kind: TipMenuKind | ''
  title: string
  price: number
  currency: string
  paid: number
  viewer: string
  message: string
  state: TipRequestState
  refund_state: TipRequestRefundState
  refunded: number
  created_at: number
  done_at: number | null
}

export interface TipRequestsPage {
  requests: TipRequest[]
  next_cursor: string | null
  open_count: number
}

export interface TipRequestsQuery {
  limit?: number
  cursor?: string | null
}

export interface TipMenuProblem {
  field: 'items' | 'kind' | 'title' | 'amount' | 'currency' | 'ask' | 'sound' | 'pages'
  message: string
}

export const TIP_MENU_LIMITS = {
  itemsMax: 20,
  titleMin: 1,
  titleMax: 60,
  askMax: 80,
  amountMin: 1,
  amountMax: 1_000_000_000_000,
} as const

export const TIP_MENU_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'SGD',
  'BHD',
  'JOD',
  'KWD',
  'OMR',
  'TND',
] as const

export const OLD_MENU_REQUEST_TITLE = 'Tip with a private message'

/** Unicode codepoint length, matching Rust `str::chars().count()`. */
function charCount(s: string): number {
  return [...s].length
}

export function normaliseTipMenuCurrency(currency: string): string {
  return currency.trim().toUpperCase()
}

export function isThreeLetterCurrency(currency: string): boolean {
  return /^[A-Z]{3}$/.test(normaliseTipMenuCurrency(currency))
}

/** 3-decimal currencies must carry amounts ending in 0 (providers reject fractional millis). */
export function tipMenuThreeDecimalOk(amount: number, currency: string): boolean {
  const cur = normaliseTipMenuCurrency(currency)
  if (currencyDigits(cur) !== 3) return true
  return Number.isSafeInteger(amount) && amount % 10 === 0
}

/** Converts minor units to an editable decimal string (no trailing fraction zeroes). */
export function minorToMajorInput(amount: number, currency: string): string {
  const digits = currencyDigits(normaliseTipMenuCurrency(currency))
  if (digits <= 0) return String(Math.round(amount))
  return (amount / 10 ** digits)
    .toFixed(digits)
    .replace(/\.0+$/, '')
    .replace(/(\.\d*?[1-9])0+$/, '$1')
}

export function tipMenuRequestTitle(r: Pick<TipRequest, 'title' | 'kind'>): string {
  const trimmed = r.title.trim()
  if (!trimmed && !r.kind) return OLD_MENU_REQUEST_TITLE
  return trimmed || OLD_MENU_REQUEST_TITLE
}

/** Exact relay check: Razorpay Payment Pages (`pages.razorpay.com`) without a pinned `page_id`. */
export function razorpayMenuPageOk(
  p: { page_url: string; page_id: string | null } | null | undefined,
): boolean {
  if (!p || p.page_id) return false
  try {
    const u = new URL(p.page_url)
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.hostname.toLowerCase() === 'pages.razorpay.com' &&
      u.pathname.replace(/^\/+/, '').length > 0
    )
  } catch {
    return false
  }
}

export function razorpayMenuPageWarning(
  p: { page_url: string; page_id: string | null } | null | undefined,
): string | null {
  if (!p) return null
  if (p.page_id) return 'Pinned Payment Links cannot take menu requests.'
  return razorpayMenuPageOk(p) ? null : 'Only pages.razorpay.com links can take menu requests.'
}

/** Exact relay check: Stripe Payment Links (`buy.stripe.com`) with a link path. */
export function stripeMenuPageOk(p: { page_url: string } | null | undefined): boolean {
  if (!p) return false
  try {
    const u = new URL(p.page_url)
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.hostname.toLowerCase() === 'buy.stripe.com' &&
      u.pathname.replace(/^\/+/, '').length > 0
    )
  } catch {
    return false
  }
}

export function stripeMenuPageWarning(p: { page_url: string } | null | undefined): string | null {
  if (!p) return null
  return stripeMenuPageOk(p) ? null : 'Only buy.stripe.com links can take menu requests.'
}

/** Whether at least one configured payment page charges in the item's currency and supports menu links. */
export function tipMenuItemAvailable(
  item: Pick<TipMenuItemInput, 'currency'>,
  pages: TipMenuPages,
  tips:
    | {
        razorpay?: Pick<NonNullable<TipSettings['razorpay']>, 'page_url' | 'page_id'> | null
        stripe?: Pick<NonNullable<TipSettings['stripe']>, 'page_url'> | null
      }
    | null
    | undefined,
): boolean {
  const itemCurrency = normaliseTipMenuCurrency(item.currency)
  if (!isThreeLetterCurrency(itemCurrency) || !tips) return false
  const razorpayOk =
    Boolean(tips.razorpay) &&
    razorpayMenuPageOk(tips.razorpay) &&
    normaliseTipMenuCurrency(pages.razorpay ?? '') === itemCurrency
  const stripeOk =
    Boolean(tips.stripe) &&
    stripeMenuPageOk(tips.stripe) &&
    normaliseTipMenuCurrency(pages.stripe ?? '') === itemCurrency
  return razorpayOk || stripeOk
}

/** Strips empty/unused fields before sending `PUT /api/v1/tips/menu`. */
export function toTipMenuSaveBody(input: TipMenuSaveInput): TipMenuSaveInput {
  const razorpay = input.pages.razorpay ? normaliseTipMenuCurrency(input.pages.razorpay) : null
  const stripe = input.pages.stripe ? normaliseTipMenuCurrency(input.pages.stripe) : null
  return {
    pages: {
      razorpay: razorpay || null,
      stripe: stripe || null,
    },
    items: input.items.map((item) => {
      const base: TipMenuItemInput = {
        kind: item.kind,
        title: cleanTipText(item.title),
        amount: item.amount,
        currency: normaliseTipMenuCurrency(item.currency),
        on: Boolean(item.on),
      }
      if (item.code && item.code.trim()) base.code = item.code.trim()
      if (item.kind === 'ask') {
        base.ask = cleanTipText(item.ask ?? '')
      } else {
        base.sound = item.sound ?? null
      }
      return base
    }),
  }
}

export function tipMenuItemProblem(item: TipMenuItemInput): TipMenuProblem | null {
  if (item.kind !== 'ask' && item.kind !== 'sound') {
    return { field: 'kind', message: 'Pick Ask or Sound.' }
  }
  const title = cleanTipText(item.title)
  const titleLen = charCount(title)
  if (titleLen < TIP_MENU_LIMITS.titleMin || titleLen > TIP_MENU_LIMITS.titleMax) {
    return {
      field: 'title',
      message: `Title must be 1 to ${TIP_MENU_LIMITS.titleMax} characters.`,
    }
  }
  const currency = normaliseTipMenuCurrency(item.currency)
  if (!isThreeLetterCurrency(currency)) {
    return { field: 'currency', message: 'Pick a 3-letter currency.' }
  }
  if (
    typeof item.amount !== 'number' ||
    !Number.isSafeInteger(item.amount) ||
    item.amount < TIP_MENU_LIMITS.amountMin ||
    item.amount > TIP_MENU_LIMITS.amountMax
  ) {
    return { field: 'amount', message: 'Enter a valid price above zero.' }
  }
  if (!tipMenuThreeDecimalOk(item.amount, currency)) {
    return {
      field: 'amount',
      message: `${currency} amounts must end in 0 (multiples of 0.010).`,
    }
  }
  if (item.kind === 'ask') {
    const ask = cleanTipText(item.ask ?? '')
    if (charCount(ask) > TIP_MENU_LIMITS.askMax) {
      return {
        field: 'ask',
        message: `Ask prompt can be up to ${TIP_MENU_LIMITS.askMax} characters.`,
      }
    }
  } else if (!item.sound || !item.sound.trim()) {
    return { field: 'sound', message: 'Pick an uploaded sound.' }
  }
  return null
}

export function tipMenuSaveProblem(input: TipMenuSaveInput): TipMenuProblem | null {
  for (const [provider, cur] of [
    ['Razorpay', input.pages.razorpay],
    ['Stripe', input.pages.stripe],
  ] as const) {
    if (cur !== null && cur !== '' && !isThreeLetterCurrency(cur)) {
      return { field: 'pages', message: `${provider} currency must be a 3-letter code.` }
    }
  }
  if (input.items.length > TIP_MENU_LIMITS.itemsMax) {
    return {
      field: 'items',
      message: `A menu can hold up to ${TIP_MENU_LIMITS.itemsMax} items.`,
    }
  }
  const seenCodes = new Set<string>()
  for (const item of input.items) {
    const code = item.code?.trim()
    if (code) {
      if (seenCodes.has(code)) {
        return { field: 'items', message: `Duplicate menu item code "${code}".` }
      }
      seenCodes.add(code)
    }
    const problem = tipMenuItemProblem(item)
    if (problem) return problem
  }
  return null
}

export function tipMenuApi(c: FerroClient) {
  return {
    getMenu: () => c.request<TipMenuView>('GET', '/api/v1/tips/menu'),
    saveMenu: (body: TipMenuSaveInput) =>
      c.request<TipMenuView>('PUT', '/api/v1/tips/menu', toTipMenuSaveBody(body)),
    requests: (q?: TipRequestsQuery) => {
      const p = new URLSearchParams()
      if (q?.limit != null) p.set('limit', String(q.limit))
      if (q?.cursor) p.set('cursor', q.cursor)
      const qs = p.toString()
      return c.request<TipRequestsPage>('GET', `/api/v1/tips/requests${qs ? `?${qs}` : ''}`)
    },
    doneRequest: (provider: string, paymentId: string) =>
      c.request<TipRequest>(
        'POST',
        `/api/v1/tips/requests/${encodeURIComponent(provider)}/${encodeURIComponent(paymentId)}/done`,
      ),
    openRequest: (provider: string, paymentId: string) =>
      c.request<TipRequest>(
        'POST',
        `/api/v1/tips/requests/${encodeURIComponent(provider)}/${encodeURIComponent(paymentId)}/open`,
      ),
  }
}
