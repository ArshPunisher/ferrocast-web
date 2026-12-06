import { describe, expect, it } from 'vitest'
import {
  baseLook,
  newAlertDesign,
  pickLook,
  designSample,
  seededRandom,
  type AlertDesign,
  type AlertRule,
  type DesignVariation,
} from '@ferrocast/api'
import fixture from './__fixtures__/old-chance-rules.json'
import { migrateRuleChance } from './rule-chance'

const rules = fixture.rules as unknown as AlertRule[]

/** A 4.1.x design: the looks have no `weight` at all (JSON round trip drops any undefined). */
function oldDesign(): AlertDesign {
  const d = newAlertDesign('Mine') as AlertDesign
  const base = d.content.events.tip!.variations[0]!
  const looks: DesignVariation[] = [
    { ...base, id: 'tip-0', name: 'Every tip', condition: null, priority: 0 },
    {
      ...base,
      id: 'tip-big',
      name: 'Big tip',
      condition: { type: 'has_message' } as const,
      priority: 5,
    },
    {
      ...base,
      id: 'tip-huge',
      name: 'Huge tip',
      condition: { type: 'has_message' } as const,
      priority: 5,
    },
  ].map((v) => ({ ...v, look: baseLook() }))
  d.content.events.tip = { variations: looks }
  return JSON.parse(JSON.stringify(d)) as AlertDesign
}

describe('moving the Chance values of old alert rules into the design looks', () => {
  it('copies a rule look’s chance onto the design look with the same id', () => {
    const { design, moved } = migrateRuleChance(oldDesign(), rules)
    const tip = design.content.events.tip!.variations
    expect(tip.find((v) => v.id === 'tip-big')!.weight).toBe(3)
    expect(tip.find((v) => v.id === 'tip-huge')!.weight).toBe(0)
    expect(moved).toBe(2)
  })

  it('writes nothing for a default chance, and nothing for a look the design does not have', () => {
    const { design } = migrateRuleChance(oldDesign(), rules)
    const tip = design.content.events.tip!.variations
    expect('weight' in tip.find((v) => v.id === 'tip-0')!).toBe(false)
    expect(tip.some((v) => v.id === 'tip-only-on-the-rule')).toBe(false)
    expect(design.content.events.follow!.variations.every((v) => !('weight' in v))).toBe(true)
  })

  it('never overwrites a chance the design already has', () => {
    const d = oldDesign()
    d.content.events.tip!.variations[1]!.weight = 8
    const { design, moved } = migrateRuleChance(d, rules)
    expect(design.content.events.tip!.variations[1]!.weight).toBe(8)
    expect(moved).toBe(1)
  })

  it('leaves a design with nothing to move exactly as it is', () => {
    const d = newAlertDesign('Plain') as AlertDesign
    expect(migrateRuleChance(d, rules)).toEqual({ design: d, moved: 0 })
  })

  it('the moved chance plays: 3 to 1 against a zero never picked', () => {
    const { design } = migrateRuleChance(oldDesign(), rules)
    const e = designSample('tip')!
    if (e.kind.type === 'tip') e.kind.message = 'hi'
    const rand = seededRandom(4)
    const seen: Record<string, number> = {}
    for (let i = 0; i < 500; i++) {
      const id = pickLook(design, e, rand)!.variation.id
      seen[id] = (seen[id] ?? 0) + 1
    }
    expect(seen).toEqual({ 'tip-big': 500 })
  })
})
