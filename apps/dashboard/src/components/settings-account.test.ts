import { describe, expect, it } from 'vitest'
import { accountPlanLine } from './settings-account'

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
