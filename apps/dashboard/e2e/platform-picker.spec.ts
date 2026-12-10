// Platform choice in the alert editor (the owner's mock of 6 Dec): a "Show alerts for" dropdown
// with each platform's mark and alert count, platform marks beside every event, and an "Only on"
// choice per look (so Kick subs can have their own look; other platforms keep the default).

import { expect, test } from '@playwright/test'
import { open } from './helpers'

const DESIGN = 'designer/builtin.sparky-peeks'

test.describe('platform choice in the alert editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test('the dropdown lists the platforms with their alert counts', async ({ page }) => {
    await open(page, DESIGN)
    const trigger = page.getByRole('combobox', { name: 'Show alerts for' })
    await expect(trigger).toContainText('All platforms')
    await trigger.click()
    const options = page.getByRole('listbox', { name: 'Show alerts for' }).getByRole('option')
    await expect(options).toHaveText([
      /All platforms12 alerts/,
      /YouTube4/,
      /Twitch7/,
      /Kick4/,
      /Facebook0/,
      /Tip page1/,
    ])
  })

  test('picking Kick shows only what Kick can fire, and it is remembered', async ({ page }) => {
    await open(page, DESIGN)
    const list = page.getByRole('navigation', { name: 'Alert events' })
    await page.getByRole('combobox', { name: 'Show alerts for' }).click()
    await page.getByRole('option', { name: /^Kick/ }).click()
    const names = await list.locator(':scope > ul > li > div > button').allTextContents()
    expect(names.map((n) => n.replace(/(Twitch|YouTube|Kick|Tip)+$/, '').trim())).toEqual([
      'Follow',
      'Sub',
      'Gift',
      'KICKs',
    ])
    // The open event is one Kick has, and every event shows where it can fire.
    await expect(list.getByRole('button', { name: /^Follow/ })).toBeVisible()
    await expect(list.getByRole('button', { name: /^Raid/ })).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('combobox', { name: 'Show alerts for' })).toContainText('Kick')
    await expect(list.getByRole('button', { name: /^Raid/ })).toHaveCount(0)
  })

  test('Facebook says it has no alerts; the keyboard works the dropdown', async ({ page }) => {
    await open(page, DESIGN)
    const trigger = page.getByRole('combobox', { name: 'Show alerts for' })
    await trigger.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('listbox', { name: 'Show alerts for' })).toBeVisible()
    // All, YouTube, Twitch, Kick, Facebook
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox', { name: 'Show alerts for' })).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(trigger).toContainText('Facebook')
    await expect(page.getByText('Facebook sends chat only, no alerts yet.')).toBeVisible()
    await trigger.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox', { name: 'Show alerts for' })).toHaveCount(0)
  })

  test('every event shows the platforms it comes from', async ({ page }) => {
    await open(page, DESIGN)
    const list = page.getByRole('navigation', { name: 'Alert events' })
    const marks = async (event: RegExp) =>
      list
        .locator(':scope > ul > li > div > button', { hasText: event })
        .first()
        .locator('[data-testid=event-platforms] > [aria-label]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    await expect.poll(() => marks(/^Follow/)).toEqual(['Twitch', 'Kick'])
    await expect.poll(() => marks(/^Super Chat/)).toEqual(['YouTube'])
    await expect.poll(() => marks(/^Tip/)).toEqual(['Tip'])
  })

  test('Only on: a Kick look for subs, other platforms fall back to the default', async ({
    page,
  }) => {
    await open(page, DESIGN)
    const list = page.getByRole('navigation', { name: 'Alert events' })
    await page.getByRole('combobox', { name: 'Show alerts for' }).click()
    await page.getByRole('option', { name: /^Kick/ }).click()
    await list.getByRole('button', { name: /^Sub/ }).click()
    // Add look under Kick makes a look for Kick.
    await list.getByRole('button', { name: 'Add look for Kick' }).click()
    // The looks are listed under the event on the left.
    const chips = list
    await expect(chips.getByRole('button', { name: /Kick sub/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      chips.getByRole('button', { name: /Kick sub/ }).locator('[aria-label]'),
    ).toHaveAccessibleName('Kick')
    await expect(
      list.getByRole('button', { name: /Kick sub/ }).locator('[aria-label]'),
    ).toHaveAccessibleName('Kick')
    await page.getByRole('tab', { name: 'When' }).click()
    const only = page.getByRole('radiogroup', { name: 'Only on' })
    await expect(only.getByRole('radio', { name: 'Kick' })).toBeChecked()
    await expect(only.getByRole('radio', { name: 'All' })).not.toBeChecked()
    // Sub is Twitch or Kick: those are the choices.
    await expect(only.getByRole('radio')).toHaveCount(3)
    await expect(
      page.getByText(/plays only for Kick subs. Other platforms fall back to/),
    ).toBeVisible()
    // Back to All: the look needs its own condition to play, and the mark goes.
    await only.getByText('All', { exact: true }).click()
    await expect(only.getByRole('radio', { name: 'All' })).toBeChecked()
    // (A sub has no amount to be at least: its own condition is the event's first one, a tier.)
    await expect(page.getByLabel('Amount', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: 'Condition 1 rule' })).toBeVisible()
    await expect(
      page.getByText('This look plays on every platform when its condition matches.'),
    ).toBeVisible()
    // Twitch: its own look, with an Amount too.
    await only.getByText('Twitch', { exact: true }).click()
    await expect(
      chips.getByRole('button', { name: /Kick sub/ }).locator('[aria-label]'),
    ).toHaveAccessibleName('Twitch')
  })

  test('on a phone the platform and the event are two dropdowns', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await open(page, DESIGN)
    const platform = page.getByRole('combobox', { name: 'Show alerts for' })
    await platform.selectOption({ label: 'Kick (4)' })
    const options = await page
      .getByRole('combobox', { name: 'Event' })
      .locator('option')
      .allTextContents()
    expect(options.map((o) => o.replace(/ \(.*\)$/, ''))).toEqual([
      'Follow',
      'Sub',
      'Gift',
      'KICKs',
      '+ New rule',
    ])
  })
})
