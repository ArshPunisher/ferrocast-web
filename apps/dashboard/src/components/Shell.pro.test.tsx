import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { publishAccount, resetAccount } from '../lib/account-status'
import { publishPro, resetProStatus } from '../lib/pro-status'
import { mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Shell } from './Shell'

let m: Mounted | null = null

beforeEach(() => {
  localStorage.setItem('fc-nav-folded', '0')
  window.matchMedia = ((q: string) => ({
    matches: /min-width: 1024px/.test(q),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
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
  resetAccount()
  resetProStatus()
})

const past = Date.UTC(2025, 0, 10, 12)
const future = Date.UTC(2027, 5, 20, 12)

const basePro = (over: Partial<ProView> = {}): ProView => ({
  active: true,
  pro: true,
  status: 'active',
  plan: 'monthly',
  subscription_id: 'sub_01shellsame001',
  gateway: 'paddle',
  currency: 'USD',
  current_end: future,
  access_until: future,
  cancel_at_period_end: false,
  refunded: false,
  installs: 1,
  sales_open: true,
  prices: null,
  checked_at: Date.now(),
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

describe('Shell same-subscription Pro resolution', () => {
  it('shows Free plan and Get Pro when stale same-sub proView is active but fresher accountPro is paused or cancelled', async () => {
    publishPro(basePro())
    m = await mountDemo(
      <Shell demo={false}>
        <div>Body</div>
      </Shell>,
      {
        account: 'signed_in',
        accountPro: {
          active: false,
          status: 'cancelled',
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01shellsame001',
          current_end: past,
          access_until: past,
          cancel_at_period_end: true,
        },
      },
    )
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="account-bar"][data-state="signed_in"]'),
      'signed in bar',
    )
    const bar = m.host.querySelector('[data-testid="account-bar"]')!
    expect(bar.getAttribute('data-pro')).toBeNull()
    expect(bar.textContent).toContain('Free plan')
    expect(m.host.querySelector('[data-testid="get-pro"]')).not.toBeNull()
    expect(m.host.querySelector('[data-testid="pro-seam"]')).toBeNull()
  })

  it('shows Pro chrome and account planLine when stale same-sub proView is paused but fresher accountPro is active', async () => {
    publishPro(
      basePro({
        active: false,
        pro: false,
        status: 'paused',
        current_end: past,
        access_until: past,
      }),
    )
    m = await mountDemo(
      <Shell demo={false}>
        <div>Body</div>
      </Shell>,
      {
        account: 'signed_in',
        accountPro: {
          active: true,
          status: 'active',
          plan: 'yearly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01shellsame001',
          current_end: future,
          access_until: future,
          cancel_at_period_end: false,
        },
      },
    )
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="account-bar"][data-pro="true"]'),
      'pro bar',
    )
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain(
      'Pro, yearly',
    )
    expect(m.host.querySelector('[data-testid="get-pro"]')).toBeNull()
    expect(m.host.querySelector('[data-testid="pro-seam"]')).not.toBeNull()
  })

  it('live Check again updates Shell isPro and planLine immediately until account reload lands', async () => {
    const realNow = Date.now.bind(Date)
    let offset = 0
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset)

    publishPro(
      basePro({
        active: false,
        pro: false,
        status: 'paused',
        current_end: past,
        access_until: past,
      }),
    )
    m = await mountDemo(
      <Shell demo={false}>
        <div>Body</div>
      </Shell>,
      {
        account: 'signed_in',
        accountPro: {
          active: false,
          status: 'paused',
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01shellsame001',
          current_end: past,
          access_until: past,
          cancel_at_period_end: false,
        },
      },
    )
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="account-bar"][data-state="signed_in"]'),
      'signed in bar',
    )
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain('Free plan')

    offset += 1000
    await act(async () => {
      publishPro(basePro({ plan: 'monthly' }), { live: true })
    })
    expect(m.host.querySelector('[data-testid="account-bar"]')!.getAttribute('data-pro')).toBe(
      'true',
    )
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain(
      'Pro, monthly',
    )
    expect(m.host.querySelector('[data-testid="pro-seam"]')).not.toBeNull()

    offset += 1000
    await act(async () => {
      publishAccount({
        state: 'signed_in',
        plan: 'free',
        pro: {
          active: false,
          source: 'subscription',
          plan: 'monthly',
          status: 'paused',
          subscription_id: 'sub_01shellsame001',
          current_end: past,
          access_until: past,
          renews: false,
          cancel_at_period_end: false,
          gateway: 'paddle',
          currency: 'USD',
        },
        account: {
          id: 'ac_demo',
          email: 'kabir.sethi.live@gmail.com',
          name: 'Kabir Sethi',
          avatar_url: null,
          created_at: 0,
          providers: ['google'],
        },
      })
    })
    expect(m.host.querySelector('[data-testid="account-bar"]')!.getAttribute('data-pro')).toBeNull()
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain('Free plan')
  })

  it('updates sidebar cadence label immediately on live Check again and keeps same-ms timestamps monotonic', async () => {
    // Freeze Date.now to one constant millisecond: monotonic tick must still order live vs account updates.
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)

    publishPro(basePro({ plan: 'monthly' }))
    m = await mountDemo(
      <Shell demo={false}>
        <div>Body</div>
      </Shell>,
      {
        account: 'signed_in',
        accountPro: {
          active: true,
          status: 'active',
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01shellsame001',
          current_end: future,
          access_until: future,
          cancel_at_period_end: false,
        },
      },
    )
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="account-bar"][data-pro="true"]'),
      'initial monthly pro bar',
    )
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain(
      'Pro, monthly',
    )

    // Same millisecond: live Check again learns plan changed to yearly before account reloads.
    await act(async () => {
      publishPro(basePro({ plan: 'yearly' }), { live: true })
    })
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain(
      'Pro, yearly',
    )

    // Same millisecond: subsequent account snapshot wins again.
    await act(async () => {
      publishAccount({
        state: 'signed_in',
        plan: 'free',
        pro: {
          active: false,
          source: 'subscription',
          plan: 'yearly',
          status: 'paused',
          subscription_id: 'sub_01shellsame001',
          current_end: past,
          access_until: past,
          renews: false,
          cancel_at_period_end: false,
          gateway: 'paddle',
          currency: 'USD',
        },
        account: {
          id: 'ac_demo',
          email: 'kabir.sethi.live@gmail.com',
          name: 'Kabir Sethi',
          avatar_url: null,
          created_at: 0,
          providers: ['google'],
        },
      })
    })
    expect(m.host.querySelector('[data-testid="account-bar"]')!.getAttribute('data-pro')).toBeNull()
    expect(m.host.querySelector('[data-testid="account-bar"]')!.textContent).toContain('Free plan')
  })
})
