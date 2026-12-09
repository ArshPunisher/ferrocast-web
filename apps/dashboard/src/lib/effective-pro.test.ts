import { describe, expect, it } from 'vitest'
import { NO_PRO_FEATURES, type AccountPro, type AccountView, type ProView } from '@ferrocast/api'
import { effectivePro, isEffectivePro } from './effective-pro'

const basePro = (over: Partial<ProView> = {}): ProView => ({
  active: true,
  pro: true,
  status: 'active',
  plan: 'monthly',
  subscription_id: 'sub_01same0001',
  gateway: 'paddle',
  currency: 'USD',
  current_end: Date.UTC(2028, 0, 15, 12),
  access_until: Date.UTC(2028, 0, 15, 12),
  cancel_at_period_end: false,
  refunded: false,
  installs: 1,
  sales_open: true,
  prices: { currency: 'INR', monthly: 39900, yearly: 399900 },
  checked_at: Date.UTC(2026, 11, 1),
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

const baseAccountPro = (over: Partial<AccountPro> = {}): AccountPro => ({
  active: true,
  source: 'subscription',
  plan: 'monthly',
  status: 'active',
  subscription_id: 'sub_01same0001',
  current_end: Date.UTC(2027, 5, 20, 12),
  access_until: Date.UTC(2027, 5, 20, 12),
  renews: true,
  cancel_at_period_end: false,
  gateway: 'paddle',
  currency: 'USD',
  ...over,
})

const signedIn = (pro: AccountPro | null): AccountView => ({
  state: 'signed_in',
  plan: pro?.active ? 'pro' : 'free',
  pro,
})

describe('effectivePro', () => {
  it('returns null when proView is null', () => {
    expect(effectivePro(null, baseAccountPro(), { proLiveAt: 0, accountAt: 100 })).toBeNull()
    expect(effectivePro(null, null, { proLiveAt: 100, accountAt: 0 })).toBeNull()
  })

  it('returns proView unchanged when accountPro is missing or subscription_id differs', () => {
    const p = basePro()
    expect(effectivePro(p, null, { proLiveAt: 0, accountAt: 100 })).toBe(p)
    expect(effectivePro(p, undefined, { proLiveAt: 0, accountAt: 100 })).toBe(p)

    const diff = baseAccountPro({ subscription_id: 'sub_02other', active: false, status: 'paused' })
    expect(effectivePro(p, diff, { proLiveAt: 0, accountAt: 100 })).toBe(p)

    const noId = basePro({ subscription_id: null, active: false, status: 'none' })
    expect(
      effectivePro(noId, baseAccountPro({ subscription_id: null }), {
        proLiveAt: 0,
        accountAt: 100,
      }),
    ).toBe(noId)
  })

  it('prefers proView when same subscription_id and proLiveAt > accountAt', () => {
    const live = basePro({
      active: true,
      status: 'active',
      cancel_at_period_end: false,
      current_end: Date.UTC(2029, 1, 1),
    })
    const staleAcct = baseAccountPro({
      active: false,
      status: 'paused',
      current_end: Date.UTC(2025, 0, 1),
      access_until: Date.UTC(2025, 0, 1),
    })
    expect(effectivePro(live, staleAcct, { proLiveAt: 200, accountAt: 100 })).toBe(live)
  })

  it('projects accountPro onto proView when same subscription_id and accountAt >= proLiveAt', () => {
    const stale = basePro({
      active: true,
      status: 'active',
      plan: 'monthly',
      gateway: 'razorpay',
    })
    const fresh = baseAccountPro({
      active: false,
      status: 'paused',
      plan: 'yearly',
      current_end: Date.UTC(2025, 0, 10),
      access_until: Date.UTC(2025, 0, 10),
      cancel_at_period_end: true,
      gateway: 'paddle',
    })

    for (const opts of [
      { proLiveAt: 0, accountAt: 100 },
      { proLiveAt: 100, accountAt: 100 },
      { proLiveAt: 100, accountAt: 200 },
    ]) {
      const eff = effectivePro(stale, fresh, opts)!
      expect(eff).not.toBe(stale)
      expect(eff.active).toBe(false)
      expect(eff.pro).toBe(false)
      expect(eff.status).toBe('paused')
      expect(eff.plan).toBe('yearly')
      expect(eff.current_end).toBe(fresh.current_end)
      expect(eff.access_until).toBe(fresh.access_until)
      expect(eff.cancel_at_period_end).toBe(true)
      expect(eff.gateway).toBe('paddle')
      // Local relay metadata on proView stays intact.
      expect(eff.sales_open).toBe(true)
      expect(eff.prices).toEqual(stale.prices)
    }
  })

  it('uses status fallback "none" when !accountPro.active and "active" when accountPro.active', () => {
    const staleActive = basePro({ active: true, status: 'active' })
    const endedNoStatus = baseAccountPro({ active: false, status: null })
    const effEnded = effectivePro(staleActive, endedNoStatus, { proLiveAt: 0, accountAt: 100 })!
    expect(effEnded.status).toBe('none')
    expect(effEnded.active).toBe(false)

    const unknownStatusInactive = baseAccountPro({ active: false, status: 'mystery_state' })
    expect(
      effectivePro(staleActive, unknownStatusInactive, { proLiveAt: 0, accountAt: 100 })!.status,
    ).toBe('none')

    const stalePaused = basePro({ active: false, pro: false, status: 'paused' })
    const activeNoStatus = baseAccountPro({ active: true, status: null })
    const effActive = effectivePro(stalePaused, activeNoStatus, { proLiveAt: 0, accountAt: 100 })!
    expect(effActive.status).toBe('active')
    expect(effActive.active).toBe(true)
  })

  it('maps comp plan to null, keeps refunded from proView, and preserves legacy missing gateway', () => {
    const { gateway: _pg, ...stale } = basePro({ refunded: false })
    const { gateway: _ag, ...grant } = baseAccountPro({
      active: false,
      source: 'grant',
      plan: 'comp',
      status: 'cancelled',
    })
    const eff = effectivePro(stale, grant, { proLiveAt: 0, accountAt: 100 })!
    expect(eff.plan).toBeNull()
    expect(eff.refunded).toBe(false)
    expect('gateway' in eff).toBe(false)

    const refundedLocal = basePro({
      active: false,
      pro: false,
      refunded: true,
      status: 'cancelled',
    })
    const effRefunded = effectivePro(
      refundedLocal,
      baseAccountPro({ active: false, status: 'cancelled' }),
      { proLiveAt: 0, accountAt: 100 },
    )!
    expect(effRefunded.refunded).toBe(true)
  })

  it('clears stale refunded=true from proView when fresher accountPro is active or recoverable', () => {
    const staleRefunded = basePro({
      active: false,
      pro: false,
      refunded: true,
      status: 'cancelled',
    })
    const recoveredActive = effectivePro(
      staleRefunded,
      baseAccountPro({ active: true, status: 'active' }),
      { proLiveAt: 0, accountAt: 100 },
    )!
    expect(recoveredActive.active).toBe(true)
    expect(recoveredActive.refunded).toBe(false)

    const recoveredPastDue = effectivePro(
      staleRefunded,
      baseAccountPro({ active: true, status: 'past_due' }),
      { proLiveAt: 0, accountAt: 100 },
    )!
    expect(recoveredPastDue.status).toBe('past_due')
    expect(recoveredPastDue.refunded).toBe(false)

    const recoveredPaused = effectivePro(
      staleRefunded,
      baseAccountPro({ active: false, status: 'paused' }),
      { proLiveAt: 0, accountAt: 100 },
    )!
    expect(recoveredPaused.status).toBe('paused')
    expect(recoveredPaused.refunded).toBe(false)
  })
})

describe('isEffectivePro', () => {
  it('handles null, missing account, and different subscription_ids via proView.active || accountIsPro', () => {
    const activeLocal = basePro({ subscription_id: 'sub_local', active: true })
    const inactiveLocal = basePro({ subscription_id: 'sub_local', active: false, status: 'paused' })
    const activeOther = signedIn(baseAccountPro({ subscription_id: 'sub_other', active: true }))
    const inactiveOther = signedIn(
      baseAccountPro({ subscription_id: 'sub_other', active: false, status: 'cancelled' }),
    )

    expect(isEffectivePro(null, null, { proLiveAt: 0, accountAt: 0 })).toBe(false)
    expect(isEffectivePro(null, activeOther, { proLiveAt: 0, accountAt: 100 })).toBe(true)
    expect(isEffectivePro(null, inactiveOther, { proLiveAt: 0, accountAt: 100 })).toBe(false)
    expect(isEffectivePro(activeLocal, inactiveOther, { proLiveAt: 0, accountAt: 100 })).toBe(true)
    expect(isEffectivePro(inactiveLocal, activeOther, { proLiveAt: 0, accountAt: 100 })).toBe(true)
    expect(isEffectivePro(inactiveLocal, inactiveOther, { proLiveAt: 0, accountAt: 100 })).toBe(
      false,
    )
  })

  it('uses only the fresher side when subscription_id matches (including live inactive vs stale active)', () => {
    const liveCancelled = basePro({ active: false, pro: false, status: 'cancelled' })
    const staleActiveAcct = signedIn(baseAccountPro({ active: true, status: 'active' }))
    // Live Check again saw cancellation while accountPro still caches active: must be false.
    expect(isEffectivePro(liveCancelled, staleActiveAcct, { proLiveAt: 200, accountAt: 100 })).toBe(
      false,
    )
    // Once account reload lands with stale/updated state (accountAt >= proLiveAt), account wins.
    expect(isEffectivePro(liveCancelled, staleActiveAcct, { proLiveAt: 200, accountAt: 250 })).toBe(
      true,
    )

    const staleActiveLocal = basePro({ active: true, status: 'active' })
    const freshPausedAcct = signedIn(baseAccountPro({ active: false, status: 'paused' }))
    expect(
      isEffectivePro(staleActiveLocal, freshPausedAcct, { proLiveAt: 0, accountAt: 100 }),
    ).toBe(false)
  })
})
