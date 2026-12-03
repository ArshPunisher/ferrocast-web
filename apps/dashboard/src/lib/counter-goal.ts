import { COUNTER_MAX_GOAL } from '@ferrocast/api'

/**
 * The goal a counter starts with when "Show a goal" is switched on: the next round number above
 * the total you have now (two significant digits: 6,120 gives 6,200 and 1,200,000 gives
 * 1,300,000), never below 100 and never past the most a goal can be. 100 when no total is known.
 */
export function defaultGoal(total: number | null): number {
  if (total === null || !Number.isFinite(total) || total < 0) return 100
  const above = Math.floor(total) + 1
  const step = 10 ** Math.max(0, String(above).length - 2)
  return Math.min(COUNTER_MAX_GOAL, Math.max(100, Math.ceil(above / step) * step))
}
