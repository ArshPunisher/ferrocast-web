// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Condition } from '@ferrocast/api'
import { conditionText, hasOwnName, lookTitles, nextVariationNumber } from './inspector'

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

describe('lookTitles (the looks list says what each look plays for)', () => {
  const v = (name: string, condition: Condition | null) => ({ name, condition })
  it('an unnamed look is called by its condition, in plain words', () => {
    expect(lookTitles([v('Every sub', null), v('Variation 1', { type: 'has_message' })])).toEqual([
      'Every sub',
      'With a message',
    ])
  })
  it('a look with a name of its own keeps it, and shows its condition beside it', () => {
    const named = v('Big tippers', { type: 'amount_at_least', value: 500, currency: null })
    expect(lookTitles([named])).toEqual(['Big tippers'])
    expect(hasOwnName(named)).toBe(true)
    expect(hasOwnName(v('Variation 2', { type: 'has_message' }))).toBe(false)
    expect(hasOwnName(v('Every sub', null))).toBe(false)
  })
  it('two looks with the same words get their own number, which stays when the order changes', () => {
    const a = v('Variation 1', { type: 'has_message' })
    const b = v('Variation 2', { type: 'has_message' })
    expect(lookTitles([a, b])).toEqual(['With a message (1)', 'With a message (2)'])
    expect(lookTitles([b, a])).toEqual(['With a message (2)', 'With a message (1)'])
    // One left: no number.
    expect(lookTitles([b])).toEqual(['With a message'])
  })
  it('an empty name falls back to the condition too', () => {
    expect(lookTitles([v('', { type: 'tier_at_least', tier: 2 })])).toEqual(['Tier 2+'])
  })
  it('two saved looks that both say "Variation 2" are still told apart, by their place', () => {
    const two = v('Variation 2', { type: 'has_message' })
    expect(lookTitles([two, { ...two }])).toEqual(['With a message (1)', 'With a message (2)'])
  })
})

describe('nextVariationNumber', () => {
  it('is one past the highest, so a new look never repeats a number after one is removed', () => {
    expect(nextVariationNumber([{ name: 'Every tip' }])).toBe(1)
    expect(nextVariationNumber([{ name: 'Every tip' }, { name: 'Variation 1' }])).toBe(2)
    // Variation 1 was removed: the next is 3, not a second 2.
    expect(nextVariationNumber([{ name: 'Every tip' }, { name: 'Variation 2' }])).toBe(3)
    expect(nextVariationNumber([{ name: 'Big tippers' }, { name: 'Variation 4' }])).toBe(5)
  })
})
