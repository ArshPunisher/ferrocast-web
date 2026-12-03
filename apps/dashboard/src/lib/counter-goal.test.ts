import { describe, expect, it } from 'vitest'
import { COUNTER_MAX_GOAL } from '@ferrocast/api'
import { defaultGoal } from './counter-goal'

describe('defaultGoal: the goal a counter starts with when "Show a goal" is switched on', () => {
  it('is 100 when no total is known yet, and never below 100', () => {
    expect(defaultGoal(null)).toBe(100)
    expect(defaultGoal(0)).toBe(100)
    expect(defaultGoal(87)).toBe(100)
    expect(defaultGoal(99)).toBe(100)
  })

  it('is the next round number above the total, always above it', () => {
    expect(defaultGoal(100)).toBe(110)
    expect(defaultGoal(2840)).toBe(2900)
    expect(defaultGoal(6120)).toBe(6200)
    expect(defaultGoal(6199)).toBe(6200)
    expect(defaultGoal(6200)).toBe(6300)
    expect(defaultGoal(1_200_000)).toBe(1_300_000)
    for (const t of [0, 1, 99, 100, 101, 999, 1000, 4250, 52_000, 987_654, 12_345_678])
      expect(defaultGoal(t), String(t)).toBeGreaterThan(t)
  })

  it('stays inside the most a goal can be', () => {
    expect(defaultGoal(COUNTER_MAX_GOAL)).toBe(COUNTER_MAX_GOAL)
    expect(defaultGoal(99_999_999)).toBeLessThanOrEqual(COUNTER_MAX_GOAL)
    expect(defaultGoal(Number.NaN)).toBe(100)
    expect(defaultGoal(-5)).toBe(100)
  })
})
