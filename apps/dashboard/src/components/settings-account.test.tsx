import { afterEach, describe, expect, it, vi } from 'vitest'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { resetAccount } from '../lib/account-status'
import { publishPro, resetProStatus } from '../lib/pro-status'
import { button, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { PlanCard, useIsPro } from './settings-account'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  resetAccount()
  resetProStatus()
})

const prices = { currency: 'USD' as const, monthly: 1300, yearly: 12900 }

const basePro = (over: Partial<ProView> = {}): ProView => ({
  active: true,
  pro: true,
  status: 'active',
  plan: 'monthly',
  subscription_id: 'sub_01plancard00001',
  gateway: 'paddle',
  currency: 'USD',
  current_end: Date.UTC(2028, 0, 15, 12),
  access_until: Date.UTC(2028, 0, 15, 12),
  cancel_at_period_end: false,
  refunded: false,
  installs: 1,
  sales_open: true,
  prices,
  checked_at: Date.now(),
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

function Probe() {
  const isPro = useIsPro()
  return (
    <>
      <span data-testid="use-is-pro">{isPro ? 'yes' : 'no'}</span>
      <PlanCard />
    </>
  )
}

describe('PlanCard and useIsPro same-subscription display', () => {
  const future = Date.UTC(2027, 5, 20, 12)
  const past = Date.UTC(2025, 0, 10, 12)

  it('prefers fresher accountPro over stale active proView for cancel_at_period_end and past_due', async () => {
    publishPro(basePro())
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01plancard00001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: true,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="plan-card"]'), 'plan card')
    expect(m.host.querySelector('[data-testid="use-is-pro"]')?.textContent).toBe('yes')
    const cardText = m.host.querySelector('[data-testid="plan-card"]')!.textContent ?? ''
    expect(cardText).toContain('Ends')
    expect(cardText).toContain('2027')
    expect(cardText).not.toContain('Renews')
    expect(cardText).not.toContain('2028')

    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro(basePro())
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'past_due',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01plancard00001',
        current_end: past,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="plan-card"]'), 'plan card past_due')
    const pastDueText = m.host.querySelector('[data-testid="plan-card"]')!.textContent ?? ''
    expect(pastDueText).toContain('Renewal payment didn’t go through. On until')
    expect(pastDueText).toContain('2027')
    expect(pastDueText).not.toContain('Renews')
  })

  it('shows upgrade-card instead of plan-card when fresher same-id accountPro is paused or cancelled', async () => {
    publishPro(basePro())
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'paused',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01plancard00001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="upgrade-card"]'), 'paused card')
    expect(m.host.querySelector('[data-testid="plan-card"]')).toBeNull()
    expect(m.host.querySelector('[data-testid="use-is-pro"]')?.textContent).toBe('no')
    const pausedText = m.host.querySelector('[data-testid="upgrade-card"]')!.textContent ?? ''
    expect(pausedText).toMatch(/Pro is paused/i)
    expect(pausedText).not.toContain('is active')

    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro(basePro())
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01plancard00001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: true,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="upgrade-card"]'), 'cancelled card')
    expect(m.host.querySelector('[data-testid="plan-card"]')).toBeNull()
    expect(m.host.querySelector('[data-testid="use-is-pro"]')?.textContent).toBe('no')
    const cancelledText = m.host.querySelector('[data-testid="upgrade-card"]')!.textContent ?? ''
    expect(cancelledText).toContain('Everything free stays free.')
    expect(cancelledText).not.toContain('is active')
    expect(button(m.host, 'Upgrade')).not.toBeNull()
  })

  it('prefers fresher accountPro grant dates over stale same-id comp_ proView and shows plan-card when fresher same-id accountPro is active', async () => {
    publishPro(
      basePro({
        active: false,
        pro: false,
        status: 'paused',
        current_end: past,
        access_until: past,
      }),
    )
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01plancard00001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="plan-card"]'), 'active plan card')
    expect(m.host.querySelector('[data-testid="use-is-pro"]')?.textContent).toBe('yes')
    expect(m.host.querySelector('[data-testid="plan-card"]')!.textContent).toContain('Renews')
    expect(m.host.querySelector('[data-testid="plan-card"]')!.textContent).toContain('2027')

    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro(
      basePro({
        subscription_id: 'comp_01grant0001',
        gateway: 'comp',
        current_end: null,
        access_until: past,
      }),
    )
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        source: 'grant',
        status: 'active',
        plan: 'comp',
        gateway: 'comp',
        subscription_id: 'comp_01grant0001',
        current_end: null,
        access_until: future,
        renews: false,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="plan-card"]'), 'grant plan card')
    const grantText = m.host.querySelector('[data-testid="plan-card"]')!.textContent ?? ''
    expect(grantText).toContain('Ends')
    expect(grantText).toContain('2027')
    expect(grantText).not.toContain('Renews')
  })

  it('keeps using local active proView when subscription_ids differ', async () => {
    publishPro(basePro({ subscription_id: 'sub_01localpc00001' }))
    m = await mountDemo(<Probe />, {
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01otherpc00002',
        current_end: past,
        access_until: past,
        cancel_at_period_end: true,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="plan-card"]'), 'local plan card')
    expect(m.host.querySelector('[data-testid="use-is-pro"]')?.textContent).toBe('yes')
    const text = m.host.querySelector('[data-testid="plan-card"]')!.textContent ?? ''
    expect(text).toContain('Renews')
    expect(text).toContain('2028')
  })
})
