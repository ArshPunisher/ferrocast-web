import { afterEach, describe, expect, it, vi } from 'vitest'
import { internationalOn, setInternational } from './international'
import {
  PENDING_TTL_MS,
  clearPending,
  loadGateway,
  loadPending,
  saveGateway,
  savePending,
} from './pay-prefs'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  delete (window as { __FERROCAST__?: unknown }).__FERROCAST__
  setInternational(false)
})

const url = 'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_1'
const dodoUrl = 'https://test.checkout.dodopayments.com/demo-checkout-01'

describe('the remembered way to pay', () => {
  it('keeps razorpay, dodo or paddle and nothing else', () => {
    expect(loadGateway()).toBeNull()
    saveGateway('dodo')
    expect(loadGateway()).toBe('dodo')
    saveGateway('paddle')
    expect(loadGateway()).toBe('paddle')
    localStorage.setItem('fc.payGateway', 'stripe')
    expect(loadGateway()).toBeNull()
  })

  it('is just not remembered where storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => saveGateway('paddle')).not.toThrow()
    expect(loadGateway()).toBeNull()
    expect(() =>
      savePending({ checkout_url: url, plan: 'yearly', gateway: 'paddle' }),
    ).not.toThrow()
    expect(loadPending()).toBeNull()
  })
})

describe('the unpaid checkout', () => {
  it('comes back while fresh, and stores no email', () => {
    savePending({ checkout_url: dodoUrl, plan: 'yearly', gateway: 'dodo' })
    expect(loadPending()).toMatchObject({ checkout_url: dodoUrl, plan: 'yearly', gateway: 'dodo' })
    savePending({ checkout_url: url, plan: 'monthly', gateway: 'paddle' })
    expect(loadPending()).toMatchObject({ checkout_url: url, plan: 'monthly', gateway: 'paddle' })
    expect(localStorage.getItem('fc.pendingCheckout')).not.toMatch(/@/)
  })

  it('is dropped when too old, in the future, broken, or not an https page', () => {
    const put = (v: unknown) => localStorage.setItem('fc.pendingCheckout', JSON.stringify(v))
    const good = { checkout_url: url, plan: 'yearly', gateway: null, at: Date.now() }
    put({ ...good, at: Date.now() - PENDING_TTL_MS - 1 })
    expect(loadPending()).toBeNull()
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()
    put({ ...good, at: Date.now() + 60_000 })
    expect(loadPending()).toBeNull()
    put({ ...good, checkout_url: 'http://ferrocast.clearcraftlabs.com/x' })
    expect(loadPending()).toBeNull()
    put({ ...good, checkout_url: 'https://user:pw@ferrocast.clearcraftlabs.com/x' })
    expect(loadPending()).toBeNull()
    put({ ...good, checkout_url: 'https://evil.example/pay' })
    expect(loadPending()).toBeNull()
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()
    put({ ...good, checkout_url: 'https://relay.test/checkout/?_ptxn=txn_1' })
    expect(loadPending()).toBeNull()
    ;(window as { __FERROCAST__?: unknown }).__FERROCAST__ = {
      api: 'https://relay.test/r',
      remote: true,
    }
    put({ ...good, checkout_url: 'https://relay.test/checkout/?_ptxn=txn_1' })
    expect(loadPending()).toMatchObject({
      checkout_url: 'https://relay.test/checkout/?_ptxn=txn_1',
    })
    delete (window as { __FERROCAST__?: unknown }).__FERROCAST__
    put({ ...good, plan: 'weekly' })
    expect(loadPending()).toBeNull()
    localStorage.setItem('fc.pendingCheckout', '{not json')
    expect(loadPending()).toBeNull()
    put(good)
    expect(loadPending()).toMatchObject({ checkout_url: url, gateway: null })
    clearPending()
    expect(loadPending()).toBeNull()
  })
})

describe('the US$ selling switch', () => {
  it('is off by default, and on from the page, the browser or the demo', () => {
    expect(internationalOn()).toBe(false)
    localStorage.setItem('fc.international', '1')
    expect(internationalOn()).toBe(true)
    localStorage.removeItem('fc.international')
    expect(internationalOn()).toBe(false)
    setInternational(true)
    expect(internationalOn()).toBe(true)
  })
})
