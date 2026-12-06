import { describe, expect, it } from 'vitest'
import { defaultRules, type AlertRule } from '@ferrocast/api'
import { eventForRule, interruptState, ruleTargets, switchState } from './event-switch'

const rule = (id: string, kind: string, platforms: AlertRule['platforms'], enabled = true) =>
  ({ ...defaultRules()[0]!, id, kinds: [kind], platforms, enabled }) as AlertRule

describe('which rules an event switch drives', () => {
  it('is one per platform the event comes from, with that platform’s rule kind', () => {
    expect(ruleTargets('follow').map((t) => [t.platform, t.spec.ruleKind])).toEqual([
      ['twitch', 'follow'],
      ['kick', 'follow'],
    ])
    expect(ruleTargets('tip').map((t) => t.platform)).toEqual(['tips'])
    // Resub is Twitch's own event but answered by the subscription rule, as Sub is.
    expect(ruleTargets('resub').map((t) => t.spec.ruleKind)).toEqual(['subscription'])
    expect(ruleTargets('kicks').map((t) => [t.platform, t.spec.ruleKind])).toEqual([
      ['kick', 'platform_gift'],
    ])
  })
})

describe('names and shared switches', () => {
  it('names a rule as the old page did, so cloned rules keep their names', () => {
    expect(ruleTargets('sub')[0]!.spec.label).toBe('Sub & Resub')
    expect(ruleTargets('resub')[0]!.spec.label).toBe('Sub & Resub')
    expect(ruleTargets('sub')[1]!.spec.label).toBe('Sub')
    expect(ruleTargets('kicks')[0]!.spec.label).toBe('KICKs')
    expect(ruleTargets('superchat')[0]!.spec.label).toBe('Super Chat & Stickers')
  })
  it('Sub and Resub share Twitch’s rule, and the switch says so', () => {
    const rules = [rule('s', 'subscription', ['twitch'])]
    expect(switchState(rules, 'resub', 'all').note).toBe('Switches with Sub on Twitch')
    expect(switchState(rules, 'sub', 'twitch').note).toBe('Switches Resub on Twitch too')
    // Kick has no Resub, so nothing is shared there.
    expect(switchState(rules, 'sub', 'kick').note).toBeNull()
    expect(switchState(rules, 'follow', 'all').note).toBeNull()
  })
})

describe('the state of an event switch', () => {
  const rules = [rule('f', 'follow', [])]
  it('is on when every platform it comes from answers, off when none does', () => {
    expect(switchState(rules, 'follow', 'all').state).toBe('on')
    expect(switchState([rule('f', 'follow', [], false)], 'follow', 'all').state).toBe('off')
    expect(switchState([], 'follow', 'all').state).toBe('off')
  })
  it('is mixed under All platforms when the platforms differ, and says where it is on', () => {
    const mixed = [rule('ft', 'follow', ['twitch']), rule('fk', 'follow', ['kick'], false)]
    const s = switchState(mixed, 'follow', 'all')
    expect(s.state).toBe('mixed')
    expect(s.on).toEqual(['twitch'])
    expect(s.off).toEqual(['kick'])
    expect(s.hint).toBe('On for Twitch only')
  })
  it('names the platforms when more than one is on', () => {
    const mixed = [
      rule('g1', 'gift_batch', ['twitch']),
      rule('g2', 'gift_batch', ['youtube']),
      rule('g3', 'gift_batch', ['kick'], false),
    ]
    expect(switchState(mixed, 'gift', 'all').hint).toBe('On for Twitch and YouTube')
  })
  it('under one platform shows only that platform, never mixed', () => {
    const mixed = [rule('ft', 'follow', ['twitch']), rule('fk', 'follow', ['kick'], false)]
    expect(switchState(mixed, 'follow', 'twitch')).toMatchObject({ state: 'on', hint: null })
    expect(switchState(mixed, 'follow', 'kick')).toMatchObject({ state: 'off', hint: null })
  })
  it('has no switch for an event the platform cannot fire', () => {
    expect(switchState(rules, 'follow', 'youtube').state).toBe('none')
    expect(switchState(rules, 'follow', 'facebook').state).toBe('none')
  })
})

describe('the event a rule answers', () => {
  it('maps a rule to the event its link should open', () => {
    expect(eventForRule(rule('r', 'follow', []))).toBe('follow')
    expect(eventForRule(rule('r', 'raid', ['twitch']))).toBe('raid')
    expect(eventForRule(rule('r', 'paid_message', ['youtube']))).toBe('superchat')
    // Bits belong to Twitch, KICKs to Kick, Jewels to YouTube: the platform decides.
    expect(eventForRule(rule('r', 'platform_gift', ['kick']))).toBe('kicks')
    expect(eventForRule(rule('r', 'platform_gift', ['youtube']))).toBe('jewels')
    expect(eventForRule({ kinds: ['nonsense'], platforms: [] })).toBeNull()
  })
})

describe('the interrupt setting of an event', () => {
  const r = (id: string, platforms: AlertRule['platforms'], interrupt: boolean) =>
    ({ ...rule(id, 'follow', platforms), interrupt }) as AlertRule
  it('is the rule’s own setting, per platform the event comes from', () => {
    expect(interruptState([r('f', [], true)], 'follow', 'all')).toBe('on')
    expect(interruptState([r('f', [], false)], 'follow', 'all')).toBe('off')
    expect(
      interruptState([r('ft', ['twitch'], true), r('fk', ['kick'], false)], 'follow', 'all'),
    ).toBe('mixed')
    expect(
      interruptState([r('ft', ['twitch'], true), r('fk', ['kick'], false)], 'follow', 'twitch'),
    ).toBe('on')
  })
  it('has nothing to set without a rule or a platform for the event', () => {
    expect(interruptState([], 'follow', 'all')).toBe('none')
    expect(interruptState([r('f', [], true)], 'follow', 'youtube')).toBe('none')
  })
})
