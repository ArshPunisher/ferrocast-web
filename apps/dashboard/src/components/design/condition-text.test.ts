// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Condition } from '@ferrocast/api'
import { conditionText } from './inspector'

describe('conditionText', () => {
  it('words several clauses together instead of calling itself for ever (a match-all of two crashed the list)', () => {
    const c: Condition = {
      type: 'all',
      of: [
        { type: 'tier_is', tier: 2 },
        { type: 'months_at_least', months: 12 },
      ],
    }
    expect(conditionText(c)).toBe('Tier 2 and Months ≥ 12')
  })
  it('keeps the platform part last, whatever the nesting', () => {
    const c: Condition = {
      type: 'all',
      of: [
        { type: 'all', of: [{ type: 'has_message' }, { type: 'tier_at_least', tier: 2 }] },
        { type: 'platform_is', platform: 'kick' },
      ],
    }
    expect(conditionText(c)).toBe('Has a message and Tier 2+ · Only on Kick')
  })
  it('a plain condition and a platform one read as before', () => {
    expect(conditionText({ type: 'has_message' })).toBe('Has a message')
    expect(conditionText({ type: 'platform_is', platform: 'twitch' })).toBe('Only on Twitch')
    expect(conditionText(null)).toBe('Default')
  })
})
