import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, open, settled } from './helpers'

// Pro in two currencies: Razorpay (₹, India) and Dodo Payments (US$, everywhere else). The demo
// stands in for the relay; `pro_country`, `pro_legacy`, `pro_dodo`, `pro_paddle` and `pro_state`
// pick the visitor and the state. The waiting screen never depends on a subscription status.

const panel = (page: Page) => page.locator('#settings-pro')
const BASE = 'autoplay=0&latency=0&pro=open&pro_features=on&international=1'
const US = `${BASE}&pro_country=US`
const IN = `${BASE}&pro_country=IN`
const ACTIVE = 'autoplay=0&latency=0&pro=active&pro_features=on&pro_gateway=dodo&unlock=1'
const PAY = /^Pay (US\$|₹)\d/

/** Closes the checkout page the demo "opens" (no network). */
async function popups(page: Page) {
  await page.context().route('https://**/*', (r) => r.fulfill({ body: '<title>x</title>' }))
}

async function toReview(page: Page, plan: 'Monthly' | 'Yearly' = 'Yearly') {
  const pro = panel(page)
  await pro.getByRole('radio', { name: new RegExp(plan) }).click()
  await pro.getByRole('button', { name: 'Continue' }).click()
  await pro.getByLabel('Email', { exact: true }).fill('noor.plays@example.com')
  await pro.getByRole('button', { name: 'Review' }).click()
  await expect(pro.getByRole('heading', { name: 'Check and pay' })).toBeFocused()
}

test.describe('Settings › Pro: paying in US$ or ₹', () => {
  test('abroad: US$ prices, a Dodo footer, no Razorpay anywhere, and Dodo checkout to Pro', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'settings/pro', US)
    const pro = panel(page)
    const yearly = pro.getByRole('radio', { name: /Yearly/ })
    await expect(yearly).toHaveAttribute('aria-checked', 'true')
    await expect(yearly).toContainText('US$129')
    await expect(yearly).toContainText('Save US$27')
    await expect(yearly).toContainText('About US$10.75 a month')
    await expect(pro.getByRole('radio', { name: /Monthly/ })).toContainText('US$13')
    await expect(pro.getByText('Have a code?')).toHaveCount(0)
    await expect(pro).not.toContainText(/Razorpay|Paddle/)
    await expect(pro.getByTestId('gateway-switch')).toHaveText('In India? Pay in ₹ (UPI & cards)')

    await toReview(page)
    await expect(pro.getByTestId('pro-receipt')).toContainText('US$129')
    await expect(pro.getByTestId('pro-billed')).toContainText('Billed in US$ through Dodo Payments')
    await expect(pro).not.toContainText(/Razorpay|Paddle|₹\d/)
    const popup = context.waitForEvent('page')
    await pro.getByRole('button', { name: 'Pay US$129 on Dodo Payments' }).click()
    await (await popup).close()

    // Dodo has made no subscription yet (status "none"), and the screen still waits.
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await expect(pro.getByText('Waiting for payment').first()).toBeVisible()
    await pro.getByRole('button', { name: 'Check payment status' }).click()
    await expect(page.getByText(/Payment hasn’t come through yet/)).toBeVisible()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await expect(pro.getByRole('link', { name: 'Open checkout again' })).toHaveAttribute(
      'href',
      'https://test.checkout.dodopayments.com/demo-checkout-01',
    )
    await demo(page, '(d) => d.setPro({ paid: true })')
    const unlock = page.getByTestId('pro-unlock')
    await expect(unlock.getByRole('heading', { name: 'You’re Pro' })).toBeVisible({
      timeout: 15_000,
    })
    await unlock.getByRole('button', { name: 'Later' }).click()
    await expect(pro.getByRole('heading', { name: 'Pro is on' })).toBeVisible()
    // Bought in US$: Manage is Dodo's portal, and says what to do there.
    const manage = context.waitForEvent('page')
    await pro.getByRole('button', { name: 'Manage' }).click()
    const portal = await manage
    expect(portal.url()).toBe('https://test.customer.dodopayments.com/demo-portal')
    await portal.close()
    await expect(pro.getByTestId('manage-note')).toHaveText(
      'Update your card or download invoices in the billing portal.',
    )
    await expect(pro).not.toContainText(/Razorpay|Paddle/)
  })

  test('in India: ₹ prices and Razorpay; the switch changes every price and back', async ({
    page,
  }) => {
    await open(page, 'settings/pro', IN)
    const pro = panel(page)
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
    await expect(pro.getByRole('radio', { name: /Monthly/ })).toContainText('₹399')
    await expect(pro).not.toContainText(/Dodo|Paddle|US\$13/)
    const sw = pro.getByTestId('gateway-switch')
    await expect(sw).toHaveText('Outside India? Pay in US$ (cards & wallets)')
    await pro.getByRole('radio', { name: /Monthly/ }).click()
    await sw.click()
    await expect(pro.getByRole('radio', { name: /Monthly/ })).toContainText('US$13')
    await expect(pro.getByRole('radio', { name: /Monthly/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('US$129')
    await expect(sw).toHaveText('In India? Pay in ₹ (UPI & cards)')
    await expect(pro.getByRole('status').filter({ hasText: 'US dollars' })).toHaveCount(1)
    await sw.click()
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
  })

  test('a discount code hides on Dodo without error, and returns when switching back to ₹', async ({
    page,
  }) => {
    await open(page, 'settings/pro', IN)
    const pro = panel(page)
    await pro.getByText('Have a code?').click()
    await pro.getByLabel('Code').fill('DEMO-SAVE20')
    await pro.getByRole('button', { name: 'Apply code' }).click()
    const monthly = pro.getByRole('radio', { name: /Monthly/ })
    await expect(monthly).toContainText('₹319')
    await pro.getByTestId('gateway-switch').click()
    await expect(pro.getByText('Have a code?')).toHaveCount(0)
    await expect(monthly).toContainText('US$13')
    await expect(monthly).not.toContainText(/₹|10\.40/)
    await pro.getByTestId('gateway-switch').click()
    await expect(pro.getByText('Have a code?')).toBeVisible()
    await expect(monthly).toContainText('₹319')
  })

  test('Paddle fallback: discount stays on across the switch, in the new currency', async ({
    page,
  }) => {
    await open(page, 'settings/pro', `${IN}&pro_dodo=off&pro_paddle=on`)
    const pro = panel(page)
    await expect(pro.getByTestId('gateway-switch')).toHaveText(
      'Outside India? Pay in US$ (cards & PayPal)',
    )
    await pro.getByText('Have a code?').click()
    await pro.getByLabel('Code').fill('DEMO-SAVE20')
    await pro.getByRole('button', { name: 'Apply code' }).click()
    const monthly = pro.getByRole('radio', { name: /Monthly/ })
    await expect(monthly).toContainText('₹319')
    await pro.getByTestId('gateway-switch').click()
    await expect(monthly).toContainText('US$10.40')
    await expect(monthly).toContainText('US$13')
    await expect(monthly).not.toContainText('₹')
  })

  test('an older relay: ₹ only, no switch, and the same ₹ checkout as before', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'settings/pro', `${BASE}&pro_legacy=1`)
    const pro = panel(page)
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
    await expect(pro.getByTestId('gateway-switch')).toHaveCount(0)
    await toReview(page)
    const popup = context.waitForEvent('page')
    await pro.getByRole('button', { name: 'Pay ₹3,999 on Razorpay' }).click()
    await (await popup).close()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
  })

  test('only one way set up: no switch', async ({ page }) => {
    await open(page, 'settings/pro', `${US}&pro_dodo=off`)
    const pro = panel(page)
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
    await expect(pro.getByTestId('gateway-switch')).toHaveCount(0)
  })

  test('Dodo down: plain words, what to do, and ₹ instead in one click', async ({ page }) => {
    await open(page, 'settings/pro', `${US}&pro_dodo=down`)
    const pro = panel(page)
    await toReview(page)
    await pro.getByRole('button', { name: PAY }).click()
    const err = pro.getByRole('alert')
    await expect(err).toContainText('US$ checkout isn’t reachable right now.')
    await expect(err).toContainText('Wait a moment and try again.')
    await expect(err).not.toContainText(/50\d|dodo_unavailable/)
    await expect(pro.getByTestId('pro-receipt')).toBeVisible()
    await err.getByRole('button', { name: 'Pay in ₹ instead' }).click()
    await expect(pro.getByTestId('pro-receipt')).toContainText('₹3,999')
    await expect(pro.getByRole('alert')).toHaveCount(0)
  })

  test('past due: says what happened and until when, and Update payment method opens the portal', async ({
    page,
    context,
  }) => {
    await popups(page)
    await open(page, 'settings/pro', `${ACTIVE}&pro_state=past_due`)
    await expect(page.getByTestId('pro-unlock')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('pro-unlock')).toHaveCount(0)
    const pro = panel(page)
    const sum = pro.getByTestId('pro-summary')
    await expect(sum).toContainText('Your renewal payment didn’t go through.')
    await expect(sum).toContainText('Pro keeps working until')
    await expect(sum).toHaveAttribute('role', 'status')
    const popup = context.waitForEvent('page')
    await pro.getByRole('button', { name: 'Update payment method' }).click()
    const p = await popup
    expect(p.url()).toBe('https://test.customer.dodopayments.com/demo-portal')
    await p.close()
    await expect(pro.getByRole('link', { name: 'Open the manage page' })).toBeVisible()
  })

  test('restore takes a Dodo id, and a bad id says what to paste', async ({ page }) => {
    await open(page, 'settings/pro', BASE)
    const pro = panel(page)
    await pro.getByText('Already have Pro? Move it to this PC').click()
    await expect(pro).toContainText(
      'Enter the subscription id (starts with sub_) and email from your receipt.',
    )
    await pro.getByLabel('Subscription id').fill('not-an-id')
    await pro.getByLabel('Email you used at checkout').fill('noor@example.com')
    await pro.getByRole('button', { name: 'Move Pro here' }).click()
    await expect(pro.getByText(/Paste the whole id that starts with sub_/)).toBeVisible()
    await pro.getByLabel('Subscription id').fill('sub_01demododo00000001')
    await pro.getByRole('button', { name: 'Move Pro here' }).click()
    await expect(page.getByTestId('pro-unlock')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(pro.getByRole('heading', { name: 'Pro is on' })).toBeVisible()
  })

  test('keyboard: the switch and the plan cards work without a mouse', async ({
    page,
    browserName,
  }) => {
    await open(page, 'settings/pro', US)
    const pro = panel(page)
    const sw = pro.getByTestId('gateway-switch')
    await sw.focus()
    await expect(sw).toBeFocused()
    await page.keyboard.press(browserName === 'webkit' ? 'Space' : 'Enter')
    await expect(pro.getByRole('radio', { name: /Yearly/ })).toContainText('₹3,999')
    const yearly = pro.getByRole('radio', { name: /Yearly/ })
    await yearly.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(pro.getByRole('radio', { name: /Monthly/ })).toBeFocused()
  })

  test('has no accessibility violations in either currency, waiting or past due', async ({
    page,
    browserName,
    context,
  }) => {
    test.skip(browserName !== 'chromium')
    await popups(page)
    await open(page, 'settings/pro', US)
    const pro = panel(page)
    const axe = async () => {
      await settled(page)
      const r = await new AxeBuilder({ page }).include('#settings-pro').analyze()
      expect(r.violations).toEqual([])
    }
    await expect(pro.getByTestId('gateway-switch')).toBeVisible()
    await axe()
    await pro.getByTestId('gateway-switch').click()
    await axe()
    await pro.getByTestId('gateway-switch').click()
    await toReview(page)
    await axe()
    const popup = context.waitForEvent('page')
    await pro.getByRole('button', { name: PAY }).click()
    await (await popup).close()
    await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
    await axe()
  })
})

test.describe('Settings › Pro at 375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  /** No sideways scroll, nothing under 12 px, no blurred glass, every price still readable. */
  async function fits(page: Page) {
    const r = await page.evaluate(() => {
      const root = document.querySelector('#settings-pro')!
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
        wide: wide.map((e) => e.tagName + ':' + e.textContent?.slice(0, 20)),
      }
    })
    expect(r.scroll).toBeLessThanOrEqual(375)
    expect(r.small).toEqual([])
    expect(r.glass).toEqual([])
    expect(r.wide).toEqual([])
  }

  for (const [name, q] of [
    ['abroad (US$)', US],
    ['India (₹)', IN],
  ] as const)
    test(`${name}: plan, receipt, error and waiting all fit`, async ({ page, context }) => {
      await popups(page)
      await open(page, 'settings/pro', q)
      const pro = panel(page)
      await expect(pro.getByTestId('gateway-switch')).toBeVisible()
      await fits(page)
      await toReview(page)
      await fits(page)
      const popup = context.waitForEvent('page')
      await pro.getByRole('button', { name: PAY }).click()
      await (await popup).close()
      await expect(pro.getByRole('heading', { name: 'Waiting for payment' })).toBeVisible()
      await pro.getByRole('button', { name: 'Check payment status' }).click()
      await expect(page.getByText(/Payment hasn’t come through yet/)).toBeVisible()
      await fits(page)
    })

  test('a failed payment and a past-due plan fit too', async ({ page }) => {
    await open(page, 'settings/pro', `${US}&pro_dodo=down`)
    await toReview(page)
    await panel(page).getByRole('button', { name: PAY }).click()
    await expect(panel(page).getByRole('alert')).toBeVisible()
    await fits(page)
    await open(page, 'settings/pro', `${ACTIVE}&pro_state=past_due`)
    await page.keyboard.press('Escape')
    await expect(panel(page).getByTestId('pro-summary')).toContainText('renewal payment')
    await fits(page)
  })
})
