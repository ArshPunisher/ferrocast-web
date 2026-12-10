import { accountIsPro, type AccountPro, type AccountView, type ProView } from '@ferrocast/api'

const PRO_STATUSES: ReadonlySet<string> = new Set<ProView['status']>([
  'none',
  'created',
  'authenticated',
  'active',
  'pending',
  'halted',
  'past_due',
  'paused',
  'cancelled',
  'completed',
  'expired',
])

const RECOVERABLE_STATUSES: ReadonlySet<string> = new Set([
  'active',
  'paused',
  'past_due',
  'pending',
])

function toProStatus(s: string | null | undefined, fallback: ProView['status']): ProView['status'] {
  return s && PRO_STATUSES.has(s) ? (s as ProView['status']) : fallback
}

/** Extracts the signed-in account's Pro plan (null when signed out or absent). */
export function accountProOf(account: AccountView | null | undefined): AccountPro | null {
  return account?.state === 'signed_in' ? (account.pro ?? null) : null
}

/** True when local ProView and AccountPro represent the same non-empty subscription id. */
export function isSameSubscription(
  proView: ProView | null | undefined,
  accountPro: AccountPro | null | undefined,
): boolean {
  return !!proView?.subscription_id && proView.subscription_id === accountPro?.subscription_id
}

/**
 * Resolves the ProView to display when both local ProView and signed-in AccountPro exist.
 * For matching subscription_id, prefers proView only when an explicit live relay call landed
 * strictly after the latest account snapshot; otherwise projects accountPro onto proView.
 */
export function effectivePro(
  proView: ProView | null,
  accountPro: AccountPro | null | undefined,
  opts: { proLiveAt: number; accountAt: number },
): ProView | null {
  if (!proView) return null
  if (!accountPro || !isSameSubscription(proView, accountPro)) return proView
  if (opts.proLiveAt > opts.accountAt) return proView
  return {
    ...proView,
    active: accountPro.active,
    pro: accountPro.active,
    status: toProStatus(accountPro.status, accountPro.active ? 'active' : 'none'),
    plan: accountPro.plan === 'comp' ? null : (accountPro.plan ?? proView.plan),
    refunded:
      accountPro.active ||
      (accountPro.status !== null && RECOVERABLE_STATUSES.has(accountPro.status))
        ? false
        : proView.refunded,
    current_end: accountPro.current_end,
    access_until: accountPro.access_until,
    cancel_at_period_end: accountPro.cancel_at_period_end,
    ...((accountPro.gateway ?? proView.gateway) !== undefined
      ? { gateway: accountPro.gateway ?? proView.gateway ?? null }
      : {}),
  }
}

/**
 * Whether Pro is active for display: when both carry the same subscription_id, follows the
 * winner chosen by effectivePro; otherwise preserves proView.active || accountIsPro(account).
 */
export function isEffectivePro(
  proView: ProView | null,
  account: AccountView | null,
  opts: { proLiveAt: number; accountAt: number },
): boolean {
  const accountPro = accountProOf(account)
  const eff = effectivePro(proView, accountPro, opts)
  if (isSameSubscription(proView, accountPro)) return !!eff?.active
  return !!eff?.active || accountIsPro(account)
}
