import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, NO_PRO_FEATURES, type FerroClient, type ProView } from '@ferrocast/api'
import {
  getProStatus,
  onProLoaded,
  publishPro,
  refreshProStatus,
  resetProStatus,
  useProStatus,
  useProStatusFailure,
} from './pro-status'
import { useLive } from './store'

let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  resetProStatus()
  useLive.setState({ conn: null })
})

function Probe() {
  useProStatus()
  const f = useProStatusFailure()
  return <p data-testid="err">{f.error ? 'failed' : 'ok'}</p>
}

describe('shared Pro status failure', () => {
  it('a failure that lands after a reset is not shown on the new connection', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let fail: (e: unknown) => void = () => {}
    const client = {
      request: () => new Promise((_, reject) => (fail = reject)),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Probe />))
    // The connection changes (reset) while the old check is still waiting, then it fails.
    await act(async () => resetProStatus())
    await act(async () => {
      fail(new ApiError(500, 'internal', 'The engine had a problem.'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.querySelector('[data-testid="err"]')!.textContent).toBe('ok')
  })
})

function FailureOnly() {
  const f = useProStatusFailure()
  return <p data-testid="err">{f.error ? 'failed' : 'ok'}</p>
}

describe('shared Pro status failure, retry and publish', () => {
  const mount = async (ui: React.ReactElement) => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(ui))
    return host
  }
  const text = (h: HTMLElement) => h.querySelector('[data-testid="err"]')!.textContent

  it('a screen opened after a failure shows loading, not the old error, while it asks again', async () => {
    let calls = 0
    const client = {
      request: () => {
        calls++
        return calls === 1
          ? Promise.reject(new ApiError(500, 'internal', 'The engine had a problem.'))
          : new Promise(() => {})
      },
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    let host = await mount(<Probe />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(text(host)).toBe('failed')
    // Navigate away and back: the new screen asks again (second call hangs).
    await act(async () => root!.unmount())
    host.remove()
    host = await mount(<Probe />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(calls).toBe(2)
    expect(text(host)).toBe('ok')
  })

  it('a good answer clears the failure for a screen that only watches the failure', async () => {
    const { publishPro } = await import('./pro-status')
    const client = {
      request: () => Promise.reject(new ApiError(500, 'internal', 'The engine had a problem.')),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    const host = await mount(
      <>
        <Probe />
        <FailureOnly />
      </>,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.querySelectorAll('[data-testid="err"]')[1]!.textContent).toBe('failed')
    await act(async () => publishPro({ active: true } as never))
    expect(host.querySelectorAll('[data-testid="err"]')[1]!.textContent).toBe('ok')
    // Later the status is forgotten: the old failure does not come back.
    await act(async () => publishPro(null))
    expect(host.querySelectorAll('[data-testid="err"]')[1]!.textContent).toBe('ok')
  })
})

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const baseView = (over: Partial<ProView> = {}): ProView => ({
  active: false,
  pro: false,
  status: 'none',
  plan: null,
  subscription_id: null,
  current_end: null,
  access_until: null,
  cancel_at_period_end: false,
  refunded: false,
  installs: 0,
  sales_open: true,
  prices: null,
  checked_at: 0,
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

describe('loadPro and refreshProStatus ordering', () => {
  it('cached GET resolving before an in-flight refresh POST does not supersede the refresh or fire onProLoaded', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const getDef = deferred<ProView>()
    const refreshDef = deferred<ProView>()
    const loaded: ProView[] = []
    const unsub = onProLoaded((p) => loaded.push(p))
    const client = {
      request: vi.fn((method: string, path: string) => {
        if (method === 'GET' && path === '/api/v1/pro') return getDef.promise
        if (method === 'POST' && path === '/api/v1/pro/refresh') return refreshDef.promise
        throw new Error(`Unexpected ${method} ${path}`)
      }),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })

    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () => root!.render(<Probe />))

      const refreshPromise = refreshProStatus(client)

      // Cached GET resolves first while refresh POST is still in flight.
      await act(async () => {
        getDef.resolve(baseView({ active: false, status: 'none', subscription_id: null }))
        await Promise.resolve()
      })
      expect(getProStatus()?.status).toBe('none')
      expect(loaded).toHaveLength(0)

      // In-flight refresh POST resolves afterwards with active Pro and must win.
      await act(async () => {
        refreshDef.resolve(
          baseView({ active: true, pro: true, status: 'active', subscription_id: 'sub_01fresh' }),
        )
        await refreshPromise
      })
      expect(getProStatus()?.active).toBe(true)
      expect(getProStatus()?.status).toBe('active')
      expect(getProStatus()?.subscription_id).toBe('sub_01fresh')
    } finally {
      unsub()
    }
  })

  it('refreshProStatus resolving before an older loadPro GET is not overwritten by the late GET', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const getDef = deferred<ProView>()
    const refreshDef = deferred<ProView>()
    const loaded: ProView[] = []
    const unsub = onProLoaded((p) => loaded.push(p))
    const client = {
      request: vi.fn((method: string, path: string) => {
        if (method === 'GET' && path === '/api/v1/pro') return getDef.promise
        if (method === 'POST' && path === '/api/v1/pro/refresh') return refreshDef.promise
        throw new Error(`Unexpected ${method} ${path}`)
      }),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })

    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () => root!.render(<Probe />))

      const refreshPromise = refreshProStatus(client)

      await act(async () => {
        refreshDef.resolve(
          baseView({ active: true, pro: true, status: 'active', subscription_id: 'sub_01fresh' }),
        )
        await refreshPromise
      })
      expect(getProStatus()?.active).toBe(true)

      await act(async () => {
        getDef.resolve(baseView({ active: false, status: 'paused', subscription_id: 'sub_01old' }))
        await Promise.resolve()
      })
      expect(getProStatus()?.active).toBe(true)
      expect(getProStatus()?.status).toBe('active')
      expect(getProStatus()?.subscription_id).toBe('sub_01fresh')
      expect(loaded).toHaveLength(0)
    } finally {
      unsub()
    }
  })

  it('loadPro failure after publishSeq advances does not set failure', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const getDef = deferred<ProView>()
    const client = {
      request: vi.fn(() => getDef.promise),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Probe />))

    // Explicit publishPro(null) advances publishSeq and keeps current null.
    await act(async () => publishPro(null))

    await act(async () => {
      getDef.reject(new ApiError(500, 'internal', 'stale error'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.querySelector('[data-testid="err"]')!.textContent).toBe('ok')
  })
})
