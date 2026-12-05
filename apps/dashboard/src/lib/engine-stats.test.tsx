// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type EngineStats, type Status } from '@ferrocast/api'
import { useEngineReading, type EngineReading } from './engine-stats'
import { useLive } from './store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe({ get }: { get: () => Promise<EngineStats> }) {
  useEngineReading(get)
  return null
}

describe('the Studio stats reader', () => {
  let root: Root | null = null
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    useLive.setState({ status: null, conn: null })
    vi.useRealTimers()
  })

  const mount = async (get: () => Promise<EngineStats>) => {
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(<Probe get={get} />))
  }

  it('asks the engine for the stats while the engine has a Studio', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: { headless: false } as Status })
    const get = vi.fn(() => Promise.reject(new Error('not running')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(2500)))
    expect(get.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('never asks the headless server for them (it has no Studio and would refuse every time)', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: { headless: true } as Status })
    const get = vi.fn(() => Promise.reject(new Error('studio_unavailable')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
    expect(get).not.toHaveBeenCalled()
  })

  it('drops a read that was in flight when polling stopped, even when the same reader starts again', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: { headless: false } as Status })
    const stats = (cpu: number) => ({ engine: { cpu, frame_ms: 1 }, stream: null }) as never
    let releaseOld: (v: EngineStats) => void = () => {}
    const get = vi
      .fn<() => Promise<EngineStats>>()
      .mockImplementationOnce(() => new Promise<EngineStats>((r) => (releaseOld = r)))
      .mockResolvedValue(stats(22))
    let latest: EngineReading | null = null
    function Reader() {
      latest = useEngineReading(get)
      return null
    }
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(<Reader />))
    // The first read is still pending when the server turns out to be headless, then Studio is back.
    await act(async () => useLive.setState({ status: { headless: true } as Status }))
    await act(async () => useLive.setState({ status: { headless: false } as Status }))
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)))
    expect((latest as EngineReading | null)?.stats?.engine.cpu).toBe(22)
    // The old session's answer arrives late: it must not replace the newer reading.
    await act(async () => releaseOld(stats(11)))
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)))
    expect((latest as EngineReading | null)?.stats?.engine.cpu).toBe(22)
  })

  it('stops asking when the status says headless after a read began', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: null })
    const get = vi.fn(() => Promise.reject(new Error('studio_unavailable')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(1500)))
    const before = get.mock.calls.length
    expect(before).toBeGreaterThan(0)
    await act(async () => useLive.setState({ status: { headless: true } as Status }))
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
    expect(get.mock.calls.length).toBe(before)
  })

  it('never asks in cloud mode (the relay has no Studio and answers 404 every time)', async () => {
    vi.useFakeTimers()
    useLive.setState({
      status: { headless: false } as Status,
      conn: { mode: 'cloud', cloud: true } as never,
    })
    const get = vi.fn(() => Promise.reject(new Error('not_in_cloud')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
    expect(get).not.toHaveBeenCalled()
  })

  it('gives up for good when the server says the call does not exist (404)', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: { headless: false } as Status })
    const get = vi.fn(() => Promise.reject(new ApiError(404, 'http_404', 'Not found')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('keeps asking after a 409 (the Studio is simply not running yet)', async () => {
    vi.useFakeTimers()
    useLive.setState({ status: { headless: false } as Status })
    const get = vi.fn(() => Promise.reject(new ApiError(409, 'studio_stopped', 'Stopped')))
    await mount(get)
    await act(async () => void (await vi.advanceTimersByTimeAsync(3500)))
    expect(get.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
})
