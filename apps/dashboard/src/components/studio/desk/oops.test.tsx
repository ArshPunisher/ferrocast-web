import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { EngineOops } from '@ferrocast/api'
import { OopsButton, oopsPatch } from './oops'

let root: Root | null = null
let host: HTMLElement
const show = async (oops: EngineOops, onPress = vi.fn(), busy = false) => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!root) {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  }
  await act(async () => root!.render(<OopsButton oops={oops} busy={busy} onPress={onPress} />))
  return host.querySelector('button') as HTMLButtonElement
}

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host?.remove()
  vi.useRealTimers()
})

describe('the Oops switch', () => {
  it('sets a delay to press it in, and never shortens one', () => {
    expect(oopsPatch(true, 0)).toEqual({ oops: true, delay_s: 8 })
    expect(oopsPatch(true, 4)).toEqual({ oops: true, delay_s: 8 })
    expect(oopsPatch(true, 5)).toEqual({ oops: true })
    expect(oopsPatch(true, 60)).toEqual({ oops: true })
    expect(oopsPatch(false, 60)).toEqual({ oops: false })
  })
})

describe('the Oops button', () => {
  it('works at the first press, with no question', async () => {
    const onPress = vi.fn()
    const b = await show({ ready: true, back_ms: 0 }, onPress)
    expect(b.textContent).toBe('Oops')
    await act(async () => b.click())
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('counts down by itself, can be pressed again, and comes back', async () => {
    vi.useFakeTimers()
    const onPress = vi.fn()
    const b = await show({ ready: true, back_ms: 8_000 }, onPress)
    expect(b.textContent).toContain('Back in 8')
    expect(host.querySelector('[role=status]')?.textContent).toBe('Taken back.')
    await act(async () => vi.advanceTimersByTime(3_000))
    expect(b.textContent).toContain('Back in 5')
    await act(async () => b.click())
    expect(onPress).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(6_000))
    expect(b.textContent).toBe('Oops')
  })

  it('starts the count again when a second press answers with the same time', async () => {
    vi.useFakeTimers()
    const b = await show({ ready: true, back_ms: 8_000 })
    await act(async () => vi.advanceTimersByTime(3_000))
    expect(b.textContent).toContain('Back in 5')
    await show({ ready: true, back_ms: 8_000 })
    expect(b.textContent).toContain('Back in 8')
  })

  it('takes no press while it is getting ready, and says why', async () => {
    const onPress = vi.fn()
    const b = await show(
      { ready: false, back_ms: 0, why_not_ready: 'Preparing the Oops cover.' },
      onPress,
    )
    await act(async () => b.click())
    expect(onPress).not.toHaveBeenCalled()
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(b.title).toBe('Preparing the Oops cover.')
  })
})
