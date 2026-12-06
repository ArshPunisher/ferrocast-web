// The Designs gallery cards, as the owner saw them in the dev app (6 Dec): a theme card's
// live loop must look like the full scene just smaller, every built-in alert's thumbnail must
// show the alert (not an empty stage), and Sparky's alerts come first (then Spark's).

import { expect, test, type Page } from '@playwright/test'
import { inflateSync } from 'node:zlib'
import { open } from './helpers'

/** Decodes an 8-bit RGB or RGBA PNG (what Playwright screenshots are) into raw pixels. */
function decodePng(buf: Buffer): { w: number; h: number; ch: number; px: Uint8Array } {
  let pos = 8
  let w = 0
  let h = 0
  let ch = 4
  const parts: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      ch = data[9] === 2 ? 3 : 4
    } else if (type === 'IDAT') parts.push(data)
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(parts))
  const stride = w * ch
  const px = new Uint8Array(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]
    const row = y * stride
    const src = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[row + x - ch]! : 0
      const b = y > 0 ? px[row - stride + x]! : 0
      const c = x >= ch && y > 0 ? px[row - stride + x - ch]! : 0
      const v = raw[src + x]!
      let p = 0
      if (f === 1) p = a
      else if (f === 2) p = b
      else if (f === 3) p = (a + b) >> 1
      else if (f === 4) {
        const pa = Math.abs(b - c)
        const pb = Math.abs(a - c)
        const pc = Math.abs(a + b - 2 * c)
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      px[row + x] = (v + p) & 255
    }
  }
  return { w, h, ch, px }
}

/** Share of pixels (0 to 1) that differ visibly between two same-size screenshots. */
function changedShare(a: Buffer, b: Buffer): number {
  const x = decodePng(a)
  const y = decodePng(b)
  let n = 0
  for (let i = 0; i < x.px.length; i += x.ch) {
    const d = Math.max(
      Math.abs(x.px[i]! - y.px[i]!),
      Math.abs(x.px[i + 1]! - y.px[i + 1]!),
      Math.abs(x.px[i + 2]! - y.px[i + 2]!),
    )
    if (d > 24) n++
  }
  return n / (x.px.length / x.ch)
}

test.describe('alert thumbnails', () => {
  test('every built-in alert thumbnail shows its alert, not an empty stage', async ({ page }) => {
    await open(page, 'designs/alerts')
    const tiles = page.locator('[aria-live="polite"] article')
    await expect(tiles.first()).toBeVisible()
    expect(await tiles.count()).toBeGreaterThan(50)
    // One pass in the page (no screenshots): bring each card into view, let its stage draw, and ask
    // the alert itself whether its text or picture is visible. A first frame (everything still
    // waiting to animate in) is fully transparent, which is what an empty thumbnail was.
    const empty = await page.evaluate(async () => {
      const raf = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
      const bad: string[] = []
      const cards = Array.from(document.querySelectorAll('[aria-live="polite"] article'))
      for (const [i, card] of cards.entries()) {
        const name = card.querySelector('h3')?.textContent ?? `#${i}`
        const fig = card.querySelector('figure')
        if (!fig) continue
        card.scrollIntoView({ block: 'center' })
        let shown = 0
        for (let tries = 0; tries < 30 && !shown; tries++) {
          await raf()
          const find = (root: ParentNode): ShadowRoot | null => {
            for (const n of Array.from(root.querySelectorAll('div')))
              if (n.shadowRoot) return n.shadowRoot
            return null
          }
          const root = find(fig)
          if (!root) continue
          for (const part of Array.from(
            root.querySelectorAll<HTMLElement>('.fa-text, .fa-media'),
          )) {
            let o = 1
            for (let n: Element | null = part; n; n = n.parentElement)
              o *= Number(getComputedStyle(n).opacity)
            const r = part.getBoundingClientRect()
            if (o > 0.9 && r.width > 4 && r.height > 4) shown = o
          }
        }
        if (!shown) bad.push(name)
      }
      return bad
    })
    expect(empty, `thumbnails with nothing visible: ${JSON.stringify(empty)}`).toEqual([])
    // And a few of them in pixels (a screenshot each is slow, so a spread of the list, not all):
    // the picture with the alert differs from the same picture with the alert hidden.
    const count = await tiles.count()
    const flat: string[] = []
    for (const i of [0, 1, 2, Math.floor(count / 3), Math.floor(count / 2), count - 1]) {
      const tile = tiles.nth(i)
      const name = (await tile.getByRole('heading', { level: 3 }).textContent()) ?? `#${i}`
      const stage = tile.locator('figure')
      await stage.scrollIntoViewIfNeeded()
      await page.waitForTimeout(60)
      const withAlert = await stage.screenshot({ animations: 'disabled' })
      await stage.evaluate((el) => {
        for (const d of el.querySelectorAll('div'))
          if (d.shadowRoot) (d as HTMLElement).style.visibility = 'hidden'
      })
      const backdrop = await stage.screenshot({ animations: 'disabled' })
      await stage.evaluate((el) => {
        for (const d of el.querySelectorAll('div'))
          if (d.shadowRoot) (d as HTMLElement).style.visibility = ''
      })
      // A character alert's first frame is a speck of text (about 1% of the picture).
      const share = changedShare(withAlert, backdrop)
      if (share < 0.02) flat.push(`${name} (${(share * 100).toFixed(2)}% differs)`)
    }
    expect(flat, `empty thumbnails: ${JSON.stringify(flat)}`).toEqual([])
  })

  test('Sparky alerts come first (Sparky peeks, the default), then Spark, then the rest', async ({
    page,
  }) => {
    await open(page, 'designs/alerts')
    const names = page.locator('[aria-live="polite"] article h3')
    await expect(names.first()).toBeVisible()
    const all = (await names.allTextContents()).map((s) => s.trim())
    expect(all.slice(0, 4)[0]).toBe('Sparky peeks')
    expect(new Set(all.slice(0, 4))).toEqual(
      new Set(['Sparky peeks', 'Sparky cheers', 'Sparky reacts', 'Sparky presents']),
    )
    expect(new Set(all.slice(4, 8))).toEqual(
      new Set(['Spark buddy', 'Spark burst', 'Spark glow', 'Spark snap']),
    )
  })
})

/** The scene's own canvas inside a card's preview (the overlay renderer's shadow root). */
async function canvasOf(page: Page, card: string) {
  return page.getByTestId(card).evaluate((el) => {
    const find = (root: ParentNode): HTMLElement | null => {
      for (const n of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
        if (n.classList.contains('fc-ov-canvas')) return n
        if (n.shadowRoot) {
          const hit = find(n.shadowRoot)
          if (hit) return hit
        }
      }
      return null
    }
    const c = find(el)
    if (!c) return null
    const cs = getComputedStyle(c)
    return {
      layoutWidth: c.offsetWidth,
      zoom: c.style.getPropertyValue('zoom'),
      transform: cs.transform,
    }
  })
}

test.describe('theme card live loop', () => {
  test('draws the whole scene at 1920 wide and shrinks it as one picture', async ({ page }) => {
    await open(page, 'designs/themes')
    const card = page.getByTestId('theme-card-design:builtin.sakura-bloom')
    await card.scrollIntoViewIfNeeded()
    await card.hover()
    await expect.poll(() => canvasOf(page, 'theme-card-design:builtin.sakura-bloom')).not.toBeNull()
    const c = (await canvasOf(page, 'theme-card-design:builtin.sakura-bloom'))!
    // The scene is laid out at its real size, then scaled: text keeps its proportions.
    expect(c.layoutWidth).toBe(1920)
    // `zoom` re-lays the text out at its tiny final size (overlapping lines in WebKit).
    expect(c.zoom).toBe('')
    expect(c.transform).toMatch(/^matrix\(0\.\d+,/)
  })
})

test.describe('alert cards', () => {
  test('the alert in use is plain to see: a badge and a strong border, on that card only', async ({
    page,
  }) => {
    await open(page, 'designs/alerts')
    const card = (name: string) =>
      page.locator('[aria-live="polite"]').getByRole('article', { name, exact: true })
    const inUse = card('Sparky peeks')
    await inUse.getByRole('button', { name: 'Use' }).click()
    await expect(inUse.getByText('In use', { exact: true })).toBeVisible()
    await expect(inUse).toHaveAttribute('aria-current', 'true')
    await expect(page.getByText('In use', { exact: true })).toHaveCount(1)
    const border = (name: string) =>
      card(name).evaluate((el) => getComputedStyle(el).borderTopColor)
    expect(await border('Sparky peeks')).not.toBe(await border('Quest scroll'))
    // Using another alert moves the mark.
    await card('Neon sign').getByRole('button', { name: 'Use' }).click()
    await expect(card('Neon sign').getByText('In use', { exact: true })).toBeVisible()
    await expect(page.getByText('In use', { exact: true })).toHaveCount(1)
  })

  test('a click anywhere on a card opens that alert in the editor, by keyboard too', async ({
    page,
  }) => {
    await open(page, 'designs/alerts')
    const card = page.locator('[aria-live="polite"]').getByRole('article', {
      name: 'Quest scroll',
      exact: true,
    })
    // The picture (the card's link lies over it, so aim at the point, not at the figure).
    await card.click({ position: { x: 40, y: 40 }, force: true })
    await expect(page).toHaveURL(/#\/designer\/builtin\.quest-scroll/)
    await page.goBack()
    // The name is a real link: Enter opens it.
    const link = card.getByRole('link', { name: 'Quest scroll' })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/designer\/builtin\.quest-scroll/)
    await page.goBack()
    // The buttons keep their own jobs.
    await card.getByRole('button', { name: 'Use' }).click()
    await expect(page).toHaveURL(/#\/designs\/alerts/)
  })
})

test.describe('widget cards open their editor on a click', () => {
  // Like alert cards: a click on the picture, and Enter on the name. (A theme card opens its
  // Preview sheet instead: its scenes are edited in Studio, not in the design editor.)
  for (const name of ['Chevron goal', 'Latest follower tag', 'Chat bubbles']) {
    test(`${name}: picture and name, by mouse and keyboard`, async ({ page }) => {
      await open(page, 'designs/widgets')
      const card = page.locator('[aria-live="polite"]').getByRole('article', { name, exact: true })
      await card.click({ position: { x: 40, y: 40 }, force: true })
      await expect(page).toHaveURL(/#\/designer\//)
      await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
      await page.goBack()
      const link = card.getByRole('link', { name, exact: true })
      await link.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/#\/designer\//)
      await page.goBack()
      // The buttons keep their own jobs.
      await card.getByRole('button', { name: 'Use' }).click()
      await expect(page).toHaveURL(/#\/designs\/widgets/)
    })
  }
})
