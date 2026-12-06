import { describe, expect, it } from 'vitest'
import { baseLook, type DesignVariation } from '@ferrocast/api'
import { chanceOf, withChance, withPriority } from './look-weight'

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
