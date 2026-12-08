// One shared copy of the Ferrocast account for the sidebar's account bar, Get Pro, the plans
// page and the Account page. In the app it comes from the engine (`/api/v1/pro/account`); on
// the web dashboard from the relay's cookie session. While the app waits for the browser to
// finish signing in, it looks again every 1.5 s. Signed in, it asks again when the window comes
// back and every few minutes while it's shown, so Pro given from the Control Center (or a plan
// bought on the website) shows without restarting (owner, 10 Nov).

import { useEffect, useSyncExternalStore } from 'react'
import {
  appAccountApi,
  webAccountApi,
  type AccountApi,
  type AccountView,
  type ProView,
  type WebAccountApi,
} from '@ferrocast/api'
import { useLive } from './store'
import { getProStatus, onProLoaded, refreshProStatus } from './pro-status'

let current: AccountView | null = null
let loading: Promise<void> | null = null
let inFlight: { fresh: boolean; raw: Promise<AccountView | null> } | null = null
/** The first read of the account failed (nothing known yet): the Account page says so. */
let loadFailed = false
let poll: ReturnType<typeof setTimeout> | null = null
const subs = new Set<() => void>()
const PENDING_POLL_MS = 1500
/** While shown, the account is asked again this often… */
const SHOWN_POLL_MS = 3 * 60_000
/** …and when the window comes back, at most this often. */
const BACK_MIN_MS = 20_000

function sameSubDisagrees(pro: ProView | null, acct: AccountView | null): boolean {
  if (acct?.state !== 'signed_in' || !acct.pro?.subscription_id || !pro?.subscription_id)
    return false
  if (pro.subscription_id !== acct.pro.subscription_id) return false
  return (
    Boolean(pro.active) !== Boolean(acct.pro.active) ||
    pro.status !== acct.pro.status ||
    Boolean(pro.cancel_at_period_end) !== Boolean(acct.pro.cancel_at_period_end)
  )
}

function accountPlanKey(v: AccountView | null): string | null {
  if (v?.state !== 'signed_in') return null
  return `${v.plan}:${v.pro?.active}:${v.pro?.status ?? ''}:${!!v.pro?.cancel_at_period_end}`
}

function triggerAppProRefresh(): void {
  const c = useLive.getState().conn
  if (c) void refreshProStatus(c.client)
}

let hookedProLoad = false
function ensureProLoadHook(): void {
  if (hookedProLoad) return
  hookedProLoad = true
  onProLoaded((p) => {
    if (api?.where === 'app' && sameSubDisagrees(p, current)) triggerAppProRefresh()
  })
}

export function publishAccount(v: AccountView | null): void {
  ensureProLoadHook()
  asking++
  inFlight = null
  loadFailed = false
  const wasPending = current?.state === 'pending'
  const planBefore = accountPlanKey(current)
  current = v
  subs.forEach((f) => f())
  if (poll) clearTimeout(poll)
  poll = null
  if (v?.state === 'pending' && api) poll = setTimeout(() => void reloadAccount(), PENDING_POLL_MS)
  // Signing in, a plan change, or a cached Pro view that disagrees with the account's copy of
  // the same subscription can leave this PC's Pro stale: ask for it again.
  const planChanged =
    planBefore !== null && v?.state === 'signed_in' && planBefore !== accountPlanKey(v)
  const staleSameSub = sameSubDisagrees(getProStatus(), v)
  if (
    (wasPending || planChanged || staleSameSub) &&
    v?.state === 'signed_in' &&
    api?.where === 'app'
  )
    triggerAppProRefresh()
}

/** Test hook. */
export function resetAccount(): void {
  asking++
  current = null
  loading = null
  inFlight = null
  loadFailed = false
  lastAsked = 0
  api = null
  if (poll) clearTimeout(poll)
  poll = null
  subs.forEach((f) => f())
}

function subscribe(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

let api: AccountApi | null = null

/** The relay's origin for the web dashboard: the config script's `api` without `/r`. */
function serverOrigin(): string {
  return (window.__FERROCAST__?.api ?? window.location.origin).replace(/\/r\/?$/, '')
}

/** The web dashboard (served by the relay): `window.__FERROCAST__.remote` on a real host. */
export function onWebHost(): boolean {
  return window.__FERROCAST__?.remote === true
}

/** The relay's origin when running on the web host, else undefined. */
export function relayOrigin(): string | undefined {
  return typeof window !== 'undefined' && onWebHost() ? serverOrigin() : undefined
}

/** The account API for this dashboard (the app's engine, or the web host's relay). */
export function accountApi(): AccountApi | null {
  ensureProLoadHook()
  if (api) return api
  const conn = useLive.getState().conn
  // The server's address comes from the config script (`<api host>/r`), so the dashboard
  // can live on the website's address while sign-in and data stay on the API host.
  if (onWebHost()) api = webAccountApi(serverOrigin(), undefined, window.location.origin)
  // A phone in the demo acts as a paired phone: its account lives on the web host.
  else if (conn && !conn.remote) api = appAccountApi(conn.client)
  return api
}

/** The web host's API, for checkout and prices (null in the app). */
export function webApi(): WebAccountApi | null {
  const a = accountApi()
  return a?.where === 'web' ? (a as WebAccountApi) : null
}

/** Each ask's number: only the latest one's answer is shown (a slow one can't overwrite it). */
let asking = 0

function startStatus(a: AccountApi, fresh: boolean, force = false): Promise<AccountView | null> {
  if (!force && inFlight && (inFlight.fresh || !fresh || a.where === 'web')) return inFlight.raw
  const mine = ++asking
  // Asking again after a failure: show loading, so a second failure is seen to be a new answer.
  if (loadFailed && !current) {
    loadFailed = false
    subs.forEach((f) => f())
  }
  lastAsked = Date.now()
  const raw = a
    .status(fresh)
    .then((v) => {
      if (mine !== asking) return current
      publishAccount(v)
      return v
    })
    .catch((e) => {
      if (mine === asking && !current) {
        loadFailed = true
        subs.forEach((f) => f())
      }
      throw e
    })
    .finally(() => {
      if (inFlight?.raw === raw) inFlight = null
    })
  inFlight = { fresh, raw }
  return raw
}

export async function reloadAccount(fresh = false, force = false): Promise<AccountView | null> {
  const a = accountApi()
  if (!a) return null
  try {
    return await startStatus(a, fresh, force)
  } catch {
    // Quiet: the account bar keeps what it last knew (or stays hidden). The Account page,
    // when there is nothing known, offers Try again (loadFailed was set in startStatus).
    return current
  }
}

/** Refreshes the account and throws on failure (for interactive status buttons). */
export async function refreshAccount(fresh = true, force = false): Promise<AccountView | null> {
  const a = accountApi()
  if (!a) return null
  return startStatus(a, fresh, force)
}

/** True when the account could not be read and nothing is known yet. */
export function useAccountLoadFailed(): boolean {
  return useSyncExternalStore(subscribe, () => loadFailed && !current)
}

let watching = false
let lastAsked = 0

/** Asks again while the window is shown: when it comes back, and every few minutes. */
export function watchAccount(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  const again = (min: number) => {
    if (document.visibilityState !== 'visible' || current?.state !== 'signed_in') return
    if (Date.now() - lastAsked < min) return
    lastAsked = Date.now()
    void reloadAccount(true)
  }
  const back = () => again(BACK_MIN_MS)
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', back)
  setInterval(() => again(SHOWN_POLL_MS - 5_000), SHOWN_POLL_MS)
}

/**
 * The account, loaded once and shared. `null` while it loads, when there's no engine yet, or
 * when it couldn't be read: the sidebar then shows nothing account-related.
 */
export function useAccount(): AccountView | null {
  const conn = useLive((s) => s.conn)
  const v = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    if (!conn && !onWebHost()) return
    watchAccount()
    if (current || loading) return
    const p = reloadAccount()
      .then(() => undefined)
      .finally(() => {
        if (loading === p) loading = null
      })
    loading = p
  }, [conn])
  return v
}
