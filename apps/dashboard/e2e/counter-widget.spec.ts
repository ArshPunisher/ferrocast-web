import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addFromPanel, demo, layoutSettled, noMotion, open, settled } from './helpers'

const inspector = (page: Page) => page.locator('aside[aria-label="Inspector"]')
const counter = (page: Page) => page.locator('[data-overlay-preview] .fc-w-counter')
const number = (page: Page) => counter(page).locator('.fc-counter-value')
const choose = (page: Page, group: string, name: string) =>
  inspector(page)
    .getByRole('radiogroup', { name: group, exact: true })
    .getByText(name, { exact: true })
    .click()

/** The demo's overlay with a Counter added from the Add panel. */
async function addCounter(page: Page, query?: string) {
  await open(page, 'overlays/ov-main', query)
  await addFromPanel(page, /^Counter\b/)
  await expect(inspector(page).getByRole('heading', { name: 'Counter', level: 2 })).toBeVisible()
}

test.describe('Counter widget', () => {
  test('is in the Add list and starts as Followers: live numbers, one total on the canvas', async ({
    page,
  }) => {
    await addCounter(page)
    const ins = inspector(page)
    await expect(ins.getByTestId('counter-row-twitch')).toContainText('1,904')
    await expect(ins.getByTestId('counter-row-youtube')).toContainText('4,250')
    await expect(ins.getByTestId('counter-row-youtube')).toContainText('rounded')
    await expect(ins.getByTestId('counter-row-kick')).toContainText('since connected')
    await expect(ins.getByTestId('counter-total')).toHaveText('6,177')
    await expect(number(page)).toHaveText('6,177')
    await expect(counter(page).locator('.fc-counter-label')).toHaveText('Followers')
  })

  test('explains each platform’s limits behind a small (i), in plain words', async ({ page }) => {
    await addCounter(page)
    const tip = inspector(page).getByRole('button', { name: 'About YouTube numbers' })
    await tip.focus()
    await expect(page.getByRole('tooltip')).toContainText('YouTube rounds big numbers')
    await page.keyboard.press('Escape')
    await inspector(page).getByRole('button', { name: 'About Twitch numbers' }).focus()
    await expect(page.getByRole('tooltip')).toContainText('Subs need Affiliate or Partner')
    await page.keyboard.press('Escape')
    await inspector(page).getByRole('button', { name: 'About Kick numbers' }).focus()
    await expect(page.getByRole('tooltip')).toContainText('since you connected')
  })

  test('the editor’s preview says what is rounded or counted since connected', async ({ page }) => {
    await addCounter(page)
    await expect(counter(page).locator('.fc-counter-note')).toHaveText([
      'YouTube rounds big numbers.',
      'Kick followers: counted since connected.',
    ])
  })

  test('the notes stay inside the Counter’s own box, clear of its number and of other widgets', async ({
    page,
  }) => {
    await addCounter(page)
    const notes = counter(page).locator('.fc-counter-notes')
    await expect(notes).toBeVisible()
    const rect = (loc: ReturnType<typeof counter>) =>
      loc.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { l: r.left, t: r.top, r: r.right, b: r.bottom }
      })
    const box = await rect(counter(page))
    const n = await rect(notes)
    expect(n.l).toBeGreaterThanOrEqual(box.l - 1)
    expect(n.r).toBeLessThanOrEqual(box.r + 1)
    expect(n.t).toBeGreaterThanOrEqual(box.t - 1)
    expect(n.b).toBeLessThanOrEqual(box.b + 1)
    const v = await rect(number(page))
    expect(v.b).toBeLessThanOrEqual(n.t + 1)
    // No other widget on the Stage is under the notes.
    const others = page.locator('[data-overlay-preview] .fc-w').filter({
      hasNot: page.locator('.fc-counter-notes'),
    })
    for (const o of await others.all()) {
      const r = await rect(o)
      const apart = r.r <= n.l || r.l >= n.r || r.b <= n.t || r.t >= n.b
      expect(apart, 'a widget lies under the notes').toBe(true)
    }
  })

  test('Paid subs adds up Twitch and Kick subscribers and leaves YouTube out', async ({ page }) => {
    await addCounter(page)
    const ins = inspector(page)
    await choose(page, 'What to count', 'Paid subs')
    await expect(ins.getByTestId('counter-total')).toHaveText('128')
    await expect(number(page)).toHaveText('128')
    await expect(counter(page).locator('.fc-counter-label')).toHaveText('Subscribers')
    await expect(ins.getByTestId('counter-row-youtube')).toContainText('Not counted')
    await expect(ins.getByRole('switch', { name: 'Count YouTube' })).toBeDisabled()
  })

  test('switching a platform off makes a custom count; the last one stays on', async ({ page }) => {
    await addCounter(page)
    const ins = inspector(page)
    await ins.getByRole('switch', { name: 'Count YouTube' }).click()
    await expect(ins.getByTestId('counter-total')).toHaveText('1,927')
    await expect(number(page)).toHaveText('1,927')
    await expect(
      ins.getByRole('radiogroup', { name: 'What to count' }).getByRole('radio', { name: 'Custom' }),
    ).toBeChecked()
    // Custom adds the choice of what to count.
    await ins.getByRole('switch', { name: 'Paid subs', exact: true }).click()
    await expect(ins.getByTestId('counter-total')).toHaveText('2,055')
    await ins.getByRole('switch', { name: 'Count Twitch' }).click()
    await expect(ins.getByRole('switch', { name: 'Count Kick' })).toBeDisabled()
  })

  test('Look: the four looks, a label, a goal and the theme change the canvas', async ({
    page,
  }) => {
    await addCounter(page)
    const ins = inspector(page)
    await ins
      .getByRole('radiogroup', { name: 'Counter settings' })
      .getByText('Look', { exact: true })
      .click()
    for (const [name, look] of [
      ['Pill', 'compact_pill'],
      ['Flip', 'flip'],
      ['Platforms', 'per_platform'],
      ['Big number', 'big_number'],
    ] as const) {
      await choose(page, 'Look', name)
      await expect(counter(page)).toHaveAttribute('data-look', look)
    }
    await choose(page, 'Look', 'Platforms')
    await expect(counter(page).locator('.fc-counter-part')).toHaveCount(3)

    await ins.getByLabel('Label', { exact: true }).fill('Community')
    await expect(counter(page).locator('.fc-counter-label')).toHaveText('Community')
    await ins.getByLabel('Label', { exact: true }).fill('')
    await expect(counter(page).locator('.fc-counter-label')).toBeHidden()

    await ins.getByRole('switch', { name: 'Show a goal' }).click()
    await expect(counter(page).locator('.fc-counter-goal')).toHaveText('of 6,200')
    await ins.getByLabel('Goal', { exact: true }).fill('10000')
    await expect(counter(page).locator('.fc-counter-goal')).toHaveText('of 10,000')
    await ins.getByLabel('Theme').selectOption({ label: 'Daylight' })
    await expect(counter(page)).toHaveAttribute('data-theme', 'daylight')
  })

  test('Motion: roll, pop or none; a live follow moves the numbers at once', async ({ page }) => {
    await addCounter(page)
    const ins = inspector(page)
    await ins
      .getByRole('radiogroup', { name: 'Counter settings' })
      .getByText('Motion', { exact: true })
      .click()
    await expect(ins.getByRole('radio', { name: 'Roll' })).toBeChecked()
    await choose(page, 'On a new one', 'None')
    await expect(ins.getByRole('radio', { name: 'None' })).toBeChecked()
    await ins
      .getByRole('radiogroup', { name: 'Counter settings' })
      .getByText('Count', { exact: true })
      .click()

    // A follow that happens on Twitch while the editor is open.
    await demo(page, `(d) => d.injectSample('follow', 'twitch', 'live')`)
    await expect(ins.getByTestId('counter-total')).toHaveText('6,178')
    await expect(ins.getByTestId('total-twitch-followers')).toHaveText('1,905')
    // A test alert is not a real follower.
    await demo(page, `(d) => d.injectSample('follow', 'twitch', 'test')`)
    await expect(ins.getByTestId('counter-total')).toHaveText('6,178')
  })

  test('it saves with the overlay and the saved overlay still has the counter and its settings', async ({
    page,
  }) => {
    await addCounter(page)
    const ins = inspector(page)
    await choose(page, 'What to count', 'Paid subs')
    await ins
      .getByRole('radiogroup', { name: 'Counter settings' })
      .getByText('Look', { exact: true })
      .click()
    await choose(page, 'Look', 'Flip')
    await page
      .getByTestId('overlay-status-bar')
      .getByRole('button', { name: 'Save', exact: true })
      .click()
    await expect(page.getByText('Overlay saved. Your stream updates by itself.')).toBeVisible()
    const saved = await page.evaluate(async () => {
      const d = window.__ferrocastDemo!
      const res = await d.fetch('/api/v1/overlays', {
        headers: { authorization: 'Bearer demo-session' },
      })
      const list = (await res.json()) as {
        id: string
        widgets: { kind: string; config: Record<string, unknown> }[]
      }[]
      return list.find((o) => o.id === 'ov-main')!.widgets.find((w) => w.kind === 'counter')!.config
    })
    expect(saved).toMatchObject({ preset: 'paid_subs', look: 'flip', motion: 'roll' })
  })

  test('keyboard: the segmented choices move with the arrow keys and every control has a name', async ({
    page,
  }) => {
    await addCounter(page)
    const ins = inspector(page)
    await ins.getByRole('radio', { name: 'Followers' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(ins.getByRole('radio', { name: 'Paid subs' })).toBeChecked()
    await expect(number(page)).toHaveText('128')
    // Every switch and button in the settings has an accessible name.
    const unnamed = await ins.evaluate(
      (root) =>
        [...root.querySelectorAll('button, input, select')].filter(
          (el) =>
            !(
              el.getAttribute('aria-label') ||
              el.getAttribute('aria-labelledby') ||
              (el as HTMLInputElement).labels?.length ||
              el.textContent?.trim()
            ),
        ).length,
    )
    expect(unnamed).toBe(0)
  })

  test('loading, empty and error states', async ({ page }) => {
    // Loading: skeletons while the numbers are on their way.
    await addCounter(page, 'autoplay=0&latency=900')
    await expect(inspector(page).locator('.fc-skeleton').first()).toBeVisible()
    await expect(inspector(page).getByTestId('counter-total')).toHaveText('6,177')
    await expect(inspector(page).locator('.fc-skeleton')).toHaveCount(0)

    // Empty: nothing connected says so for each platform, with a way to connect.
    await demo(
      page,
      `(d) => { d.disconnect('twitch'); d.disconnect('youtube'); d.disconnect('kick') }`,
    )
    const ins = inspector(page)
    await expect(ins.getByTestId('counter-total')).toHaveText('—')
    await expect(ins.getByRole('link', { name: 'Connect' })).toHaveCount(3)
    // The Stage draws sample numbers (preview only) and the notes say nothing is connected.
    await expect(number(page)).toHaveText('7,400')
    await expect(counter(page).locator('.fc-counter-note').first()).toContainText('isn’t connected')
  })

  test('an engine error says what happened and Try again recovers', async ({ page }) => {
    await open(page, 'overlays/ov-main')
    await demo(
      page,
      `(d) => d.addFault({ path: '/api/v1/channel-totals', status: 503, times: 1, code: 'engine_busy', message: 'The engine is busy.', hint: 'Try again in a moment.' })`,
    )
    await addFromPanel(page, /^Counter\b/)
    const ins = inspector(page)
    const alert = ins.getByRole('alert')
    await expect(alert).toContainText('The engine is busy.')
    await alert.getByRole('button', { name: 'Try again' }).click()
    await expect(ins.getByTestId('counter-total')).toHaveText('6,177')
    await expect(alert).toHaveCount(0)
  })
})

test.describe('Counter widget accessibility', () => {
  for (const scheme of ['dark', 'light'] as const) {
    test(`the settings have no serious problems on every tab (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await addCounter(page)
      await noMotion(page)
      for (const tab of ['Count', 'Look', 'Motion']) {
        await inspector(page)
          .getByRole('radiogroup', { name: 'Counter settings' })
          .getByText(tab, { exact: true })
          .click()
        await layoutSettled(page)
        await settled(page)
        const r = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .exclude('[data-overlay-preview]')
          .analyze()
        const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(
          bad.map(
            (v) =>
              `${tab} ${v.id}: ${v.nodes
                .map((n) => n.target.join(' '))
                .slice(0, 3)
                .join(' | ')}`,
          ),
        ).toEqual([])
      }
    })
  }
})
