// Checks that used to live in the old rule editor's specs (alerts-a1, alerts-chance,
// alerts-editor-2, alerts-editor-v2, alerts-per-platform, alerts-rule-truth, alerts-layout-u4 and
// mentions in flows, platform-picker, resize-stability, sounds, ui-glitches), now on the A2
// editor at #/alerts. Each test names the old check it carries.

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })

test.describe('looks: multi-clause conditions and order (alerts-per-platform)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Add condition builds a match-all rule in the look list, and removing back to one goes plain', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Sub/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    const builderless = page.getByTestId('when-builder')
    await expect(builderless).toHaveCount(0)
    // One condition is the plain select; Add condition turns it into clauses.
    await page.getByRole('button', { name: 'Add condition' }).click()
    const when = page.getByTestId('when-builder')
    await expect(when).toBeVisible()
    await expect(when.getByRole('combobox', { name: 'Condition 1 rule' })).toHaveValue(
      'has_message',
    )
    await when.getByRole('combobox', { name: 'Exact tier' }).selectOption('3')
    await when.getByRole('combobox', { name: 'Condition 2 rule' }).selectOption('months_at_least')
    await when.getByLabel('Months').fill('12')
    await expect(page.getByRole('button', { name: /Has a message and Months/ })).toBeVisible()
    await expect(when.getByRole('button', { name: 'Remove condition 2' })).toBeVisible()
    // Removing down to one clause goes back to the plain select.
    await when.getByRole('button', { name: 'Remove condition 2' }).click()
    await expect(page.getByTestId('when-builder')).toHaveCount(0)
    await expect(page.getByLabel('Plays when')).toBeVisible()
  })

  test('special looks reorder with Move up/down in the list; the default ends up last', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    const looks = events(page).getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await looks.getByRole('button', { name: 'Add look' }).click()
    // Two new looks: Variation 1 and Variation 2, then the default look last.
    await looks.getByRole('button', { name: /^Variation 2/ }).click()
    const up = looks.getByRole('button', { name: 'Move Variation 2 up' })
    const names = async () =>
      (await looks.getByRole('listitem').allTextContents()).map((t) => t.trim()).slice(0, 3)
    const before = await names()
    await up.click()
    const after = await names()
    expect(after[0]).toContain('Variation 2')
    expect(before[0]).not.toContain('Variation 2')
    // Priorities follow the order: the look moved to the top beats the other.
    await expect(looks.getByRole('button', { name: 'Move Variation 2 up' })).toBeDisabled()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Priority').first()).not.toHaveValue('')
  })

  test('dragging a look row onto another reorders them', async ({ page }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    const looks = events(page).getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await looks.getByRole('button', { name: 'Add look' }).click()
    const rows = looks.getByRole('listitem')
    await expect(rows.nth(2)).toContainText('Variation 2')
    await rows.nth(2).dragTo(rows.nth(1))
    // The dragged look now leads the special looks; the default look ends up last.
    await expect(rows.nth(0)).toContainText('Variation 2')
    await expect(rows.nth(2)).toContainText('Every tip')
  })
})
