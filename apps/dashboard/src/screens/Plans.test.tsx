import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { resetAccount, reloadAccount } from '../lib/account-status'
import { click, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Plans } from './Plans'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  resetAccount()
})

describe('Plans: signed out, Continue signs in and then opens checkout by itself', () => {
  it('opens checkout exactly once after the sign-in comes back', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, { pro: { salesOpen: true }, account: 'signed_out' })
    const checkouts = () =>
      request.mock.calls.filter((c) => String(c[1]).endsWith('/pro/checkout')).length
    const request = vi.spyOn(m.client, 'request')
    await waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'Continue')
    await click(document.querySelector('[data-testid="plans-continue"]'))
    // The demo's browser takes ~3.2 s to come back signed in (checked on 1.5 s polls).
    await waitFor(() => checkouts() >= 1, 'checkout to open', 8000)
    await new Promise((r) => setTimeout(r, 300))
    expect(checkouts()).toBe(1)
  }, 15_000)
})

describe('Plans: the renewal terms sit next to the button', () => {
  it('says what renews and that you can cancel, following the chosen plan', async () => {
    m = await mountDemo(<Plans />, { pro: { salesOpen: true }, account: 'signed_out' })
    await waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'Continue')
    const terms = () => document.querySelector('[data-testid="plans-terms"]')?.textContent ?? ''
    expect(terms()).toMatch(/Renews each year/)
    expect(terms()).toMatch(/Cancel anytime/)
    await click(document.querySelector('input[name="plan"][value="monthly"]'))
    expect(terms()).toMatch(/Renews each month/)
  })
})

describe('Plans: a sign-in that ends as a turned-off account', () => {
  it('stops waiting and gives the button back', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    m = await mountDemo(<Plans />, { pro: { salesOpen: true }, account: 'signed_out' })
    const btn = () => document.querySelector<HTMLButtonElement>('[data-testid="plans-continue"]')!
    await waitFor(() => !!btn(), 'Continue')
    await click(btn())
    expect(btn().disabled || btn().getAttribute('aria-busy') === 'true').toBe(true)
    // While the browser is open the account is turned off: the sign-in will never finish.
    m.engine.setAccount('disabled')
    await act(async () => {
      await reloadAccount(true)
    })
    await waitFor(
      () => !btn().disabled && btn().getAttribute('aria-busy') !== 'true',
      'button back',
      4000,
    )
  }, 15_000)
})
