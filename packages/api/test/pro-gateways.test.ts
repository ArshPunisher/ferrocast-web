import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/errors'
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
const both: ProGateways = { razorpay: inr, paddle: usd }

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

  it('follows the recommended gateway', () => {
    const r = resolveGatewayOffer({ gateways: both, recommended_gateway: 'razorpay' })
    expect(r.gateway).toBe('razorpay')
    expect(r.currency).toBe('INR')
    expect(r.canSwitch).toBe(true)
    expect(r.alternate).toBe('paddle')
  })

  it('lets the streamer switch to the other one', () => {
    const r = resolveGatewayOffer({ gateways: both, recommended_gateway: 'razorpay' }, 'paddle')
    expect(r.gateway).toBe('paddle')
    expect(r.currency).toBe('USD')
    expect(r.prices?.yearly).toBe(12900)
    expect(r.alternate).toBe('razorpay')
  })

  it('offers no switch when only one is set up, and ignores a selection that is off', () => {
    const r = resolveGatewayOffer(
      {
        gateways: { razorpay: inr, paddle: { ...usd, available: false } },
        recommended_gateway: 'paddle',
      },
      'paddle',
    )
    expect(r.gateway).toBe('razorpay')
    expect(r.canSwitch).toBe(false)
    expect(r.alternate).toBeNull()
  })

  it('returns nothing to buy when neither is available', () => {
    const r = resolveGatewayOffer({ gateways: { razorpay: null, paddle: null } })
    expect(r.gateway).toBeNull()
    expect(r.prices).toBeNull()
    expect(r.legacy).toBe(false)
  })

  it('defaults to Paddle outside India when nothing is recommended', () => {
    expect(resolveGatewayOffer({ gateways: both }).gateway).toBe('paddle')
  })
})

describe('sanitizeBillingUrl', () => {
  const relay = 'https://relay.example.com'
  it('keeps https addresses', () => {
    expect(sanitizeBillingUrl('https://pay.paddle.com/x?a=1')).toBe('https://pay.paddle.com/x?a=1')
  })
  it('makes a relay path whole', () => {
    expect(sanitizeBillingUrl('/pro/manage/abc', relay)).toBe(
      'https://relay.example.com/pro/manage/abc',
    )
  })
  it('refuses everything else', () => {
    for (const bad of [
      'http://pay.example.com/x',
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://user:pw@pay.example.com/x',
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
    [429, 'rate_limited'],
    [502, 'razorpay_unavailable'],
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
    const down = new ApiError(502, 'paddle_unavailable', 'x')
    expect(describeProError(down).hint).not.toMatch(/₹/)
    expect(describeProError(down, { alternate: 'razorpay' }).hint).toMatch(/pay in ₹/)
    const inrDown = new ApiError(502, 'razorpay_unavailable', 'x')
    expect(describeProError(inrDown, { alternate: 'paddle' }).hint).toMatch(/pay in US\$/)
    expect(describeProError(inrDown).hint).not.toMatch(/US\$/)
    const withHint = new ApiError(502, 'paddle_unavailable', 'Down.', 'Wait a moment.')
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
})
