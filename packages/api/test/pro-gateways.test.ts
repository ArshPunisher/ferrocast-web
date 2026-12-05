import { describe, expect, it } from 'vitest'
import {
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
      '/pro/manage/abc',
      'not a url',
      '',
      null,
      undefined,
    ])
      expect(sanitizeBillingUrl(bad as string)).toBeNull()
    expect(sanitizeBillingUrl('/pro/manage/abc', 'http://relay.example.com')).toBeNull()
  })
})

describe('isSubscriptionId', () => {
  it('accepts a sub_ id and does not say which gateway', () => {
    expect(isSubscriptionId('sub_Abc123XyZ')).toBe(true)
    expect(isSubscriptionId('sub_01hxyzabcdefgh')).toBe(true)
    expect(isSubscriptionId('pro_123456')).toBe(false)
    expect(isSubscriptionId('')).toBe(false)
  })
})
