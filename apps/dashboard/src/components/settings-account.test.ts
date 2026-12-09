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
  it('prefers access_until and uses past-due copy instead of Renews for past_due/pending/paused', () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const grace = Date.UTC(2027, 5, 20, 12)
    expect(
      accountPlanLine({
        status: 'past_due',
        cancel_at_period_end: false,
        current_end: past,
        access_until: grace,
      }),
    ).toMatch(/^Renewal payment didn’t go through\. On until .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'pending',
        cancel_at_period_end: false,
        current_end: past,
        access_until: grace,
      }),
    ).toMatch(/^Renewal is being retried\. On until .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'paused',
        cancel_at_period_end: false,
        current_end: past,
        access_until: grace,
      }),
    ).toBe('Pro is paused.')
  })

  it('never formats past dates or "Ends 31 Dec 9999" for forever grants', () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const forever = Date.UTC(9999, 11, 31, 23, 59, 59)
    expect(
      accountPlanLine({
        status: 'past_due',
        cancel_at_period_end: false,
        current_end: past,
        access_until: null,
      }),
    ).toBe('Renewal payment didn’t go through.')
    expect(
      accountPlanLine({
        status: 'pending',
        cancel_at_period_end: false,
        current_end: past,
        access_until: null,
      }),
    ).toBe('')
    expect(
      accountPlanLine({
        status: 'active',
        cancel_at_period_end: false,
        current_end: past,
        access_until: null,
      }),
    ).toBe('')
    expect(
      accountPlanLine({
        status: 'active',
        cancel_at_period_end: true,
        current_end: past,
        access_until: past,
      }),
    ).toBe('')
    expect(
      accountPlanLine({
        status: 'active',
        cancel_at_period_end: true,
        current_end: null,
        access_until: forever,
      }),
    ).toBe('Never ends.')
    expect(
      accountPlanLine({
        status: 'active',
        cancel_at_period_end: false,
        current_end: forever,
        access_until: null,
      }),
    ).toBe('Never ends.')
  })

  it('treats renews === false or source === "grant" as Ends, never Renews, while preserving past_due and pending copy', () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    const forever = Date.UTC(9999, 11, 31, 23, 59, 59)
    expect(
      accountPlanLine({
        status: 'active',
        source: 'grant',
        renews: false,
        cancel_at_period_end: false,
        current_end: null,
        access_until: future,
      }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'active',
        source: 'subscription',
        renews: false,
        cancel_at_period_end: false,
        current_end: null,
        access_until: future,
      }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'active',
        source: 'grant',
        cancel_at_period_end: false,
        current_end: null,
        access_until: future,
      }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'past_due',
        source: 'subscription',
        renews: false,
        cancel_at_period_end: false,
        current_end: past,
        access_until: future,
      }),
    ).toMatch(/^Renewal payment didn’t go through\. On until .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'pending',
        source: 'subscription',
        renews: false,
        cancel_at_period_end: false,
        current_end: past,
        access_until: future,
      }),
    ).toMatch(/^Renewal is being retried\. On until .*2027\.$/)
    expect(
      accountPlanLine({
        status: 'active',
        source: 'grant',
        renews: false,
        cancel_at_period_end: false,
        current_end: null,
        access_until: forever,
      }),
    ).toBe('Never ends.')
  })

  it('treats legacy plan/gateway/id comp payloads without source or renews as Ends, never Renews', () => {
    const future = Date.UTC(2027, 5, 20, 12)
    expect(
      accountPlanLine({
        plan: 'comp',
        cancel_at_period_end: false,
        current_end: future,
        access_until: future,
      }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({
        gateway: 'comp',
        cancel_at_period_end: false,
        current_end: null,
        access_until: future,
      }),
    ).toMatch(/^Ends .*2027\.$/)
    expect(
      accountPlanLine({
        subscription_id: 'comp_legacy_01',
        cancel_at_period_end: false,
        current_end: future,
        access_until: null,
      }),
    ).toMatch(/^Ends .*2027\.$/)
  })
})

describe('the PC plan renewal line', () => {
  const base: ProView = {
    active: true,
    pro: true,
    status: 'past_due',
    plan: 'monthly',
    subscription_id: 'sub_01abc',
    current_end: Date.UTC(2027, 0, 15, 12),
    access_until: Date.UTC(2027, 0, 15, 12),
    cancel_at_period_end: false,
    refunded: false,
    installs: 1,
    sales_open: true,
    prices: null,
    checked_at: Date.UTC(2027, 0, 15, 12),
    stale: false,
    offline_grace_days: 7,
    launch_note: '',
    warning: null,
    features: NO_PRO_FEATURES,
    quotas: {},
  }

  it('says when a past-due renewal failed instead of claiming it renews', () => {
    expect(renewalLine(base)).toMatch(/^Renewal payment didn’t go through\. On until .*2027\.$/)
    expect(renewalLine({ ...base, access_until: null, current_end: null })).toBe(
      'Renewal payment didn’t go through.',
    )
  })

  it('omits past dates for past_due, pending, active, cancelled, and test grants, and handles forever grants', () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const forever = Date.UTC(9999, 11, 31, 23, 59, 59)
    expect(
      renewalLine({ ...base, status: 'past_due', access_until: null, current_end: past }),
    ).toBe('Renewal payment didn’t go through.')
    expect(renewalLine({ ...base, status: 'pending', access_until: null, current_end: past })).toBe(
      '',
    )
    expect(renewalLine({ ...base, status: 'active', access_until: null, current_end: past })).toBe(
      '',
    )
    expect(
      renewalLine({
        ...base,
        status: 'active',
        cancel_at_period_end: true,
        access_until: past,
        current_end: past,
      }),
    ).toBe('')
    expect(
      renewalLine({
        ...base,
        status: 'active',
        cancel_at_period_end: true,
        access_until: forever,
        current_end: null,
      }),
    ).toBe('Never ends.')
    expect(
      renewalLine({
        ...base,
        subscription_id: 'comp_x1',
        gateway: 'comp',
        status: 'active',
        access_until: past,
        current_end: past,
      }),
    ).toBe('')
    expect(
      renewalLine({
        ...base,
        subscription_id: 'comp_x1',
        gateway: 'comp',
        status: 'active',
        access_until: forever,
        current_end: null,
      }),
    ).toBe('Given to you, never ends.')
  })
})
