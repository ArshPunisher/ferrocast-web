import { describe, expect, it } from 'vitest'
import {
  EVENT_KEYS,
  designSample,
  matches,
  type Condition,
  type EventKey,
  type FerroEvent,
} from '@ferrocast/api'
import {
  clauseOptionsForEvent,
  defaultClauseForEvent,
  defaultLookCondition,
  defaultLookPlatform,
  eventCarries,
  impossibleReason,
  ruleInWords,
} from './platform-events'

type Loose = Record<string, unknown>
const sampleOf = (key: EventKey): FerroEvent => {
  const e = designSample(key)
  if (!e) throw new Error(`no sample for ${key}`)
  return structuredClone(e)
}
/** The sample with a message set, where the engine's event kind has a place for one. */
const withMessage = (e: FerroEvent): FerroEvent => {
  const k = e.kind as unknown as Loose
  switch (e.kind.type) {
    case 'tip':
      k.message = 'hello'
      break
    case 'subscription':
    case 'platform_gift':
      k.message = { text: 'hello' }
      break
    case 'paid_message':
      k.content = { text: 'hello' }
      break
    case 'reward_redemption':
      k.input = 'hello'
      break
    default:
      break
  }
  return e
}

// The table of what each event carries is not a guess: it must agree with the engine's own
// matching (`matches`) on the sample event of every look key.
describe('what an event carries, against the engine', () => {
  it.each(EVENT_KEYS.map((k) => [k]))('%s: message', (key) => {
    expect(matches({ type: 'has_message' }, withMessage(sampleOf(key)))).toBe(
      eventCarries(key).message,
    )
    expect(matches({ type: 'message_contains', text: 'hello' }, withMessage(sampleOf(key)))).toBe(
      eventCarries(key).message,
    )
  })
  it.each(EVENT_KEYS.map((k) => [k]))('%s: amount', (key) => {
    const e = sampleOf(key)
    const k = e.kind as unknown as Loose
    if (e.kind.type === 'reward_redemption') k.cost = 1_000_000
    if (e.kind.type === 'tip' || e.kind.type === 'paid_message') {
      const d = designSample(key, { amount: 1_000_000 })!
      expect(matches({ type: 'amount_at_least', value: 1, currency: null }, d)).toBe(true)
      return
    }
    if (e.kind.type === 'platform_gift') (k.value as Loose).amount = 1_000_000
    if (e.kind.type === 'gift_batch') k.count = 1_000_000
    if (e.kind.type === 'raid') k.viewers = 1_000_000
    if (e.kind.type === 'subscription') k.months = 1_000
    expect(matches({ type: 'amount_at_least', value: 1, currency: null }, e)).toBe(
      eventCarries(key).amount,
    )
  })
  it.each(EVENT_KEYS.map((k) => [k]))('%s: months, gift flag', (key) => {
    const e = sampleOf(key)
    const k = e.kind as unknown as Loose
    if (e.kind.type === 'subscription') {
      k.months = 99
      k.gifted_by = { display_name: 'someone' }
    }
    expect(matches({ type: 'months_at_least', months: 6 }, e)).toBe(eventCarries(key).months)
    expect(matches({ type: 'is_gifted' }, e)).toBe(eventCarries(key).gifted)
  })
  it.each(EVENT_KEYS.filter((k) => k !== 'member').map((k) => [k]))('%s: tier', (key) => {
    const e = sampleOf(key)
    const k = e.kind as unknown as Loose
    if ('tier' in k) k.tier = { type: 'tier2' }
    expect(matches({ type: 'tier_at_least', tier: 2 }, e)).toBe(eventCarries(key).tier)
  })
  it('a membership has no tiers (YouTube), so no tier rule is offered for it', () => {
    expect(eventCarries('member').tier).toBe(false)
    expect(clauseOptionsForEvent('member').map((o) => o.type)).not.toContain('tier_at_least')
  })
})

describe('new looks start with a rule their event can carry', () => {
  it.each(EVENT_KEYS.map((k) => [k]))('%s', (key) => {
    const c = defaultLookCondition(key)
    if (key === 'follow') {
      // A follow carries nothing to compare: its look is told by platform.
      expect(c).toBeNull()
      return
    }
    expect(c).not.toBeNull()
    expect(impossibleReason(c, key)).toBeNull()
    // And it is one the editor offers for that event.
    expect(clauseOptionsForEvent(key).map((o) => o.type)).toContain(c!.type)
  })
  it('names the starting rules the owner asked for', () => {
    expect(defaultLookCondition('tip')).toEqual({
      type: 'amount_at_least',
      value: 500,
      currency: null,
    })
    expect(defaultLookCondition('sub')).toEqual({ type: 'tier_at_least', tier: 2 })
    expect(defaultLookCondition('resub')).toEqual({ type: 'months_at_least', months: 6 })
    expect(defaultLookCondition('raid')).toEqual({
      type: 'amount_at_least',
      value: 10,
      currency: null,
    })
  })
  it('a follow look goes to the first platform that has none yet', () => {
    expect(defaultLookPlatform('follow', [null])).toBe('twitch')
    expect(defaultLookPlatform('follow', [null, 'twitch'])).toBe('kick')
    expect(defaultLookPlatform('follow', ['twitch', 'kick'])).toBe('twitch')
  })
})

describe('the rules an event can be given', () => {
  it('a follow is offered nothing about a message or amount', () => {
    const types = clauseOptionsForEvent('follow').map((o) => o.type)
    expect(types).not.toContain('has_message')
    expect(types).not.toContain('message_contains')
    expect(types).not.toContain('amount_at_least')
    expect(types).toEqual(['platform_is'])
  })
  it('a gift and a raid have no message, a raid no tier', () => {
    expect(clauseOptionsForEvent('gift').map((o) => o.type)).not.toContain('has_message')
    const raid = clauseOptionsForEvent('raid').map((o) => o.type)
    expect(raid).toEqual(['amount_at_least', 'amount_below'])
  })
  it('every offered rule of every event is one the event can carry', () => {
    for (const key of EVENT_KEYS)
      for (const o of clauseOptionsForEvent(key)) {
        if (o.type === 'platform_is') continue
        expect(
          impossibleReason(defaultClauseForEvent(key, 'twitch', o.type), key),
          `${key} ${o.type}`,
        ).toBeNull()
      }
  })
})

describe('a rule that can never match says why', () => {
  const msg: Condition = { type: 'has_message' }
  it('a follow with a message rule', () => {
    expect(impossibleReason(msg, 'follow')).toBe('follows have no message')
  })
  it('names the event in plain words', () => {
    expect(impossibleReason(msg, 'raid')).toBe('raids have no message')
    expect(impossibleReason(msg, 'gift')).toBe('gifts have no message')
    expect(impossibleReason(msg, 'superchat')).toBeNull()
    expect(impossibleReason({ type: 'amount_at_least', value: 5, currency: null }, 'follow')).toBe(
      'follows have no amount',
    )
    expect(impossibleReason({ type: 'platform_is', platform: 'youtube' }, 'follow')).toBe(
      'follows do not come from YouTube',
    )
  })
  it('one impossible clause in an all-rule is enough; one possible branch of an any-rule is not', () => {
    const all: Condition = { type: 'all', of: [{ type: 'platform_is', platform: 'twitch' }, msg] }
    expect(impossibleReason(all, 'follow')).toBe('follows have no message')
    const any: Condition = { type: 'any', of: [msg, { type: 'platform_is', platform: 'kick' }] }
    expect(impossibleReason(any, 'follow')).toBeNull()
    expect(impossibleReason({ type: 'any', of: [msg, msg] }, 'follow')).toBe(
      'follows have no message',
    )
  })
  it('the normal look and rules that can match say nothing', () => {
    expect(impossibleReason(null, 'follow')).toBeNull()
    expect(impossibleReason({ type: 'platform_is', platform: 'kick' }, 'follow')).toBeNull()
    expect(impossibleReason({ type: 'tier_at_least', tier: 1 }, 'member')).toBeNull()
    expect(impossibleReason({ type: 'tier_at_least', tier: 2 }, 'member')).toBe(
      'members have no tier',
    )
  })
})

describe('a rule in words', () => {
  it('reads as a sentence after "Plays when"', () => {
    expect(ruleInWords(null, 'follow')).toBe('no other look matches')
    expect(ruleInWords({ type: 'amount_at_least', value: 500, currency: null }, 'tip')).toBe(
      'the tip is 500 or more',
    )
    expect(ruleInWords({ type: 'amount_at_least', value: 10, currency: null }, 'raid')).toBe(
      'the raid has 10 or more viewers',
    )
    expect(ruleInWords({ type: 'months_at_least', months: 6 }, 'resub')).toBe(
      'it is 6 or more months in',
    )
    expect(ruleInWords({ type: 'has_message' }, 'sub')).toBe('it has a message')
    expect(
      ruleInWords(
        { type: 'all', of: [{ type: 'platform_is', platform: 'twitch' }, { type: 'has_message' }] },
        'sub',
      ),
    ).toBe('it comes from Twitch, and it has a message')
  })

  it('says KICKs for a Kick gift and bits for Twitch', () => {
    const rule: Condition = { type: 'amount_at_least', value: 500, currency: null }
    expect(ruleInWords(rule, 'bits', 'kick')).toBe('it has 500 or more KICKs')
    expect(ruleInWords(rule, 'bits', 'twitch')).toBe('it has 500 or more bits')
    expect(ruleInWords({ type: 'all', of: [rule] }, 'bits', 'kick')).toBe(
      'it has 500 or more KICKs',
    )
  })
})
