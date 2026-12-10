// A look's chance (its `weight`) and priority as the editor shows them.

import type { DesignVariation } from '@ferrocast/api'
import { MAX_WEIGHT } from '@ferrocast/api'
import { reorderVariationsById } from '../components/alerts/platform-events'
import { PLATFORM_PRIORITY_BONUS, onlyOn, priorityFor } from './event-platforms'

/** The chance a look has among looks of the same priority (1 when it has none: equal). */
export function chanceOf(v: DesignVariation): number {
  return v.weight ?? 1
}

/** The look with this chance; at the default (1) the field is dropped, so files stay as they were. */
export function withChance(v: DesignVariation, chance: number): DesignVariation {
  const { weight: _old, ...rest } = v
  if (!Number.isFinite(chance)) return rest
  const w = Math.min(MAX_WEIGHT, Math.max(0, Math.round(chance)))
  return w === 1 ? rest : { ...rest, weight: w }
}

/** The most a priority can be, up or down (the field's own limit; the platform bonus is on top). */
export const MAX_PLAIN_PRIORITY = 100

/**
 * A platform-limited look the editor boosted (its number is the bonus plus a number the field
 * allows). A look saved before the bonus existed (a platform condition, any small priority) is
 * not: its number is shown and kept as it is.
 */
export const isBoosted = (v: Pick<DesignVariation, 'condition' | 'priority'>): boolean =>
  onlyOn(v.condition) !== null && v.priority >= PLATFORM_PRIORITY_BONUS - MAX_PLAIN_PRIORITY

/** The priority people see: without the bonus a platform-limited look gets over the others. */
export function plainPriority(v: DesignVariation): number {
  return isBoosted(v) ? v.priority - PLATFORM_PRIORITY_BONUS : v.priority
}

/** The look with this priority (a platform-limited look keeps its bonus). */
export function withPriority(v: DesignVariation, plain: number): DesignVariation {
  const n = Math.max(-MAX_PLAIN_PRIORITY, Math.min(MAX_PLAIN_PRIORITY, Math.round(plain)))
  return { ...v, priority: onlyOn(v.condition) ? n + PLATFORM_PRIORITY_BONUS : n }
}

/**
 * Moves one special look before/after another and renumbers the special looks' priorities from
 * their new order (highest first); a look limited to a platform keeps its bonus over the others.
 * The default look stays last.
 */
export function reorderLooks(
  variations: readonly DesignVariation[],
  fromId: string,
  toId: string,
): DesignVariation[] {
  return reorderVariationsById(variations, fromId, toId).map((v) =>
    v.condition === null ? v : { ...v, priority: priorityFor(v.condition, v.priority) },
  )
}

/** The same as `reorderLooks`, by position in the list (the ids of a shown copy can differ). */
export function reorderLooksAt(
  variations: readonly DesignVariation[],
  from: number,
  to: number,
): DesignVariation[] {
  const f = variations[from]
  const t = variations[to]
  if (!f || !t) return [...variations]
  return reorderLooks(variations, f.id, t.id)
}
