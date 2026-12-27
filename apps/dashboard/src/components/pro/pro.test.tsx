import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NO_PRO_FEATURES, formatProPrice, type ProView } from '@ferrocast/api'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { ProChip } from './ProChip'
import { PRO_LINE, ProPanelView } from './ProPanel'
import { ProWelcome } from './ProWelcome'
import { href, parseRoute } from '../../lib/router'
import { setInternational } from '../../lib/international'
import {
  accountInitials,
  proLiveAt,
  proPlanLine,
  publishPro,
  resetProStatus,
} from '../../lib/pro-status'
import { accountAt, resetAccount } from '../../lib/account-status'
import {
  button,
  click,
  field,
  mountDemo,
  type,
  waitFor,
  type Mounted,
} from '../../lib/test-harness'
import {
  ProSettings,
  canBuyPro,
  canManagePro,
  emailProblem,
  offer,
  planCopy,
  proSummary,
  renewsOn,
} from '../pro'

const view = (over: Partial<ProView> = {}): ProView => ({
  active: false,
  pro: false,
  status: 'none',
  plan: null,
  subscription_id: null,
  current_end: null,
  access_until: null,
  cancel_at_period_end: false,
  refunded: false,
  installs: 0,
  sales_open: false,
  prices: null,
  checked_at: 0,
  stale: false,
  offline_grace_days: 7,
  launch_note: '',
  warning: null,
  features: { ...NO_PRO_FEATURES },
  quotas: {},
  ...over,
})

const panel = (pro: ProView | null, feature?: 'history') =>
  renderToStaticMarkup(
    <ProPanelView pro={pro} title="Stream history" id="x" {...(feature ? { feature } : {})}>
      <p>the feature</p>
    </ProPanelView>,
  )

describe('ProChip', () => {
  it('says Pro and is named in full for screen readers', () => {
    const html = renderToStaticMarkup(<ProChip />)
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="Part of Ferrocast Pro"')
    expect(html).toContain('>Pro<')
  })
})

describe('ProPanelView', () => {
  it('renders nothing while loading or when Pro is neither active nor on sale', () => {
    expect(panel(null)).toBe('')
    expect(panel(view())).toBe('')
  })

  it('shows one calm line and a link to Settings › Pro when on sale', () => {
    const html = panel(view({ sales_open: true }))
    expect(html).toContain(PRO_LINE)
    expect(html).toContain('href="#/settings/pro"')
    expect(html).toContain('Part of Ferrocast Pro')
    expect(html).not.toContain('the feature')
  })

  it('shows the feature itself for Pro', () => {
    const html = panel(view({ active: true }))
    expect(html).toContain('the feature')
    expect(html).not.toContain(PRO_LINE)
  })

  it('stays hidden for a feature the relay does not have yet', () => {
    expect(panel(view({ active: true }), 'history')).toBe('')
    expect(
      panel(view({ active: true, features: { ...NO_PRO_FEATURES, history: true } }), 'history'),
    ).toContain('the feature')
  })
})

describe('the history route', () => {
  it('round-trips, and the old demo preview is gone (Home)', () => {
    expect(parseRoute('#/history')).toEqual({ name: 'history' })
    expect(href({ name: 'history' })).toBe('#/history')
    expect(parseRoute('#/preview/pro')).toEqual({ name: 'home' })
  })
})

describe('Settings › Pro card', () => {
  const prices = { currency: 'INR' as const, monthly: 19_900, yearly: 199_900 }

  it('words both plans the way the cards show them', () => {
    expect(planCopy(prices, 'monthly')).toMatchObject({
      price: '₹199',
      per: 'a month',
      sub: 'Cancel any time',
      save: null,
    })
    expect(planCopy(prices, 'yearly')).toMatchObject({
      price: '₹1,999',
      per: 'a year',
      sub: 'About ₹167 a month',
      save: 'Save ₹389',
    })
    // A yearly price that saves nothing says nothing about saving.
    expect(planCopy({ ...prices, yearly: 12 * 19_900 }, 'yearly').save).toBeNull()
  })

  it('checks the email before anything is sent', () => {
    expect(emailProblem('')).toMatch(/Add an email/)
    expect(emailProblem('   ')).toMatch(/Add an email/)
    expect(emailProblem('noor@plays')).toMatch(/incomplete/)
    expect(emailProblem('no spaces@x.com')).toMatch(/incomplete/)
    expect(emailProblem(' noor.plays@example.com ')).toBeNull()
  })

  it('renews a month or a year from today', () => {
    const from = new Date(2026, 9, 20)
    expect(renewsOn('yearly', from)).toContain('2027')
    expect(renewsOn('monthly', from)).toMatch(/Nov/)
    // 31 Jan renews on the last day of February, never in March.
    expect(renewsOn('monthly', new Date(2027, 0, 31))).toBe(
      new Date(2027, 1, 28).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    )
    expect(renewsOn('yearly', new Date(2028, 1, 29))).toMatch(/28/)
  })

  it('sells only when on sale and nothing is running', () => {
    const p = view({ sales_open: true, prices })
    expect(canBuyPro(p)).toBe(true)
    expect(canBuyPro({ ...p, sales_open: false })).toBe(false)
    expect(canBuyPro({ ...p, prices: null })).toBe(false)
    expect(canBuyPro({ ...p, active: true })).toBe(false)
    expect(canBuyPro({ ...p, status: 'authenticated' })).toBe(false)
    expect(canBuyPro({ ...p, status: 'cancelled' })).toBe(true)
  })

  it('never offers Manage for a test grant, running or ended', () => {
    const real = view({ active: true, status: 'active', subscription_id: 'sub_1' })
    expect(canManagePro(real)).toBe(true)
    expect(canManagePro(view())).toBe(false)
    const future = Date.now() + 30 * 86_400_000
    const futureYear = String(new Date(future).getUTCFullYear())
    const grant = view({
      active: true,
      status: 'active',
      subscription_id: 'comp_x1',
      access_until: future,
    })
    expect(canManagePro(grant)).toBe(false)
    expect(canManagePro({ ...grant, active: false, status: 'cancelled' })).toBe(false)
    expect(proSummary(grant).text).toMatch(new RegExp(`^Test Pro is on until .*${futureYear}\\.`))
    expect(proSummary({ ...grant, active: false, status: 'cancelled' }).text).toBe(
      'Your test Pro has ended.',
    )
    expect(proSummary({ ...grant, access_until: null }).text).not.toContain('until .')
    expect(proSummary({ ...grant, access_until: Date.UTC(2025, 0, 10) }).text).not.toContain('2025')
  })
})

describe('Pro offers (sales and discount codes)', () => {
  const prices = { currency: 'INR' as const, monthly: 19900, yearly: 199900 }

  it('shows list prices with nothing struck through when there is no sale', () => {
    const o = offer(view({ prices }), null)
    // An older relay (no gateways): ₹, nothing to switch, and no `gateway` to send.
    expect(o).toEqual({
      prices,
      was: {},
      note: null,
      code: null,
      currency: 'INR',
      gateway: null,
      alternate: null,
    })
  })

  it('strikes through the old price during a sale and names it', () => {
    const sale = {
      name: 'Diwali',
      headline: '30% off Pro',
      message: null,
      ends_at: null,
      percent_off: 30,
      was: { monthly: 19900 },
    }
    const o = offer(view({ prices: { ...prices, monthly: 13900 }, sale }), null)
    expect(o.was).toEqual({ monthly: 19900 })
    expect(o.note).toBe('30% off Pro.')
    expect(o.prices.monthly).toBe(13900)
  })

  it('uses a discount code only where it is cheaper, and keeps the code for checkout', () => {
    const o = offer(view({ prices }), {
      kind: 'discount',
      code: 'SAVE20',
      percent_off: 20,
      applies_period: 'monthly',
      prices: {
        monthly: { list: 19900, amount: 15900, code_applies: true },
        yearly: { list: 199900, amount: 199900, code_applies: false },
      },
    })
    expect(o.prices).toEqual({ ...prices, monthly: 15900 })
    expect(o.was).toEqual({ monthly: 19900 })
    expect(o.code).toBe('SAVE20')
    expect(o.note).toBe('Code SAVE20: 20% off.')
  })
})

const INR = { currency: 'INR' as const, monthly: 39_900, yearly: 399_900 }
const USD = { currency: 'USD' as const, monthly: 1_300, yearly: 12_900 }
const bothWays = {
  razorpay: { available: true, currency: 'INR' as const, prices: INR },
  paddle: { available: true, currency: 'USD' as const, prices: USD },
}
const withDodo = {
  razorpay: { available: true, currency: 'INR' as const, prices: INR },
  dodo: { available: true, currency: 'USD' as const, prices: USD },
  paddle: { available: false, currency: 'USD' as const, prices: null },
}

describe('two ways to pay: prices and copy', () => {
  // US$ selling ships switched off; these are about it switched on.
  beforeEach(() => setInternational(true))
  afterEach(() => setInternational(false))

  it('words US$ and ₹ plans with the saving in the same currency', () => {
    expect(planCopy(USD, 'monthly')).toMatchObject({ price: 'US$13', per: 'a month' })
    expect(planCopy(USD, 'yearly')).toMatchObject({
      price: 'US$129',
      sub: 'About US$10.75 a month',
      save: 'Save US$27',
    })
    expect(planCopy(INR, 'yearly')).toMatchObject({
      price: '₹3,999',
      sub: 'About ₹333 a month',
      save: 'Save ₹789',
    })
    // Never a rupee sign on dollars.
    expect(JSON.stringify(planCopy(USD, 'yearly'))).not.toContain('₹')
  })

  it('follows the relay’s advice, and the switch changes currency (Dodo default abroad)', () => {
    const dodoView = view({ prices: INR, gateways: withDodo, recommended_gateway: 'dodo' })
    const dodoAbroad = offer(dodoView, null)
    expect(dodoAbroad).toMatchObject({ currency: 'USD', gateway: 'dodo', alternate: 'razorpay' })
    expect(dodoAbroad.prices).toEqual(USD)
    const dodoFlipped = offer(dodoView, null, 'razorpay')
    expect(dodoFlipped).toMatchObject({ currency: 'INR', gateway: 'razorpay', alternate: 'dodo' })
    expect(dodoFlipped.prices).toEqual(INR)

    const p = view({ prices: INR, gateways: bothWays, recommended_gateway: 'paddle' })
    const abroad = offer(p, null)
    expect(abroad).toMatchObject({ currency: 'USD', gateway: 'paddle', alternate: 'razorpay' })
    expect(abroad.prices).toEqual(USD)
    const flipped = offer(p, null, 'razorpay')
    expect(flipped).toMatchObject({ currency: 'INR', gateway: 'razorpay', alternate: 'paddle' })
    expect(flipped.prices).toEqual(INR)
  })

  it('has no switch when only one way is set up', () => {
    const p = view({
      prices: INR,
      recommended_gateway: 'paddle',
      gateways: { razorpay: bothWays.razorpay, paddle: { ...bothWays.paddle, available: false } },
    })
    expect(offer(p, null, 'paddle')).toMatchObject({ gateway: 'razorpay', alternate: null })
  })

  const discount = {
    kind: 'discount' as const,
    code: 'SAVE20',
    percent_off: 20,
    applies_period: 'monthly' as const,
    prices: {
      monthly: { list: 39_900, amount: 31_900, code_applies: true },
      yearly: { list: 399_900, amount: 399_900, code_applies: false },
    },
    by_currency: {
      INR: {
        currency: 'INR' as const,
        prices: {
          monthly: { list: 39_900, amount: 31_900, code_applies: true },
          yearly: { list: 399_900, amount: 399_900, code_applies: false },
        },
      },
      USD: {
        currency: 'USD' as const,
        prices: {
          monthly: { list: 1_300, amount: 1_040, code_applies: true },
          yearly: { list: 12_900, amount: 12_900, code_applies: false },
        },
      },
    },
  }

  it('keeps a discount code across the switch, in the new currency', () => {
    const p = view({ prices: INR, gateways: bothWays, recommended_gateway: 'razorpay' })
    const inr = offer(p, discount)
    expect(inr.prices.monthly).toBe(31_900)
    expect(inr.code).toBe('SAVE20')
    const usd = offer(p, discount, 'paddle')
    expect(usd.prices).toEqual({ ...USD, monthly: 1_040 })
    expect(usd.was).toEqual({ monthly: 1_300 })
    expect(usd.code).toBe('SAVE20')
    expect(formatProPrice(usd.prices.monthly, usd.currency)).toBe('US$10.40')
  })

  it('ignores discount codes when the chosen gateway is dodo, with no extra note', () => {
    const p = view({ prices: INR, gateways: withDodo, recommended_gateway: 'dodo' })
    const o = offer(p, discount)
    expect(o.gateway).toBe('dodo')
    expect(o.prices).toEqual(USD)
    expect(o.was).toEqual({})
    expect(o.code).toBeNull()
    expect(o.note).toBeNull()
  })

  it('never shows ₹ discount prices as dollars when the relay has no US$ prices for the code', () => {
    const p = view({ prices: INR, gateways: bothWays, recommended_gateway: 'paddle' })
    const { by_currency: _drop, ...inrOnly } = discount
    const o = offer(p, inrOnly)
    expect(o.prices).toEqual(USD)
    expect(o.code, 'not sent for a price it does not change').toBeNull()
    expect(o.note).toMatch(/doesn’t work for US\$ prices/)
  })

  it('sells with US$ prices alone, and not when neither way is on', () => {
    const only = view({
      sales_open: true,
      prices: null,
      gateways: { paddle: bothWays.paddle },
      recommended_gateway: 'paddle',
    })
    expect(canBuyPro(only)).toBe(true)
    expect(canBuyPro({ ...only, gateways: { razorpay: null, paddle: null } })).toBe(false)
    expect(canBuyPro({ ...only, status: 'past_due' })).toBe(false)
    expect(canBuyPro({ ...only, status: 'paused' })).toBe(false)
  })
})

describe('selling in US$ is off unless it is switched on', () => {
  const p = () => view({ prices: INR, gateways: bothWays, recommended_gateway: 'paddle' })

  it('shows only ₹, no switch, and sends no gateway, whatever the relay and the streamer prefer', () => {
    setInternational(false)
    expect(offer(p(), null)).toMatchObject({
      currency: 'INR',
      gateway: null,
      alternate: null,
    })
    expect(offer(p(), null, 'paddle').prices).toEqual(INR)
    expect(canBuyPro({ ...p(), sales_open: true })).toBe(true)
  })

  it('does not sell at all when only US$ is set up and it is off', () => {
    setInternational(false)
    const only = view({
      sales_open: true,
      prices: null,
      gateways: { paddle: bothWays.paddle },
      recommended_gateway: 'paddle',
    })
    expect(canBuyPro(only)).toBe(false)
    setInternational(true)
    expect(canBuyPro(only)).toBe(true)
    setInternational(false)
  })
})

describe('Pro status words', () => {
  const future = Date.now() + 30 * 86_400_000
  const active = view({
    active: true,
    pro: true,
    status: 'active',
    plan: 'monthly',
    subscription_id: 'sub_01abc',
    current_end: future,
    access_until: future + 3 * 86_400_000,
  })

  it('past due says what happened, until when Pro works, and what to do', () => {
    const s = proSummary({ ...active, status: 'past_due' })
    expect(s.tone).toBe('warn')
    expect(s.text).toMatch(/renewal payment didn’t go through/)
    expect(s.text).toMatch(/Pro keeps working until/)
    expect(s.text).toMatch(/Update your payment method/)
  })

  it('names no gateway for a retry or for an active plan', () => {
    for (const p of [
      proSummary({ ...active, status: 'pending' }),
      proSummary(active),
      proSummary({ ...active, gateway: 'dodo' }),
      proSummary({ ...active, gateway: 'paddle' }),
      proSummary({ ...active, status: 'paused', active: false }),
    ])
      expect(p.text).not.toMatch(/Razorpay|Paddle|Dodo/)
  })

  it('a complimentary grant has nothing to manage, by gateway or by id', () => {
    const comp = { ...active, subscription_id: 'sub_x', gateway: 'comp' as const }
    expect(canManagePro(comp)).toBe(false)
    expect(proSummary(comp).text).toMatch(/Test Pro/)
  })

  it('a subscription from an older engine (no gateway) can still be managed', () => {
    expect(canManagePro(active)).toBe(true)
  })

  it('paused says what is off and how to turn it back on', () => {
    const s = proSummary({ ...active, status: 'paused', active: false })
    expect(s.text).toMatch(/features are off/)
    expect(s.text).toMatch(/resume/)
  })

  it('never prints a past date or "until ." for non-active or undated subs', () => {
    const past = Date.UTC(2025, 0, 10, 12)
    for (const p of [
      { ...active, active: false, pro: false, status: 'past_due' as const, access_until: past },
      { ...active, active: false, pro: false, status: 'past_due' as const, access_until: null },
      { ...active, status: 'past_due' as const, access_until: null },
      { ...active, status: 'past_due' as const, access_until: past },
      { ...active, cancel_at_period_end: true, access_until: null },
      { ...active, cancel_at_period_end: true, access_until: past },
      { ...active, status: 'pending' as const, access_until: null },
      { ...active, status: 'pending' as const, access_until: past },
      { ...active, current_end: null, access_until: null },
      { ...active, current_end: past, access_until: past },
    ]) {
      const text = proSummary(p).text
      expect(text).not.toContain('until .')
      expect(text).not.toContain('on .')
      expect(text).not.toContain('2025')
    }
    const expiredGrace = proSummary({
      ...active,
      active: false,
      pro: false,
      status: 'past_due',
      access_until: past,
    })
    expect(expiredGrace.text).toMatch(/grace period has ended/i)
    expect(expiredGrace.text).not.toMatch(/Pro keeps working until/)
  })
})

describe('the Pro account chip', () => {
  it('says the plan', () => {
    expect(proPlanLine(view({ active: true, plan: 'yearly' }))).toBe('Pro, yearly')
    expect(proPlanLine(view({ active: true, plan: 'monthly' }))).toBe('Pro, monthly')
    expect(proPlanLine(view({ active: true, subscription_id: 'comp_1' }))).toBe('Pro, test grant')
  })

  it('makes initials from any channel name', () => {
    expect(accountInitials('NovaPlays')).toBe('NP')
    expect(accountInitials('noor_plays')).toBe('NP')
    expect(accountInitials('Meera')).toBe('M')
    expect(accountInitials('ålborg gamer')).toBe('ÅG')
    expect(accountInitials('___')).toBe('FC')
    expect(accountInitials('')).toBe('FC')
  })
})

describe('ProSettings interactions', () => {
  let m: Mounted | null = null
  afterEach(async () => {
    vi.restoreAllMocks()
    await m?.unmount()
    m = null
    for (const t of currentToasts()) dismissToast(t.id)
    resetAccount()
    resetProStatus()
    setInternational(false)
  })

  it('Restore uses describeProError so Razorpay hints never leak', async () => {
    m = await mountDemo(
      <>
        <ProSettings />
        <Toaster />
      </>,
      { pro: { salesOpen: true } },
      (_c, e) => {
        e.addFault({
          path: '/api/v1/pro/restore',
          method: 'POST',
          status: 404,
          code: 'not_found',
          message: 'We couldn’t find Ferrocast Pro with that subscription id and email.',
          hint: 'Check the id (sub_…) in Razorpay’s email, and use the email you gave at checkout.',
        })
      },
    )
    await waitFor(() => !!button(m!.host, 'Already have Pro?'), 'restore toggle')
    await click(button(m.host, 'Already have Pro?'))
    await type(field(m.host, 'Subscription id'), 'sub_Wrong0001')
    await type(field(m.host, 'Email you used at checkout'), 'noor@example.com')
    await click(button(m.host, 'Move Pro here'))
    await waitFor(
      () => /Check the sub_ id in your receipt/.test(document.body.textContent ?? ''),
      'gateway-neutral restore hint',
    )
    expect(document.body.textContent).not.toMatch(/Razorpay/)
  })

  it('StatusCard Manage and Check again use describeProError', async () => {
    m = await mountDemo(
      <>
        <ProSettings />
        <Toaster />
      </>,
      { pro: { active: true, gateway: 'dodo' } },
      (_c, e) => {
        e.addFault({
          path: '/api/v1/pro/manage',
          method: 'POST',
          status: 502,
          code: 'dodo_unavailable',
          message: 'Down.',
        })
        e.addFault({
          path: '/api/v1/pro/refresh',
          method: 'POST',
          status: 503,
          code: 'billing_unavailable',
          message: 'Down.',
        })
      },
    )
    await waitFor(() => !!button(m!.host, 'Manage'), 'Manage button')
    await click(button(m.host, 'Manage'))
    await waitFor(
      () => /Paying in US\$ isn’t reachable right now\./.test(document.body.textContent ?? ''),
      'manage pro error',
    )
    await click(button(m.host, 'Check again'))
    await waitFor(
      () => /Billing is offline for now\./.test(document.body.textContent ?? ''),
      'refresh pro error',
    )
  })

  it('CodeField hides when paying with Dodo, and restores when switched to Razorpay', async () => {
    setInternational(true)
    m = await mountDemo(
      <>
        <ProSettings />
        <Toaster />
      </>,
      { pro: { salesOpen: true, country: 'US' } },
    )
    await waitFor(() => !!button(m!.host, 'Continue'), 'Continue')
    expect(button(m.host, 'Have a code?')).toBeNull()
    await click(m.host.querySelector('[data-testid="gateway-switch"]'))
    await waitFor(() => !!button(m!.host, 'Have a code?'), 'code toggle in India')
    await click(button(m.host, 'Have a code?'))
    await type(field(m.host, 'Code'), 'DEMO-SAVE20')
    await click(button(m.host, 'Apply code'))
    await waitFor(() => /₹319/.test(m!.host.textContent ?? ''), 'INR discount')
    await click(m.host.querySelector('[data-testid="gateway-switch"]'))
    await waitFor(() => /US\$13/.test(m!.host.textContent ?? ''), 'back to Dodo')
    expect(button(m.host, 'Have a code?')).toBeNull()
    const panelText = m.host.querySelector('section[aria-labelledby="pro-get"]')?.textContent ?? ''
    expect(panelText).toContain('US$129')
    expect(panelText).not.toContain('US$10.40')
    expect(panelText).not.toContain('DEMO-SAVE20')
    await click(m.host.querySelector('[data-testid="gateway-switch"]'))
    await waitFor(() => /₹319/.test(m!.host.textContent ?? ''), 'discount preserved on Razorpay')
    expect(button(m.host, 'Have a code?')).not.toBeNull()
  })

  it('CodeField rejects a US$-only discount during an INR sale when US$ selling is off, and accepts it when on (Paddle)', async () => {
    setInternational(false)
    m = await mountDemo(
      <>
        <ProSettings />
        <Toaster />
      </>,
      { pro: { salesOpen: true, sale: true } },
    )
    await waitFor(() => !!button(m!.host, 'Have a code?'), 'code toggle')
    await click(button(m.host, 'Have a code?'))
    await type(field(m.host, 'Code'), 'DEMO-SAVE20')
    await click(button(m.host, 'Apply code'))
    await waitFor(
      () => /Today’s price is already lower/.test(m!.host.textContent ?? ''),
      'rejected INR-only',
    )
    expect(document.body.textContent).not.toContain('Code DEMO-SAVE20 applied')

    await m.unmount()
    resetAccount()
    resetProStatus()
    setInternational(true)
    m = await mountDemo(
      <>
        <ProSettings />
        <Toaster />
      </>,
      { pro: { salesOpen: true, sale: true, country: 'US', dodo: false, paddle: true } },
    )
    await waitFor(() => !!button(m!.host, 'Have a code?'), 'code toggle 2')
    await click(button(m.host, 'Have a code?'))
    await type(field(m.host, 'Code'), 'DEMO-SAVE20')
    await click(button(m.host, 'Apply code'))
    await waitFor(() => /US\$10\.40/.test(m!.host.textContent ?? ''), 'applied USD')
  })

  it('Checkout.pay ignores a double-click while a checkout call is in flight', async () => {
    setInternational(true)
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true, country: 'US' },
      latencyMs: 60,
    })
    const req = vi.spyOn(m.client, 'request')
    await waitFor(() => !!button(m!.host, 'Continue'), 'Continue')
    await click(button(m.host, 'Continue'))
    await type(field(m.host, 'Email'), 'noor@example.com')
    await click(button(m.host, 'Review'))
    await waitFor(() => !!button(m!.host, /^Pay /), 'Pay button')
    const payBtn = button(m.host, /^Pay /)!
    await act(async () => {
      payBtn.click()
      payBtn.click()
    })
    await waitFor(() => /Waiting for payment/.test(m!.host.textContent ?? ''), 'waiting')
    const checkouts = req.mock.calls.filter((c) => String(c[1]).endsWith('/pro/checkout'))
    expect(checkouts).toHaveLength(1)
  })

  it('uses fresher same-sub accountPro over cached GET /api/v1/pro without marking proLiveAt', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)

    // 1) Stale active GET /api/v1/pro vs fresher cancelled accountPro shows Ended + checkout form.
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true, active: true, gateway: 'paddle' },
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01demopaddle00000001',
        current_end: past,
        access_until: past,
        cancel_at_period_end: true,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="pro-summary"]'), 'pro summary')
    expect(proLiveAt()).toBe(0)
    expect(accountAt()).toBeGreaterThan(0)
    expect(m.host.querySelector('[data-testid="pro-summary"]')!.textContent).toMatch(
      /subscription has ended/,
    )
    expect(button(m.host, 'Continue')).not.toBeNull()

    // 2) Stale active GET /api/v1/pro vs fresher past_due accountPro shows Payment due + Update payment method.
    await m.unmount()
    resetAccount()
    resetProStatus()
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true, active: true, gateway: 'paddle' },
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'past_due',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01demopaddle00000001',
        current_end: past,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!button(m!.host, 'Update payment method'), 'update payment method')
    expect(m.host.querySelector('[data-testid="pro-summary"]')!.textContent).toMatch(
      /renewal payment didn’t go through/,
    )

    // 3) Stale paused GET /api/v1/pro vs fresher active accountPro shows Pro is on / Renews.
    await m.unmount()
    resetAccount()
    resetProStatus()
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true, active: true, gateway: 'paddle', paused: true },
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: 'sub_01demopaddle00000001',
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => /Pro is on/.test(m!.host.textContent ?? ''), 'Pro is on')
    expect(m.host.querySelector('[data-testid="pro-summary"]')!.textContent).toContain('Renews on')
    expect(m.host.querySelector('[data-testid="pro-summary"]')!.textContent).toContain('2027')
  })

  it('Check again (live) wins over stale accountPro until reloadAccount(true, true) lands', async () => {
    const realNow = Date.now.bind(Date)
    let offset = 0
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset)
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    let resolveAccountReload!: (v: unknown) => void
    let reloadCalls = 0

    m = await mountDemo(
      <ProSettings />,
      {
        pro: { salesOpen: true, active: true, gateway: 'paddle', paused: true },
        account: 'signed_in',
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
          if (method === 'POST' && path === '/api/v1/pro/refresh') {
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return {
              ...base,
              active: true,
              pro: true,
              status: 'active',
              current_end: future,
              access_until: future,
              cancel_at_period_end: false,
            }
          }
          if (method === 'GET' && path === '/api/v1/pro/account?refresh=1') {
            reloadCalls++
            const base = (await orig(method, path, body)) as Record<string, unknown>
            return new Promise((r) => {
              resolveAccountReload = (proPatch: unknown) =>
                r({ ...base, plan: 'pro', pro: proPatch })
            })
          }
          return orig(method, path, body)
        })
      },
    )
    await waitFor(
      () =>
        /Pro is paused/.test(
          m!.host.querySelector('[data-testid="pro-summary"]')?.textContent ?? '',
        ),
      'initial paused',
    )

    offset += 1000
    await click(button(m.host, 'Check again'))
    await waitFor(() => /Pro is on/.test(m!.host.textContent ?? ''), 'live Pro is on')
    expect(reloadCalls).toBe(1)
    expect(proLiveAt()).toBeGreaterThan(accountAt())
    expect(m.host.querySelector('[data-testid="pro-summary"]')!.textContent).toContain('Renews on')

    offset += 1000
    resolveAccountReload({
      active: true,
      source: 'subscription',
      plan: 'monthly',
      status: 'active',
      subscription_id: 'sub_01demopaddle00000001',
      current_end: future,
      access_until: future,
      renews: false,
      cancel_at_period_end: true,
      gateway: 'paddle',
      currency: 'USD',
    })
    await waitFor(
      () =>
        /won’t renew/.test(m!.host.querySelector('[data-testid="pro-summary"]')?.textContent ?? ''),
      'account reload landed',
    )
    expect(accountAt()).toBeGreaterThanOrEqual(proLiveAt())
  })

  it('Restore and CodeField grant mark proLiveAt and trigger reloadAccount(true, true)', async () => {
    const { DEMO_GRANT_CODE, DEMO_PADDLE_SUBSCRIPTION } = await import('@ferrocast/api/demo')
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true },
      account: 'signed_in',
    })
    const req = vi.spyOn(m.client, 'request')
    await waitFor(() => !!button(m!.host, 'Already have Pro?'), 'restore toggle')
    await click(button(m.host, 'Already have Pro?'))
    await type(field(m.host, 'Subscription id'), DEMO_PADDLE_SUBSCRIPTION)
    await type(field(m.host, 'Email you used at checkout'), 'noor@example.com')
    await click(button(m.host, 'Move Pro here'))
    await waitFor(() => /Pro is on/.test(m!.host.textContent ?? ''), 'restored')
    expect(proLiveAt()).toBeGreaterThan(0)
    expect(req.mock.calls.some((c) => c[1] === '/api/v1/pro/account?refresh=1')).toBe(true)

    await m.unmount()
    resetAccount()
    resetProStatus()
    m = await mountDemo(<ProSettings />, {
      pro: { salesOpen: true },
      account: 'signed_in',
    })
    const req2 = vi.spyOn(m.client, 'request')
    await waitFor(() => !!button(m!.host, 'Have a code?'), 'code toggle')
    await click(button(m.host, 'Have a code?'))
    await type(field(m.host, 'Code'), DEMO_GRANT_CODE)
    await click(button(m.host, 'Apply code'))
    await waitFor(() => /Test Pro is on/.test(m!.host.textContent ?? ''), 'grant applied')
    expect(proLiveAt()).toBeGreaterThan(0)
    expect(req2.mock.calls.some((c) => c[1] === '/api/v1/pro/account?refresh=1')).toBe(true)
  })

  it('ProWelcome uses effectivePro instead of raw useProStatus', async () => {
    const past = Date.UTC(2025, 0, 10, 12)
    const future = Date.UTC(2027, 5, 20, 12)
    const subId = 'sub_01demopaddle00000001'
    const fullFeatures = { ...NO_PRO_FEATURES, cloud_bot: true, discord: true, backups: true }

    // 1) Stale active proView + fresher cancelled accountPro -> ProWelcome stays hidden.
    publishPro({
      ...view({
        active: true,
        pro: true,
        status: 'active',
        plan: 'monthly',
        subscription_id: subId,
        gateway: 'paddle',
        current_end: future,
        access_until: future,
        features: fullFeatures,
      }),
    })
    m = await mountDemo(<ProWelcome />, {
      pro: { salesOpen: true, active: true, gateway: 'paddle', features: true },
      account: 'signed_in',
      accountPro: {
        active: false,
        status: 'cancelled',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: subId,
        current_end: past,
        access_until: past,
        cancel_at_period_end: true,
      },
    })
    await waitFor(() => accountAt() > 0, 'account loaded')
    expect(m.host.querySelector('[data-testid="pro-welcome"]')).toBeNull()

    // 2) Stale paused proView + fresher active accountPro -> ProWelcome shows.
    await m.unmount()
    resetAccount()
    resetProStatus()
    publishPro({
      ...view({
        active: false,
        pro: false,
        status: 'paused',
        plan: 'monthly',
        subscription_id: subId,
        gateway: 'paddle',
        current_end: past,
        access_until: past,
        features: fullFeatures,
      }),
    })
    m = await mountDemo(<ProWelcome />, {
      pro: { salesOpen: true, active: true, gateway: 'paddle', paused: true, features: true },
      account: 'signed_in',
      accountPro: {
        active: true,
        status: 'active',
        plan: 'monthly',
        gateway: 'paddle',
        currency: 'USD',
        subscription_id: subId,
        current_end: future,
        access_until: future,
        cancel_at_period_end: false,
      },
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="pro-welcome"]'), 'welcome shown')
    const card = m!.host.querySelector('[data-testid="pro-welcome"]')!
    expect(card.className).toContain('bg-surface-1')
    expect(card.querySelector('button[aria-label="Hide this"]')?.className).toContain('size-11')
    const links = [...card.querySelectorAll('ul a')]
    expect(links).toHaveLength(3)
    for (const link of links) {
      expect(link.className).toContain('w-full')
      expect(link.className).toContain('min-h-[44px]')
    }
  })
})
