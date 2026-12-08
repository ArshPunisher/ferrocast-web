// One shared copy of this install's Pro status for the parts of the app that look different
// once Pro is on (the sidebar seam, the Pro mark, the account chip, Home's welcome strip and
// the one-time unlock). Settings › Pro publishes every fresh answer here, so paying in the
// browser turns the whole app Pro without a reload.

import { useEffect, useSyncExternalStore } from 'react'
import { proApi, type FerroClient, type ProView } from '@ferrocast/api'
import { useLive } from './store'

let current: ProView | null = null
let loading: Promise<void> | null = null
/** Why the last check failed (null while it works), so a screen can say so and offer a retry. */
let failure: unknown = null
/** Bumped by a reset: an answer from before it belongs to an old connection and is dropped. */
let generation = 0
/** Bumped by every publishPro: an older initial GET won't overwrite a fresher refresh/publish. */
let publishSeq = 0
let refreshSeq = 0
const subs = new Set<() => void>()
const loadListeners = new Set<(p: ProView) => void>()

export function getProStatus(): ProView | null {
  return current
}

/** Runs once for each initial `GET /api/v1/pro` response from `loadPro` (never on `publishPro`). */
export function onProLoaded(fn: (p: ProView) => void): () => void {
  loadListeners.add(fn)
  return () => {
    loadListeners.delete(fn)
  }
}

/** Settings › Pro (and explicit refreshes/mutations) hand every new status here. */
export function publishPro(v: ProView | null): void {
  commitPro(v, true)
}

function commitPro(v: ProView | null, supersedeRefresh: boolean): void {
  publishSeq++
  if (supersedeRefresh) refreshSeq++
  // A good answer ends any earlier failure for good (it must not come back with a later null).
  if (v) failure = null
  current = v
  subs.forEach((f) => f())
}

/**
 * Fetch `GET /api/v1/pro` for Settings › Pro without superseding an in-flight `refreshProStatus`.
 * If a newer commit landed while the GET was waiting, return that fresher value instead.
 */
export async function fetchProStatus(client: FerroClient): Promise<ProView> {
  const mine = generation
  const seq = publishSeq
  const p = await proApi(client).status()
  if (mine !== generation || seq !== publishSeq) return current ?? p
  commitPro(p, false)
  return p
}

/** Subscribe to committed Pro status changes without triggering a background `loadPro`. */
export function onProChange(fn: (v: ProView | null) => void): () => void {
  const listener = () => fn(current)
  subs.add(listener)
  return () => {
    subs.delete(listener)
  }
}

/** Test hook: forget the shared status. */
export function resetProStatus(): void {
  current = null
  loading = null
  failure = null
  generation++
  publishSeq++
  refreshSeq++
  subs.forEach((f) => f())
}

function subscribe(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

/**
 * This install's Pro status, loaded once and shared. `null` while it loads, on a phone
 * (Pro's status stays on the PC) or when the check failed: nothing Pro shows then (R-01).
 */
export function useProStatus(): ProView | null {
  const conn = useLive((s) => s.conn)
  const remote = useLive((s) => s.remote)
  const v = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    if (!conn || remote || current || loading) return
    loadPro(conn.client)
  }, [conn, remote])
  return remote ? null : v
}

function loadPro(client: FerroClient): void {
  const mine = generation
  const seq = publishSeq
  const startRefresh = refreshSeq
  // Asking again: the old failure is over, the screen shows loading until this one answers.
  if (failure !== null) {
    failure = null
    subs.forEach((f) => f())
  }
  const p = proApi(client)
    .status()
    .then((v) => {
      if (mine !== generation || seq !== publishSeq) return
      commitPro(v, false)
      if (refreshSeq === startRefresh) loadListeners.forEach((fn) => fn(v))
    })
    .catch((e: unknown) => {
      if (mine !== generation || seq !== publishSeq) return
      failure = e
      subs.forEach((f) => f())
    })
    .finally(() => {
      if (mine === generation && loading === p) loading = null
    })
  loading = p
}

/** Ask the engine to refresh Pro from the relay; drops answers superseded by reset or newer refresh. */
export function refreshProStatus(client: FerroClient): Promise<ProView | null> {
  const mine = generation
  const seq = ++refreshSeq
  return proApi(client)
    .refresh()
    .then((p) => {
      if (mine !== generation || seq !== refreshSeq) return null
      publishPro(p)
      return p
    })
    .catch(() => null)
}

/** Set when the shared Pro check failed; `retry` asks again. For screens that need the answer. */
export function useProStatusFailure(): { error: unknown; retry: () => void } {
  const conn = useLive((s) => s.conn)
  const error = useSyncExternalStore(subscribe, () => (current ? null : failure))
  return {
    error,
    retry: () => {
      if (!conn || loading) return
      failure = null
      subs.forEach((f) => f())
      loadPro(conn.client)
    },
  }
}

/** A test grant (`comp_…`, made by the owner on the relay): Pro with no gateway behind it. */
export function isTestGrant(p: Pick<ProView, 'subscription_id' | 'gateway'>): boolean {
  return p.gateway === 'comp' || !!p.subscription_id?.startsWith('comp_')
}

/** "Pro, yearly" for the account chip ("Pro, test" for a test grant). */
export function proPlanLine(p: ProView): string {
  if (isTestGrant(p)) return 'Pro, test grant'
  if (p.plan === 'yearly') return 'Pro, yearly'
  if (p.plan === 'monthly') return 'Pro, monthly'
  return 'Pro'
}

/** "NP" for NovaPlays or noor_plays, "M" for Meera. */
export function accountInitials(name: string): string {
  const words = name
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const [a, b] = words
  return (([...(a ?? '')][0] ?? '') + ([...(b ?? '')][0] ?? '')).toUpperCase() || 'FC'
}

// The unlock plays once per subscription: the id it last played for is kept here.
const SHOWN_KEY = 'fc-pro-unlock-shown'
const WELCOME_KEY = 'fc-pro-welcome-dismissed'

function read(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function write(k: string, v: string): void {
  try {
    localStorage.setItem(k, v)
  } catch {
    // Private window or blocked storage: the moment may play again next time, no harm.
  }
}

/** The key the unlock is remembered by: the subscription, or one key for an id-less Pro. */
function proKey(p: Pick<ProView, 'subscription_id'>): string {
  return p.subscription_id ?? 'pro'
}

export function unlockShown(p: ProView): boolean {
  return read(SHOWN_KEY) === proKey(p)
}
export function markUnlockShown(p: Pick<ProView, 'subscription_id'>): void {
  write(SHOWN_KEY, proKey(p))
}
export function welcomeDismissed(p: ProView): boolean {
  return read(WELCOME_KEY) === proKey(p)
}
export function dismissWelcome(p: ProView): void {
  write(WELCOME_KEY, proKey(p))
}

/** Fired when the unlock closes, so the sidebar seam and Home's strip can arrive once. */
export const PRO_UNLOCKED_EVENT = 'fc-pro-unlocked'
