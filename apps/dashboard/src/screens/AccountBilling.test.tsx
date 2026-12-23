import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishAccount, resetAccount } from '../lib/account-status'
import { setInternational } from '../lib/international'
import { resetProStatus, publishPro, proLiveAt } from '../lib/pro-status'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import {
  button,
  click,
  field,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../lib/test-harness'
import { Account } from './Account'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (window as { __FERROCAST__?: unknown }).__FERROCAST__
  await m?.unmount()
  m = null
  setInternational(false)
  resetAccount()
  resetProStatus()
})

const billing = () => document.querySelector('[aria-labelledby="acct-billing"]')!
const dialog = () => document.querySelector('dialog[open]')
const ready = () =>
  waitFor(
    () =>
      !!button(document.body, 'Manage billing') ||
      /Complimentary|managed on|Manage billing from the Ferrocast app/.test(pageText()),
    'billing',
  )

describe('Account billing in the app', () => {
  it('Dodo: opens the portal, names no Razorpay or Paddle, and shows Dodo receipts line', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true, gateway: 'dodo' },
    })
    await ready()
    expect(billing().textContent).toContain(
      'Dodo Payments emails each receipt. Update your card or cancel in the billing portal.',
    )
    expect(billing().textContent).not.toMatch(/Razorpay|Paddle/)
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'portal opened')
    expect(open.mock.calls[0]![0]).toBe('https://test.customer.dodopayments.com/demo-portal')
    await waitFor(() => !!button(billing(), 'Open the billing page'), 'fallback link')
  })

  it('Paddle: opens the portal overview, names no Razorpay, and shows a link if nothing opened', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true, gateway: 'paddle' },
    })
    await ready()
    expect(billing().textContent).toContain('Paddle emails each invoice.')
    expect(billing().textContent).not.toMatch(/Razorpay/)
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'portal opened')
    expect(open.mock.calls[0]![0]).toBe('https://customer-portal.paddle.com/cpl_demo/overview')
    await waitFor(() => !!button(billing(), 'Open the billing page'), 'fallback link')
  })

  it('Razorpay: opens the relay page and names Razorpay only', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Account />, { account: 'signed_in', pro: { active: true } })
    await ready()
    expect(billing().textContent).toContain('Razorpay emails each one.')
    expect(billing().textContent).not.toMatch(/Paddle/)
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'page opened')
    expect(String(open.mock.calls[0]![0])).toMatch(/^https:\/\//)
  })

  it('when the account’s plan and this PC’s differ, the page and its buttons follow this PC’s', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true },
      // Bought elsewhere: a yearly plan billed by Paddle, not this PC's monthly Razorpay one.
      accountPro: {
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01otherpc000000000001',
        current_end: Date.now() + 200 * 86_400_000,
      },
    })
    await ready()
    const text = billing().textContent ?? ''
    expect(text).toContain('Razorpay emails each one.')
    expect(text).not.toMatch(/Paddle/)
    expect(document.body.textContent).toMatch(/Monthly/)
    expect(document.body.textContent).not.toMatch(/Yearly/)
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'page opened')
    expect(String(open.mock.calls[0]![0])).not.toMatch(/paddle/)
  })

  it('an older engine (no gateway on the subscription) names neither gateway', async () => {
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true, legacy: true },
    })
    await ready()
    expect(billing().textContent).toContain('Each receipt is emailed to you.')
    expect(billing().textContent).not.toMatch(/Razorpay|Paddle|Dodo/)
  })

  it('past due: warns with the end date and opens the card page from Update payment method', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true, gateway: 'paddle', pastDue: true },
    })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'banner')
    const banner = document.querySelector('[data-testid="past-due"]')!
    expect(banner.getAttribute('role')).toBe('status')
    expect(banner.textContent).toMatch(/renewal payment didn’t go through/)
    expect(banner.textContent).toMatch(/Pro keeps working until/)
    await click(button(banner, 'Update payment method'))
    await waitFor(() => open.mock.calls.length === 1, 'card page')
    expect(open.mock.calls[0]![0]).toBe(
      'https://customer-portal.paddle.com/cpl_demo/payment-method',
    )
    // Refresh status reads the state again.
    await click(button(banner, 'Refresh status'))
    await waitFor(() => /Status refreshed/.test(document.body.textContent ?? ''), 'refreshed')
  })

  it('Cancel renewal asks first, keeps Pro on Keep Pro, then stops renewing and says until when', async () => {
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { active: true, gateway: 'paddle' },
    })
    await ready()
    await click(button(billing(), 'Cancel renewal'))
    expect(dialog()).not.toBeNull()
    expect(dialog()!.textContent).toMatch(/You’ll keep Pro until/)
    expect(dialog()!.textContent).toMatch(/all Studio features stay free/)
    await click(button(dialog()!, 'Keep Pro'))
    expect(dialog()).toBeNull()
    expect(button(billing(), 'Cancel renewal')).not.toBeNull()
    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => !dialog(), 'dialog closed')
    await waitFor(() => !!document.querySelector('[data-testid="renewal-stopped"]'), 'stopped')
    // Manage billing stays (invoices), Cancel renewal goes.
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()
  })

  it('cancelling something already cancelled elsewhere is treated as done', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', pro: { active: true } }, (_c, e) => {
      e.addFault({
        path: '/api/v1/pro/cancel',
        method: 'POST',
        status: 409,
        code: 'already_cancelled',
        message: 'Already cancelled.',
      })
    })
    await ready()
    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => !dialog(), 'dialog closed')
    expect(document.body.textContent).not.toMatch(/Already cancelled/)
  })

  it('a failed cancel keeps the question open and says what to do', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', pro: { active: true } }, (_c, e) => {
      e.addFault({
        path: '/api/v1/pro/cancel',
        method: 'POST',
        status: 409,
        code: 'not_cancellable',
        message: 'x',
      })
    })
    await ready()
    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => !!dialog()?.querySelector('[role="alert"]'), 'error')
    expect(dialog()!.textContent).toMatch(/can’t be stopped from here/)
    expect(dialog()!.textContent).toMatch(/Open Manage billing/)
  })

  it('complimentary Pro: no Manage billing, no Cancel renewal, and no gateway named', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', pro: { testGrant: 'active' } })
    await ready()
    expect(billing().textContent).toContain('Complimentary Pro')
    expect(billing().textContent).toContain('has no billing to manage')
    expect(button(billing(), 'Manage billing')).toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()
    expect(billing().textContent).not.toMatch(/Razorpay|Paddle|Dodo/)
  })

  it('app past_due prefers access_until over expired current_end and never says Renews, and paused still exposes Manage billing', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const grace = Date.UTC(2027, 5, 20, 12)
    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: true,
            pro: true,
            status: 'past_due',
            plan: 'monthly',
            subscription_id: 'sub_01pastdue',
            gateway: 'paddle',
            current_end: past,
            access_until: grace,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'past_due banner')
    expect(document.body.textContent).not.toMatch(/renews|Renews/)
    expect(document.body.textContent).not.toContain('2025')
    expect(billing().textContent).toContain('2027')
    expect(document.querySelector('[data-testid="past-due"]')?.textContent).toContain('2027')
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Update payment method')).not.toBeNull()
    await m.unmount()
    resetProStatus()
    resetAccount()

    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: false,
            pro: false,
            status: 'paused',
            plan: 'monthly',
            subscription_id: 'sub_01paused',
            gateway: 'paddle',
            current_end: past,
            access_until: past,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await ready()
    expect(billing().textContent).toMatch(/paused/i)
    expect(billing().textContent).not.toMatch(/renews|Renews/)
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()
  })

  it('when PC subscription is paused/inactive and account has active Pro, billing does not wire PC actions to account details', async () => {
    m = await mountDemo(
      <Account />,
      {
        account: 'signed_in',
        accountPro: {
          active: true,
          status: 'active',
          plan: 'yearly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01acctyearly000001',
          current_end: Date.now() + 200 * 86_400_000,
        },
      },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status: 'paused',
              plan: 'monthly',
              subscription_id: 'sub_01pcpaused00000001',
              gateway: 'paddle',
              current_end: Date.UTC(2025, 0, 10, 12),
              access_until: Date.UTC(2025, 0, 10, 12),
              cancel_at_period_end: false,
            }
          }
          return orig(method, path, body)
        })
      },
    )
    await ready()
    expect(document.body.textContent).toMatch(/Yearly/)
    expect(billing().textContent).toContain('Pro, yearly')
    expect(billing().textContent).not.toMatch(/paused/i)
    expect(billing().textContent).toContain('Billing is managed on the PC that bought Pro.')
    expect(button(billing(), 'Cancel renewal')).toBeNull()
    expect(button(billing(), 'Manage billing')).toBeNull()
  })

  it('Refresh status in the app surfaces account-refresh errors instead of announcing Status refreshed.', async () => {
    m = await mountDemo(
      <Account />,
      { account: 'signed_in', pro: { active: true, gateway: 'paddle', pastDue: true } },
      (client) => {
        const orig = client.request.bind(client)
        let failAccountRefresh = false
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'POST' && path === '/api/v1/pro/refresh') {
            failAccountRefresh = true
            return orig(method, path, body)
          }
          if (failAccountRefresh && method === 'GET' && path === '/api/v1/pro/account?refresh=1') {
            const { ApiError } = await import('@ferrocast/api')
            throw new ApiError(503, 'billing_unavailable', 'Down.')
          }
          return orig(method, path, body)
        })
      },
    )
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'banner')
    await click(button(billing(), 'Refresh status'))
    await waitFor(() => !!billing().querySelector('[role="alert"]'), 'refresh error')
    expect(billing().querySelector('[role="alert"]')?.textContent).toContain('Billing is offline')
    expect(document.body.textContent).not.toContain('Status refreshed.')
  })

  it('ended, paused and grace-expired subs with cancel_at_period_end never print "Renewal stopped. Pro stays on until <past date>"', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    for (const status of ['cancelled', 'paused', 'past_due'] as const) {
      await m?.unmount()
      resetProStatus()
      resetAccount()
      m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status,
              plan: 'monthly',
              subscription_id: `sub_01${status}`,
              gateway: 'paddle',
              current_end: past,
              access_until: past,
              cancel_at_period_end: true,
            }
          }
          return orig(method, path, body)
        })
      })
      await ready()
      expect(document.querySelector('[data-testid="renewal-stopped"]')).toBeNull()
      expect(document.body.textContent).not.toMatch(/Renewal stopped|Pro stays on until/)
    }
  })

  it('unpaid created and authenticated app subs do not show Cancel renewal or "Renews: Not set"', async () => {
    for (const [status, expected] of [
      ['created', /Not paid yet/],
      ['authenticated', /Starting/],
    ] as const) {
      await m?.unmount()
      resetProStatus()
      resetAccount()
      m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status,
              plan: 'monthly',
              subscription_id: `sub_01${status}`,
              gateway: 'razorpay',
              current_end: null,
              access_until: null,
              cancel_at_period_end: false,
            }
          }
          return orig(method, path, body)
        })
      })
      await ready()
      expect(button(billing(), 'Cancel renewal')).toBeNull()
      expect(billing().textContent).not.toContain('Renews')
      expect(billing().textContent).not.toContain('Not set')
      expect(billing().textContent).toMatch(expected)
    }
  })

  it('expired PC comp_ grant or expired PC sub does not hide an inactive account sub Billing card', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { testGrant: 'ended' },
      accountPro: {
        active: false,
        status: 'paused',
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01acctpaused000001',
        current_end: past,
        access_until: past,
      },
    })
    await ready()
    expect(billing().textContent).toMatch(/Pro is paused/i)
    expect(billing().textContent).toContain('Pro, yearly')
    expect(billing().textContent).toContain('Billing is managed on the PC that bought Pro.')
    expect(button(billing(), 'Manage billing')).toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()

    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(
      <Account />,
      {
        account: 'signed_in',
        accountPro: {
          active: false,
          status: 'past_due',
          plan: 'yearly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01acctpastdue00001',
          current_end: past,
          access_until: past,
        },
      },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status: 'cancelled',
              plan: 'monthly',
              subscription_id: 'sub_01pcexpired0000001',
              gateway: 'razorpay',
              current_end: past,
              access_until: past,
              cancel_at_period_end: true,
            }
          }
          return orig(method, path, body)
        })
      },
    )
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'past_due banner')
    expect(billing().textContent).toContain('grace period has ended')
    expect(billing().textContent).toContain('Pro, yearly')
    expect(billing().textContent).toContain('Billing is managed on the PC that bought Pro.')
  })

  it('an ended account sub does not hide a paused PC subscription or its Manage billing button', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    m = await mountDemo(
      <Account />,
      {
        account: 'signed_in',
        accountPro: {
          active: false,
          status: 'cancelled',
          plan: 'yearly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01acctended0000001',
          current_end: past,
          access_until: past,
        },
      },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status: 'paused',
              plan: 'monthly',
              subscription_id: 'sub_01pcpaused00000001',
              gateway: 'paddle',
              current_end: past,
              access_until: past,
              cancel_at_period_end: false,
            }
          }
          return orig(method, path, body)
        })
      },
    )
    await ready()
    expect(billing().textContent).toMatch(/Pro is paused/i)
    expect(billing().textContent).toContain('Pro, monthly')
    expect(button(billing(), 'Manage billing')).not.toBeNull()
  })

  it('never shows a past date in Ends, Renews or Cancel dialog for past_due with null access_until or active pending retry', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: true,
            pro: true,
            status: 'past_due',
            plan: 'monthly',
            subscription_id: 'sub_01pastduenull0001',
            gateway: 'paddle',
            current_end: past,
            access_until: null,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'past_due banner')
    expect(document.body.textContent).not.toContain('2025')
    expect(billing().textContent).toContain('Not set')
    await click(button(billing(), 'Cancel renewal'))
    expect(dialog()).not.toBeNull()
    expect(dialog()!.textContent).not.toContain('2025')
    expect(dialog()!.textContent).not.toContain('You’ll keep Pro until')
    expect(dialog()!.textContent).toContain(
      'You won’t be charged again, and all Studio features stay free.',
    )
    await click(button(dialog()!, 'Keep Pro'))

    // Active pending retry prefers future access_until over past current_end and never says Renews.
    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: true,
            pro: true,
            status: 'pending',
            plan: 'monthly',
            subscription_id: 'sub_01pendingretry001',
            gateway: 'razorpay',
            current_end: past,
            access_until: future,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await ready()
    expect(document.body.textContent).not.toContain('2025')
    expect(document.body.textContent).not.toMatch(/renews|Renews/)
    expect(billing().textContent).toContain('2027')
    await click(button(billing(), 'Cancel renewal'))
    expect(dialog()!.textContent).toContain('2027')
    expect(dialog()!.textContent).not.toContain('2025')
    await click(button(dialog()!, 'Keep Pro'))

    // Active pending retry with no future access_until omits past current_end everywhere.
    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: true,
            pro: true,
            status: 'pending',
            plan: 'monthly',
            subscription_id: 'sub_01pendingnull0001',
            gateway: 'razorpay',
            current_end: past,
            access_until: null,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await ready()
    expect(document.body.textContent).not.toContain('2025')
    expect(billing().textContent).toContain('Not set')
    await click(button(billing(), 'Cancel renewal'))
    expect(dialog()!.textContent).not.toContain('2025')
    expect(dialog()!.textContent).not.toContain('You’ll keep Pro until')
    await click(button(dialog()!, 'Keep Pro'))

    // Active sub with stale past current_end and null access_until shows Renews: Not set and omits past date from Cancel dialog.
    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(<Account />, { account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: true,
            pro: true,
            status: 'active',
            plan: 'monthly',
            subscription_id: 'sub_01activenull00001',
            gateway: 'paddle',
            current_end: past,
            access_until: null,
            cancel_at_period_end: false,
          }
        }
        return orig(method, path, body)
      })
    })
    await ready()
    expect(document.body.textContent).not.toContain('2025')
    expect(billing().textContent).toContain('Renews')
    expect(billing().textContent).toContain('Not set')
    await click(button(billing(), 'Cancel renewal'))
    expect(dialog()!.textContent).not.toContain('2025')
    expect(dialog()!.textContent).not.toContain('You’ll keep Pro until')
  })

  it('stale cached proView for the same subscription id does not override fresher view.pro while preserving Manage billing', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    const staleBase: ProView = {
      active: false,
      pro: false,
      status: 'paused',
      plan: 'monthly',
      subscription_id: 'sub_01samesub0000001',
      gateway: 'paddle',
      currency: 'USD',
      current_end: past,
      access_until: past,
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
    }

    // 1) Pre-cached paused proView: header and billing still agree on active view.pro.
    publishPro(staleBase)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01samesub0000001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await ready()
    expect(document.querySelector('header[data-pro]')).not.toBeNull()
    expect(billing().textContent).not.toMatch(/paused/i)
    expect(billing().textContent).toContain('Renews')
    expect(billing().textContent).toContain('2027')
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).not.toBeNull()

    // 1b) Stale cancelled proView for the same id must not override fresh paused view.pro.
    await m.unmount()
    resetProStatus()
    resetAccount()
    publishPro({ ...staleBase, status: 'cancelled' })
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'paused',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01samesub0000001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: false,
      },
    })
    await ready()
    expect(document.querySelector('header[data-pro]')).toBeNull()
    expect(billing().textContent).toMatch(/Pro is paused/i)
    expect(button(billing(), 'Manage billing')).not.toBeNull()

    // 2) Stale grace-expired past_due proView while view.pro is active still renders active view.pro.
    await m.unmount()
    resetProStatus()
    resetAccount()
    publishPro({ ...staleBase, status: 'past_due' })
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01samesub0000001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await ready()
    expect(document.querySelector('header[data-pro]')).not.toBeNull()
    expect(document.querySelector('[data-testid="past-due"]')).toBeNull()
    expect(billing().textContent).not.toContain('Ended')
    expect(billing().textContent).not.toContain('2025')
    expect(billing().textContent).toContain('Renews')
    expect(billing().textContent).toContain('2027')
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).not.toBeNull()
  })

  it('stale paused or grace-expired past_due proView for the same subscription id does not override fresher cancelled view.pro', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const staleBase: ProView = {
      active: false,
      pro: false,
      status: 'paused',
      plan: 'monthly',
      subscription_id: 'sub_01samecancel0001',
      gateway: 'paddle',
      currency: 'USD',
      current_end: past,
      access_until: past,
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
    }

    for (const staleStatus of ['paused', 'past_due'] as const) {
      await m?.unmount()
      resetProStatus()
      resetAccount()
      publishPro({ ...staleBase, status: staleStatus })
      m = await mountDemo(<Account />, {
        account: 'signed_in',
        accountPro: {
          active: false,
          status: 'cancelled',
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01samecancel0001',
          current_end: past,
          access_until: past,
          cancel_at_period_end: true,
        },
      })
      await ready()
      expect(document.querySelector('[data-testid="paused-plan"]')).toBeNull()
      expect(document.querySelector('[data-testid="past-due"]')).toBeNull()
      expect(billing().textContent).not.toMatch(/paused|payment didn’t go through|grace period/i)
      expect(billing().textContent).toContain('Ended')
      expect(button(billing(), 'Manage billing')).not.toBeNull()
    }
  })

  it('stale active proView for the same subscription id yields to fresher view.pro across ended, paused, past_due and cancel_at_period_end while keeping Manage billing', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    const staleActive: ProView = {
      active: true,
      pro: true,
      status: 'active',
      plan: 'monthly',
      subscription_id: 'sub_01sameactive0001',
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
    }

    // 1) Stale active proView vs fresher cancelled / paused / grace-expired past_due view.pro.
    for (const [status, match] of [
      ['cancelled', /Ended/],
      ['paused', /Pro is paused/i],
      ['past_due', /grace period has ended/i],
    ] as const) {
      await m?.unmount()
      resetProStatus()
      resetAccount()
      publishPro(staleActive)
      m = await mountDemo(<Account />, {
        account: 'signed_in',
        accountPro: {
          active: false,
          status,
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01sameactive0001',
          current_end: past,
          access_until: past,
          cancel_at_period_end: status === 'cancelled',
        },
      })
      await ready()
      expect(document.querySelector('header[data-pro]')).toBeNull()
      expect(document.body.textContent).toContain('Free plan')
      expect(billing().textContent).toMatch(match)
      expect(billing().textContent).not.toContain('Renews')
      expect(button(billing(), 'Manage billing')).not.toBeNull()
      expect(button(billing(), 'Cancel renewal')).toBeNull()
    }

    // 2) Stale non-cancelling active proView vs fresher active cancel_at_period_end view.pro.
    await m!.unmount()
    resetProStatus()
    resetAccount()
    publishPro(staleActive)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01sameactive0001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: true,
      },
    })
    await ready()
    expect(document.querySelector('header[data-pro]')).not.toBeNull()
    expect(document.querySelector('header')!.textContent).toContain('ends')
    expect(document.querySelector('header')!.textContent).not.toContain('renews')
    expect(billing().textContent).toContain('Ends')
    expect(billing().textContent).not.toContain('Renews')
    expect(document.querySelector('[data-testid="renewal-stopped"]')).not.toBeNull()
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()

    // 3) Stale active proView vs fresher active past_due view.pro.
    await m!.unmount()
    resetProStatus()
    resetAccount()
    publishPro(staleActive)
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'past_due',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01sameactive0001',
        current_end: past,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'past_due banner')
    expect(document.querySelector('header')!.textContent).toContain('payment due')
    expect(billing().textContent).not.toContain('Renews')
    expect(billing().textContent).toContain('2027')
    expect(button(billing(), 'Update payment method')).not.toBeNull()
    expect(button(billing(), 'Manage billing')).not.toBeNull()
  })

  it('live Check again and Cancel renewal win over stale same-sub view.pro until account reload lands', async () => {
    const { act } = await import('react')
    const realNow = Date.now.bind(Date)
    let offset = 0
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset)
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)

    m = await mountDemo(
      <Account />,
      {
        account: 'signed_in',
        pro: { active: true, gateway: 'paddle' },
        accountPro: {
          active: false,
          status: 'paused',
          plan: 'monthly',
          gateway: 'paddle',
          currency: 'USD',
          subscription_id: 'sub_01demopaddle00000001',
          current_end: past,
          access_until: past,
          cancel_at_period_end: false,
        },
      },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
          if (method === 'GET' && path === '/api/v1/pro') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: false,
              pro: false,
              status: 'paused',
              current_end: past,
              access_until: past,
            }
          }
          if (method === 'GET' && path === '/api/v1/pro/account?refresh=1') {
            const { ApiError } = await import('@ferrocast/api')
            throw new ApiError(503, 'billing_unavailable', 'Down.')
          }
          return orig(method, path, body)
        })
      },
    )
    await ready()
    expect(document.querySelector('header[data-pro]')).toBeNull()
    expect(billing().textContent).toMatch(/Pro is paused/i)

    // Live Check again arrives while account reload fails transiently: live Pro state wins.
    offset += 1000
    await act(async () => {
      publishPro(
        {
          active: true,
          pro: true,
          status: 'active',
          plan: 'monthly',
          subscription_id: 'sub_01demopaddle00000001',
          gateway: 'paddle',
          currency: 'USD',
          current_end: future,
          access_until: future,
          cancel_at_period_end: false,
          refunded: false,
          installs: 1,
          sales_open: true,
          prices: null,
          checked_at: realNow(),
          stale: false,
          offline_grace_days: 7,
          launch_note: '',
          warning: null,
          features: { ...NO_PRO_FEATURES },
          quotas: {},
        },
        { live: true },
      )
    })
    expect(document.querySelector('header[data-pro]')).not.toBeNull()
    expect(billing().textContent).toContain('Renews')
    expect(button(billing(), 'Cancel renewal')).not.toBeNull()

    // Clicking Cancel renewal when reloadAccount fails transiently still shows stopped state immediately.
    offset += 1000
    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => !dialog(), 'dialog closed')
    expect(document.querySelector('[data-testid="renewal-stopped"]')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()

    // Once account reload later lands, Account displays the landed account snapshot.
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
          subscription_id: 'sub_01demopaddle00000001',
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
    expect(document.querySelector('header[data-pro]')).toBeNull()
    expect(billing().textContent).toMatch(/Pro is paused/i)
  })

  it('CodeInline grant on Account marks proLiveAt and triggers reloadAccount(true, true)', async () => {
    const { DEMO_GRANT_CODE } = await import('@ferrocast/api/demo')
    m = await mountDemo(<Account />, { account: 'signed_in' })
    const req = vi.spyOn(m.client, 'request')
    await waitFor(() => !!button(document.body, 'Redeem'), 'CodeInline')
    await type(field(document.body, 'Have a code?'), DEMO_GRANT_CODE)
    await click(button(document.body, 'Redeem'))
    await waitFor(() => !!document.querySelector('header[data-pro]'), 'pro plate after redeem')
    expect(proLiveAt()).toBeGreaterThan(0)
    expect(req.mock.calls.some((c) => c[1] === '/api/v1/pro/account?refresh=1')).toBe(true)
  })

  it('active PC comp_ grant does not shadow active or past_due paid account subscription, while still beating ended ones', async () => {
    const future = Date.now() + 200 * 86_400_000
    const past = Date.UTC(2025, 0, 10, 12)

    // 1) Active PC comp_ grant + active paid account sub -> account paid sub wins.
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { testGrant: 'active' },
      accountPro: {
        active: true,
        status: 'active',
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01acctactive000001',
        current_end: future,
        access_until: future,
      },
    })
    await ready()
    expect(billing().textContent).toContain('Pro, yearly')
    expect(billing().textContent).toContain('Billing is managed on the PC that bought Pro.')
    expect(billing().textContent).not.toContain('Complimentary Pro')

    // 2) Active PC comp_ grant + grace-expired past_due paid account sub -> past_due warning wins.
    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { testGrant: 'active' },
      accountPro: {
        active: false,
        status: 'past_due',
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01acctpastdue00002',
        current_end: past,
        access_until: past,
      },
    })
    await ready()
    expect(document.querySelector('[data-testid="past-due"]')).not.toBeNull()
    expect(billing().textContent).toContain('grace period has ended')
    expect(billing().textContent).toContain('Pro, yearly')
    expect(billing().textContent).not.toContain('Complimentary Pro')

    // 3) Active PC comp_ grant + ended (cancelled) paid account sub -> active PC comp_ grant wins.
    await m.unmount()
    resetProStatus()
    resetAccount()
    m = await mountDemo(<Account />, {
      account: 'signed_in',
      pro: { testGrant: 'active' },
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'yearly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01acctended0000002',
        current_end: past,
        access_until: past,
      },
    })
    await ready()
    expect(billing().textContent).toContain('Complimentary Pro')
  })
})

describe('Account billing on the web', () => {
  const account = (pro: Record<string, unknown>) => ({
    account: {
      id: 'ac_1',
      email: 'noor@example.com',
      name: 'Noor',
      avatar_url: null,
      created_at: 0,
      providers: ['email'],
    },
    plan: 'pro',
    pro: {
      active: true,
      source: 'subscription',
      plan: 'yearly',
      status: 'active',
      subscription_id: 'sub_01webpaddle',
      current_end: Date.now() + 100 * 86_400_000,
      access_until: Date.now() + 103 * 86_400_000,
      renews: true,
      cancel_at_period_end: false,
      gateway: 'paddle',
      ...pro,
    },
    pcs: 1,
    csrf_token: 'csrf1',
  })
  const calls: { url: string; method: string; body: string | null }[] = []
  const stub = (view: object, extra: Record<string, () => Response> = {}) => {
    calls.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET', body: (init?.body as string) ?? null })
        const path = new URL(url).pathname
        const hit = extra[path]
        if (hit) return hit()
        const json = (status: number, b: unknown) =>
          new Response(JSON.stringify(b), {
            status,
            headers: { 'Content-Type': 'application/json' },
          })
        if (path === '/v1/account') return json(200, view)
        if (path === '/v1/account/sessions') return json(200, { sessions: [] })
        return json(404, { error: { code: 'not_found', message: 'No.', hint: null } })
      }),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
  }
  const json = (status: number, b: unknown) =>
    new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
  beforeEach(() => resetAccount())

  it('Manage billing calls the relay with the session and opens the Dodo portal', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(account({ gateway: 'dodo', subscription_id: 'sub_01webdodo' }), {
      '/r/v1/pro/manage-link': () =>
        json(201, {
          gateway: 'dodo',
          url: 'https://customer.dodopayments.com/x',
          urls: null,
          expires_at: null,
        }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    expect(billing().textContent).toContain(
      'Dodo Payments emails each receipt. Update your card or cancel in the billing portal.',
    )
    expect(billing().textContent).not.toContain('Manage billing from the Ferrocast app')
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'opened')
    expect(open.mock.calls[0]![0]).toBe('https://customer.dodopayments.com/x')
    const call = calls.find((c) => c.url.endsWith('/r/v1/pro/manage-link'))!
    expect(call.method).toBe('POST')
  })

  it('Manage billing says the link was emailed when Dodo sent it to the buyer instead', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(account({ gateway: 'dodo', subscription_id: 'sub_01webdodo' }), {
      '/r/v1/pro/manage-link': () =>
        json(202, { gateway: 'dodo', url: null, emailed: true, expires_at: null }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Manage billing'))
    await waitFor(
      () =>
        !!billing().textContent?.includes(
          'We emailed a billing link to the address you paid with.',
        ),
      'emailed notice',
    )
    expect(open).not.toHaveBeenCalled()
  })

  it('Manage billing calls the relay with the session and opens the Paddle portal', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(account({}), {
      '/r/v1/pro/manage-link': () =>
        json(201, {
          gateway: 'paddle',
          url: 'https://customer-portal.paddle.com/x/overview',
          urls: {
            overview: 'https://customer-portal.paddle.com/x/overview',
            cancel: null,
            update_payment_method: null,
          },
          expires_at: null,
        }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    expect(billing().textContent).not.toContain('Manage billing from the Ferrocast app')
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'opened')
    expect(open.mock.calls[0]![0]).toBe('https://customer-portal.paddle.com/x/overview')
    const call = calls.find((c) => c.url.endsWith('/r/v1/pro/manage-link'))!
    expect(call.method).toBe('POST')
  })

  it('a Razorpay path from the relay is opened on the relay, over https', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(account({ gateway: 'razorpay', subscription_id: 'sub_rzp1234' }), {
      '/r/v1/pro/manage-link': () =>
        json(201, {
          gateway: 'razorpay',
          url: '/pro/manage/tok123',
          urls: null,
          expires_at: Date.now() + 1000,
        }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => open.mock.calls.length === 1, 'opened')
    expect(open.mock.calls[0]![0]).toBe('https://relay.test/pro/manage/tok123')
  })

  it('refuses a page that is not https and says what to do', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(account({}), {
      '/r/v1/pro/manage-link': () =>
        json(201, { gateway: 'paddle', url: 'javascript:alert(1)', urls: null, expires_at: null }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Manage billing'))
    await waitFor(
      () => /Couldn’t open a secure billing page/.test(document.body.textContent ?? ''),
      'error',
    )
    expect(open).not.toHaveBeenCalled()
  })

  it('Cancel renewal posts to the relay and the page shows the renewal stopped', async () => {
    let cancelled = false
    stub(account({}), {
      '/v1/account': () =>
        json(200, account({ renews: !cancelled, cancel_at_period_end: cancelled })),
      '/r/v1/pro/cancel': () => {
        cancelled = true
        return json(200, { status: 'active', cancel_at_period_end: true })
      },
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => !!document.querySelector('[data-testid="renewal-stopped"]'), 'stopped')
    const call = calls.find((c) => c.url.endsWith('/r/v1/pro/cancel'))!
    expect(call.method).toBe('POST')
  })

  it('a session that has ended says how to sign back in', async () => {
    stub(account({}), {
      '/r/v1/pro/manage-link': () =>
        json(401, { error: { code: 'unauthorized', message: 'No session.', hint: null } }),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Manage billing'))
    await waitFor(() => /Your sign-in has ended\./.test(document.body.textContent ?? ''), 'error')
    expect(document.body.textContent).toContain('Sign in again, then try once more.')
    expect(document.body.textContent).not.toContain(
      'Open the dashboard again from the Ferrocast app',
    )
  })

  it('Refresh status on web shows a real error when /v1/account fails with 503', async () => {
    let failRefresh = false
    stub(account({ status: 'past_due' }), {
      '/v1/account': () =>
        failRefresh
          ? json(503, { error: { code: 'billing_unavailable', message: 'Down.', hint: null } })
          : json(200, account({ status: 'past_due' })),
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'banner')
    failRefresh = true
    await click(button(billing(), 'Refresh status'))
    await waitFor(() => !!billing().querySelector('[role="alert"]'), 'refresh error')
    expect(billing().querySelector('[role="alert"]')?.textContent).toContain('Billing is offline')
    expect(document.body.textContent).not.toContain('Status refreshed.')
  })

  it('with US$ selling off against a pre-Paddle relay (no gateway), behaves like obs-parity with no Manage/Cancel calls', async () => {
    setInternational(false)
    stub({
      ...account({}),
      pro: {
        active: true,
        source: 'subscription',
        plan: 'yearly',
        status: 'active',
        subscription_id: 'sub_legacy',
        current_end: Date.now() + 100 * 86_400_000,
        access_until: Date.now() + 103 * 86_400_000,
        renews: true,
        cancel_at_period_end: false,
      },
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    expect(billing().textContent).toContain('Manage billing from the Ferrocast app on your PC.')
    expect(button(billing(), 'Manage billing')).toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()
    expect(
      calls.some(
        (c) => c.url.includes('/r/v1/pro/manage-link') || c.url.includes('/r/v1/pro/cancel'),
      ),
    ).toBe(false)
  })

  it('handles 404 on web manage-link by falling back to PC-only copy instead of Restore error', async () => {
    setInternational(true)
    stub(account({}))
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    await click(button(billing(), 'Manage billing'))
    await waitFor(
      () => /Manage billing from the Ferrocast app on your PC\./.test(billing().textContent ?? ''),
      'pc-only fallback',
    )
    expect(document.body.textContent).not.toMatch(/subscription id/)
  })

  it('web past_due prefers access_until and never says Renews; paused and grace-expired keep Manage billing', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const grace = Date.UTC(2027, 5, 20, 12)
    stub(account({ status: 'past_due', current_end: past, access_until: grace, renews: true }))
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'banner')
    expect(document.body.textContent).not.toMatch(/renews|Renews/)
    expect(document.body.textContent).not.toContain('2025')
    expect(billing().textContent).toContain('2027')
    expect(document.querySelector('[data-testid="past-due"]')?.textContent).toContain('2027')
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    await m.unmount()

    resetAccount()
    stub({
      ...account({
        active: false,
        status: 'paused',
        current_end: past,
        access_until: past,
        renews: false,
      }),
      plan: 'free',
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()
    expect(billing().textContent).toMatch(/paused/i)
    expect(billing().textContent).not.toMatch(/renews|Renews/)
    expect(button(billing(), 'Manage billing')).not.toBeNull()
    expect(button(billing(), 'Cancel renewal')).toBeNull()
    await m.unmount()

    resetAccount()
    stub({
      ...account({
        active: false,
        status: 'past_due',
        current_end: past,
        access_until: past,
        renews: false,
      }),
      plan: 'free',
    })
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => !!document.querySelector('[data-testid="past-due"]'), 'expired banner')
    expect(document.querySelector('[data-testid="past-due"]')?.textContent).toMatch(
      /grace period has ended/,
    )
    expect(document.querySelector('[data-testid="past-due"]')?.textContent).not.toMatch(
      /Pro keeps working until/,
    )
    expect(button(billing(), 'Update payment method')).not.toBeNull()
    expect(button(billing(), 'Manage billing')).not.toBeNull()
  })

  it('web Cancel renewal never coalesces onto an in-flight focus GET /v1/account', async () => {
    let cancelled = false
    let resolveInFlight!: (r: Response) => void
    let accountCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, _init?: RequestInit) => {
        const path = new URL(url).pathname
        calls.push({ url, method: _init?.method ?? 'GET', body: (_init?.body as string) ?? null })
        if (path === '/v1/account') {
          accountCalls++
          if (accountCalls === 2) {
            return new Promise<Response>((r) => {
              resolveInFlight = r
            })
          }
          return json(200, account({ renews: !cancelled, cancel_at_period_end: cancelled }))
        }
        if (path === '/v1/account/sessions') return json(200, { sessions: [] })
        if (path === '/r/v1/pro/cancel') {
          cancelled = true
          return json(200, { status: 'active', cancel_at_period_end: true })
        }
        return json(404, { error: { code: 'not_found', message: 'No.', hint: null } })
      }),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await ready()

    // Trigger watchAccount() background GET before clicking Cancel renewal.
    const realNow = Date.now
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(realNow() + 30_000)
    try {
      window.dispatchEvent(new Event('focus'))
      await waitFor(() => accountCalls === 2, 'in-flight watch GET')
    } finally {
      nowSpy.mockRestore()
    }

    await click(button(billing(), 'Cancel renewal'))
    await click(button(dialog()!, 'Stop renewing'))
    await waitFor(() => accountCalls === 3, 'post-cancel GET')
    // Resolve the earlier pre-cancel GET after the post-cancel GET was dispatched.
    resolveInFlight(json(200, account({ renews: true, cancel_at_period_end: false })))
    await waitFor(() => !!document.querySelector('[data-testid="renewal-stopped"]'), 'stopped')
    expect(button(billing(), 'Cancel renewal')).toBeNull()
  })
})
