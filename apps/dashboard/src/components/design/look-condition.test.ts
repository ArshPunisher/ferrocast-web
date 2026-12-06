import { describe, expect, it } from 'vitest'
import { isSimple } from './inspector'

// Review #19b: a look limited to a currency was shown in the one-condition select, which has no
// currency, so the limit was hidden (and its decimals refused).
describe('which conditions the one-condition select can show', () => {
  it('shows a plain amount, months, a message and a tier', () => {
    expect(isSimple({ type: 'amount_at_least', value: 5, currency: null })).toBe(true)
    expect(isSimple({ type: 'months_at_least', months: 3 })).toBe(true)
    expect(isSimple({ type: 'has_message' })).toBe(true)
    expect(isSimple({ type: 'tier_at_least', tier: 2 })).toBe(true)
  })
  it('sends an amount limited to a currency to the clause builder, which shows it', () => {
    expect(isSimple({ type: 'amount_at_least', value: 4.99, currency: 'USD' })).toBe(false)
  })
  it('sends everything else to the clause builder', () => {
    expect(isSimple({ type: 'platform_is', platform: 'kick' })).toBe(false)
    expect(isSimple({ type: 'all', of: [] })).toBe(false)
  })
})
