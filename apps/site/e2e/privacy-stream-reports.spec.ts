import { expect, test } from './test'

// Opt-in stream reports: the privacy policy says what one holds, what it never holds, how long it
// is kept and how to turn it off, and no page still promises that nothing is ever counted.

test.describe('privacy policy: stream reports', () => {
  test('has a section with the facts', async ({ page }) => {
    await page.goto('/privacy/')
    await expect(page.locator('h2#stream-reports')).toHaveText('Stream reports')
    const text = await page.locator('article.prose').innerText()
    const from = text.indexOf('Stream reports\n')
    const body = text.slice(from, text.indexOf('Tip pages\n', from))
    expect(body).toMatch(/Nothing is sent unless you say yes/)
    expect(body).toMatch(/never in one: your name, channel, stream title, chat/i)
    expect(body).toMatch(/deleted after 90 days/)
    expect(body).toMatch(/backups can hold a deleted report for up to 30 days more/)
    expect(body).toMatch(/technical logs for up to 14 days/)
    expect(body).toMatch(/Settings → Backups and data, switch off “Share how streams run”/)
    expect(body).toMatch(/the reports you already sent are deleted from our server/)
  })

  test('the short version links to it', async ({ page }) => {
    await page.goto('/privacy/')
    await expect(page.getByRole('link', { name: 'What a stream report holds' })).toHaveAttribute(
      'href',
      '#stream-reports',
    )
  })

  test('the store guide no longer says there is no telemetry', async ({ page }) => {
    await page.goto('/docs/submit-to-store/')
    const text = await page.locator('article.prose').innerText()
    expect(text).not.toMatch(/zero usage telemetry/i)
    expect(text).toMatch(/stream reports are sent only if the streamer says yes/i)
  })
})
