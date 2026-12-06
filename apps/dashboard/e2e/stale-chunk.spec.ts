import { expect, test } from '@playwright/test'

// The app can be rebuilt or updated while a window is open: the window still holds the old page,
// whose code asks for a screen file under its old name, and that file no longer exists. That must
// heal itself (the reloaded page knows the new names), not show an error.
//
// The old page is simulated by renaming the Settings file inside the main script on the first
// load only; the reload then gets the true names, as a real update would give.
async function pretendThisPageIsOld(page: import('@playwright/test').Page, always = false) {
  let loads = 0
  await page.route(/\/assets\/main-[^/]*\.js$/, async (route) => {
    loads++
    const res = await route.fetch()
    const body = await res.text()
    const old = always || loads === 1
    await route.fulfill({
      response: res,
      body: old ? body.replace(/Settings-([A-Za-z0-9_-]+)\.js/g, 'Settings-GONE.js') : body,
      headers: { ...res.headers(), 'cache-control': 'no-store' },
    })
  })
  return () => loads
}

test.describe('a screen file that vanished under an open window', () => {
  test('the dashboard reloads once by itself and the screen opens', async ({ page }) => {
    const loads = await pretendThisPageIsOld(page)
    await page.goto('./?autoplay=0&latency=0#/settings')
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible({
      timeout: 15_000,
    })
    expect(loads()).toBe(2)
    await expect(page.getByText('This screen couldn’t open.')).toHaveCount(0)
  })

  test('when the file stays gone it reloads once, then says so instead of looping', async ({
    page,
  }) => {
    const loads = await pretendThisPageIsOld(page, true)
    await page.goto('./?autoplay=0&latency=0#/settings')
    await expect(page.getByText('This screen couldn’t open.')).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1500)
    // The first load and the one reload: no endless reloading.
    expect(loads()).toBe(2)
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
  })
})
