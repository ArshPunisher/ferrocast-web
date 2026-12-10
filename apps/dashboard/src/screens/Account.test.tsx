import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetAccount } from '../lib/account-status'
import { resetProStatus } from '../lib/pro-status'
import { button, click, mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { savePending } from '../lib/pay-prefs'
import { Account } from './Account'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  resetAccount()
  resetProStatus()
})

const FAIL = { status: 500, code: 'internal', message: 'The engine had a problem.' }
const dialog = () => document.querySelector('dialog[open]')

describe('Account: loading and sign-in', () => {
  it('an account that cannot be read says so with Try again, not a skeleton for ever', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in' }, (_c, e) =>
      e.addFault({ path: '/api/v1/pro/account', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    await click(button(m.host, 'Try again'))
    await waitFor(() => /Signed in with/.test(pageText()), 'account')
  })

  it('Try again shows loading while it asks, and the error again if it fails again', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', latencyMs: 60 }, (_c, e) =>
      e.addFault({ path: '/api/v1/pro/account', ...FAIL, times: 2 }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    await click(button(m.host, 'Try again'))
    // While the second ask is on its way the error is gone and a skeleton shows.
    expect(button(m.host, 'Try again')).toBeNull()
    expect(m.host.querySelector('.fc-skeleton')).not.toBeNull()
    // It fails again: the error is back, so the person is not left staring at nothing.
    await waitFor(() => !!button(m!.host, 'Try again'), 'error again')
  })

  it('while a browser sign-in is pending the sign-in page can be opened again, outside the status line', async () => {
    m = await mountDemo(<Account />, { account: 'signed_out', accountSignIn: 'manual' })
    await waitFor(() => !!button(m!.host, 'Sign in'), 'Sign in')
    await click(button(m.host, 'Sign in'))
    await waitFor(() => /Finish signing in/.test(pageText()), 'pending')
    const again = button(m.host, /Open the sign-in page again/)
    expect(again).not.toBeNull()
    expect(again!.closest('[role=status]')).toBeNull()
  })
})

describe('Account: devices', () => {
  it('Sign out of this device asks first', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => !!button(m!.host, 'Sign out of this device'), 'button')
    await click(button(m.host, 'Sign out of this device'))
    expect(dialog()).not.toBeNull()
    await click(button(dialog()!, 'Cancel'))
    expect(dialog()).toBeNull()
    expect(pageText()).toMatch(/Signed in with/)
    await click(button(m.host, 'Sign out of this device'))
    await click(button(dialog()!, 'Sign out'))
    await waitFor(() => !!button(m!.host, 'Sign in'), 'signed out')
  })

  it('signing out forgets a checkout the account left unpaid', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in' })
    savePending({
      checkout_url: 'https://ferrocast.clearcraftlabs.com/checkout/?_ptxn=txn_1',
      plan: 'yearly',
      gateway: 'paddle',
    })
    await waitFor(() => !!button(m!.host, 'Sign out of this device'), 'button')
    await click(button(m.host, 'Sign out of this device'))
    await click(button(dialog()!, 'Sign out'))
    await waitFor(() => !!button(m!.host, 'Sign in'), 'signed out')
    expect(localStorage.getItem('fc.pendingCheckout')).toBeNull()
  })

  it('a device with no name is called by its kind, so its Sign out button says which', async () => {
    const { deviceName } = await import('./Account')
    expect(deviceName({ label: '', kind: 'app' } as never)).toBe('Ferrocast app')
    expect(deviceName({ label: '', kind: 'web' } as never)).toBe('Web browser')
    expect(deviceName({ label: 'Streaming PC', kind: 'app' } as never)).toBe('Streaming PC')
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => /Streaming PC/.test(pageText()), 'devices')
    expect(button(m.host, 'Sign out Streaming PC')).not.toBeNull()
  })

  it('a failed Sign out everywhere else keeps the dialog open to try again', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in' })
    await waitFor(() => !!button(m!.host, 'Sign out everywhere else'), 'button')
    await click(button(m.host, 'Sign out everywhere else'))
    m.engine.addFault({ path: '/api/v1/pro/account/sessions/se_studio', ...FAIL })
    await click(button(dialog()!, 'Sign them out'))
    await waitFor(() => !dialog()?.querySelector('[aria-busy=true]'), 'settled')
    expect(dialog()).not.toBeNull()
  })
})

describe('Account: a partly failed sign-out everywhere else', () => {
  it('the retry only counts the devices that are still signed in', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', latencyMs: 80 })
    await waitFor(() => !!button(m!.host, 'Sign out everywhere else'), 'button')
    await click(button(m.host, 'Sign out everywhere else'))
    expect(dialog()!.textContent).toMatch(/2 other devices sign out/)
    m.engine.addFault({ path: '/api/v1/pro/account/sessions/se_studio', ...FAIL })
    await click(button(dialog()!, 'Sign them out'))
    // The moment the attempt is over (before the list is read again):
    await waitFor(() => !dialog()?.querySelector('button[aria-busy=true]'), 'attempt over', 2000)
    expect(dialog()!.textContent).toMatch(/1 other device signs out/)
  })
})

describe('Account: billing', () => {
  it('a failed Stop renewing keeps the dialog open', async () => {
    m = await mountDemo(<Account />, { account: 'signed_in', pro: { active: true } })
    await waitFor(() => !!button(m!.host, 'Cancel renewal'), 'Cancel renewal')
    await click(button(m.host, 'Cancel renewal'))
    m.engine.addFault({ path: '/api/v1/pro/cancel', ...FAIL })
    await click(button(dialog()!, 'Stop renewing'))
    await new Promise((r) => setTimeout(r, 60))
    expect(dialog()).not.toBeNull()
  })
})
