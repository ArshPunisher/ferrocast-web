import { describe, expect, it } from 'vitest'
import { ApiError, errorFromResponse, hasServerHint, STATUS_COPY } from '../src/errors'
import {
  describeProError,
  formatProPrice,
  isSubscriptionId,
  resolveGatewayOffer,
  sanitizeBillingUrl,
  type GatewayOffer,
  type ProGateways,
} from '../src/pro'

const inr: GatewayOffer = {
  available: true,
  currency: 'INR',
  prices: { currency: 'INR', monthly: 39900, yearly: 399900 },
}
const usd: GatewayOffer = {
  available: true,
  currency: 'USD',
  prices: { currency: 'USD', monthly: 1300, yearly: 12900 },
}
const both: ProGateways = {
  razorpay: inr,
  dodo: usd,
  paddle: { ...usd, available: false, prices: null },
}
const bothPaddle: ProGateways = { razorpay: inr, paddle: usd }

describe('formatProPrice', () => {
  it('writes dollars as US$ and rupees as ₹', () => {
    expect(formatProPrice(1300, 'USD')).toBe('US$13')
    expect(formatProPrice(12900, 'USD')).toBe('US$129')
    expect(formatProPrice(1040, 'USD')).toBe('US$10.40')
    expect(formatProPrice(39900, 'INR')).toBe('₹399')
    expect(formatProPrice(399900)).toBe('₹3,999')
  })
})

describe('resolveGatewayOffer', () => {
  it('uses the INR top level when there is no gateways block (older relay)', () => {
    const r = resolveGatewayOffer({ prices: { currency: 'INR', monthly: 39900, yearly: 399900 } })
    expect(r.legacy).toBe(true)
    expect(r.gateway).toBeNull()
    expect(r.currency).toBe('INR')
    expect(r.prices?.monthly).toBe(39900)
    expect(r.canSwitch).toBe(false)
  })

  it('follows the recommended gateway (dodo abroad)', () => {
    const r = resolveGatewayOffer({ gateways: both, recommended_gateway: 'razorpay' })
    expect(r.gateway).toBe('razorpay')
    expect(r.currency).toBe('INR')
    expect(r.canSwitch).toBe(true)
    expect(r.alternate).toBe('dodo')
  })

  it('lets the streamer switch to the other one (dodo or paddle)', () => {
    const r = resolveGatewayOffer({ gateways: both, recommended_gateway: 'razorpay' }, 'dodo')
    expect(r.gateway).toBe('dodo')
    expect(r.currency).toBe('USD')
    expect(r.prices?.yearly).toBe(12900)
    expect(r.alternate).toBe('razorpay')

    const rp = resolveGatewayOffer(
      { gateways: bothPaddle, recommended_gateway: 'razorpay' },
      'paddle',
    )
    expect(rp.gateway).toBe('paddle')
    expect(rp.currency).toBe('USD')
    expect(rp.alternate).toBe('razorpay')
  })

  it('falls back to paddle when dodo is unavailable, and offers no switch when neither US$ gateway is set up', () => {
    const fallback = resolveGatewayOffer({
      gateways: { razorpay: inr, dodo: { ...usd, available: false }, paddle: usd },
      recommended_gateway: 'dodo',
    })
    expect(fallback.gateway).toBe('paddle')
    expect(fallback.currency).toBe('USD')
    expect(fallback.canSwitch).toBe(true)
    expect(fallback.alternate).toBe('razorpay')

    const r = resolveGatewayOffer(
      {
        gateways: {
          razorpay: inr,
          dodo: { ...usd, available: false },
          paddle: { ...usd, available: false },
        },
        recommended_gateway: 'dodo',
      },
      'dodo',
    )
    expect(r.gateway).toBe('razorpay')
    expect(r.canSwitch).toBe(false)
    expect(r.alternate).toBeNull()
  })

  it('returns nothing to buy when none is available', () => {
    const r = resolveGatewayOffer({ gateways: { razorpay: null, dodo: null, paddle: null } })
    expect(r.gateway).toBeNull()
    expect(r.prices).toBeNull()
    expect(r.legacy).toBe(false)
  })

  it('defaults to dodo, then paddle, then razorpay when nothing is recommended', () => {
    expect(resolveGatewayOffer({ gateways: both }).gateway).toBe('dodo')
    expect(
      resolveGatewayOffer({ gateways: { razorpay: inr, dodo: usd, paddle: usd } }).gateway,
    ).toBe('dodo')
    expect(resolveGatewayOffer({ gateways: bothPaddle }).gateway).toBe('paddle')
    expect(resolveGatewayOffer({ gateways: { razorpay: inr } }).gateway).toBe('razorpay')
  })

  it('switches between razorpay and whichever US$ gateway is ready (dodo first)', () => {
    const r = resolveGatewayOffer({
      gateways: { razorpay: inr, dodo: usd, paddle: usd },
      recommended_gateway: 'razorpay',
    })
    expect(r.canSwitch).toBe(true)
    expect(r.alternate).toBe('dodo')

    const noRzp = resolveGatewayOffer({
      gateways: { razorpay: null, dodo: usd, paddle: usd },
      recommended_gateway: 'dodo',
    })
    expect(noRzp.canSwitch).toBe(false)
    expect(noRzp.alternate).toBeNull()
  })
})

describe('sanitizeBillingUrl', () => {
  const relay = 'https://relay.example.com'
  it('keeps allowlisted https addresses and the relay base origin', () => {
    for (const ok of [
      'https://checkout.dodopayments.com/session/123',
      'https://test.checkout.dodopayments.com/x?a=1',
      'https://customer.dodopayments.com/portal/1',
      'https://pay.paddle.com/x?a=1',
      'https://customer-portal.paddle.com/cpl_1/overview',
      'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_1',
      'https://ferrocast-relay.clearcraftlabs.com/pro/manage/abc',
      'https://api.clearcraftlabs.com/pro/manage/abc',
      'https://rzp.io/i/abc',
      'https://checkout.razorpay.com/v1/abc',
    ])
      expect(sanitizeBillingUrl(ok)).toBe(ok)
    expect(sanitizeBillingUrl('https://relay.example.com/checkout', relay)).toBe(
      'https://relay.example.com/checkout',
    )
  })
  it('makes a relay path whole', () => {
    expect(sanitizeBillingUrl('/pro/manage/abc', relay)).toBe(
      'https://relay.example.com/pro/manage/abc',
    )
  })
  it('refuses untrusted https hosts and everything else', () => {
    for (const bad of [
      'https://evil.example/pay',
      'https://evil.example.com/x',
      'https://notpaddle.com/x',
      'https://paddle.com.evil.com/x',
      'https://notdodopayments.com/x',
      'https://dodopayments.com.evil.com/x',
      'https://checkout.dodopayments.com:8443/x',
      'https://user:pw@checkout.dodopayments.com/x',
      'http://checkout.dodopayments.com/x',
      'https://evilrazorpay.com/x',
      'https://rzp.io.evil.com/x',
      'https://ferrocast.clearcraftlabs.com:8443/x',
      'https://evil.example\\@ferrocast.clearcraftlabs.com/x',
      'http://pay.example.com/x',
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://user:pw@pay.paddle.com/x',
      '//evil.example.com/x',
      '/\\evil.example.com/x',
      '/\t/evil.example.com/x',
      '/pro/manage/abc',
      'not a url',
      '',
      null,
      undefined,
    ])
      expect(sanitizeBillingUrl(bad as string)).toBeNull()
    expect(sanitizeBillingUrl('https://relay.example.com/x', 'http://relay.example.com')).toBeNull()
    expect(sanitizeBillingUrl('/\\evil.example.com/x', relay)).toBeNull()
    expect(sanitizeBillingUrl('/\t/evil.example.com/x', relay)).toBeNull()
    expect(sanitizeBillingUrl('/pro/manage/abc', 'http://relay.example.com')).toBeNull()
  })
})

describe('isSubscriptionId', () => {
  it('accepts a sub_ id and does not say which gateway', () => {
    expect(isSubscriptionId('sub_Abc123XyZ')).toBe(true)
    expect(isSubscriptionId('sub_')).toBe(false)
    expect(isSubscriptionId('sub_01hxyzabcdefgh')).toBe(true)
    expect(isSubscriptionId('pro_123456')).toBe(false)
    expect(isSubscriptionId('')).toBe(false)
  })
})

describe('describeProError', () => {
  const codes: [number, string][] = [
    [409, 'pro_not_on_sale'],
    [409, 'already_pro'],
    [409, 'already_cancelled'],
    [409, 'not_cancellable'],
    [409, 'test_grant'],
    [404, 'no_subscription'],
    [404, 'not_found'],
    [422, 'invalid_plan'],
    [422, 'invalid_email'],
    [422, 'invalid_subscription'],
    [422, 'invalid_gateway'],
    [422, 'code_not_supported'],
    [429, 'rate_limited'],
    [502, 'razorpay_unavailable'],
    [502, 'dodo_unavailable'],
    [503, 'dodo_unavailable'],
    [502, 'paddle_unavailable'],
    [503, 'paddle_unavailable'],
    [503, 'billing_unavailable'],
    [503, 'billing_misconfigured'],
    [503, 'relay_unrecognised'],
    [502, 'relay_unreachable'],
    [502, 'unsafe_billing_link'],
    [401, 'unauthorized'],
    [500, 'internal'],
  ]
  it.each(codes)('%i %s gives a plain message and what to do, with no raw code', (status, code) => {
    const d = describeProError(new ApiError(status, code, 'raw relay text'))
    expect(d.message.length).toBeGreaterThan(5)
    expect(d.hint.length).toBeGreaterThan(5)
    for (const t of [d.message, d.hint]) {
      expect(t).not.toContain(code)
      expect(t).not.toMatch(/\b(40\d|50\d|42\d)\b/)
    }
  })

  it('a network error still says what to do', () => {
    const d = describeProError(new TypeError('Failed to fetch'))
    expect(d.hint).toBeTruthy()
  })

  it('suggests the other way to pay only when it is available', () => {
    const down = new ApiError(502, 'dodo_unavailable', 'x')
    expect(describeProError(down).hint).not.toMatch(/₹/)
    expect(describeProError(down, { alternate: 'razorpay' }).hint).toMatch(/pay in ₹/)
    const paddleDown = new ApiError(502, 'paddle_unavailable', 'x')
    expect(describeProError(paddleDown, { alternate: 'razorpay' }).hint).toMatch(/pay in ₹/)
    const inrDown = new ApiError(502, 'razorpay_unavailable', 'x')
    expect(describeProError(inrDown, { alternate: 'dodo' }).hint).toMatch(/pay in US\$/)
    expect(describeProError(inrDown, { alternate: 'paddle' }).hint).toMatch(/pay in US\$/)
    expect(describeProError(inrDown).hint).not.toMatch(/US\$/)
    const withHint = new ApiError(502, 'dodo_unavailable', 'Down.', 'Wait a moment.')
    expect(describeProError(withHint, { alternate: 'razorpay' }).hint).toBe(
      'Wait a moment. Or pay in ₹ instead.',
    )
    expect(describeProError(withHint).hint).toBe('Wait a moment.')
  })

  it('keeps the relay words when it sent a hint, except for Restore, which names one gateway', () => {
    const own = new ApiError(
      503,
      'billing_unavailable',
      'Ferrocast can’t take payments.',
      'Nothing was charged.',
    )
    expect(describeProError(own)).toEqual({
      message: 'Ferrocast can’t take payments.',
      hint: 'Nothing was charged.',
    })
    const restore = new ApiError(422, 'invalid_subscription', 'x', 'It is in Razorpay’s emails.')
    expect(describeProError(restore).hint).not.toMatch(/Razorpay/)
  })

  it('keeps the relay words for a code it does not know', () => {
    const d = describeProError(new ApiError(418, 'teapot', 'I am a teapot', 'Brew tea.'))
    expect(d).toEqual({ message: 'I am a teapot', hint: 'Brew tea.' })
  })

  it('does not short-circuit on STATUS_COPY fallbacks from errorFromResponse, only on server hints', async () => {
    const res = (status: number, body: unknown) =>
      new Response(body === null ? 'plain' : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })

    const err401 = await errorFromResponse(
      res(401, { error: { code: 'unauthorized', message: 'No session.', hint: null } }),
    )
    expect(err401.hint).toBe(STATUS_COPY[401].hint)
    expect(describeProError(err401)).toEqual({
      message: 'Your sign-in has ended.',
      hint: 'Sign in again, then try once more.',
    })

    const err503 = await errorFromResponse(
      res(503, { error: { code: 'billing_unavailable', message: 'Down', hint: null } }),
    )
    expect(describeProError(err503)).toEqual({
      message: 'Billing is offline for now.',
      hint: 'Try again later. Ferrocast keeps working as before.',
    })

    const err502 = await errorFromResponse(
      res(502, { error: { code: 'paddle_unavailable', message: 'Down', hint: null } }),
    )
    expect(describeProError(err502, { alternate: 'razorpay' })).toEqual({
      message: 'Paying in US$ isn’t reachable right now.',
      hint: 'Wait a moment and try again. Or pay in ₹ instead.',
    })

    const err404 = await errorFromResponse(
      res(404, { error: { code: 'no_subscription', message: 'None', hint: null } }),
    )
    expect(describeProError(err404)).toEqual({
      message: 'No Pro subscription was found.',
      hint: 'Press Check again, or move Pro here with your subscription id if you paid on another PC.',
    })

    const nonJson401 = await errorFromResponse(res(401, null))
    expect(describeProError(nonJson401)).toEqual({
      message: 'Your sign-in has ended.',
      hint: 'Sign in again, then try once more.',
    })

    const withServerHint = await errorFromResponse(
      res(503, {
        error: { code: 'billing_unavailable', message: 'Custom down', hint: 'Back soon.' },
      }),
    )
    expect(describeProError(withServerHint)).toEqual({
      message: 'Custom down',
      hint: 'Back soon.',
    })
  })

  it('scopes the not_found override to Restore', async () => {
    const route404 = await errorFromResponse(
      new Response(
        JSON.stringify({ error: { code: 'not_found', message: 'Not here.', hint: null } }),
        {
          status: 404,
        },
      ),
    )
    expect(describeProError(route404).message).toBe('Not here.')
    expect(describeProError(route404).message).not.toMatch(/subscription id/)

    const restore404 = await errorFromResponse(
      new Response(
        JSON.stringify({
          error: {
            code: 'not_found',
            message: 'We couldn’t find Ferrocast Pro with that subscription id and email.',
            hint: 'Check the id (sub_…) in Razorpay’s email, and use the email you gave at checkout.',
          },
        }),
        { status: 404 },
      ),
    )
    const d = describeProError(restore404, { restore: true })
    expect(d.message).toBe('We couldn’t find Ferrocast Pro with that subscription id and email.')
    expect(d.hint).not.toMatch(/Razorpay/)
    expect(d.hint).toMatch(/sub_/)
  })

  it('treats non-string hint values in error bodies safely instead of throwing TypeError', async () => {
    const err = await errorFromResponse(
      new Response(
        JSON.stringify({ error: { code: 'bad_request', message: 'Oops.', hint: 123 } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('Oops.')
    expect(hasServerHint(err)).toBe(false)

    const synthetic = new ApiError(400, 'bad_request', 'Oops.', 123 as never, null, {
      error: { code: 'bad_request', message: 'Oops.', hint: 123 },
    })
    expect(hasServerHint(synthetic)).toBe(false)
  })
})
