/**
 * Order-independent structural equality for JSON-shaped values (treats `undefined` object
 * properties as absent, matching `JSON.stringify` without key-insertion-order fragility).
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) {
    return true
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      const av = a[i] === undefined ? null : a[i]
      const bv = b[i] === undefined ? null : b[i]
      if (!sameJson(av, bv)) return false
    }
    return true
  }

  const objA = a as Record<string, unknown>
  const objB = b as Record<string, unknown>
  let countA = 0
  for (const k of Object.keys(objA)) {
    if (objA[k] === undefined) continue
    countA++
    if (!Object.hasOwn(objB, k) || objB[k] === undefined || !sameJson(objA[k], objB[k])) {
      return false
    }
  }
  let countB = 0
  for (const k of Object.keys(objB)) {
    if (objB[k] !== undefined) countB++
  }
  return countA === countB
}
