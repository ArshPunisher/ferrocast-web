// The /overlays/ hub and one page per pack. The title and description length rules, the
// canonical tags and the sideways-scroll check already run on every sitemap URL in
// seo.spec.ts and mobile.spec.ts; this file covers what is special about the packs.
import AxeBuilder from '@axe-core/playwright'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ORIGIN, sitemapPaths } from './pages'
import { expect, test } from './test'

const dist = join(process.cwd(), 'dist')
const packs = (
  JSON.parse(readFileSync(join(process.cwd(), 'src/data/overlay-packs.json'), 'utf8')) as {
    packs: { id: string; title: string; images: { file: string }[] }[]
  }
).packs
const html = (path: string) => readFileSync(join(dist, path, 'index.html'), 'utf8')
const text = (s: string, re: RegExp) => re.exec(s)?.[1] ?? ''

test('the sitemap lists the hub and every pack', () => {
  const paths = sitemapPaths()
  expect(paths).toContain('/overlays/')
  for (const p of packs) expect(paths, p.id).toContain(`/overlays/${p.id}/`)
  expect(paths.filter((p) => p.startsWith('/overlays/')).length).toBe(packs.length + 1)
})

test('every pack has its own title, description, heading and intro', () => {
  const seen = {
    title: new Map<string, string>(),
    desc: new Map<string, string>(),
    h1: new Map<string, string>(),
    intro: new Map<string, string>(),
  }
  for (const p of packs) {
    const h = html(`/overlays/${p.id}`)
    const title = text(h, /<title>([^<]+)<\/title>/)
    const desc = text(h, /<meta name="description" content="([^"]+)"/)
    const h1 = text(h, /<h1[^>]*>([^<]+)<\/h1>/)
    const intro = text(h, /<p class="lede[^"]*"[^>]*>([^<]+)<\/p>/)
    expect(title.length, p.id).toBeLessThanOrEqual(60)
    expect(title, p.id).toContain(p.title)
    expect(title.toLowerCase(), p.id).toMatch(/free/)
    // Pack pages share sentences with nothing: each value is new.
    for (const [k, v] of Object.entries({ title, desc, h1, intro })) {
      const m = seen[k as keyof typeof seen]
      expect(v.length, `${p.id} ${k}`).toBeGreaterThan(20)
      expect(m.get(v), `${k} of ${p.id} equals the one of ${m.get(v)}`).toBeUndefined()
      m.set(v, p.id)
    }
    // Two to four real sentences about the look.
    const sentences = intro.split(/(?<=[.!?”])\s+(?=[A-Z“])/).length
    expect(sentences, `${p.id}: intro has ${sentences} sentences`).toBeGreaterThanOrEqual(2)
    expect(sentences, `${p.id}: intro has ${sentences} sentences`).toBeLessThanOrEqual(4)
  }
})

test('the hub lists every pack once and carries an ItemList', () => {
  const h = html('/overlays')
  const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) =>
      JSON.parse(m[1] ?? '{}') as {
        '@type': string
        numberOfItems?: number
        itemListElement?: { url: string; position: number }[]
      },
  )
  const list = blocks.find((b) => b['@type'] === 'ItemList')
  expect(list?.numberOfItems).toBe(packs.length)
  expect(list?.itemListElement?.map((i) => i.url)).toEqual(
    packs.map((p) => `${ORIGIN}/overlays/${p.id}/`),
  )
  for (const p of packs) {
    const n = h.split(`<a href="/overlays/${p.id}/"`).length - 1
    expect(n, `${p.id} cards on the hub`).toBe(1)
  }
  expect(blocks.some((b) => b['@type'] === 'BreadcrumbList')).toBe(true)
})

test('a pack page has a three-step breadcrumb, a download link and three related packs', () => {
  for (const p of packs) {
    const h = html(`/overlays/${p.id}`)
    const crumb = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(
        (m) =>
          JSON.parse(m[1] ?? '{}') as {
            '@type': string
            itemListElement?: { name: string; item: string }[]
          },
      )
      .find((b) => b['@type'] === 'BreadcrumbList')
    expect(
      crumb?.itemListElement?.map((i) => i.item),
      p.id,
    ).toEqual([`${ORIGIN}/`, `${ORIGIN}/overlays/`, `${ORIGIN}/overlays/${p.id}/`])
    expect(h, p.id).toContain('href="/download/"')
    const links = new Set([...h.matchAll(/<a href="\/overlays\/([a-z0-9-]+)\/"/g)].map((m) => m[1]))
    links.delete(p.id)
    expect(links.size, `${p.id} related`).toBe(3)
    // No ratings or reviews are made up.
    expect(h, p.id).not.toMatch(/aggregateRating|"Review"|ratingValue/)
  }
})

test('pack images: sizes, alt text, the first one eager and the rest lazy', () => {
  for (const p of packs) {
    const h = html(`/overlays/${p.id}`)
    const body = h.slice(h.indexOf('<main'), h.indexOf('</main>'))
    const imgs = [...body.matchAll(/<img\b[^>]*>/g)].map((m) => m[0])
    expect(imgs.length, p.id).toBeGreaterThanOrEqual(p.images.length)
    const own = imgs.filter((i) => i.includes(`/overlays/${p.id}/`))
    expect(own.length, `${p.id} gallery images`).toBe(p.images.length)
    own.forEach((tag, i) => {
      expect(tag, p.id).toMatch(/width="\d+"/)
      expect(tag, p.id).toMatch(/height="\d+"/)
      expect(tag, p.id).toContain('decoding="async"')
      expect(text(tag, /alt="([^"]*)"/).length, `${p.id} alt`).toBeGreaterThan(25)
      expect(tag, p.id).toContain(i === 0 ? 'loading="eager"' : 'loading="lazy"')
    })
    for (const img of p.images)
      expect(existsSync(join(dist, 'overlays', p.id, img.file))).toBe(true)
  }
})

test('the Features overlays page and the footer link to the hub', async ({ page }) => {
  await page.goto('/features/overlays/')
  await expect(page.locator('main a[href="/overlays/"]').first()).toBeVisible()
  await expect(page.locator('footer a[href="/overlays/"]')).toHaveCount(1)
})

for (const path of ['/overlays/', '/overlays/window-seat/', '/overlays/cinder/']) {
  test(`pictures load and axe passes on ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(path, { waitUntil: 'networkidle' })
    // Lazy pictures load as they come near: scroll through the page.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y)
        await new Promise((r) => setTimeout(r, 60))
      }
    })
    // A lazy picture can still be loading after the scroll: wait until none is broken.
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            [...document.images]
              .filter((i) => !i.complete || i.naturalWidth === 0)
              .map((i) => i.src),
          ),
        { timeout: 15_000 },
      )
      .toEqual([])
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
      [],
    )
  })
}
