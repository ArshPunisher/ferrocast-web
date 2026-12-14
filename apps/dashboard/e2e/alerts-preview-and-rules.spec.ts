// Checks the old rule editor made that the A2 editor lost and now has again: Preview as (a
// sample from the platform picked in Show alerts for; the toggles on the preview are gone, owner 6 Dec, and a hint when the event is off there), Restore default rules, and
// the note that a platform gets its own copy of a shared rule. Old specs: alerts-editor-2
// (one Preview as control), alerts-per-platform (preview of a platform the rule does not listen
// on), alerts-rule-truth (Kick gets its own copy), alerts-a1 (Restore the rest).

import { expect, test, type Page } from '@playwright/test'
import { demo, open } from './helpers'

const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })
const pickPlatform = async (page: Page, name: RegExp) => {
  await page.getByRole('combobox', { name: 'Show alerts for' }).click()
  await page.getByRole('listbox', { name: 'Show alerts for' }).getByRole('option', { name }).click()
}

test.describe('Preview as (the platform picked in Show alerts for)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the sample is from the platform in the list, with a caption; there are no platform toggles on the preview', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('button', { name: /^More test options/ }).click()
    await expect(page.getByTestId('sample-caption')).toHaveText('Simulated Twitch sample')
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-platform-test]')).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Preview as' })).toHaveCount(0)
    await pickPlatform(page, /^Kick/)
    await page.getByRole('button', { name: /^More test options/ }).click()
    await expect(page.getByTestId('sample-caption')).toHaveText('Simulated Kick sample')
    await page.keyboard.press('Escape')
  })

  test('previewing a platform the event is off on says so', async ({ page }) => {
    await open(page, 'alerts/follow')
    await pickPlatform(page, /^Kick/)
    await events(page)
      .getByRole('switch', { name: /Follow alerts/ })
      .click()
    await expect(events(page).getByRole('switch', { name: /Follow alerts/ })).not.toBeChecked()
    await expect(page.getByText(/off on Kick, so it will not play there/)).toBeVisible()
    await pickPlatform(page, /^Twitch/)
    await expect(page.getByText(/so it will not play there/)).toHaveCount(0)
  })

  test('a phone: no sideways scroll, and the platform list is a dropdown', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await expect(page.getByRole('combobox', { name: 'Show alerts for' })).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  })
})

test.describe('The platform in the list decides where Send goes', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  const captureTests = (page: Page) =>
    demo(
      page,
      `(d) => {
        const real = d.test.bind(d)
        window.__sent = []
        d.test = (b) => { window.__sent.push(b); return real(b) }
      }`,
    )
  const sent = (page: Page) =>
    page.evaluate(() => (window as unknown as { __sent: { platform?: string }[] }).__sent)

  test('with Twitch not connected, picking a connected platform in the list turns Send on', async ({
    page,
  }) => {
    await open(page, 'home')
    await demo(
      page,
      `(d) => {
        d.connectors.twitch = { ...d.connectors.twitch, state: 'off' }
        d.broadcastLive({ v: 1, type: 'status', data: { connectors: JSON.parse(JSON.stringify(d.connectors)) } })
      }`,
    )
    await page.evaluate(() => (location.hash = '#/alerts/follow'))
    await pickPlatform(page, /^Twitch/)
    await expect(page.getByRole('button', { name: 'Send to stream' })).toHaveCount(0)
    const connectLink = page.getByRole('link', { name: 'Connect to send' })
    await expect(connectLink).toBeVisible()
    await expect(connectLink).toHaveAccessibleDescription(/Twitch is not connected/)
    await pickPlatform(page, /^Kick/)
    await expect(page.getByRole('button', { name: 'Send to stream' })).toBeEnabled()
  })

  test('a look for Kick cannot be sent while Kick is not connected, whatever platform is listed', async ({
    page,
  }) => {
    await open(page, 'home')
    await page.evaluate(() => (location.hash = '#/alerts/follow'))
    await pickPlatform(page, /^Kick/)
    await events(page).getByRole('button', { name: 'Add look for Kick' }).click()
    await demo(
      page,
      `(d) => {
        d.connectors.kick = { ...d.connectors.kick, state: 'off' }
        d.broadcastLive({ v: 1, type: 'status', data: { connectors: JSON.parse(JSON.stringify(d.connectors)) } })
      }`,
    )
    await pickPlatform(page, /^All/)
    await expect(events(page).getByRole('button', { name: /Kick follow/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByRole('button', { name: 'Send to stream' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Connect to send' })).toBeVisible()
  })

  test('a custom rule that listens on several platforms sends as the one picked in the list', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: 'New rule' }).click()
    const dlg = page.getByRole('dialog', { name: 'New rule' })
    await dlg.getByLabel('Rule name').fill('Every sub')
    await dlg.getByLabel('Alert type').selectOption({ label: 'Sub, Resub, Member' })
    await dlg.getByRole('button', { name: 'Create rule' }).click()
    await expect(dlg).toHaveCount(0)
    await captureTests(page)
    await pickPlatform(page, /^Kick/)
    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect.poll(async () => (await sent(page)).length).toBe(1)
    expect((await sent(page))[0]!.platform).toBe('kick')
  })
})

test.describe('Restore default rules', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  const wipe = (page: Page) =>
    demo(
      page,
      `async (d) => {
        const hdr = { Authorization: 'Bearer demo-session' }
        const list = await (await d.fetch(d.base + '/api/v1/alert-rules', { headers: hdr })).json()
        for (const r of list)
          await d.fetch(d.base + '/api/v1/alert-rules/' + encodeURIComponent(r.id), { method: 'DELETE', headers: hdr })
      }`,
    )
  const ruleCount = (page: Page) => demo<unknown[]>(page, '(d) => d.rules').then((r) => r.length)

  test('with no rules, the button brings the starter rules back and the switches turn on', async ({
    page,
  }) => {
    await open(page, 'home')
    const starters = await ruleCount(page)
    await wipe(page)
    expect(await ruleCount(page)).toBe(0)
    await page.evaluate(() => (location.hash = '#/alerts'))
    await expect(events(page)).toBeVisible()
    await expect(events(page).getByRole('switch', { name: 'Follow alerts' })).not.toBeChecked()
    await page.getByRole('button', { name: 'Restore default rules' }).click()
    await expect(events(page).getByRole('switch', { name: 'Follow alerts' })).toBeChecked()
    expect(await ruleCount(page)).toBe(starters)
    // Nothing is missing any more: the button is gone.
    await expect(page.getByRole('button', { name: 'Restore default rules' })).toHaveCount(0)
  })

  test('when some rules fail, it says how many and Restore the rest tries those again', async ({
    page,
  }) => {
    await open(page, 'home')
    const starters = await ruleCount(page)
    await wipe(page)
    await demo(
      page,
      `(d) => d.addFault({ path: '/api/v1/alert-rules', method: 'POST', status: 500, message: 'Disk full', times: 2 })`,
    )
    await page.evaluate(() => (location.hash = '#/alerts'))
    await page.getByRole('button', { name: 'Restore default rules' }).click()
    await expect(page.getByText('Disk full').first()).toBeVisible()
    await expect(page.getByText(/2 starter rules couldn.t be restored/)).toBeVisible()
    await page.getByRole('button', { name: 'Restore the rest' }).click()
    await expect.poll(() => ruleCount(page)).toBe(starters)
    await expect(page.getByText(/starter rules? couldn.t be restored/)).toHaveCount(0)
  })

  test('with all the starter rules in place there is no button', async ({ page }) => {
    await open(page, 'alerts')
    await expect(events(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Restore default rules' })).toHaveCount(0)
  })
})

test.describe('a platform’s own copy of a shared rule', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('turning Follow off for Kick says Kick gets its own copy, and names it', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickPlatform(page, /^Kick/)
    await events(page)
      .getByRole('switch', { name: /Follow alerts/ })
      .click()
    await expect(page.getByText(/Kick gets its own copy of this rule/).first()).toBeVisible()
    await expect(page.getByText(/Follow \(Kick\)/).first()).toBeVisible()
    expect((await demo<{ name: string }[]>(page, '(d) => d.rules')).map((r) => r.name)).toContain(
      'Follow (Kick)',
    )
  })

  test('a switch on a rule only that platform uses says nothing about a copy', async ({ page }) => {
    await open(page, 'alerts')
    await pickPlatform(page, /^Twitch/)
    await events(page)
      .getByRole('switch', { name: /Bits alerts/ })
      .click()
    await expect(page.getByText(/alerts turned off/).first()).toBeVisible()
    await expect(page.getByText(/its own copy/)).toHaveCount(0)
  })
})
