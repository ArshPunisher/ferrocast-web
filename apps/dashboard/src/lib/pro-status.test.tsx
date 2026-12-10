import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type FerroClient } from '@ferrocast/api'
import {
  proLiveAt,
  publishPro,
  resetProStatus,
  useProLiveAt,
  useProStatus,
  useProStatusFailure,
} from './pro-status'
import { useLive } from './store'

let root: Root | null = null
afterEach(async () => {
  vi.restoreAllMocks()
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

  it('records proLiveAt only on { live: true }, exposes it via getter and snapshot hook, and preserves it across cached reads', async () => {
    function LiveProbe() {
      const pro = useProStatus()
      const at = useProLiveAt()
      return <p data-testid="snap">{`${pro?.status ?? 'none'}:${at}`}</p>
    }
    const host = await mount(<LiveProbe />)
    expect(proLiveAt()).toBe(0)
    expect(host.querySelector('[data-testid="snap"]')!.textContent).toBe('none:0')

    vi.spyOn(Date, 'now').mockReturnValue(123_456)
    await act(async () => publishPro({ active: false, status: 'paused' } as never))
    expect(proLiveAt()).toBe(0)
    expect(host.querySelector('[data-testid="snap"]')!.textContent).toBe('paused:0')

    await act(async () => publishPro({ active: true, status: 'active' } as never, { live: true }))
    expect(proLiveAt()).toBe(123_456)
    expect(host.querySelector('[data-testid="snap"]')!.textContent).toBe('active:123456')

    // A later cached non-live publish must not overwrite the recorded live timestamp.
    vi.spyOn(Date, 'now').mockReturnValue(999_999)
    await act(async () => publishPro({ active: true, status: 'past_due' } as never))
    expect(proLiveAt()).toBe(123_456)
    expect(host.querySelector('[data-testid="snap"]')!.textContent).toBe('past_due:123456')

    await act(async () => resetProStatus())
    expect(proLiveAt()).toBe(0)
    expect(host.querySelector('[data-testid="snap"]')!.textContent).toBe('none:0')
  })

  it('advances proLiveAt monotonically even when Date.now returns the same millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(200_000)
    await act(async () => publishPro({ active: true, status: 'active' } as never, { live: true }))
    const first = proLiveAt()
    await act(async () => publishPro({ active: false, status: 'paused' } as never, { live: true }))
    expect(proLiveAt()).toBeGreaterThan(first)
  })
})
