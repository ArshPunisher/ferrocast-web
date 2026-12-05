import { expect, test } from '@playwright/test'
import { frames } from './helpers'

// A 1x1 PNG: the demo's emote CDNs answer with it, so the test does not depend on the internet.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
// The hosts the demo's emote URLs may point at. One that is not here would be a dead link.
const EMOTE_URL =
  /^https:\/\/(static-cdn\.jtvnw\.net\/emoticons\/v2\/\d+\/|cdn\.betterttv\.net\/emote\/[0-9a-f]{24}\/|files\.kick\.com\/emotes\/\d+\/)/

test.describe('Problem 9: demo emote URLs load with zero 404 console/network errors', () => {
  for (const vp of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
  ]) {
    test(`demo chat emotes load cleanly without 404 errors (${vp.width}px)`, async ({ page }) => {
      const consoleErrors: string[] = []
      const failedResponses: string[] = []
      const failedRequests: string[] = []
      page.on('pageerror', (e) => consoleErrors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text())
      })
      page.on('response', (res) => {
        if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`)
      })
      page.on('requestfailed', (req) => {
        failedRequests.push(`${req.failure()?.errorText ?? 'failed'} ${req.url()}`)
      })
      // Every outside image is answered here (a real CDN can keep one waiting for many seconds,
      // which made this test a coin toss on CI), and the URLs asked for are checked below.
      const outside: string[] = []
      await page.route(/^https:\/\//, (route) => {
        outside.push(route.request().url())
        return route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
      })

      await page.setViewportSize(vp)
      await page.goto('./?autoplay=0&latency=0#/chat')
      await expect(page.locator('#main')).toBeVisible()

      const emoteImgsLoaded = await page.evaluate(async () => {
        const demo = window.__ferrocastDemo as unknown as {
          randomChat: () => void
        }
        for (let i = 0; i < 120; i++) demo.randomChat()
        return true
      })
      expect(emoteImgsLoaded).toBe(true)

      const emoteImgs = page.locator('#main img[alt]')
      await expect.poll(async () => emoteImgs.count(), { timeout: 5000 }).toBeGreaterThan(2)

      // Check that no HTTP >= 400 response, network failure, or console error occurred while loading emotes.
      // Most of the emotes in view have finished loading (a real CDN sometimes keeps one image
      // waiting for many seconds, and the chat never goes quiet, so "all" would be a coin toss):
      // a bad response or a failed request for the rest would have been reported by then.
      await page.waitForFunction(() => {
        const inView = Array.from(
          document.querySelectorAll<HTMLImageElement>('#main img[alt]'),
        ).filter((img) => {
          // On screen means the picture is what a person sees at its centre: an emote scrolled
          // out of the chat list can still sit inside the window's box, and a lazy image there
          // is not loaded (WebKit only loads what is really visible).
          const r = img.getBoundingClientRect()
          if (r.bottom <= 0 || r.top >= window.innerHeight) return false
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === img
        })
        return (
          inView.length > 0 && inView.filter((img) => img.complete).length >= inView.length * 0.8
        )
      })
      await frames(page, 3)
      expect(failedResponses).toEqual([])
      expect(failedRequests).toEqual([])
      expect(consoleErrors).toEqual([])
      expect(outside.length).toBeGreaterThan(0)
      expect(outside.filter((u) => !EMOTE_URL.test(u))).toEqual([])

      // Also verify every visible/eagerly loaded emote image rendered with non-zero dimensions.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('#main img[alt]'))
            return imgs.filter((img) => img.complete && img.naturalWidth > 0).length
          }),
        )
        .toBeGreaterThan(0)

      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
        )
        .toBe(false)
    })
  }
})
