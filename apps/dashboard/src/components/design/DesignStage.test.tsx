import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { RenderedAlert } from '@ferrocast/api'

const exit = vi.fn(() => 300)
const start = vi.fn()
const still = vi.fn()
vi.mock('@ferrocast/overlays', () => ({
  buildDesignAlert: () => ({
    host: document.createElement('div'),
    start,
    exit,
    still,
    destroy: vi.fn(),
  }),
  playBuiltin: vi.fn(),
}))
import { DesignStage, type StageHandle } from './DesignStage'

const alert = {
  title: 'Asha tipped',
  body: 'Hi',
  duration_ms: 8000,
  design: { look: { anim: { in_ms: 500, out_ms: 500 }, sound: { builtin: 'none', volume: 50 } } },
} as unknown as RenderedAlert

let root: Root | null = null
const mount = async (props: { hold?: boolean; identity?: string }) => {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const handle = createRef<StageHandle>()
  const render = async (a: RenderedAlert, p: { hold?: boolean; identity?: string }) =>
    act(async () => {
      root!.render(<DesignStage alert={a} autoplay still handle={handle} {...p} />)
    })
  await render(alert, props)
  return { handle, rerender: render }
}

describe('DesignStage: the alert stays on screen when held', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.useFakeTimers()
    exit.mockClear()
    start.mockClear()
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('held: it plays in once and never exits, however long it waits', async () => {
    await mount({ hold: true })
    await act(async () => void vi.advanceTimersByTime(120_000))
    expect(start).toHaveBeenCalledTimes(1)
    expect(exit).not.toHaveBeenCalled()
  })

  it('held: Replay plays it in again, still without an exit', async () => {
    const { handle } = await mount({ hold: true })
    await act(async () => void vi.advanceTimersByTime(10_000))
    await act(async () => handle.current?.play())
    await act(async () => void vi.advanceTimersByTime(120_000))
    expect(start).toHaveBeenCalledTimes(2)
    expect(exit).not.toHaveBeenCalled()
  })

  it('not held: it still exits after its on-screen time (the stream’s behaviour)', async () => {
    await mount({})
    await act(async () => void vi.advanceTimersByTime(20_000))
    expect(exit).toHaveBeenCalledTimes(1)
  })

  const edited = { ...alert, title: 'Asha tipped $5' } as RenderedAlert

  it('held: an edit to the alert on screen redraws it in place, with no replay', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
    still.mockClear()
    await h.rerender(edited, { hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(5000))
    expect(start).toHaveBeenCalledTimes(1)
    // Redrawn at rest, at once (not after the replay delay).
    expect(still).toHaveBeenCalledTimes(1)
    expect(exit).not.toHaveBeenCalled()
  })

  it('held: a different alert (another event or look) plays in', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    await h.rerender(edited, { hold: true, identity: 'follow:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })
})
