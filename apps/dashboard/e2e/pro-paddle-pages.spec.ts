import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { DEMO_TOKEN } from '@ferrocast/api/demo'
import { demo, fault, open, settled } from './helpers'

// The Plans page and the Account page with Pro in two currencies (see pro-paddle.spec.ts for
// Settings › Pro). Signed in, so Continue goes straight to the payment page.

const BASE = 'autoplay=0&latency=0&pro=open&pro_features=on&account=signed_in&international=1'
const US = `${BASE}&pro_country=US`
const IN = `${BASE}&pro_country=IN`
const ACTIVE = 'autoplay=0&latency=0&pro=active&pro_features=on&account=signed_in&unlock=1'

const aside = (page: Page) => page.locator('aside[aria-labelledby="plans-choose"]')
const bill = (page: Page) => page.locator('section[aria-labelledby="acct-billing"]')

async function popups(page: Page) {
  await page.context().route('https://**/*', (r) => r.fulfill({ body: '<title>x</title>' }))
}
async function noUnlock(page: Page) {
  await expect(page.getByTestId('pro-unlock')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pro-unlock')).toHaveCount(0)
}

async function fits(page: Page, scope: string) {
  const r = await page.evaluate((sel) => {
    const root = document.querySelector(sel)!
    const small: string[] = []
    const glass: string[] = []
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const own = [...el.childNodes].some(
        (n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '',
      )
      const sr = el.className.toString().includes('sr-only')
      if (own && !sr && parseFloat(cs.fontSize) < 12)
        small.push(el.textContent!.trim().slice(0, 30))
      const bf = cs.getPropertyValue('backdrop-filter')
      if (bf && bf !== 'none') glass.push(el.tagName)
    }
    const wide = [...root.querySelectorAll<HTMLElement>('*')].filter(
      (el) => el.getBoundingClientRect().right > window.innerWidth + 1,
    )
    return {
      scroll: document.documentElement.scrollWidth,
      small,
      glass,
      wide: wide.map((e) => e.tagName),
    }
  }, scope)
  expect(r.scroll).toBeLessThanOrEqual(page.viewportSize()!.width)
  expect(r.small).toEqual([])
  expect(r.glass).toEqual([])
  expect(r.wide).toEqual([])
}

test.describe('Plans: US$ or ₹', () => {
  test('abroad: US$ prices, one switch, Dodo checkout, waiting, then Pro', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'plans', US)
    const a = aside(page)
    await expect(a.getByRole('radio', { name: /Yearly/ })).toBeChecked()
    await expect(a).toContainText('US$129')
    await expect(a).toContainText('Billed in US$ through Dodo Payments')
    await expect(a.getByText('Have a code?')).toHaveCount(0)
    await expect(a).not.toContainText(/Razorpay|Paddle/)
    await a.getByTestId('gateway-switch').click()
    await expect(a).toContainText('₹3,999')
    await expect(a).toContainText('Billed in INR through Razorpay')
    await expect(a.getByText('Have a code?')).toBeVisible()
    await expect(a).not.toContainText(/Dodo|Paddle/)
    await a.getByTestId('gateway-switch').click()
    const popup = context.waitForEvent('page')
    await a.getByTestId('plans-continue').click()
    await (await popup).close()
    await expect(a.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await a.getByRole('button', { name: 'Check payment status' }).click()
    await expect(a).toContainText('Payment hasn’t come through yet')
    await a.getByRole('button', { name: 'Choose a different plan' }).click()
    await expect(a.getByTestId('plans-continue')).toBeVisible()
    const again = context.waitForEvent('page')
    await a.getByTestId('plans-continue').click()
    await (await again).close()
    await demo(page, '(d) => d.setPro({ paid: true })')
    await expect(a).toContainText('You have Pro', { timeout: 15_000 })
  })

  test('India: ₹ first, and Razorpay down is a plain message', async ({ page }) => {
    await open(page, 'plans', IN)
    const a = aside(page)
    await expect(a).toContainText('₹3,999')
    await expect(a).not.toContainText(/Dodo|Paddle/)
    await fault(page, {
      path: '/api/v1/pro/checkout',
      method: 'POST',
      status: 502,
      code: 'razorpay_unavailable',
      message: 'Razorpay is down.',
    })
    await a.getByTestId('plans-continue').click()
    await expect(a.getByRole('alert')).toContainText('Paying in ₹ isn’t reachable right now.')
    await expect(a.getByRole('alert')).toContainText('Or pay in US$ instead.')
    await a.getByRole('button', { name: 'Pay in US$ instead' }).click()
    await expect(a).toContainText('US$129')
    await expect(a.getByRole('alert')).toHaveCount(0)
  })

  test('a failed checkout is an alert with what to do', async ({ page }) => {
    await open(page, 'plans', `${US}&pro_dodo=down`)
    const a = aside(page)
    await a.getByTestId('plans-continue').click()
    await expect(a.getByRole('alert')).toContainText('US$ checkout isn’t reachable right now.')
    await a.getByRole('button', { name: 'Pay in ₹ instead' }).click()
    await expect(a).toContainText('₹3,999')
  })

  test('keyboard: radios and the switch', async ({ page }) => {
    await open(page, 'plans', US)
    const a = aside(page)
    await a.getByRole('radio', { name: /Yearly/ }).focus()
    await page.keyboard.press('ArrowUp')
    await expect(a.getByRole('radio', { name: /Monthly/ })).toBeChecked()
    await a.getByTestId('gateway-switch').focus()
    await expect(a.getByTestId('gateway-switch')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(a).toContainText('₹399')
  })

  test('no accessibility violations (plans, waiting)', async ({ page, browserName, context }) => {
    test.skip(browserName !== 'chromium')
    await popups(page)
    await open(page, 'plans', US)
    const axe = async () => {
      await settled(page)
      const r = await new AxeBuilder({ page })
        .include('aside[aria-labelledby="plans-choose"]')
        .analyze()
      expect(r.violations).toEqual([])
    }
    await expect(aside(page).getByTestId('plans-continue')).toBeVisible()
    await axe()
    const popup = context.waitForEvent('page')
    await aside(page).getByTestId('plans-continue').click()
    await (await popup).close()
    await expect(aside(page).getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await axe()
  })

  test.describe('at 375 px', () => {
    test.use({ viewport: { width: 375, height: 812 } })
    test('plans, waiting and an error fit', async ({ page, context }) => {
      await popups(page)
      await open(page, 'plans', US)
      await expect(aside(page).getByTestId('plans-continue')).toBeVisible()
      await fits(page, 'aside[aria-labelledby="plans-choose"]')
      const popup = context.waitForEvent('page')
      await aside(page).getByTestId('plans-continue').click()
      await (await popup).close()
      await expect(aside(page).getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
      await aside(page).getByRole('button', { name: 'Check payment status' }).click()
      await expect(aside(page)).toContainText('Payment hasn’t come through yet')
      await fits(page, 'aside[aria-labelledby="plans-choose"]')
      // A reload would bring the waiting screen back, so leave it first.
      await aside(page).getByRole('button', { name: 'Choose a different plan' }).click()
      await open(page, 'plans', `${US}&pro_dodo=down`)
      await aside(page).getByTestId('plans-continue').click()
      await expect(aside(page).getByRole('alert')).toBeVisible()
      await fits(page, 'aside[aria-labelledby="plans-choose"]')
    })
  })
})

test.describe('Account: billing', () => {
  test('Dodo Payments: receipts line, portal link, cancel asks first and says until when', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'account', `${ACTIVE}&pro_gateway=dodo`)
    await noUnlock(page)
    const b = bill(page)
    await expect(b).toContainText(
      'Dodo Payments emails each receipt. Update your card or cancel in the billing portal.',
    )
    await expect(b).not.toContainText(/Razorpay|Paddle/)
    const popup = context.waitForEvent('page')
    await b.getByRole('button', { name: 'Manage billing' }).click()
    const p = await popup
    expect(p.url()).toBe('https://test.customer.dodopayments.com/demo-portal')
    await p.close()
    await expect(b.getByRole('link', { name: 'Open the billing page' })).toBeVisible()
    const cancel = b.getByRole('button', { name: 'Cancel renewal' })
    // By keyboard, as Safari does not focus a button on click: focus goes back where it was.
    await cancel.focus()
    await page.keyboard.press('Enter')
    const dlg = page.getByRole('dialog', { name: 'Stop renewing Pro?' })
    await expect(dlg).toContainText(
      'You won’t be charged again, and all Studio features stay free.',
    )
    // Escape closes it and focus goes back where it was.
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    await expect(cancel).toBeFocused()
    await cancel.click()
    await dlg.getByRole('button', { name: 'Keep Pro' }).click()
    await expect(b.getByRole('button', { name: 'Cancel renewal' })).toBeVisible()
    await cancel.click()
    await dlg.getByRole('button', { name: 'Stop renewing' }).click()
    await expect(dlg).toHaveCount(0)
    await expect(b.getByTestId('renewal-stopped')).toContainText(
      'Renewal stopped. Pro stays on until',
    )
    await expect(b.getByRole('button', { name: 'Cancel renewal' })).toHaveCount(0)
    await expect(b.getByRole('button', { name: 'Manage billing' })).toBeVisible()
  })

  test('Paddle: legacy invoices line and portal link kept', async ({ page, context }) => {
    await popups(page)
    await open(page, 'account', `${ACTIVE}&pro_gateway=paddle`)
    await noUnlock(page)
    const b = bill(page)
    await expect(b).toContainText('Paddle emails each invoice.')
    await expect(b).not.toContainText(/Razorpay|Dodo/)
    const popup = context.waitForEvent('page')
    await b.getByRole('button', { name: 'Manage billing' }).click()
    const p = await popup
    expect(p.url()).toBe('https://customer-portal.paddle.com/cpl_demo/overview')
    await p.close()
  })

  test('Razorpay: its own words, and a stop works the same', async ({ page, context }) => {
    await popups(page)
    await open(page, 'account', ACTIVE)
    await noUnlock(page)
    const b = bill(page)
    await expect(b).toContainText('Razorpay emails each one.')
    await expect(b).not.toContainText(/Dodo|Paddle/)
    const popup = context.waitForEvent('page')
    await b.getByRole('button', { name: 'Manage billing' }).click()
    await (await popup).close()
    await b.getByRole('button', { name: 'Cancel renewal' }).click()
    const dlg = page.getByRole('dialog', { name: 'Stop renewing Pro?' })
    await dlg.getByRole('button', { name: 'Stop renewing' }).click()
    await expect(dlg).toHaveCount(0)
    await expect(b.getByTestId('renewal-stopped')).toContainText(
      'Renewal stopped. Pro stays on until',
    )
    await expect(b.getByRole('button', { name: 'Cancel renewal' })).toHaveCount(0)
    await expect(b.getByRole('button', { name: 'Manage billing' })).toBeVisible()
  })

  test('past due: a status banner with Update payment method and Refresh status', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'account', `${ACTIVE}&pro_gateway=dodo&pro_state=past_due`)
    await noUnlock(page)
    const banner = page.getByTestId('past-due')
    await expect(banner).toHaveAttribute('role', 'status')
    await expect(banner).toContainText('Your renewal payment didn’t go through.')
    await expect(banner).toContainText('Pro keeps working until')
    await expect(bill(page)).not.toContainText('Renews')
    const pro = await page.evaluate(async (tok) => {
      const d = window.__ferrocastDemo!
      const r = await d.fetch(`${d.base}/api/v1/pro`, {
        headers: { Authorization: `Bearer ${tok}` },
      })
      const p = (await r.json()) as { current_end: number; access_until: number }
      const fmt = (ms: number) =>
        new Date(ms).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      return {
        current_end: p.current_end,
        access_until: p.access_until,
        endText: fmt(p.current_end),
        untilText: fmt(p.access_until),
      }
    }, DEMO_TOKEN)
    expect(pro.current_end).toBeLessThan(Date.now())
    expect(pro.access_until).toBeGreaterThan(Date.now())
    await expect(banner).toContainText(pro.untilText)
    await expect(bill(page)).toContainText(pro.untilText)
    await expect(bill(page)).not.toContainText(pro.endText)
    const popup = context.waitForEvent('page')
    await banner.getByRole('button', { name: 'Update payment method' }).click()
    const p = await popup
    expect(p.url()).toBe('https://test.customer.dodopayments.com/demo-portal')
    await p.close()
    await banner.getByRole('button', { name: 'Refresh status' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Status refreshed.' })).toHaveCount(1)
  })

  test('complimentary Pro: nothing to manage, no gateway named', async ({ page }) => {
    await open(page, 'settings/pro', 'autoplay=0&latency=0&account=signed_in&pro=open')
    const checkAgain = page.locator('#settings-pro').getByRole('button', { name: 'Check again' })
    await expect(checkAgain).toBeVisible()
    await demo(page, "(d) => d.setPro({ testGrant: 'active' })")
    await checkAgain.click()
    await noUnlock(page)
    await page.evaluate(() => (location.hash = '#/account'))
    const b = bill(page)
    await expect(b).toContainText('Complimentary Pro')
    await expect(b).toContainText('has no billing to manage')
    await expect(b.getByRole('button', { name: 'Manage billing' })).toHaveCount(0)
    await expect(b.getByRole('button', { name: 'Cancel renewal' })).toHaveCount(0)
    await expect(b).not.toContainText(/Razorpay|Paddle|Dodo/)
  })

  test('a failed cancel says why inside the question', async ({ page }) => {
    await open(page, 'account', ACTIVE)
    await noUnlock(page)
    await page.evaluate(() =>
      window.__ferrocastDemo!.addFault({
        path: '/api/v1/pro/cancel',
        method: 'POST',
        status: 409,
        code: 'not_cancellable',
        message: 'x',
      }),
    )
    await bill(page).getByRole('button', { name: 'Cancel renewal' }).click()
    const dlg = page.getByRole('dialog', { name: 'Stop renewing Pro?' })
    await dlg.getByRole('button', { name: 'Stop renewing' }).click()
    await expect(dlg.getByRole('alert')).toContainText('can’t be stopped from here')
  })

  test('no accessibility violations (paid, past due, cancel question)', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium')
    await open(page, 'account', `${ACTIVE}&pro_gateway=dodo&pro_state=past_due`)
    await noUnlock(page)
    const axe = async () => {
      await settled(page)
      const r = await new AxeBuilder({ page })
        .include('section[aria-labelledby="acct-billing"]')
        .analyze()
      expect(r.violations).toEqual([])
    }
    await expect(page.getByTestId('past-due')).toBeVisible()
    await axe()
    await bill(page).getByRole('button', { name: 'Cancel renewal' }).click()
    await expect(page.getByRole('dialog', { name: 'Stop renewing Pro?' })).toBeVisible()
    await settled(page)
    const r = await new AxeBuilder({ page }).include('dialog[open]').analyze()
    expect(r.violations).toEqual([])
  })

  test.describe('at 375 px', () => {
    test.use({ viewport: { width: 375, height: 812 } })
    test('paid, past due and the cancel question fit', async ({ page }) => {
      await open(page, 'account', `${ACTIVE}&pro_gateway=dodo&pro_state=past_due`)
      await noUnlock(page)
      await expect(page.getByTestId('past-due')).toBeVisible()
      await fits(page, 'section[aria-labelledby="acct-billing"]')
      await bill(page).getByRole('button', { name: 'Cancel renewal' }).click()
      const dlg = page.getByRole('dialog', { name: 'Stop renewing Pro?' })
      await expect(dlg).toBeVisible()
      const box = await dlg.boundingBox()
      expect(box!.x + box!.width).toBeLessThanOrEqual(375)
    })
  })
})
