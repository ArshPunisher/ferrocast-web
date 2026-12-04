// The search pages: comparisons, guides and the Linux page. Their copy is long-form, so besides
// the site-wide SEO checks (seo.spec.ts) these check the length, the structured data and that
// the claims that carry a date still say so.
import { expect, test } from './test'
import { PAGES } from '../src/data/pages'

const NEW = [
  '/vs-obs/',
  '/vs-restream/',
  '/guides/multistream-twitch-youtube-kick/',
  '/guides/vertical-and-horizontal-stream/',
  '/linux-streaming-software/',
]
const ALL = [...NEW, '/guides/']

const ldBlocks = async (page: import('@playwright/test').Page) =>
  (await page.locator('script[type="application/ld+json"]').allTextContents()).map(
    (b) => JSON.parse(b) as Record<string, unknown> & { '@type': string },
  )

for (const path of ALL) {
  test(`${path}: title, description, breadcrumb and a single h1`, async ({ page }) => {
    await page.goto(path)
    expect((await page.title()).length).toBeLessThanOrEqual(60)
    const desc = (await page.locator('meta[name="description"]').getAttribute('content')) ?? ''
    expect(desc.length).toBeGreaterThanOrEqual(120)
    expect(desc.length).toBeLessThanOrEqual(155)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://ferrocast.clearcraftlabs.com${path}`,
    )
    await expect(page.locator('h1')).toHaveCount(1)
    const crumbs = (await ldBlocks(page)).find((b) => b['@type'] === 'BreadcrumbList') as
      { itemListElement: { name: string; item: string }[] } | undefined
    expect(crumbs?.itemListElement.at(-1)?.item).toBe(`https://ferrocast.clearcraftlabs.com${path}`)
    expect(crumbs?.itemListElement[0]?.name).toBe('Home')
  })
}

for (const path of NEW) {
  test(`${path}: real content of 600 to 1200 words and a FAQPage that matches`, async ({
    page,
  }) => {
    await page.goto(path)
    const words = (await page.locator('main').innerText()).split(/\s+/).filter(Boolean).length
    expect(words).toBeGreaterThanOrEqual(600)
    expect(words).toBeLessThanOrEqual(1200)
    const faq = (await ldBlocks(page)).find((b) => b['@type'] === 'FAQPage') as
      { mainEntity: { name: string }[] } | undefined
    const visible = await page.locator('.qa-list summary').allTextContents()
    expect(faq?.mainEntity.map((q) => q.name)).toEqual(visible.map((v) => v.trim()))
  })

  test(`${path}: no horizontal scroll and no text under 12px on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(path)
    const { sw, small } = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      small: [...document.querySelectorAll('main *')]
        .filter(
          (e) =>
            [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) &&
            parseFloat(getComputedStyle(e).fontSize) < 12,
        )
        .map((e) => e.tagName),
    }))
    expect(sw).toBeLessThanOrEqual(375)
    expect(small).toEqual([])
  })
}

test('the guides are HowTo pages with their steps', async ({ page }) => {
  for (const path of NEW.filter((p) => p.startsWith('/guides/'))) {
    await page.goto(path)
    const howTo = (await ldBlocks(page)).find((b) => b['@type'] === 'HowTo') as
      { step: unknown[] } | undefined
    expect(howTo?.step.length).toBeGreaterThanOrEqual(6)
    await expect(page.locator('.steps li')).toHaveCount(howTo?.step.length ?? -1)
  }
})

test('the comparisons say when their facts were checked and cite their sources', async ({
  page,
}) => {
  await page.goto('/vs-restream/')
  const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
  expect(text).toContain('Checked on 5 December 2026')
  for (const price of ['$19', '$49', '$239']) expect(text).toContain(price)
  await expect(page.locator('main a[href="https://restream.io/pricing"]')).toHaveCount(1)
  await page.goto('/vs-obs/')
  expect(await page.locator('main').innerText()).toContain('Checked on 5 December 2026')
  await expect(page.getByRole('heading', { name: 'Where OBS is stronger' })).toBeVisible()
  await page.goto('/linux-streaming-software/')
  expect(await page.locator('main').innerText()).toContain('Checked on 5 December 2026')
})

test('comparison tables keep a header row and a header cell for every row', async ({ page }) => {
  await page.goto('/vs-obs/')
  const table = page.locator('table.tbl')
  await expect(table.locator('thead th')).toHaveText(['Feature', 'OBS Studio', 'Ferrocast'])
  const rows = await table.locator('tbody tr').count()
  await expect(table.locator('tbody th[scope="row"]')).toHaveCount(rows)
})

test('the home page says streaming software, and the structured data is complete', async ({
  page,
}) => {
  await page.goto('/')
  expect(await page.title()).toBe(PAGES.home.title)
  expect(PAGES.home.title).toMatch(/streaming software/i)
  expect(PAGES.home.description).toMatch(/Twitch, YouTube and Kick/)
  const app = (await ldBlocks(page)).find((b) => b['@type'] === 'SoftwareApplication') as
    | {
        operatingSystem: string
        applicationCategory: string
        license: string
        sameAs: string[]
        offers: { price: string }[]
      }
    | undefined
  expect(app?.operatingSystem).toBe('macOS, Windows, Linux')
  expect(app?.applicationCategory).toBeTruthy()
  expect(app?.license).toContain('gpl-3.0')
  expect(app?.sameAs).toContain('https://github.com/ArshPunisher/ferrocast')
  expect(app?.offers.some((o) => o.price === '0')).toBe(true)
})

test('the footer and the compare page link to the new pages', async ({ page }) => {
  await page.goto('/compare/')
  for (const href of ['/vs-obs/', '/vs-restream/', '/guides/', '/linux-streaming-software/'])
    await expect(page.locator(`footer a[href="${href}"]`)).toHaveCount(1)
  await expect(page.locator('main a[href="/vs-obs/"]')).toHaveCount(1)
  await expect(page.locator('main a[href="/vs-restream/"]')).toHaveCount(1)
})

test('on a phone the table stacks, keeps its header row for screen readers and keeps links in line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/vs-obs/')
  const head = page.locator('table.tbl thead')
  // visually hidden, not display:none, so the column names stay in the accessibility tree
  expect(await head.evaluate((e) => getComputedStyle(e).display)).not.toBe('none')
  expect(await head.evaluate((e) => e.getBoundingClientRect().width)).toBeLessThanOrEqual(2)
  const cell = page.locator('table.tbl td', { has: page.locator('a') }).first()
  expect(await cell.evaluate((e) => getComputedStyle(e).display)).toBe('block')
  // "See multistream." is one line of text, not three stacked pieces
  const link = cell.locator('a')
  const box = await link.boundingBox()
  expect(box?.height ?? 99).toBeLessThan(30)
})

// Claims that were wrong once: keep them true.
test('upright output is not promised to Twitch or Kick, and Twitch Dual Format is named', async ({
  page,
}) => {
  await page.goto('/features/vertical-dual-output/')
  const q = page.locator('.qa-list details', { hasText: 'Which destinations can take upright?' })
  const answer = ((await q.textContent()) ?? '').replace(/\s+/g, ' ')
  expect(answer).toContain('YouTube Shorts live')
  expect(answer).toContain('Twitch and Kick take one live stream per channel')
  expect(answer).not.toMatch(/Twitch, YouTube, Kick, Facebook/)
  await expect(page.locator('.qa-list summary', { hasText: 'Twitch Dual Format' })).toHaveCount(1)
  await page.goto('/guides/vertical-and-horizontal-stream/')
  const body = (await page.locator('main').innerText()).replace(/\s+/g, ' ')
  expect(body).toContain('Dual Format')
  expect(body).toContain('does not send Twitch a vertical layout yet')
})

test('Linux claims match the release files and the capture code', async ({ page }) => {
  await page.goto('/faq/')
  // answers sit in closed <details>, so read the text, not what is shown
  const text = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
  expect(text).not.toContain('ARM64 Linux')
  expect(text).toContain('X11')
  await page.goto('/download/')
  expect(await page.locator('main').innerText()).not.toMatch(/ARM64/)
})

test('the download page is not titled as a beta once a stable release exists', async ({ page }) => {
  await page.goto('/download/')
  expect(await page.title()).not.toMatch(/beta/i)
  expect(PAGES.download.title).not.toMatch(/beta/i)
  expect(PAGES.download.description).not.toMatch(/beta/i)
})

test('the home setup step starts with the Studio and keeps OBS as an option', async ({ page }) => {
  await page.goto('/')
  const steps = page.locator('.steps li')
  await expect(steps.nth(2).locator('h3')).toHaveText('Go live')
  await expect(steps.nth(2)).toContainText('Ferrocast’s own Studio')
  await expect(steps.nth(2)).toContainText('Prefer OBS?')
})

test('the Linux page says how to install the virtual camera module before modprobe', async ({
  page,
}) => {
  await page.goto('/linux-streaming-software/')
  const text = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
  const install = text.indexOf('v4l2loopback-dkms')
  expect(install).toBeGreaterThan(-1)
  expect(text).toContain('akmod-v4l2loopback')
  expect(install).toBeLessThan(text.indexOf('sudo modprobe v4l2loopback'))
  await expect(
    page.locator('main a[href="https://github.com/v4l2loopback/v4l2loopback"]'),
  ).toHaveCount(1)
})

test('the OBS comparison credits OBS with a one-platform chat dock', async ({ page }) => {
  await page.goto('/vs-obs/')
  const row = page.locator('table.tbl tbody tr', { hasText: 'Chat, bot and moderation' })
  const text = ((await row.textContent()) ?? '').replace(/\s+/g, ' ')
  expect(text).toContain('chat dock for one platform is included')
  expect(text).toContain('Merged chat from several platforms')
  expect(text).not.toContain('Not included. A browser dock')
})
