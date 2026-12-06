import { describe, expect, it } from 'vitest'
import { baseLook, type DesignVariation } from '@ferrocast/api'
import { chanceOf, reorderLooks, reorderLooksAt, withChance, withPriority } from './look-weight'

const v = (extra: Partial<DesignVariation> = {}): DesignVariation => ({
  id: 'a',
  name: 'A',
  condition: { type: 'has_message' },
  priority: 5,
  look: baseLook(),
  ...extra,
})

describe('a look’s chance', () => {
  it('reads as 1 (equal) when the look has none', () => {
    expect(chanceOf(v())).toBe(1)
    expect(chanceOf(v({ weight: 7 }))).toBe(7)
  })
  it('is written only when it is not the default, and the key goes away at 1', () => {
    expect('weight' in withChance(v(), 1)).toBe(false)
    expect('weight' in withChance(v({ weight: 4 }), 1)).toBe(false)
    expect(withChance(v(), 3).weight).toBe(3)
  })
  it('keeps to 0 to 1000 whole numbers', () => {
    expect(withChance(v(), -5).weight).toBe(0)
    expect(withChance(v(), 5000).weight).toBe(1000)
    expect(withChance(v(), 2.6).weight).toBe(3)
    expect(withChance(v(), Number.NaN).weight).toBeUndefined()
  })
  it('does not touch the look', () => {
    expect(withChance(v(), 3).look).toEqual(v().look)
  })
})

describe('a look’s priority', () => {
  it('a platform-limited look keeps its bonus over every platform when the number changes', () => {
    const onKick = v({
      condition: { type: 'platform_is', platform: 'kick' },
      priority: 105,
    })
    expect(withPriority(onKick, 7).priority).toBe(107)
    expect(withPriority(v(), 7).priority).toBe(7)
  })
})

describe('look order', () => {
  const a = v({ id: 'a', name: 'A', condition: { type: 'has_message' }, priority: 20 })
  const b = v({ id: 'b', name: 'B', condition: { type: 'tier_at_least', tier: 2 }, priority: 10 })
  const kick = v({
    id: 'k',
    name: 'K',
    condition: { type: 'platform_is', platform: 'kick' },
    priority: 105,
  })
  const def = v({ id: 'd', name: 'Default', condition: null, priority: 0 })
  it('moving a look above another swaps them and renumbers priorities, highest first', () => {
    const out = reorderLooks([a, b, def], 'b', 'a')
    expect(out.map((x) => x.id)).toEqual(['b', 'a', 'd'])
    expect(out[0]!.priority).toBeGreaterThan(out[1]!.priority)
    expect(out[1]!.priority).toBeGreaterThan(0)
  })
  it('keeps the default look last and at 0, and a platform look keeps its bonus', () => {
    const out = reorderLooks([a, kick, def], 'a', 'k')
    expect(out.map((x) => x.id)).toEqual(['k', 'a', 'd'])
    expect(out.find((x) => x.id === 'k')!.priority).toBeGreaterThanOrEqual(100)
    expect(out.find((x) => x.id === 'd')!.priority).toBe(0)
  })
  it('an unknown id changes nothing but the numbering', () => {
    expect(reorderLooks([a, b, def], 'zzz', 'a').map((x) => x.id)).toEqual(['a', 'b', 'd'])
  })
  it('moves by position, so a list whose ids differ (an event that reuses another event’s looks) still reorders', () => {
    const shown = [a, b, def]
    // The editor's own copy of the same looks carries other ids.
    const own = shown.map((x, i) => ({ ...x, id: `sub-${i}` }))
    const out = reorderLooksAt(own, 1, 0)
    expect(out.map((x) => x.id)).toEqual(['sub-1', 'sub-0', 'sub-2'])
    expect(out[0]!.priority).toBeGreaterThan(out[1]!.priority)
  })
  it('a position outside the list changes nothing', () => {
    expect(reorderLooksAt([a, b, def], 7, 0).map((x) => x.id)).toEqual(['a', 'b', 'd'])
  })
})

describe('withPriority', () => {
  const v = {
    id: 'a',
    name: 'A',
    condition: { type: 'has_message' },
    priority: 0,
    look: {},
  } as never
  it('holds the number people type to -100..100', () => {
    expect((withPriority(v, 500) as { priority: number }).priority).toBe(100)
    expect((withPriority(v, -500) as { priority: number }).priority).toBe(-100)
    expect((withPriority(v, 12.6) as { priority: number }).priority).toBe(13)
  })
  it('a look limited to a platform keeps its bonus on top of the held number', () => {
    const only = { ...(v as object), condition: { type: 'platform_is', platform: 'kick' } } as never
    expect((withPriority(only, 500) as { priority: number }).priority).toBe(200)
  })
})
