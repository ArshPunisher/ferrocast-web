// The Alerts gallery's order: Sparky's alerts first (Sparky peeks, the default for a new
// install, leads), then Spark's, then everything else in the catalogue's own order.

import type { GraphicId } from '@ferrocast/api'

/** Canonical character order: Sparky characters first (Sparky peeks leads), then Spark characters. */
export const CHARACTER_ORDER: readonly GraphicId[] = [
  'sparky-peeks',
  'sparky-cheers',
  'sparky-reacts',
  'sparky-presents',
  'spark-buddy',
  'spark-burst',
  'spark-glow',
  'spark-snap',
]

const CHARACTER_RANK = new Map<string, number>(CHARACTER_ORDER.map((id, i) => [id, i]))

/** Returns `ids` ordered with Sparky characters first, then Spark, preserving any extra ids at the end. */
export function orderedCharacterIds(ids: readonly GraphicId[]): GraphicId[] {
  return ids
    .map((id, i) => ({ id, i }))
    .sort(
      (a, b) =>
        (CHARACTER_RANK.get(a.id) ?? CHARACTER_ORDER.length) -
          (CHARACTER_RANK.get(b.id) ?? CHARACTER_ORDER.length) || a.i - b.i,
    )
    .map((x) => x.id)
}

const rank = (id: string): number => {
  if (id === 'builtin.sparky-peeks') return 0
  if (id.startsWith('builtin.sparky-')) return 1
  if (id.startsWith('builtin.spark-')) return 2
  return 3
}

/** A copy of `list` with Sparky's alerts, then Spark's, in front (stable inside each group). */
export function sparkyFirst<T extends { id: string }>(list: readonly T[]): T[] {
  return list
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d.id) - rank(b.d.id) || a.i - b.i)
    .map((x) => x.d)
}

const BUILTIN_CHARACTER_RANK = new Map<string, number>(
  CHARACTER_ORDER.map((id, i) => [`builtin.${id}`, i]),
)

/** A copy of `list` ordered identically to the Character grid (Sparky peeks/cheers/reacts/presents, then Spark buddy/burst/glow/snap, then any other built-ins). */
export function builtinCharacterFirst<T extends { id: string }>(list: readonly T[]): T[] {
  return list
    .map((d, i) => ({ d, i }))
    .sort((a, b) => {
      const ca = BUILTIN_CHARACTER_RANK.get(a.d.id)
      const cb = BUILTIN_CHARACTER_RANK.get(b.d.id)
      if (ca !== undefined || cb !== undefined) {
        return (ca ?? CHARACTER_ORDER.length) - (cb ?? CHARACTER_ORDER.length) || a.i - b.i
      }
      return rank(a.d.id) - rank(b.d.id) || a.i - b.i
    })
    .map((x) => x.d)
}
