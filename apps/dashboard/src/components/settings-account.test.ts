import { describe, expect, it } from 'vitest'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { accountPlanLine, renewalLine } from './settings-account'

describe('the account plan line', () => {
  it('says nothing, not "Ends .", when a cancelled plan has no end date', () => {
    expect(
      accountPlanLine({ cancel_at_period_end: true, access_until: null, current_end: null }),
    ).toBe('')
  })
  it('names the end of a cancelled plan, and the renewal of a running one', () => {
    const end = Date.UTC(2027, 0, 15, 12)
    expect(
      accountPlanLine({ cancel_at_period_end: true, access_until: null, current_end: end }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({ cancel_at_period_end: false, access_until: null, current_end: end }),
    ).toMatch(/^Renews .*2027\.$/)
  })
})

describe('the PC plan renewal line', () => {
  it('says when a past-due renewal failed instead of claiming it renews', () => {
    const end = Date.UTC(2027, 0, 15, 12)
    const base: ProView = {
      active: true,
      pro: true,
      status: 'past_due',
      plan: 'monthly',
      subscription_id: 'sub_01abc',
      current_end: end,
      access_until: end,
      cancel_at_period_end: false,
      refunded: false,
      installs: 1,
      sales_open: true,
      prices: null,
      checked_at: end,
      stale: false,
      offline_grace_days: 7,
      launch_note: '',
      warning: null,
      features: NO_PRO_FEATURES,
      quotas: {},
    }
    expect(renewalLine(base)).toMatch(/^Renewal payment didn’t go through\. On until .*2027\.$/)
    expect(renewalLine({ ...base, access_until: null, current_end: null })).toBe(
      'Renewal payment didn’t go through.',
    )
  })
})
