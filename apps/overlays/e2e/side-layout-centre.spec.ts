// Owner report 7 Dec: with "Image left" Sparky peeks showed only his head and hands, and the two
// lines of text sat well above the middle of what is visible. In the side layouts (Image left and
// Image right) every character's text block is centred on the VISIBLE character, at rest.

import { expect, test, type Page } from '@playwright/test'

type Demo = {
  client: {
    testAlert(r: { kind: string; design_id?: string }): Promise<unknown>
    duplicateDesign(id: string): Promise<{ id: string }>
    design(id: string): Promise<unknown>
    saveDesign(d: unknown): Promise<unknown>
  }
}

const CHARACTERS = [
  'spark-buddy',
  'spark-burst',
  'spark-glow',
  'spark-snap',
  'sparky-cheers',
  'sparky-peeks',
  'sparky-presents',
  'sparky-reacts',
]

const inShadow = (page: Page, css: string) =>
  page.evaluate((c) => {
    const host = document.querySelector('.fc-design-host')
    const root = host?.shadowRoot
    if (!root) return
    let s = root.querySelector('style[data-test-hide]')
    if (!s) {
      s = document.createElement('style')
      s.setAttribute('data-test-hide', '')
      root.appendChild(s)
    }
    s.textContent = c
  }, css)

/** The rows (page px) that show the character, found by drawing the card with and without it. */
async function visibleRows(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
) {
  await inShadow(
    page,
    '.fa-text{visibility:hidden !important}.fa-media{visibility:hidden !important}',
  )
  const without = await page.screenshot({ clip: box })
  await inShadow(page, '.fa-text{visibility:hidden !important}')
  const withIt = await page.screenshot({ clip: box })
  return page.evaluate(
    async ([a, b, top, cssH]) => {
      const load = async (s: string) => {
        const bmp = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${s}`)).blob(),
        )
        const c = document.createElement('canvas')
        c.width = bmp.width
        c.height = bmp.height
        const g = c.getContext('2d')!
        g.drawImage(bmp, 0, 0)
        return g.getImageData(0, 0, c.width, c.height)
      }
      const [x, y] = await Promise.all([load(a as string), load(b as string)])
      let first = -1
      let last = -1
      for (let row = 0; row < x.height; row++) {
        let diff = 0
        for (let col = 0; col < x.width; col++) {
          const i = (row * x.width + col) * 4
          diff += Math.abs(x.data[i]! - y.data[i]!) + Math.abs(x.data[i + 1]! - y.data[i + 1]!)
          diff += Math.abs(x.data[i + 2]! - y.data[i + 2]!)
        }
        if (diff > 90) {
          if (first < 0) first = row
          last = row
        }
      }
      // The picture may be taken at 2x (Safari): rows are in device pixels.
      const k = x.height / (cssH as number)
      return { top: (top as number) + first / k, bottom: (top as number) + (last + 1) / k }
    },
    [without.toString('base64'), withIt.toString('base64'), box.y, box.height] as const,
  )
}

// Image left on each event (the faces differ), and Image right on one (the same rule mirrored).
const CASES = [
  ['left', 'follow'],
  ['left', 'subscription'],
  ['left', 'tip'],
  ['left', 'raid'],
  ['right', 'tip'],
] as const

for (const [layout, kind] of CASES)
  for (const slug of CHARACTERS) {
    test(`${slug}, Image ${layout}, ${kind}: the text is centred on the visible character`, async ({
      page,
    }) => {
      await page.goto('/?demo&quiet')
      await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
      await page.evaluate(
        async ([id, lay, kind]) => {
          const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
          const mine = await d.client.duplicateDesign(`builtin.${id}`)
          const full = (await d.client.design(mine.id)) as {
            content: { events: Record<string, { variations: { look: { layout: string } }[] }> }
          }
          for (const e of Object.values(full.content.events))
            for (const v of e.variations) v.look.layout = lay as string
          await d.client.saveDesign(full)
          await d.client.testAlert({ kind: kind as string, design_id: mine.id })
        },
        [slug, layout, kind] as const,
      )
      await expect
        .poll(() =>
          page.evaluate(
            () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa'),
          ),
        )
        .toBe(true)
      await page.waitForTimeout(1500)
      // The rest pose: every animation held where the thumbnail takes it.
      await page.evaluate((peeks) => {
        const root = document.querySelector('.fc-design-host')!.shadowRoot!
        for (const an of root.getAnimations()) {
          const end = an.effect?.getComputedTiming().endTime
          an.pause()
          const at = peeks ? 1800 : 2600
          an.currentTime = typeof end === 'number' && Number.isFinite(end) ? Math.min(at, end) : at
        }
      }, slug === 'sparky-peeks')
      const r = await page.evaluate(() => {
        const root = document.querySelector('.fc-design-host')!.shadowRoot!
        const rect = (s: string) => root.querySelector(s)!.getBoundingClientRect()
        const f = rect('.fa')
        const t = rect('.fa-text')
        const m = rect('.fa-media')
        return {
          card: { x: f.x, y: f.y, width: f.width, height: f.height },
          text: { top: t.top, bottom: t.bottom },
          media: { x: m.x, y: m.y, width: m.width, height: m.height },
        }
      })
      const pad = 40
      const box = {
        x: Math.max(0, Math.floor(r.media.x - pad)),
        y: Math.max(0, Math.floor(r.card.y - pad)),
        width: Math.ceil(r.media.width + 2 * pad),
        height: Math.ceil(r.card.height + 2 * pad),
      }
      const rows = await visibleRows(page, box)
      const charH = rows.bottom - rows.top
      const charC = (rows.top + rows.bottom) / 2
      const textC = (r.text.top + r.text.bottom) / 2
      expect(charH).toBeGreaterThan(40)
      const off = ((textC - charC) / charH) * 100
      expect(
        Math.abs(textC - charC),
        `${slug} ${layout} ${kind}: the text is ${off.toFixed(1)}% off the visible character (rows ${rows.top}-${rows.bottom}, text ${r.text.top.toFixed(0)}-${r.text.bottom.toFixed(0)})`,
      ).toBeLessThanOrEqual(0.08 * charH)
    })
  }
