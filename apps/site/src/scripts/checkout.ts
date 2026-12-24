// /checkout/: opens a Paddle transaction the relay made. The visitor arrives from the Ferrocast
// app, the web dashboard or a Paddle email with `?_ptxn=txn_...` in the address. In order:
//
//   0. while international checkout is not open, say so and stop (data-open="0");
//   1. check the id (nothing is loaded from Paddle for a missing or odd one);
//   2. ask the relay which Paddle to use (`GET /v1/pro/prices`: environment and client token,
//      so switching sandbox and live is a relay setting, not a site rebuild);
//   3. load Paddle.js from cdn.paddle.com, set it up, open the transaction;
//   4. show what happened: open, closed, paid, or an error with the next step.
//
// The words for every state are in the page (src/pages/checkout/index.astro); this file only
// shows one block and hides the rest. The script is bundled, never inline, because this page's
// Content-Security-Policy has no 'unsafe-inline' for scripts.

/** A Paddle transaction id: `txn_` and lower-case letters, digits or underscores. */
const PTXN = /^txn_[a-z0-9_]{8,60}$/
const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js'
/** Paddle.js is on a third-party host: how long we wait for it. */
const SCRIPT_MS = 15_000
const CONFIG_MS = 8_000

type Env = 'sandbox' | 'live'
type State =
  | 'loading'
  | 'soon'
  | 'missing'
  | 'invalid'
  | 'relay'
  | 'unavailable'
  | 'blocked'
  | 'open'
  | 'closed'
  | 'done'
  | 'failed'
  | 'paid'
  | 'pending'
  | 'declined'

interface PaddleEvent {
  name?: string
}
interface PaddleJs {
  Environment: { set: (env: string) => void }
  Initialize: (opts: { token: string; eventCallback?: (e: PaddleEvent) => void }) => void
  Checkout: { open: (opts: { transactionId: string }) => void }
}
declare global {
  interface Window {
    Paddle?: PaddleJs
  }
}

/** The id from `?_ptxn=`, or `null` when it is missing or not a transaction id. */
export function readPtxn(search: string): { value: string | null; present: boolean } {
  const raw = new URLSearchParams(search).get('_ptxn')
  if (raw === null || raw === '') return { value: null, present: false }
  return { value: PTXN.test(raw) ? raw : null, present: true }
}

/** A client token's prefix must match the environment: `test_` is sandbox, `live_` is live. */
export function tokenFits(env: unknown, token: unknown): env is Env {
  if (typeof token !== 'string') return false
  if (env === 'sandbox') return /^test_[A-Za-z0-9]{8,}$/.test(token)
  if (env === 'live') return /^live_[A-Za-z0-9]{8,}$/.test(token)
  return false
}

/**
 * Dodo Payments sends the buyer back here after paying, with `?subscription_id=sub_...` (or
 * `payment_id=pay_...`), `status` and the buyer's email in the address. `paid` for a payment that
 * went through, `declined` for one that failed, `pending` while Dodo is still confirming it (or
 * says something else), `null` when the address is not a Dodo return. The relay learns the result from Dodo's webhook, not from here.
 */
export function readDodoReturn(search: string): 'paid' | 'pending' | 'declined' | null {
  const q = new URLSearchParams(search)
  if (q.has('_ptxn')) return null
  const sub = q.get('subscription_id') ?? ''
  const pay = q.get('payment_id') ?? ''
  if (!/^sub_[A-Za-z0-9]{8,64}$/.test(sub) && !/^pay_[A-Za-z0-9]{8,64}$/.test(pay)) return null
  const status = (q.get('status') ?? '').toLowerCase()
  if (status === 'active' || status === 'succeeded') return 'paid'
  if (['failed', 'cancelled', 'expired', 'declined'].includes(status)) return 'declined'
  return 'pending'
}

const KEPT = 'fc-ptxn'

function isReload(): boolean {
  const nav = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  return nav?.type === 'reload'
}

/** The id this tab was opened with, if it is still a valid one. */
function keptPtxn(): string | null {
  try {
    const v = sessionStorage.getItem(KEPT)
    return v && PTXN.test(v) ? v : null
  } catch {
    return null
  }
}

interface PaddleSettings {
  env: Env
  token: string
}

function run(root: HTMLElement): void {
  const relay = (root.dataset.relay ?? '').replace(/\/+$/, '')
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-state]')]
  document.documentElement.classList.add('js')
  try {
    const t = localStorage.getItem('fc-theme')
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t
  } catch {
    // Storage can be off; the system theme stays.
  }

  let ptxn: string | null = null
  let settings: PaddleSettings | null = null
  let initialised = false
  /** `done` and `failed` are final: Paddle's overlay still reports "closed" after them. */
  let final: 'done' | 'failed' | null = null

  function show(name: State): void {
    for (const b of blocks) b.hidden = b.dataset.state !== name
    // Move focus to the heading so a screen reader reads the new state. Not for "loading" (it
    // is a polite status) and not for "open" (Paddle's form takes focus itself).
    if (name === 'loading' || name === 'open') return
    const h = root.querySelector<HTMLElement>(`[data-state="${name}"] h2`)
    h?.focus({ preventScroll: false })
  }

  async function getSettings(): Promise<PaddleSettings | 'relay' | 'unavailable'> {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), CONFIG_MS)
    try {
      const res = await fetch(`${relay}/v1/pro/prices`, { signal: ctl.signal })
      if (!res.ok) return 'relay'
      const body = (await res.json()) as {
        gateways?: { paddle?: { available?: boolean; env?: unknown; client_token?: unknown } }
      }
      const p = body.gateways?.paddle
      if (!p || p.available !== true || !tokenFits(p.env, p.client_token)) return 'unavailable'
      return { env: p.env as Env, token: p.client_token as string }
    } catch {
      return 'relay'
    } finally {
      clearTimeout(timer)
    }
  }

  function loadPaddle(): Promise<boolean> {
    if (window.Paddle) return Promise.resolve(true)
    return new Promise((resolve) => {
      const s = document.createElement('script')
      s.src = PADDLE_JS
      s.async = true
      const done = (ok: boolean) => {
        clearTimeout(timer)
        if (!ok) s.remove()
        resolve(ok && !!window.Paddle)
      }
      const timer = setTimeout(() => done(false), SCRIPT_MS)
      s.onload = () => done(true)
      s.onerror = () => done(false)
      document.head.append(s)
    })
  }

  function onEvent(e: PaddleEvent): void {
    switch (e?.name) {
      case 'checkout.loaded':
        if (!final) show('open')
        break
      case 'checkout.completed':
        final = 'done'
        show('done')
        break
      case 'checkout.closed':
        if (!final) show('closed')
        break
      case 'checkout.error':
      case 'checkout.failed':
        if (final !== 'done') {
          final = 'failed'
          show('failed')
        }
        break
    }
  }

  function open(): boolean {
    if (!window.Paddle || !ptxn) return false
    try {
      window.Paddle.Checkout.open({ transactionId: ptxn })
      return true
    } catch {
      return false
    }
  }

  async function start(): Promise<void> {
    if (!ptxn) return
    final = null
    show('loading')
    if (!settings) {
      const s = await getSettings()
      if (s === 'relay' || s === 'unavailable') return show(s)
      settings = s
    }
    if (!(await loadPaddle()) || !window.Paddle) return show('blocked')
    if (!initialised) {
      try {
        // Sandbox must be chosen before Initialize.
        if (settings.env === 'sandbox') window.Paddle.Environment.set('sandbox')
        window.Paddle.Initialize({ token: settings.token, eventCallback: onEvent })
        initialised = true
      } catch {
        settings = null
        return show('unavailable')
      }
    }
    if (!open()) show('failed')
  }

  root.addEventListener('click', (ev) => {
    const btn = (ev.target as Element).closest<HTMLElement>('[data-action]')
    if (!btn) return
    if (btn.dataset.action === 'retry') void start()
    else if (btn.dataset.action === 'reopen') {
      final = null
      show('loading')
      if (!open()) show('failed')
    }
  })

  // 0. While international checkout is not open (the page says so with data-open="0"), nothing
  // is asked of the relay, no Paddle.js is loaded and any `_ptxn` in the address is left alone.
  if (root.dataset.open !== '1') return show('soon')

  // A buyer back from Dodo's checkout: say how it went and take the ids and email out of the
  // address, so they don't stay in the history or a shared link. Nothing is loaded from Paddle.
  const dodo = readDodoReturn(location.search)
  if (dodo) {
    try {
      sessionStorage.removeItem(KEPT)
    } catch {
      // Storage can be off.
    }
    history.replaceState(null, '', location.pathname + location.hash)
    return show(dodo)
  }

  // 1. The id. It is taken out of the address before Paddle.js loads: Paddle.js would open any
  // `_ptxn` it finds there by itself, and the id stays in memory for "try again" instead.
  // It is never written into the page.
  const found = readPtxn(location.search)
  if (!found.present) {
    // A reload of this page has lost the address's id (it was taken out below); the tab kept it.
    // Only a reload uses it, so opening /checkout/ afresh never reopens an old checkout.
    const kept = isReload() ? keptPtxn() : null
    if (!kept) {
      // A fresh visit with no id forgets the old one, so a later reload cannot bring it back.
      try {
        sessionStorage.removeItem(KEPT)
      } catch {
        // Storage can be off.
      }
      return show('missing')
    }
    ptxn = kept
    return void start()
  }
  if (!found.value) return show('invalid')
  ptxn = found.value
  try {
    sessionStorage.setItem(KEPT, ptxn)
  } catch {
    // Storage can be off; a reload then shows "no checkout" and the buyer starts again.
  }
  const url = new URL(location.href)
  url.searchParams.delete('_ptxn')
  history.replaceState(null, '', url.pathname + url.search + url.hash)
  void start()
}

const root = document.querySelector<HTMLElement>('[data-checkout]')
if (root) run(root)
