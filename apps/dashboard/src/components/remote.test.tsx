import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { RemoteDevicesView } from './remote'

const pro = (o: { active?: boolean; remote?: boolean; sales_open?: boolean }): ProView =>
  ({
    active: o.active ?? false,
    sales_open: o.sales_open ?? true,
    features: { ...NO_PRO_FEATURES, remote: o.remote ?? true },
  }) as ProView

const panel = (p: ProView | null, signedIn: boolean) =>
  renderToStaticMarkup(
    <RemoteDevicesView pro={p} signedIn={signedIn}>
      <p>the phones</p>
    </RemoteDevicesView>,
  )

describe('Dashboard anywhere', () => {
  it('opens for a free account, as the relay and the pricing page say', () => {
    expect(panel(pro({}), true)).toContain('the phones')
    expect(panel(pro({ sales_open: false }), true)).toContain('the phones')
  })

  it('opens for Pro without an account', () => {
    expect(panel(pro({ active: true }), false)).toContain('the phones')
  })

  it('asks for the free sign-in otherwise, and never says it is Pro', () => {
    const html = panel(pro({}), false)
    expect(html).toContain('Sign in to a free Ferrocast account')
    expect(html).toContain('href="#/account"')
    expect(html).not.toContain('the phones')
    expect(html).not.toContain('Ferrocast Pro')
  })

  it('stays hidden while loading and without the feature', () => {
    expect(panel(null, true)).toBe('')
    expect(panel(pro({ active: true, remote: false }), true)).toBe('')
  })
})
