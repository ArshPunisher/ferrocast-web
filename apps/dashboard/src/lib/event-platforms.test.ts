import { describe, expect, it } from 'vitest'
import type { Condition } from '@ferrocast/api'
import { EVENT_KEYS } from '@ferrocast/api'
import {
  EVENT_SOURCES,
  alertCount,
  eventsFor,
  onlyOn,
  onlyOnChoices,
  priorityFor,
  withPlatform,
  withoutPlatform,
} from './event-platforms'

describe('platform filter', () => {
  it('lists every alert for All and the matching ones for a platform', () => {
    expect(eventsFor('all')).toEqual([...EVENT_KEYS])
    expect(alertCount('all')).toBe(12)
    expect(eventsFor('twitch')).toEqual([
      'follow',
      'sub',
      'resub',
      'gift',
      'bits',
      'raid',
      'redeem',
    ])
    expect(eventsFor('kick')).toEqual(['follow', 'sub', 'gift', 'kicks'])
    expect(eventsFor('youtube')).toEqual(['gift', 'member', 'jewels', 'superchat'])
    expect(eventsFor('tips')).toEqual(['tip'])
  })
  it('knows Facebook fires no alerts (comments only)', () => {
    expect(eventsFor('facebook')).toEqual([])
    for (const k of EVENT_KEYS) expect(EVENT_SOURCES[k]).not.toContain('facebook')
  })
  it('limits a look only to platforms the event comes from', () => {
    expect(onlyOnChoices('sub')).toEqual(['twitch', 'kick'])
    expect(onlyOnChoices('member')).toEqual(['youtube'])
    expect(onlyOnChoices('tip')).toEqual([])
  })
})

describe('Only on', () => {
  const amount: Condition = { type: 'amount_at_least', value: 500, currency: null }
  it('reads the platform from a plain or combined condition, and old designs read as All', () => {
    expect(onlyOn(null)).toBeNull()
    expect(onlyOn(amount)).toBeNull()
    expect(onlyOn({ type: 'platform_is', platform: 'kick' })).toBe('kick')
    expect(onlyOn({ type: 'all', of: [amount, { type: 'platform_is', platform: 'twitch' }] })).toBe(
      'twitch',
    )
  })
  it('sets, changes and clears it without touching the other condition', () => {
    const kick = withPlatform(amount, 'kick')
    expect(kick).toEqual({ type: 'all', of: [amount, { type: 'platform_is', platform: 'kick' }] })
    expect(withPlatform(kick, 'twitch')).toEqual({
      type: 'all',
      of: [amount, { type: 'platform_is', platform: 'twitch' }],
    })
    expect(withPlatform(kick, null)).toEqual(amount)
    expect(withPlatform(null, 'kick')).toEqual({ type: 'platform_is', platform: 'kick' })
    expect(withPlatform({ type: 'platform_is', platform: 'kick' }, null)).toBeNull()
    expect(withoutPlatform(kick)).toEqual(amount)
  })
  it('gives a platform look a higher priority than any look for all platforms', () => {
    expect(priorityFor({ type: 'platform_is', platform: 'kick' }, 5)).toBeGreaterThan(
      priorityFor(amount, 50),
    )
  })
})
