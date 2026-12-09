import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type AccountView } from '@ferrocast/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cancelSignIn, signOut, startSignIn } from '../components/account/parts'
import { useLive } from './store'
import {
  accountAt,
  publishAccount,
  reloadAccount,
  resetAccount,
  useAccount,
  useAccountAt,
  useAccountLoadFailed,
  watchAccount,
} from './account-status'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function appConn(handler: (method: string, path: string, body?: unknown) => Promise<unknown>) {
  const client = new FerroClient({ base: 'http://127.0.0.1:47820', token: 'tok' })
  vi.spyOn(client, 'request').mockImplementation(handler as FerroClient['request'])
  useLive.setState({
    conn: { mode: 'local', client, socket: () => null } as never,
  })
  return client
}

describe('account status', () => {
  let root: Root | null = null
  let host: HTMLElement | null = null

  afterEach(async () => {
    if (root) {
      await act(async () => root!.unmount())
      root = null
    }
    host?.remove()
    host = null
    useLive.setState({ conn: null })
    resetAccount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete (window as { __FERROCAST__?: unknown }).__FERROCAST__
  })

  function mountProbe() {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let latest: { account: AccountView | null; failed: boolean } = {
      account: null,
      failed: false,
    }
    function Probe() {
      latest = { account: useAccount(), failed: useAccountLoadFailed() }
      return null
    }
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    void act(() => {
      root!.render(createElement(Probe))
    })
    return () => latest
  }

  it('asks again when the window comes back, so Pro given elsewhere shows (owner, 10 Nov)', async () => {
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      remote: true,
      api: 'https://relay.example/r',
    }
    const asked: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        asked.push(String(url))
        return new Response(JSON.stringify({ plan: 'pro', pro: { active: true } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }),
    )
    publishAccount({ state: 'signed_in', plan: 'free', pro: null })
    watchAccount()
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(asked.some((u) => u.endsWith('/v1/account'))).toBe(true))
    // Coming back again at once doesn't ask again.
    const n = asked.length
    window.dispatchEvent(new Event('focus'))
    expect(asked.length).toBe(n)
  })

  it('startSignIn does not coalesce onto an in-flight pre-mutation GET', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    const preGet = deferred<AccountView>()
    const postGet = deferred<AccountView>()
    let gets = 0
    appConn(async (method, path) => {
      if (method === 'GET' && path.startsWith('/api/v1/pro/account')) {
        gets++
        return gets === 1 ? preGet.promise : postGet.promise
      }
      if (method === 'POST' && path === '/api/v1/pro/account/sign-in') {
        return { url: 'https://ferrocast.clearcraftlabs.com/login/?flow=1' }
      }
      throw new Error(`Unexpected ${method} ${path}`)
    })

    const snap = mountProbe()
    await act(async () => {
      await Promise.resolve()
    })
    expect(gets).toBe(1)

    const signing = startSignIn()
    await vi.waitFor(() => expect(gets).toBe(2))

    await act(async () => {
      preGet.resolve({ state: 'signed_out' })
      postGet.resolve({ state: 'pending', started_at: Date.now() })
      await signing
    })
    expect(snap().account?.state).toBe('pending')
  })

  it('cancelSignIn does not coalesce onto an in-flight pending poll GET', async () => {
    const prePoll = deferred<AccountView>()
    const postCancel = deferred<AccountView>()
    let gets = 0
    appConn(async (method, path) => {
      if (method === 'GET' && path.startsWith('/api/v1/pro/account')) {
        gets++
        return gets === 1 ? prePoll.promise : postCancel.promise
      }
      if (method === 'POST' && path === '/api/v1/pro/account/sign-in/cancel') {
        return undefined
      }
      throw new Error(`Unexpected ${method} ${path}`)
    })

    publishAccount({ state: 'pending', started_at: Date.now() })
    const snap = mountProbe()
    const firstPoll = reloadAccount()
    expect(gets).toBe(1)

    const cancelling = cancelSignIn()
    await vi.waitFor(() => expect(gets).toBe(2))

    await act(async () => {
      prePoll.resolve({ state: 'pending', started_at: Date.now() })
      postCancel.resolve({ state: 'signed_out' })
      await Promise.all([firstPoll, cancelling])
    })
    expect(snap().account?.state).toBe('signed_out')
  })

  it('signOut ignores an in-flight pre-sign-out GET that resolves afterwards', async () => {
    const preGet = deferred<AccountView>()
    appConn(async (method, path) => {
      if (method === 'GET' && path.startsWith('/api/v1/pro/account')) return preGet.promise
      if (method === 'POST' && path === '/api/v1/pro/account/sign-out') return undefined
      throw new Error(`Unexpected ${method} ${path}`)
    })

    publishAccount({
      state: 'signed_in',
      plan: 'free',
      pro: null,
      account: {
        id: 'ac_1',
        email: 'a@b.c',
        name: 'A',
        avatar_url: null,
        created_at: 0,
        providers: ['email'],
      },
    })
    const snap = mountProbe()
    const staleRefresh = reloadAccount(true)

    await act(async () => {
      expect(await signOut()).toBe(true)
    })
    expect(snap().account?.state).toBe('signed_out')

    await act(async () => {
      preGet.resolve({
        state: 'signed_in',
        plan: 'free',
        pro: null,
        account: {
          id: 'ac_1',
          email: 'a@b.c',
          name: 'A',
          avatar_url: null,
          created_at: 0,
          providers: ['email'],
        },
      })
      await staleRefresh
    })
    expect(snap().account?.state).toBe('signed_out')
  })

  it('sets loadFailed when an initial GET is superseded by a fresh GET and both fail', async () => {
    const first = deferred<AccountView>()
    const second = deferred<AccountView>()
    let gets = 0
    appConn(async (method, path) => {
      if (method === 'GET' && path.startsWith('/api/v1/pro/account')) {
        gets++
        return gets === 1 ? first.promise : second.promise
      }
      throw new Error(`Unexpected ${method} ${path}`)
    })

    const snap = mountProbe()
    await act(async () => {
      await Promise.resolve()
    })
    expect(gets).toBe(1)

    const r2 = reloadAccount(true)
    expect(gets).toBe(2)

    await act(async () => {
      first.reject(new Error('first failed'))
      second.reject(new Error('second failed'))
      await r2
    })
    expect(snap().account).toBeNull()
    expect(snap().failed).toBe(true)
  })

  it('sets loadFailed when superseding GET fails before the first GET fails', async () => {
    const first = deferred<AccountView>()
    const second = deferred<AccountView>()
    let gets = 0
    appConn(async (method, path) => {
      if (method === 'GET' && path.startsWith('/api/v1/pro/account')) {
        gets++
        return gets === 1 ? first.promise : second.promise
      }
      throw new Error(`Unexpected ${method} ${path}`)
    })

    const snap = mountProbe()
    await act(async () => {
      await Promise.resolve()
    })
    const r2 = reloadAccount(true)

    await act(async () => {
      second.reject(new Error('second failed'))
      await r2
    })
    expect(snap().failed).toBe(true)

    await act(async () => {
      first.reject(new Error('first failed'))
      await Promise.resolve()
    })
    expect(snap().account).toBeNull()
    expect(snap().failed).toBe(true)
  })

  it('records accountAt inside publishAccount and resets it on resetAccount', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let latest = -1
    function Probe() {
      latest = useAccountAt()
      return null
    }
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(createElement(Probe))
    })
    expect(accountAt()).toBe(0)
    expect(latest).toBe(0)

    vi.spyOn(Date, 'now').mockReturnValue(555_000)
    await act(async () => {
      publishAccount({ state: 'signed_in', plan: 'free', pro: null })
    })
    expect(accountAt()).toBe(555_000)
    expect(latest).toBe(555_000)

    await act(async () => {
      resetAccount()
    })
    expect(accountAt()).toBe(0)
    expect(latest).toBe(0)
  })

  it('advances accountAt monotonically even when Date.now returns the same millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(600_000)
    await act(async () => {
      publishAccount({ state: 'signed_in', plan: 'free', pro: null })
    })
    const first = accountAt()
    await act(async () => {
      publishAccount({ state: 'signed_in', plan: 'pro', pro: null })
    })
    expect(accountAt()).toBeGreaterThan(first)
  })
})
