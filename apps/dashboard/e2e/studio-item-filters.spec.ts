import { expect, test, type Page } from '@playwright/test'
import { mountMockStudio } from './studio-mock'

// Per-picture filters ("This picture only" / "Everywhere this source is used" + (i)) in the Studio desk, verified at
// desktop (1280×800) and phone (375×812) widths against mocked Studio engine endpoints so the
// test runs hermetically in CI without a live desktop app.

async function openCameraFilters(page: Page, mobile: boolean) {
  await page.goto('./#/studio/golive')
  if (mobile) {
    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Sources', { exact: true })
      .click()
  }
  await page.getByRole('button', { name: 'Camera', exact: true }).click()
  await page.getByRole('button', { name: 'Settings of Camera' }).click()
  const drawer = page.getByRole('complementary', { name: 'Camera settings' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('tab', { name: 'Filters' }).click()
  return drawer
}

test.describe('studio item filters', () => {
  for (const [name, size] of [
    ['desktop 1280px', { width: 1280, height: 800 }],
    ['phone 375px', { width: 375, height: 812 }],
  ] as const) {
    test(`${name}: scope line, switch and (i) fit, and the switch asks for its own copy`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      const { errors, scopeCalls } = await mountMockStudio(page)
      const drawer = await openCameraFilters(page, size.width < 500)
      const line = drawer.getByTestId('filter-scope')
      await expect(line).toContainText('Everywhere this source is used')
      await drawer.getByRole('button', { name: 'About these filters' }).click()
      await expect(page.getByText(/Sound filters are always shared/).last()).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('switch', { name: 'This picture only' })).toHaveAttribute(
        'aria-checked',
        'false',
      )
      await page.getByRole('switch', { name: 'This picture only' }).click()
      await expect.poll(() => scopeCalls).toEqual([true])
      await expect(line).toContainText('This picture only')
      await expect(page.getByRole('switch', { name: 'This picture only' })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      await expect(page.getByRole('switch', { name: 'This picture only' })).toBeEnabled()
      // Nothing overflows sideways.
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
        )
        .toBe(false)
      await page.screenshot({ path: `test-results/item-filters-${size.width}.png` })
      expect(errors).toEqual([])
    })
  }
})
