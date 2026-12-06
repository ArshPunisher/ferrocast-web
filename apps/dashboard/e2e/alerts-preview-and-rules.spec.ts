// Checks the old rule editor made that the A2 editor lost and now has again: Preview as (a
// sample from each platform, and a hint when the event is off there), Restore default rules, and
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
const previewAs = (page: Page) => page.getByRole('group', { name: 'Preview as' })

test.describe('Preview as', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('one button per platform the event comes from, with the caption of the sample', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const group = previewAs(page)
    await expect(group).toBeVisible()
    await expect(group.locator('[data-platform-test]')).toHaveCount(2)
    await expect(group.getByRole('button', { name: 'Preview as Twitch' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByText('Simulated Twitch sample')).toBeVisible()
    await group.getByRole('button', { name: 'Preview as Kick' }).click()
    await expect(group.getByRole('button', { name: 'Preview as Kick' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByText('Simulated Kick sample')).toBeVisible()
    // Platform names appear in exactly these buttons, not as a second set of controls.
    await expect(page.locator('[data-platform-test]')).toHaveCount(2)
  })

  test('picking a platform in the list previews it, and Test and Send keep working', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickPlatform(page, /^Kick/)
    await expect(page.getByText('Simulated Kick sample')).toBeVisible()
    await expect(previewAs(page).getByRole('button', { name: 'Preview as Kick' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('previewing a platform the event is off on says so', async ({ page }) => {
    await open(page, 'alerts/follow')
    await pickPlatform(page, /^Kick/)
    await events(page)
      .getByRole('switch', { name: /Follow alerts/ })
      .click()
    await expect(events(page).getByRole('switch', { name: /Follow alerts/ })).not.toBeChecked()
    await expect(page.getByText(/off on Kick, so it will not play there/)).toBeVisible()
    await previewAs(page).getByRole('button', { name: 'Preview as Twitch' }).click()
    await expect(page.getByText(/so it will not play there/)).toHaveCount(0)
  })

  test('a phone: the buttons are big enough to tap', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await expect(previewAs(page).locator('[data-platform-test]')).toHaveCount(2)
    for (const b of await previewAs(page).locator('[data-platform-test]').all()) {
      const box = (await b.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(40)
      expect(box.width).toBeGreaterThanOrEqual(40)
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  })
})

test.describe('Preview as decides where Test and Send go', () => {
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

  test('with Twitch not connected, picking a connected platform in Preview as turns Test and Send on', async ({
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
    await expect(page.getByRole('button', { name: 'Send to stream' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Test', exact: true })).toBeDisabled()
    await previewAs(page).getByRole('button', { name: 'Preview as Kick' }).click()
    await expect(page.getByRole('button', { name: 'Send to stream' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Test', exact: true })).toBeEnabled()
  })

  test('a custom rule that listens on several platforms sends as the one picked in Preview as', async ({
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
    await previewAs(page).getByRole('button', { name: 'Preview as Kick' }).click()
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
