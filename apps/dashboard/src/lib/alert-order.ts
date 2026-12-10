// The Alerts gallery's order: Sparky's alerts first (Sparky peeks, the default for a new
// install, leads), then Spark's, then everything else in the catalogue's own order.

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
