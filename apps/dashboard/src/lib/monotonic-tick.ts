// Shared monotonic tick source for live Pro and account snapshot timestamps so updates
// arriving within the same millisecond still preserve strict ordering.

let proTick = 0
let accountTick = 0

/** Returns a strictly increasing timestamp across Pro live updates and account snapshots. */
export function nextProTick(now = Date.now()): number {
  proTick = Math.max(now, proTick + 1, accountTick + 1)
  return proTick
}

/** Returns a strictly increasing timestamp across account snapshots and Pro live updates. */
export function nextAccountTick(now = Date.now()): number {
  accountTick = Math.max(now, accountTick + 1, proTick + 1)
  return accountTick
}

/** Test hook: resets the Pro live timestamp floor. */
export function resetProTick(): void {
  proTick = 0
}

/** Test hook: resets the account snapshot timestamp floor. */
export function resetAccountTick(): void {
  accountTick = 0
}
