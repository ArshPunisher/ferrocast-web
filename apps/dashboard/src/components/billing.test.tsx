import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@ferrocast/api'
import { WaitingForPayment } from './billing'
import { button, click, waitFor } from '../lib/test-harness'

let host: HTMLElement | null = null
let root: Root | null = null

afterEach(async () => {
  vi.useRealTimers()
  if (root) {
    await act(async () => root!.unmount())
    root = null
  }
  host?.remove()
  host = null
})

describe('WaitingForPayment', () => {
  it('waits on a slow automatic check instead of launching a second overlapping request', async () => {
    vi.useFakeTimers()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let resolve!: (paid: boolean) => void
    const check = vi.fn(
      () =>
        new Promise<boolean>((r) => {
          resolve = r
        }),
    )
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WaitingForPayment
          checkoutUrl="https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_1"
          check={check}
          onBack={() => undefined}
        />,
      )
    })

    // The 6 s poll starts a check that takes > 3 s (beyond MIN_GAP_MS).
    await act(async () => {
      vi.advanceTimersByTime(6_000)
    })
    expect(check).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(4_000)
    })

    // Pressing Check payment status while the first request is still pending reuses it.
    await click(button(host, 'Check payment status'))
    expect(check).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="waiting-note"]')?.textContent).toBe('Checking…')

    await act(async () => {
      resolve(true)
    })
    vi.useRealTimers()
    await waitFor(
      () =>
        host?.querySelector('[data-testid="waiting-note"]')?.textContent ===
        'Ferrocast Pro is active.',
      'active note',
    )
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('does not block Try again within MIN_GAP_MS when a status check fails', async () => {
    vi.useFakeTimers()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let shouldFail = true
    const check = vi.fn(async () => {
      if (shouldFail) throw new ApiError(503, 'billing_unavailable', 'Down.')
      return false
    })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WaitingForPayment
          checkoutUrl="https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_1"
          check={check}
          onBack={() => undefined}
        />,
      )
    })

    await click(button(host, 'Check payment status'))
    expect(check).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Billing is offline')

    // Click Try again immediately (within 3s MIN_GAP_MS) — must actually retry.
    shouldFail = false
    await act(async () => {
      vi.advanceTimersByTime(100)
    })
    await click(button(host, 'Try again'))
    expect(check).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.querySelector('[data-testid="waiting-note"]')?.textContent).toContain(
      'Payment hasn’t come through yet',
    )

    // After a successful check, rapid repeat Check payment status still throttles.
    await act(async () => {
      vi.advanceTimersByTime(100)
    })
    await click(button(host, 'Check payment status'))
    expect(check).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[data-testid="waiting-note"]')?.textContent).toContain(
      'Just checked',
    )
  })
})
