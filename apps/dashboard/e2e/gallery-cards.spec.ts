// The Designs gallery cards, as the owner saw them in the dev app (6 Dec): a theme card's
// live loop must look like the full scene just smaller, every built-in alert's thumbnail must
// show the alert (not an empty stage), and Sparky's alerts come first (then Spark's).

import { expect, test, type Page } from '@playwright/test'
import { inflateSync } from 'node:zlib'
import { demo, open } from './helpers'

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
    expect(await tiles.count()).toBeGreaterThanOrEqual(8)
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
  })

  // And a spread of them in pixels (a screenshot each is slow, so a spread of the list, not all):
  // the picture with the alert differs from the same picture with the alert hidden. One test per
  // card, each with its own time budget: all six in one test took 46 s on a CI runner, which is
  // the whole 45 s limit, and failed there while passing in 7 s on a laptop.
  const SPREAD: Array<[string, (count: number) => number]> = [
    ['the first', () => 0],
    ['the second', () => 1],
    ['the third', () => 2],
    ['a third of the way down', (n) => Math.floor(n / 3)],
    ['the middle', (n) => Math.floor(n / 2)],
    ['the last', (n) => n - 1],
  ]
  for (const [where, pick] of SPREAD) {
    test(`the thumbnail of ${where} built-in alert differs from its empty stage`, async ({
      page,
    }) => {
      await open(page, 'designs/alerts')
      const tiles = page.locator('[aria-live="polite"] article')
      await expect(tiles.first()).toBeVisible()
      const count = await tiles.count()
      expect(count).toBeGreaterThanOrEqual(8)
      const i = pick(count)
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
      // A character alert's first frame is a speck of text (about 1% of the picture).
      const share = changedShare(withAlert, backdrop)
      expect(share, `${name} is an empty thumbnail`).toBeGreaterThanOrEqual(0.02)
    })
  }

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
  const card = (page: Page, name: string) =>
    page.locator('[aria-live="polite"]').getByRole('article', { name, exact: true })

  test('the whole card is one control: no visible buttons on it', async ({ page }) => {
    await open(page, 'designs/alerts')
    const c = card(page, 'Sparky cheers')
    // One control, named for what it does, that covers the card; nothing else is a button.
    await expect(c.getByRole('button')).toHaveCount(1)
    await expect(c.getByRole('button', { name: 'Customise Sparky cheers' })).toHaveCount(1)
    for (const gone of ['Use', 'Duplicate & customise', 'Preview', 'Customise'])
      await expect(c.getByRole('button', { name: gone, exact: true })).toHaveCount(0)
    const box = await c.boundingBox()
    const hit = await c.getByRole('button').boundingBox()
    expect(hit!.width).toBeGreaterThanOrEqual(box!.width - 2)
    expect(hit!.height).toBeGreaterThanOrEqual(box!.height - 2)
  })

  test('"Open editor" shows on hover and on keyboard focus, and the card lifts', async ({
    page,
  }) => {
    await open(page, 'designs/alerts')
    const c = card(page, 'Sparky cheers')
    const hint = c.getByText('Open editor')
    await expect(hint).toHaveCSS('opacity', '0')
    await c.hover()
    await expect(hint).toHaveCSS('opacity', '1')
    // Tailwind lifts with the `translate` property.
    await expect.poll(() => c.evaluate((el) => getComputedStyle(el).translate)).toBe('0px -2px')
    await page.mouse.move(0, 0)
    await expect(hint).toHaveCSS('opacity', '0')
    await c.getByRole('button').focus()
    await expect(hint).toHaveCSS('opacity', '1')
  })

  test('the alert in use says so in words, quietly, on that card only', async ({ page }) => {
    await open(page, 'designs/alerts')
    // Nothing is playing in the demo until an Apply.
    await expect(page.getByTestId('in-use')).toHaveCount(0)
    // Apply from the editor on a copy of another alert: that card says its copy is the one in use.
    await card(page, 'Spark buddy').getByRole('button', { name: 'Customise' }).click()
    await expect(page).toHaveURL(/#\/designer\/d/)
    await page.getByRole('button', { name: 'Apply' }).click()
    await expect(page.getByText(/Spark buddy copy now plays your alerts\./)).toBeVisible()
    await page.goto('./?autoplay=0&latency=0#/designs/alerts')
    // The built-in shows nothing special: the ring and tick are on the copy that is in use.
    const used = card(page, 'Spark buddy')
    await expect(used.getByTestId('in-use-tick')).toHaveCount(0)
    await expect(page.getByTestId('in-use-tick')).toHaveCount(0)
    await expect(used.getByTestId('card-hint')).not.toContainText('In use')
    const edge = (c: ReturnType<typeof card>) =>
      c.evaluate((el) => getComputedStyle(el).borderTopWidth)
    expect(await edge(used)).toBe('1px')
    await page.goto('./?autoplay=0&latency=0#/designs/mine')
    const copy = card(page, 'Spark buddy copy')
    await expect(copy.getByTestId('card-hint')).toHaveText('In use')
    await expect(copy.getByTestId('in-use-tick')).toHaveCount(1)
    // The ring: 2 px, in the brand blue.
    expect(await edge(copy)).toBe('2px')
    // The brand blue of the theme (a deeper blue on the light theme, for contrast).
    const arc = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.color = 'var(--fc-brand-arc)'
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    })
    await expect(copy).toHaveCSS('border-top-color', arc)
    await expect(card(page, 'Spark buddy copy').getByRole('button', { name: 'Edit' })).toHaveCount(
      1,
    )
  })

  test('a built-in that is itself the live design says "In use" on its own card', async ({
    page,
  }) => {
    // Streamers who pressed Use on a built-in before copies existed are in this state.
    await open(page, 'designs/alerts')
    // The gallery has drawn, so its first read of the live design is done before the change below.
    await expect(card(page, 'Sparky cheers')).toBeVisible()
    await demo(
      page,
      `async (d) => {
        await d.fetch(d.base + '/api/v1/designs/active-alert', {
          method: 'PUT',
          headers: { Authorization: 'Bearer demo-session', 'Content-Type': 'application/json' },
          body: JSON.stringify({ design_id: 'builtin.sparky-cheers' }),
        })
      }`,
    )
    // Leave Designs and come back so it mounts again and reads the live design afresh. Switching
    // its own tabs (Mine, then Alerts) keeps it mounted: it then shows whatever it read when it
    // opened, which raced the change above (it lost on CI WebKit, 10 Dec).
    for (const hash of ['#/home', '#/designs/alerts']) {
      await page.evaluate((h) => {
        location.hash = h
      }, hash)
      await expect(page).toHaveURL(new RegExp(hash.replace(/\//g, '\\/') + '$'))
    }
    await expect(page.getByTestId('in-use-tick')).toHaveCount(1)
    await expect(card(page, 'Sparky cheers').getByTestId('card-hint')).toHaveText('In use')
    await expect(card(page, 'Sparky cheers')).toHaveCSS('border-top-width', '2px')
  })

  test('a double click makes one copy, not two', async ({ page }) => {
    // Slow answers, so the second click lands while the first copy is still being made.
    await open(page, 'designs/alerts', 'autoplay=0&latency=400')
    await card(page, 'Sparky cheers').getByRole('button', { name: 'Customise' }).dblclick()
    await expect(page).toHaveURL(/#\/designer\/d/)
    // A hash change keeps the demo (and its copies); another query string would reload it.
    await page.evaluate(() => (location.hash = '#/designs/mine'))
    await expect(card(page, 'Sparky cheers copy')).toHaveCount(1)
    await expect(page.getByRole('article', { name: /^Sparky cheers copy/ })).toHaveCount(1)
  })

  test('a click anywhere on a card opens the editor on a copy, by keyboard too', async ({
    page,
  }) => {
    await open(page, 'designs/alerts')
    // The picture (the card's one button lies over it, so aim at the point, not at the figure).
    await card(page, 'Sparky cheers')
      .locator('figure')
      .click({ position: { x: 40, y: 40 }, force: true })
    await expect(page).toHaveURL(/#\/designer\/d/)
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Sparky cheers copy',
    )
    await page.goBack()
    // The card's control is a real button: Enter opens it.
    await card(page, 'Sparky reacts').getByRole('button', { name: 'Customise' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Sparky reacts copy',
    )
  })
})
