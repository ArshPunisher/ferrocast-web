import { expect, test, type Page } from '@playwright/test'
import { demo, open, settled } from './helpers'

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const viewport of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile-375', width: 375, height: 812 },
] as const) {
  test.describe(`S4 & S5 Alerts per platform (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('renders connected platform rail without Facebook, explains YouTube absence, and fits viewport', async ({
      page,
    }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await expect(stage).toBeVisible()
      await settled(page)
      await expect.poll(() => noHorizontalOverflow(page)).toBe(true)

      const platformTabs = stage.getByRole('tablist', { name: 'Alert platforms' })
      await expect(platformTabs.getByRole('tab', { name: 'Twitch' })).toBeVisible()
      await expect(platformTabs.getByRole('tab', { name: 'YouTube' })).toBeVisible()
      await expect(platformTabs.getByRole('tab', { name: 'Kick' })).toBeVisible()
      await expect(platformTabs.getByRole('tab', { name: 'Tips' })).toBeVisible()
      await expect(platformTabs.getByRole('tab', { name: /Facebook/i })).toHaveCount(0)

      // YouTube: Member, Gifted members, Super Chat & Stickers, Jewels -- no new-subscriber row + (i)
      await platformTabs.getByRole('tab', { name: 'YouTube' }).click()
      const ytList = stage.getByRole('list', { name: 'YouTube events' })
      await expect(ytList.locator('[data-event-row]')).toHaveCount(4)
      await expect(ytList.getByText('Member', { exact: true })).toBeVisible()
      await expect(ytList.getByText('Gifted members')).toBeVisible()
      await expect(ytList.getByText('Super Chat & Stickers')).toBeVisible()
      await expect(ytList.getByText('Jewels')).toBeVisible()
      await expect(ytList.getByText('Follow')).toHaveCount(0)

      await stage.getByRole('button', { name: 'Why YouTube has no new-subscriber alert' }).click()
      await expect(page.getByText(/YouTube does not send live new-subscriber events/)).toBeVisible()
      await expect.poll(() => noHorizontalOverflow(page)).toBe(true)
    })

    test('clones platform toggles independently and edits multi-clause WhenBuilder + Look order', async ({
      page,
    }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await expect(stage).toBeVisible()

      // Switch to Kick -> verify KICKs -> toggle Kick Follow OFF without affecting Twitch Follow
      await stage.getByRole('tab', { name: 'Kick' }).click()
      const kickList = stage.getByRole('list', { name: 'Kick events' })
      await expect(kickList.getByText('KICKs')).toBeVisible()
      const kickFollow = stage.getByRole('switch', { name: 'Kick Follow alerts' })
      await expect(kickFollow).toHaveAttribute('aria-checked', 'true')
      await kickFollow.click()
      await expect(kickFollow).toHaveAttribute('aria-checked', 'false')

      await stage.getByRole('tab', { name: 'Twitch' }).click()
      await expect(stage.getByRole('switch', { name: 'Twitch Follow alerts' })).toHaveAttribute(
        'aria-checked',
        'true',
      )

      // Open Sub & Resub -> add two looks -> test Look reorder (`Move ... up`) -> edit Condition::All
      await stage.getByRole('list', { name: 'Twitch events' }).getByText('Sub & Resub').click()
      await stage.getByRole('button', { name: '+ Look' }).click()
      await stage.getByRole('tab', { name: 'When' }).click()

      const whenBuilder = stage.getByTestId('when-builder')
      await expect(whenBuilder).toBeVisible()
      await whenBuilder.getByRole('combobox', { name: 'Exact tier' }).selectOption('2')
      await whenBuilder.getByRole('button', { name: 'Add condition' }).click()
      await whenBuilder
        .getByRole('combobox', { name: 'Condition 2 rule' })
        .selectOption('months_at_least')
      await whenBuilder.getByLabel('Months').fill('12')

      // Add a second special look and move it to #1 so descending priority updates. The starter
      // "A year or more" look already sits at #1 and the first new look (named after the looks
      // that have a condition, so "Special look 2") under it, so the second ("Special look 3")
      // is moved up until nothing is above it.
      await whenBuilder.getByRole('button', { name: '+ Look' }).click()
      const moveUpBtn = whenBuilder.getByRole('button', { name: 'Move Special look 3 up' })
      const order = whenBuilder.locator('[data-when-order-id]')
      // Special look 3 starts third; each click moves it up one, so a click that does nothing
      // fails here instead of looping until the test times out.
      await expect(order.nth(2)).toContainText('Special look 3')
      await moveUpBtn.click()
      await expect(order.nth(1)).toContainText('Special look 3')
      await moveUpBtn.click()
      await expect(order.nth(0)).toContainText('Special look 3')
      await expect(moveUpBtn).toBeDisabled()

      await stage.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Alerts saved for this platform.')).toBeVisible()

      // Switch to YouTube and back cleanly, verify look order (Special look 3 first, then the
      // starter "A year or more", then the edited Special look 2) and Condition::All persist
      await stage.getByRole('tab', { name: 'YouTube' }).click()
      await stage.getByRole('tab', { name: 'Twitch' }).click()
      await stage.getByRole('list', { name: 'Twitch events' }).getByText('Sub & Resub').click()
      await stage.getByRole('tab', { name: 'When' }).click()
      const reloadedWhen = stage.getByTestId('when-builder')
      const rows = reloadedWhen.locator('[data-when-order-id]')
      await expect(rows.nth(0)).toContainText('Special look 3')
      await expect(rows.nth(1)).toContainText('A year or more')
      await expect(rows.nth(2)).toContainText('Special look 2')
      await rows.nth(2).getByRole('button').first().click()
      await expect(reloadedWhen.getByRole('combobox', { name: 'Exact tier' })).toHaveValue('2')
      await expect(reloadedWhen.getByLabel('Months')).toHaveValue('12')
      await expect.poll(() => noHorizontalOverflow(page)).toBe(true)
    })

    test('keeps Test local to editor, sends via Send to stream, and clears queue cleanly', async ({
      page,
    }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await expect(stage).toBeVisible()

      // Clear any waiting items first
      await stage.getByRole('button', { name: /Clear queue/ }).click()

      const readQueue = async () =>
        demo(
          page,
          `async (d) => (await d.fetch(d.base + '/api/v1/queue', { headers: { Authorization: 'Bearer demo-session' } })).json()`,
        ) as Promise<{ playing: unknown; waiting: unknown[] }>

      // Counts the calls that raise a stream test alert (what Send to stream does), so a request
      // that starts late cannot slip past the queue reads below.
      await demo(
        page,
        `(d) => { const real = d.test.bind(d); window.__streamTests = 0; d.test = (b) => { window.__streamTests += 1; return real(b) } }`,
      )
      const streamTests = () =>
        page.evaluate(() => (window as unknown as { __streamTests: number }).__streamTests)

      const before = await readQueue()
      await stage.getByRole('button', { name: 'Test', exact: true }).click()
      await settled(page)
      const afterLocalTest = await readQueue()
      // Test is the editor's own preview: nothing starts playing on stream and nothing waits.
      expect(afterLocalTest.playing).toEqual(before.playing)
      expect(afterLocalTest.waiting.length).toBe(before.waiting.length)
      expect(await streamTests()).toBe(0)

      // Send two stream tests so one sits waiting, then clear the queue
      await stage.getByRole('button', { name: 'Send to stream' }).click()
      await expect.poll(streamTests).toBe(1)
      // The queue does take an alert (it plays), and a second one waits behind it.
      await expect.poll(async () => (await readQueue()).playing).not.toEqual(before.playing)
      await stage.getByRole('button', { name: 'Send to stream' }).click()
      await expect.poll(async () => (await readQueue()).waiting.length).toBeGreaterThanOrEqual(1)

      await stage.getByRole('button', { name: /Clear queue/ }).click()
      await expect.poll(async () => (await readQueue()).waiting.length).toBe(0)
    })
  })
}

test('keeps old Alerts and Designer screens reachable until part 9 and restores empty rules on S4', async ({
  page,
}) => {
  await open(page, 'alerts/legacy')
  await expect(page.getByRole('navigation', { name: 'Alert rules' })).toBeVisible()

  await open(page, 'designer/builtin.molten-plate')
  await expect(page.getByRole('tab', { name: 'Look' })).toBeVisible()

  await demo(
    page,
    `async (d) => {
      const hdr = { Authorization: 'Bearer demo-session' }
      const list = await (await d.fetch(d.base + '/api/v1/alert-rules', { headers: hdr })).json()
      for (const r of list) {
        await d.fetch(d.base + '/api/v1/alert-rules/' + encodeURIComponent(r.id), {
          method: 'DELETE',
          headers: hdr,
        })
      }
    }`,
  )
  await open(page, 'alerts')
  await expect(page.getByRole('heading', { name: 'No alert rules' })).toBeVisible()
  await page.getByRole('button', { name: 'Restore default rules' }).click()
  await expect(page.getByRole('heading', { name: 'No alert rules' })).toBeHidden()
  await expect(page.getByRole('tablist', { name: 'Alert platforms' })).toBeVisible()
})
