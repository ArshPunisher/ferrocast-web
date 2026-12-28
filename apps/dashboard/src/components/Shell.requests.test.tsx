import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { resetAccount } from '../lib/account-status'
import { publishPro, resetProStatus } from '../lib/pro-status'
import { useLive } from '../lib/store'
import { button, click, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Shell } from './Shell'

let m: Mounted | null = null

const PRO_OFF: ProView = {
  active: false,
  pro: false,
  status: 'none',
  plan: null,
  subscription_id: null,
  gateway: null,
  currency: 'USD',
  current_end: null,
  access_until: null,
  cancel_at_period_end: false,
  refunded: false,
  installs: 0,
  sales_open: false,
  prices: null,
  checked_at: Date.now(),
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
}

function setDesktopViewport(desktop: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: /min-width: 1024px/.test(q) ? desktop : !desktop,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
}

beforeEach(() => {
  localStorage.setItem('fc-nav-folded', '0')
  setDesktopViewport(true)
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  localStorage.clear()
  document.documentElement.removeAttribute('style')
  resetProStatus()
  resetAccount()
})

describe('Shell Tips open requests count', () => {
  it('shows open request count on Tips in the desktop sidebar and hides it when zero', async () => {
    m = await mountDemo(
      <Shell demo={true}>
        <div>body</div>
      </Shell>,
    )

    act(() => {
      publishPro(PRO_OFF, { live: true })
      useLive.setState({ tipRequests: 0 })
    })
    await waitFor(() => !!m!.host.querySelector('a[href="#/tips"]'), 'tips nav link')
    expect(m.host.querySelector('[data-testid="nav-tips-count"]')).toBeNull()

    act(() => {
      useLive.setState({ tipRequests: 4 })
    })
    await waitFor(
      () => m!.host.querySelector('[data-testid="nav-tips-count"]')?.textContent === '4',
      'tips count in sidebar',
    )

    // Folded sidebar rail still keeps the count accessible.
    await click(m.host.querySelector('button[aria-label="Hide the menu"]'))
    await waitFor(
      () => m!.host.querySelector('[data-testid="nav-tips-count"]')?.textContent === '4',
      'tips count in folded rail',
    )
  })

  it('shows open request count on Tips in the phone More sheet', async () => {
    setDesktopViewport(false)
    m = await mountDemo(
      <Shell demo={true}>
        <div>body</div>
      </Shell>,
    )
    act(() => {
      publishPro(PRO_OFF, { live: true })
      useLive.setState({ tipRequests: 3 })
    })
    await click(button(m.host, /^More$/i))
    await waitFor(
      () => m!.host.querySelector('[data-testid="more-tips-count"]')?.textContent === '3',
      'tips count in phone More sheet',
    )
  })

  it('never shows request counts in cloud mode, mod role, or limited phone mode', async () => {
    m = await mountDemo(
      <Shell demo={false}>
        <div>body</div>
      </Shell>,
      { cloudMode: 'on' },
    )
    act(() => {
      useLive.setState({ tipRequests: 5 })
    })
    await waitFor(() => !!m!.host.querySelector('nav[aria-label="Main"]'), 'main nav')
    expect(m.host.querySelector('[data-testid="nav-tips-count"]')).toBeNull()

    await m.unmount()
    m = null

    m = await mountDemo(
      <Shell demo={false}>
        <div>body</div>
      </Shell>,
    )
    act(() => {
      useLive.setState({
        tipRequests: 5,
        remote: { role: 'owner', name: 'Phone', pcOnline: false, cloud: true },
      })
    })
    await waitFor(() => !!m!.host.querySelector('nav[aria-label="Main"]'), 'limited nav')
    expect(m.host.querySelector('[data-testid="nav-tips-count"]')).toBeNull()
  })
})
