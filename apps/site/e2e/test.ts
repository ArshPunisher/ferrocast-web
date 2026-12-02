// The site's browser tests: Playwright's `test` with the network closed. Every page asks
// Ferrocast's own servers a question when it loads (who is signed in; on Pricing, the live
// Pro price) and the tests wait for the network to go quiet, so a slow or blocked answer from
// a runner far from those servers held the first page of a run for a minute. Nothing here may
// depend on a server outside this machine: any request to another host fails at once, which
// is what a signed-out visitor who is offline gets (the page keeps "Sign in" and its listed
// prices). A spec can still `page.route` an address itself: a route on the page is tried
// before the one set here.
import { test as base } from '@playwright/test'

export * from '@playwright/test'

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) =>
      route.abort('connectionrefused'),
    )
    await use(context)
  },
})
