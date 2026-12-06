import { describe, expect, it } from 'vitest'
import { defaultRules, type AlertRule } from '@ferrocast/api'
import {
  customRules,
  isStandardRule,
  kindChoices,
  newCustomRule,
  standardRuleFor,
} from './custom-rules'

const rule = (id: string, kind = 'tip'): AlertRule =>
  ({ ...defaultRules()[0]!, id, name: id, kinds: [kind], platforms: [] }) as AlertRule

describe('which rules are custom', () => {
  it('the starter rules, and the per-platform rules made from them, are standard', () => {
    for (const id of ['follow', 'sub', 'gift', 'bits', 'superchat', 'tip', 'raid', 'redeem'])
      expect(isStandardRule(rule(id)), id).toBe(true)
    expect(isStandardRule(rule('follow_twitch'))).toBe(true)
    expect(isStandardRule(rule('follow_twitch-lq3x-1'))).toBe(true)
    expect(isStandardRule(rule('tip-m1x2-3'))).toBe(true)
  })
  it('a rule made by hand or by the old editor with its own id is custom', () => {
    expect(isStandardRule(rule('custom-abc'))).toBe(false)
    expect(isStandardRule(rule('big-tips'))).toBe(false)
    expect(isStandardRule(rule('tipping'))).toBe(false)
    // Review #11: a custom id that merely starts like a starter rule's is still custom.
    for (const id of ['tip_big', 'follow-vip', 'sub_tier3', 'raid_squad', 'tip-big-1x'])
      expect(isStandardRule(rule(id)), id).toBe(false)
    expect(customRules([rule('tip'), rule('big-tips'), rule('custom-1')]).map((r) => r.id)).toEqual(
      ['big-tips', 'custom-1'],
    )
  })
})

describe('a new custom rule', () => {
  it('starts from the starter rule of its kind, with its own id and name, on for every platform', () => {
    const made = newCustomRule('raid', '  Big raids  ', ['raid'])
    expect(made.kinds).toEqual(['raid'])
    expect(made.name).toBe('Big raids')
    expect(made.id).toMatch(/^custom-/)
    expect(made.platforms).toEqual([])
    expect(made.enabled).toBe(true)
    expect(made.variations.length).toBeGreaterThan(0)
  })
  it('never reuses an id', () => {
    const a = newCustomRule('tip', 'A', [])
    const b = newCustomRule('tip', 'B', [a.id])
    expect(b.id).not.toBe(a.id)
  })
  it('offers each kind once, named by what it is', () => {
    const labels = kindChoices().map((k) => k.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(kindChoices().find((k) => k.kind === 'tip')!.label).toBe('Tip')
    expect(kindChoices().find((k) => k.kind === 'subscription')!.label).toMatch(/Sub/)
    // Every kind has a starter rule to begin from.
    for (const k of kindChoices()) expect(newCustomRule(k.kind, 'x', []).kinds).toEqual([k.kind])
  })
})

describe('the page of an event', () => {
  it('is its rule, found among the rules; the starter rule when there is none yet', () => {
    expect(standardRuleFor([rule('tip')], 'tip')).toBe('tip')
    expect(standardRuleFor([], 'raid')).toBe('raid')
    expect(standardRuleFor([rule('big-tips')], 'follow')).toBe('follow')
  })
})
