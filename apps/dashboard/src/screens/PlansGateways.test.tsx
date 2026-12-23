import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishAccount, resetAccount } from '../lib/account-status'
import { publishPro, resetProStatus } from '../lib/pro-status'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { setInternational } from '../lib/international'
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
import { Plans } from './Plans'

let m: Mounted | null = null
// These tests are about selling in US$, which is a switch that ships off.
beforeEach(() => setInternational(true))
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  resetAccount()
  resetProStatus()
})

const aside = () => document.querySelector('aside')!
const ready = () =>
  waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'Continue')
const posts = (path: string) =>
  vi
    .mocked(m!.client.request)
    .mock.calls.filter((c) => String(c[1]).endsWith(path))
    .map((c) => c[2] as Record<string, unknown>)

describe('Plans: two ways to pay', () => {
  it('abroad: US$ prices and a Dodo Payments footer, with no mention of Razorpay, Paddle or ₹', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    const t = aside().textContent ?? ''
    expect(t).toContain('US$129')
    expect(t).toContain('US$13')
    expect(t).toContain('Save US$27')
    expect(t).toContain('Billed in US$ through Dodo Payments')
    expect(t).not.toMatch(/Razorpay|Paddle|₹\d/)
    expect(button(aside(), 'Outside India?')).toBeNull()
    expect(button(aside(), 'In India? Pay in ₹ (UPI & cards)')).not.toBeNull()
  })

  it('in India: ₹ prices and a Razorpay footer, with no mention of Dodo or Paddle', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'IN' },
      account: 'signed_in',
    })
    await ready()
    const t = aside().textContent ?? ''
    expect(t).toContain('₹3,999')
    expect(t).toContain('Billed in INR through Razorpay')
    expect(t).not.toMatch(/Dodo|Paddle|US\$13|US\$129/)
    expect(button(aside(), 'Outside India? Pay in US$ (cards & wallets)')).not.toBeNull()
  })

  it('the switch changes every price and the footer, keeps the plan, and says so aloud', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'IN' },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('input[name="plan"][value="monthly"]'))
    await click(button(aside(), 'Outside India?'))
    const t = aside().textContent ?? ''
    expect(t).toContain('US$13')
    expect(t).toContain('Billed in US$ through Dodo Payments')
    expect(t).not.toMatch(/Razorpay|Paddle|₹\d/)
    expect(
      document.querySelector<HTMLInputElement>('input[name="plan"][value="monthly"]')!.checked,
    ).toBe(true)
    expect(document.querySelector('[data-testid="plans-terms"]')!.textContent).toMatch(
      /Renews each month at US\$13/,
    )
    expect(aside().querySelector('[role="status"]')!.textContent).toBe(
      'Prices are now in US dollars.',
    )
    await click(button(aside(), 'In India?'))
    expect(aside().textContent).toContain('₹399')
    expect(aside().querySelector('[role="status"]')!.textContent).toBe(
      'Prices are now in Indian rupees.',
    )
  })

  it('an older relay: ₹ only, no switch, and the checkout carries no gateway', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, { pro: { salesOpen: true, legacy: true }, account: 'signed_in' })
    vi.spyOn(m.client, 'request')
    await ready()
    expect(aside().textContent).toContain('₹3,999')
    expect(button(aside(), 'Outside India?')).toBeNull()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => posts('/pro/checkout').length === 1, 'checkout')
    expect(posts('/pro/checkout')[0]).not.toHaveProperty('gateway')
  })

  it('Dodo: sends the gateway, opens *.dodopayments.com, and waits without needing a subscription status', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    vi.spyOn(m.client, 'request')
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(posts('/pro/checkout')[0]).toMatchObject({ plan: 'yearly', gateway: 'dodo' })
    expect(open).toHaveBeenCalledWith(
      'https://test.checkout.dodopayments.com/demo-checkout-01',
      '_blank',
      'noopener,noreferrer',
    )
    // The status is still "none" (Dodo makes no subscription before payment): still waiting.
    expect((await m.client.request<{ status: string }>('GET', '/api/v1/pro')).status).toBe('none')
    await click(button(aside(), 'Check payment status'))
    await waitFor(
      () => /Payment hasn’t come through yet/.test(aside().textContent ?? ''),
      'not paid note',
    )
    expect(aside().textContent).toContain('Waiting for payment')
    expect(button(aside(), 'Open checkout again')).not.toBeNull()
    // Paid: the next look turns Pro on here.
    m.engine.setPro({ paid: true })
    await new Promise((r) => setTimeout(r, 3100))
    await click(button(aside(), 'Check payment status'))
    await waitFor(() => /You have Pro/.test(aside().textContent ?? ''), 'Pro on')
    expect(document.body.textContent).toContain('Ferrocast Pro is active.')
  }, 15_000)

  it('Paddle fallback: sends paddle when dodo is off and paddle is ready', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US', dodo: false, paddle: true },
      account: 'signed_in',
    })
    vi.spyOn(m.client, 'request')
    await ready()
    expect(aside().textContent).toContain('Billed in US$ through Paddle')
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(posts('/pro/checkout')[0]).toMatchObject({ plan: 'yearly', gateway: 'paddle' })
    expect(open).toHaveBeenCalledWith(
      'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_demo_01',
      '_blank',
      'noopener,noreferrer',
    )
  })

  it('Choose a different plan leaves the waiting screen', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => !!button(aside(), 'Choose a different plan'), 'waiting')
    await click(button(aside(), 'Choose a different plan'))
    await waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'plans again')
  })

  it('Dodo down: says so plainly and offers ₹ instead, one click away', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US', dodoDown: true },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => !!aside().querySelector('[role="alert"]'), 'error')
    const err = aside().querySelector('[role="alert"]')!.textContent ?? ''
    expect(err).toContain('US$ checkout isn’t reachable right now.')
    expect(err).toContain('Wait a moment and try again.')
    expect(err).not.toMatch(/50\d|dodo_unavailable/)
    await click(button(aside(), 'Pay in ₹ instead'))
    expect(aside().textContent).toContain('₹3,999')
    expect(aside().querySelector('[role="alert"]')).toBeNull()
  })

  it('already Pro (another tab): the refused checkout turns into the Pro screen', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, { pro: { salesOpen: true }, account: 'signed_in' })
    await ready()
    m.engine.setPro({ active: true })
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /You have Pro/.test(pageText()), 'Pro screen')
  })

  it('when Pro is not on sale there is no way to pay', async () => {
    m = await mountDemo(<Plans />, { pro: { salesOpen: false }, account: 'signed_in' })
    await waitFor(() => /launches after version 1/.test(aside().textContent ?? ''), 'closed note')
    expect(document.querySelector('[data-testid="plans-continue"]')).toBeNull()
  })

  it('when Pro is on sale but status is paused, past_due or authenticated, shows proSummary instead of launch_note', async () => {
    for (const [status, match] of [
      ['paused', /Pro is paused/],
      ['past_due', /renewal payment didn’t go through/],
      ['authenticated', /Payment set up/],
    ] as const) {
      await m?.unmount()
      resetAccount()
      resetProStatus()
      m = await mountDemo(
        <Plans />,
        { pro: { salesOpen: true }, account: 'signed_in' },
        (client) => {
          const orig = client.request.bind(client)
          vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
            if (method === 'GET' && path === '/api/v1/pro') {
              const base = (await orig(method, path, body)) as Record<string, unknown>
              return {
                ...base,
                active: status === 'past_due',
                status,
                subscription_id: 'sub_01x',
                access_until: status === 'past_due' ? Date.now() + 30 * 86_400_000 : null,
              }
            }
            return orig(method, path, body)
          })
        },
      )
      if (status === 'past_due') {
        await waitFor(() => /You have Pro/.test(aside().textContent ?? ''), 'have pro')
      } else {
        await waitFor(() => match.test(aside().textContent ?? ''), `summary for ${status}`)
        expect(aside().textContent).not.toContain('launches after version 1')
      }
    }
    // Also check non-active past_due (grace expired) in AppChoose — realistic past access_until:
    await m?.unmount()
    resetAccount()
    resetProStatus()
    m = await mountDemo(<Plans />, { pro: { salesOpen: true }, account: 'signed_in' }, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          const base = (await orig(method, path, body)) as Record<string, unknown>
          return {
            ...base,
            active: false,
            status: 'past_due',
            subscription_id: 'sub_01x',
            access_until: Date.UTC(2025, 0, 10, 12),
          }
        }
        return orig(method, path, body)
      })
    })
    await waitFor(
      () => /renewal payment didn’t go through/.test(aside().textContent ?? ''),
      'non-active past_due summary',
    )
    expect(aside().textContent).toContain('grace period has ended')
    expect(aside().textContent).not.toContain('Pro keeps working until')
    expect(aside().textContent).not.toContain('2025')
    expect(aside().textContent).not.toContain('until .')
    expect(aside().textContent).not.toContain('launches after version 1')
  })

  it('moves focus into WaitingForPayment and back to the heading on Choose a different plan', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(document.activeElement?.textContent).toBe('Waiting for payment')
    await click(button(aside(), 'Choose a different plan'))
    await waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'plans again')
    expect(document.activeElement?.id).toBe('plans-choose')
  })

  it('CodeInline hides when paying with Dodo, and appears when switched to Razorpay', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    expect(aside().textContent).not.toContain('Have a code?')
    await click(button(aside(), 'In India?'))
    await waitFor(() => !!field(aside(), 'Have a code?'), 'code box on Razorpay')
    await type(field(aside(), 'Have a code?'), 'DEMO-SAVE20')
    await click(button(aside(), 'Redeem'))
    await waitFor(() => /₹319/.test(aside().textContent ?? ''), 'INR discount')
    await click(button(aside(), 'Outside India?'))
    await waitFor(() => !/Have a code\?/.test(aside().textContent ?? ''), 'code box hidden on Dodo')
    expect(aside().textContent).not.toContain('US$10.40')
    expect(aside().textContent).not.toContain('DEMO-SAVE20')
  })

  it('CodeInline accepts a US$-only discount during an INR sale when US$ selling is on (Paddle), and rejects it when off', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, sale: true, country: 'US', dodo: false, paddle: true },
      account: 'signed_in',
    })
    await ready()
    await type(field(aside(), 'Have a code?'), 'DEMO-SAVE20')
    await click(button(aside(), 'Redeem'))
    await waitFor(() => /US\$10\.40/.test(aside().textContent ?? ''), 'USD discount applied')

    await m.unmount()
    setInternational(false)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, sale: true, country: 'US', dodo: false, paddle: true },
      account: 'signed_in',
    })
    await ready()
    await type(field(aside(), 'Have a code?'), 'DEMO-SAVE20')
    await click(button(aside(), 'Redeem'))
    await waitFor(
      () => /Today’s price is already lower/.test(aside().textContent ?? ''),
      'INR-only rejected',
    )
  })
})

describe('Plans: US$ is switched off', () => {
  it('shows the ₹ plans of before to a visitor abroad: no switch, no gateway sent', async () => {
    setInternational(false)
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    vi.spyOn(m.client, 'request')
    await ready()
    const t = aside().textContent ?? ''
    expect(t).toContain('₹3,999')
    expect(t).not.toMatch(/US\$|Dodo|Paddle|Razorpay|PayPal/)
    expect(button(aside(), 'Outside India?')).toBeNull()
    expect(button(aside(), 'In India?')).toBeNull()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(posts('/pro/checkout')[0]).not.toHaveProperty('gateway')
  })
})

describe('Plans: what is remembered', () => {
  it('keeps the ₹/US$ pick for the next visit', async () => {
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'IN' },
      account: 'signed_in',
    })
    await ready()
    await click(button(aside(), 'Outside India?'))
    expect(aside().textContent).toContain('US$129')
    await m.unmount()
    setInternational(true)
    m = await mountDemo(
      <Plans />,
      { pro: { salesOpen: true, country: 'IN' }, account: 'signed_in' },
      undefined,
      { keepPayPrefs: true },
    )
    await ready()
    expect(aside().textContent).toContain('US$129')
    expect(button(aside(), 'In India? Pay in ₹ (UPI & cards)')).not.toBeNull()
  })

  it('brings the waiting screen back after a reload, until it is paid, left or too old', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    const again = async () => {
      await m?.unmount()
      setInternational(true)
      m = await mountDemo(
        <Plans />,
        { pro: { salesOpen: true, country: 'US' }, account: 'signed_in' },
        undefined,
        { keepPayPrefs: true },
      )
    }
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    const saved = JSON.parse(localStorage.getItem('fc.pendingCheckout')!)
    expect(saved).toMatchObject({ plan: 'yearly', gateway: 'dodo' })
    expect(JSON.stringify(saved)).not.toMatch(/@/)

    // Reload: still waiting, with the same link.
    await again()
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting again')
    expect(button(aside(), 'Open checkout again')).not.toBeNull()

    // Leaving it forgets it.
    await click(button(aside(), 'Choose a different plan'))
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()
    await again()
    await ready()
    expect(/Waiting for payment/.test(aside().textContent ?? '')).toBe(false)

    // Too old: dropped.
    localStorage.setItem(
      'fc.pendingCheckout',
      JSON.stringify({ ...saved, at: Date.now() - 3 * 60 * 60 * 1000 }),
    )
    await again()
    await ready()
    expect(/Waiting for payment/.test(aside().textContent ?? '')).toBe(false)
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()

    // A saved link that is not https is never shown or opened.
    localStorage.setItem(
      'fc.pendingCheckout',
      JSON.stringify({ ...saved, checkout_url: 'javascript:alert(1)', at: Date.now() }),
    )
    await again()
    await ready()
    expect(/Waiting for payment/.test(aside().textContent ?? '')).toBe(false)
  }, 15_000)

  it('forgets the waiting screen once Pro is on', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
    })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    m.engine.setPro({ paid: true })
    await new Promise((r) => setTimeout(r, 3100))
    await click(button(aside(), 'Check payment status'))
    await waitFor(() => /You have Pro/.test(aside().textContent ?? ''), 'Pro on')
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()
  }, 15_000)
})

describe('Plans on the web', () => {
  const INR = { currency: 'INR', monthly: 39_900, yearly: 399_900 }
  const USD = { currency: 'USD', monthly: 1_300, yearly: 12_900 }
  const pricesBody = (over: object = {}) => ({
    sales_open: true,
    prices: INR,
    country: 'US',
    recommended_gateway: 'dodo',
    gateways: {
      razorpay: { available: true, currency: 'INR', prices: INR },
      dodo: { available: true, currency: 'USD', prices: USD },
      paddle: { available: false, currency: 'USD', prices: null },
    },
    ...over,
  })
  const json = (status: number, b: unknown) =>
    new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
  const calls: { path: string; body: Record<string, unknown> | null; csrf: string | null }[] = []
  let paid = false
  const stub = (prices: object, checkout?: () => Response) => {
    calls.length = 0
    paid = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname
        const headers = (init?.headers ?? {}) as Record<string, string>
        calls.push({
          path,
          body: init?.body ? JSON.parse(String(init.body)) : null,
          csrf: headers['X-CSRF-Token'] ?? null,
        })
        if (path === '/v1/pro/prices') return json(200, prices)
        if (path === '/v1/account')
          return json(200, {
            account: {
              id: 'a',
              email: 'noor@example.com',
              name: 'Noor',
              avatar_url: null,
              created_at: 0,
              providers: ['email'],
            },
            pro: paid
              ? {
                  active: true,
                  source: 'subscription',
                  plan: 'yearly',
                  status: 'active',
                  subscription_id: 'sub_01x',
                  current_end: Date.now() + 1e9,
                  access_until: Date.now() + 1e9,
                  renews: true,
                  cancel_at_period_end: false,
                }
              : null,
            csrf_token: 'csrf9',
          })
        if (path === '/r/v1/pro/checkout' && checkout) return checkout()
        return json(404, { error: { code: 'not_found', message: 'No.', hint: null } })
      }),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
  }
  afterEach(() => {
    vi.unstubAllGlobals()
    delete (window as { __FERROCAST__?: unknown }).__FERROCAST__
  })

  it('shows US$ first for a visitor abroad and posts the Dodo checkout with the session token', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(pricesBody(), () =>
      json(201, {
        gateway: 'dodo',
        checkout_url: 'https://checkout.dodopayments.com/session_1',
        subscription_id: null,
        plan: 'yearly',
        amount: 12_900,
        currency: 'USD',
      }),
    )
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await ready()
    expect(aside().textContent).toContain('US$129')
    expect(aside().textContent).toContain('Billed in US$ through Dodo Payments')
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    const post = calls.find((c) => c.path === '/r/v1/pro/checkout')!
    expect(post.body).toEqual({ plan: 'yearly', gateway: 'dodo' })
    expect(post.csrf).toBe('csrf9')
    expect(open.mock.calls[0]![0]).toBe('https://checkout.dodopayments.com/session_1')
    // Back on the page after paying: the account now has Pro.
    paid = true
    await new Promise((r) => setTimeout(r, 3100))
    await click(button(aside(), 'Check payment status'))
    await waitFor(() => /You have Pro/.test(aside().textContent ?? ''), 'Pro on')
  }, 15_000)

  it('an older relay (no gateways) shows its ₹ prices and sends no gateway', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    stub({ sales_open: true, prices: INR }, () =>
      json(201, {
        checkout_url: 'https://rzp.io/i/x',
        subscription_id: 'sub_x1',
        plan: 'yearly',
        amount: 399_900,
        currency: 'INR',
      }),
    )
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await ready()
    expect(aside().textContent).toContain('₹3,999')
    expect(button(aside(), 'Outside India?')).toBeNull()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(calls.find((c) => c.path === '/r/v1/pro/checkout')!.body).toEqual({ plan: 'yearly' })
  })

  it('refuses a checkout page that is not https and never opens it', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(pricesBody(), () =>
      json(201, {
        checkout_url: 'http://evil.test/pay',
        subscription_id: null,
        plan: 'yearly',
        amount: 1,
        currency: 'USD',
      }),
    )
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => !!aside().querySelector('[role="alert"]'), 'error')
    expect(aside().textContent).toMatch(/Couldn’t open a secure billing page/)
    expect(open).not.toHaveBeenCalled()
  })

  it('refuses an untrusted https checkout host and never opens it', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    stub(pricesBody(), () =>
      json(201, {
        checkout_url: 'https://evil.example/pay',
        subscription_id: null,
        plan: 'yearly',
        amount: 1,
        currency: 'USD',
      }),
    )
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => !!aside().querySelector('[role="alert"]'), 'error')
    expect(aside().textContent).toMatch(/Couldn’t open a secure billing page/)
    expect(open).not.toHaveBeenCalled()
  })

  it('Check payment status on web shows a real error on 503 instead of lying, and focus does not duplicate GET /v1/account', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    let accountFails = false
    calls.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname
        const headers = (init?.headers ?? {}) as Record<string, string>
        calls.push({
          path,
          body: init?.body ? JSON.parse(String(init.body)) : null,
          csrf: headers['X-CSRF-Token'] ?? null,
        })
        if (path === '/v1/pro/prices') return json(200, pricesBody())
        if (path === '/v1/account') {
          if (accountFails)
            return json(503, {
              error: { code: 'billing_unavailable', message: 'Down.', hint: null },
            })
          return json(200, {
            account: {
              id: 'a',
              email: 'noor@example.com',
              name: 'Noor',
              avatar_url: null,
              created_at: 0,
              providers: ['email'],
            },
            pro: null,
            csrf_token: 'csrf9',
          })
        }
        if (path === '/r/v1/pro/checkout')
          return json(201, {
            gateway: 'dodo',
            checkout_url: 'https://checkout.dodopayments.com/session_1',
            subscription_id: null,
            plan: 'yearly',
            amount: 12_900,
            currency: 'USD',
          })
        return json(404, { error: { code: 'not_found', message: 'No.', hint: null } })
      }),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')

    // Focus/visibility return: watchAccount and WaitingForPayment must not duplicate GET /v1/account.
    const beforeFocus = calls.filter((c) => c.path === '/v1/account').length
    const realDateNow = Date.now
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(realDateNow() + 25_000)
    try {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
      await new Promise((r) => setTimeout(r, 30))
      const afterFocus = calls.filter((c) => c.path === '/v1/account').length
      expect(afterFocus - beforeFocus).toBe(1)

      // Make /v1/account fail with 503, advance past MIN_GAP_MS, click Check payment status.
      nowSpy.mockReturnValue(realDateNow() + 30_000)
      accountFails = true
      await click(button(aside(), 'Check payment status'))
      await waitFor(() => !!aside().querySelector('[role="alert"]'), '503 error')
      expect(aside().textContent).not.toContain('Payment hasn’t come through yet')
      expect(aside().textContent).toContain('Billing is offline')
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('before launch it says so and offers no checkout', async () => {
    stub(pricesBody({ sales_open: false }))
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await waitFor(() => /launches after version 1/.test(aside().textContent ?? ''), 'closed')
    expect(document.querySelector('[data-testid="plans-continue"]')).toBeNull()
  })

  it('prices that cannot load say so with Try again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(503, { error: { code: 'billing_unavailable', message: 'Down.', hint: 'Later.' } }),
      ),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    await waitFor(() => !!button(aside(), 'Try again'), 'Try again')
  })

  it('waits for /v1/account before rendering checkout so Continue sends X-CSRF-Token', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    let resolveAccount!: (r: Response) => void
    calls.length = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname
        const headers = (init?.headers ?? {}) as Record<string, string>
        calls.push({
          path,
          body: init?.body ? JSON.parse(String(init.body)) : null,
          csrf: headers['X-CSRF-Token'] ?? null,
        })
        if (path === '/v1/pro/prices') return json(200, pricesBody())
        if (path === '/v1/account')
          return new Promise<Response>((r) => {
            resolveAccount = r
          })
        if (path === '/r/v1/pro/checkout')
          return json(201, {
            gateway: 'dodo',
            checkout_url: 'https://checkout.dodopayments.com/session_1',
            subscription_id: null,
            plan: 'yearly',
            amount: 12_900,
            currency: 'USD',
          })
        return json(404, { error: { code: 'not_found', message: 'No.', hint: null } })
      }),
    )
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
    m = await mountDemo(<Plans />, { account: 'signed_in' })
    // Even after /v1/pro/prices resolves, Continue must not render until /v1/account returns csrf_token.
    await new Promise((r) => setTimeout(r, 30))
    expect(document.querySelector('[data-testid="plans-continue"]')).toBeNull()

    resolveAccount(
      json(200, {
        account: {
          id: 'a',
          email: 'noor@example.com',
          name: 'Noor',
          avatar_url: null,
          created_at: 0,
          providers: ['email'],
        },
        pro: null,
        csrf_token: 'csrf-late',
      }),
    )
    await ready()
    await click(document.querySelector('[data-testid="plans-continue"]'))
    await waitFor(() => /Waiting for payment/.test(aside().textContent ?? ''), 'waiting')
    expect(calls.find((c) => c.path === '/r/v1/pro/checkout')!.csrf).toBe('csrf-late')
  })
})

describe('Plans: same-subscription resolution', () => {
  const past = Date.UTC(2025, 0, 10, 12)
  const future = Date.UTC(2027, 5, 20, 12)
  const basePro = (over: Partial<ProView> = {}): ProView => ({
    active: true,
    pro: true,
    status: 'active',
    plan: 'monthly',
    subscription_id: 'sub_01planssame0001',
    gateway: 'paddle',
    currency: 'USD',
    current_end: future,
    access_until: future,
    cancel_at_period_end: false,
    refunded: false,
    installs: 1,
    sales_open: true,
    prices: { currency: 'INR', monthly: 39_900, yearly: 399_900 },
    recommended_gateway: 'paddle',
    gateways: {
      paddle: {
        available: true,
        currency: 'USD',
        prices: { currency: 'USD', monthly: 1300, yearly: 12900 },
      },
    },
    checked_at: Date.now(),
    stale: false,
    offline_grace_days: 7,
    launch_note: '',
    warning: null,
    features: { ...NO_PRO_FEATURES },
    quotas: {},
    ...over,
  })

  it('uses fresher same-sub accountPro over stale proView (avoiding You have Pro dead-end loop)', async () => {
    // 1) Stale active proView vs fresher cancelled accountPro -> shows checkout instead of HavePro.
    publishPro(basePro())
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01planssame0001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: true,
      },
    })
    await ready()
    expect(aside().textContent).not.toContain('You have Pro')

    // 2) Stale active proView vs fresher paused accountPro -> AppChoose shows Pro is paused.
    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro(basePro())
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'paused',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01planssame0001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => /Pro is paused/i.test(aside().textContent ?? ''), 'paused copy')
    expect(aside().textContent).not.toContain('You have Pro')
    expect(aside().textContent).not.toContain('is active')

    // 3) Stale paused proView vs fresher active accountPro -> shows HavePro.
    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro(
      basePro({
        active: false,
        pro: false,
        status: 'paused',
        current_end: past,
        access_until: past,
      }),
    )
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01planssame0001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => /You have Pro/.test(aside().textContent ?? ''), 'HavePro')
  })

  it('live Check again wins over stale accountPro until account reload lands', async () => {
    const { act } = await import('react')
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
    m = await mountDemo(<Plans />, {
      pro: { salesOpen: true, country: 'US' },
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'paused',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01planssame0001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => /Pro is paused/i.test(aside().textContent ?? ''), 'paused')

    offset += 1000
    await act(async () => {
      publishPro(basePro(), { live: true })
    })
    expect(aside().textContent).toContain('You have Pro')

    offset += 1000
    await act(async () => {
      publishAccount({
        state: 'signed_in',
        plan: 'free',
        pro: {
          active: false,
          source: 'subscription',
          plan: 'monthly',
          status: 'cancelled',
          subscription_id: 'sub_01planssame0001',
          current_end: past,
          access_until: past,
          renews: false,
          cancel_at_period_end: true,
          gateway: 'paddle',
          currency: 'USD',
        },
      })
    })
    await ready()
    expect(aside().textContent).not.toContain('You have Pro')
  })
})
