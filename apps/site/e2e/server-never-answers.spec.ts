import { API_ORIGIN } from '../src/data/api'
import { expect, test } from './test'

// A first page load took 35 to 60 seconds in CI: the header asks the API host who is signed in,
// and that request had no time limit, so when the runner's first connection to the host was slow
// the page never went quiet. No server's answer may hold a page: here the API host and the price
// server accept the connection and then say nothing, ever.
test('a page goes quiet and stays usable when Ferrocast’s servers never answer', async ({
  page,
}) => {
  const silent: string[] = []
  const hold = (route: { request: () => { url: () => string } }) => {
    silent.push(route.request().url())
  }
  await page.route(`${API_ORIGIN}/**`, hold)
  await page.route('https://ferrocast-relay.clearcraftlabs.com/**', hold)

  // The two limits are 5 s (who is signed in) and 4 s (prices); 15 s is far above both.
  await page.goto('/pricing/', { waitUntil: 'networkidle', timeout: 15_000 })

  expect(silent.some((u) => u.startsWith(`${API_ORIGIN}/v1/account`))).toBe(true)
  // Signed out and offline looks like this: "Sign in" stays, and the listed prices stay.
  await expect(page.locator('[data-acct]')).toHaveAttribute('href', '/login/')
  await expect(page.locator('[data-live-price="inr-monthly"]')).toHaveText('₹399')
})
