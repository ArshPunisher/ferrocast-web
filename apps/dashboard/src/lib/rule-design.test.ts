import { describe, expect, it } from 'vitest'
import { looksFor, type AlertRule } from '@ferrocast/api'
import fixture from './__fixtures__/old-chance-rules.json'
import { designToRule, ruleToDesign } from './rule-design'

const tip = () => structuredClone((fixture.rules as unknown as AlertRule[])[0]!)

describe('a custom rule edited as looks', () => {
  it('shows the rule’s variations as looks, with their chance, condition and priority', () => {
    const d = ruleToDesign(tip(), 'tip', [])
    const looks = looksFor(d, 'tip')
    expect(looks.map((v) => v.id).sort()).toEqual([
      'tip-0',
      'tip-big',
      'tip-huge',
      'tip-only-on-the-rule',
    ])
    const big = looks.find((v) => v.id === 'tip-big')!
    expect(big.weight).toBe(3)
    expect(big.priority).toBe(5)
    expect(big.condition).toEqual({ type: 'has_message' })
    const first = looks.find((v) => v.id === 'tip-0')!
    expect(first.weight).toBeUndefined()
    expect(first.look.title).toBe('{name} tipped {amount}!')
    expect(d.id).toBe('rule:tip')
  })

  it('writes an edit back to the rule and keeps everything the editor does not show', () => {
    const rule = tip()
    rule.variations[1]!.css = '.fa{outline:1px solid red}'
    ;(rule.variations[1] as unknown as Record<string, unknown>).html = '<b>{name}</b>'
    const d = ruleToDesign(rule, 'tip', [])
    const looks = looksFor(d, 'tip')
    looks.find((v) => v.id === 'tip-big')!.look.title = 'Big one from {name}!'
    looks.find((v) => v.id === 'tip-big')!.weight = 6
    const saved = designToRule(rule, d, 'tip', { interrupt: true, platforms: ['twitch'] })
    const big = saved.variations.find((v) => v.id === 'tip-big')!
    expect(big.title).toBe('Big one from {name}!')
    expect(big.weight).toBe(6)
    expect((big as unknown as Record<string, unknown>).html).toBe('<b>{name}</b>')
    expect(saved.interrupt).toBe(true)
    expect(saved.platforms).toEqual(['twitch'])
    expect(saved.id).toBe('tip')
    expect(saved.kinds).toEqual(['tip'])
  })

  it('a chance back at Equal is written as 1 on the rule (the rule always has one)', () => {
    const d = ruleToDesign(tip(), 'tip', [])
    delete looksFor(d, 'tip').find((v) => v.id === 'tip-big')!.weight
    const saved = designToRule(tip(), d, 'tip', { interrupt: false, platforms: [] })
    expect(saved.variations.find((v) => v.id === 'tip-big')!.weight).toBe(1)
  })

  it('a look added in the editor becomes a variation, one removed is dropped', () => {
    const rule = tip()
    const d = ruleToDesign(rule, 'tip', [])
    const looks = looksFor(d, 'tip')
    looks.splice(
      looks.findIndex((v) => v.id === 'tip-huge'),
      1,
    )
    looks.push({ ...structuredClone(looks[1]!), id: 'tip-new', name: 'New look' })
    const saved = designToRule(rule, d, 'tip', { interrupt: false, platforms: [] })
    expect(saved.variations.map((v) => v.id)).toEqual([
      'tip-0',
      'tip-big',
      'tip-only-on-the-rule',
      'tip-new',
    ])
  })
})
