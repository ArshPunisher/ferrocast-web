// The alert editor as the owner chose it (design/alert-editor-v2/a2-top-tabs): the whole page
// width, every alert event listed on the left with its looks and an "Add look", the real-size
// preview in the middle, and the tabs Look, Text, Motion, Sound, When, Advanced on the right.

import { expect, test } from '@playwright/test'
import { open } from './helpers'

const EVENTS = [
  'Follow',
  'Sub',
  'Resub',
  'Gift',
  'Member',
  'Bits',
  'KICKs',
  'Jewels',
  'Tip',
  'Super Chat',
  'Raid',
  'Redeem',
]

test.describe('alert editor layout', () => {
  test('lists every alert event on the left, with its looks and Add look', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'designer/builtin.sparky-peeks')
    const list = page.getByRole('navigation', { name: 'Alert events' })
    await expect(list).toBeVisible()
    const names = await list.getByRole('button', { name: /^(?!Add look)/ }).allTextContents()
    for (const e of EVENTS)
      expect(
        names.some((n) => n.trim().startsWith(e)),
        `${e} is listed`,
      ).toBe(true)
    // No dropdown any more on a wide screen.
    await expect(page.getByRole('combobox', { name: 'Event' })).toHaveCount(0)
    // Picking an event shows that event's alert.
    await list.getByRole('button', { name: /^Bits/ }).click()
    await expect(page.getByRole('figure', { name: 'Bits alert preview' })).toBeVisible()
    await expect(list.getByRole('button', { name: /^Bits/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  test('Add look adds a look to the chosen event and selects it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'designer/builtin.sparky-peeks')
    const list = page.getByRole('navigation', { name: 'Alert events' })
    await list.getByRole('button', { name: /^Bits/ }).click()
    await list.getByRole('button', { name: 'Add look' }).click()
    // The new look is listed under its event, and it is the one open.
    await expect(list.getByRole('button', { name: /^Amount ≥ 500/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('the tabs are Look, Text, Motion, Sound, When, Advanced (nothing dropped)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'designer/builtin.sparky-peeks')
    const tabs = page.getByRole('tablist', { name: 'Inspector sections' }).getByRole('tab')
    await expect(tabs).toHaveText(['Look', 'Text', 'Motion', 'Sound', 'When', 'Advanced'])
    // The colours that had a Style tab sit in Look; custom CSS sits in Advanced; Text uses Font size (no S/M/L/XL).
    await tabs.nth(0).click()
    await expect(page.getByText('Name colour')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Background plate' })).toHaveCount(0)
    await tabs.nth(1).click()
    await expect(page.getByRole('slider', { name: 'Font size' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Font size value' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Size' })).toHaveCount(0)
    await tabs.nth(5).click()
    await expect(page.getByText('Custom CSS', { exact: true })).toBeVisible()
  })

  test('uses the whole page width, not a 1400px column', async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 1000 })
    await open(page, 'designer/builtin.sparky-peeks')
    const editor = page.getByRole('navigation', { name: 'Alert events' }).locator('xpath=../..')
    const box = (await editor.boundingBox())!
    expect(box.width).toBeGreaterThan(1500)
  })

  test('on a phone the event is a dropdown, as in the a2 phone design', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await open(page, 'designer/builtin.sparky-peeks')
    await expect(page.getByRole('combobox', { name: 'Event' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Alert events' })).toHaveCount(0)
  })
})
