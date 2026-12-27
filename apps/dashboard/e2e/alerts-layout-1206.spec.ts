// The editor's layout the owner picked on 6 Dec (design/editor-1206/option-a.png with bar A):
// classic centre (preview, bar, timeline, four motion pickers) between the A2 events sidebar
// and the A2 tabbed inspector. No Guided view, no Stage/Guided switch, no platform toggles on
// the preview; the page header has the event, its state and Discard / Save / Apply.
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const bar = (page: Page) => page.getByTestId('preview-bar')
const quickBackdrops = [
  'Backdrop Mixed arena',
  'Backdrop white',
  'Backdrop black',
  'More backdrops',
]

/** The character the preview stage draws (the alert's `data-g`), or null while none is on it. */
const stageCharacter = (page: Page) =>
  page.evaluate(() => {
    const fig = document.querySelector('figure[aria-label$="alert preview"]')
    for (const el of Array.from(fig?.querySelectorAll('*') ?? [])) {
      const g = el.shadowRoot?.querySelector('.fa')?.getAttribute('data-g')
      if (g) return g
    }
    return null
  })
/** Where the timeline's playhead is, 0 to 100 (null while the alert is not playing). */
const playhead = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(
      '[data-testid="alerts-editor"] span.pointer-events-none.bg-danger',
    )
    return el ? Number.parseFloat(el.style.left) : null
  })

/** Picks a character, and expects the preview to start over from the entrance with it. */
async function pickAndExpectRestart(page: Page, name: string, graphic: string) {
  await page.getByRole('tab', { name: 'Look' }).click()
  // Let the alert that is on screen finish playing in, so a restart is plain to see.
  await expect.poll(() => playhead(page), { timeout: 20_000 }).toBeNull()
  await page.getByRole('radiogroup', { name: 'Character' }).getByRole('radio', { name }).click()
  // The playhead is back near the start (not at the end, not gone) and the stage has the pick.
  await expect.poll(() => playhead(page), { timeout: 4_000 }).toBeLessThan(25)
  await expect.poll(() => stageCharacter(page)).toBe(graphic)
}

test.describe('the editor layout', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the header holds the crumb, the event state and the three buttons', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByRole('heading', { level: 1, name: 'Alerts' })).toBeVisible()
    await expect(page.getByTestId('crumb')).toHaveText('All platforms · Follow')
    await expect(page.getByTestId('event-state')).toHaveText('On')
    for (const name of ['Reset to default', 'Discard', 'Save', 'Apply'])
      await expect(
        page.getByRole('button', { name, exact: name !== 'Reset to default' }),
      ).toBeVisible()
    // No Stage / Guided switch, and no Guided view anywhere.
    await expect(page.getByRole('radio', { name: /Guided|Stage/ })).toHaveCount(0)
    await expect(page.getByText('Guided', { exact: true })).toHaveCount(0)
    // The connection pill row and Panic are not on this page (the hotkey still works).
    await expect(page.getByText(/\d of \d connected/)).toBeHidden()
  })

  test('three cards: events, the centre, and the tabs in one row', async ({ page }) => {
    await open(page, 'alerts/follow')
    const events = page.getByRole('complementary', { name: 'Events' })
    const inspector = page.getByRole('region', { name: 'Inspector' })
    await expect(events).toBeVisible()
    await expect(page.getByLabel('Show alerts for')).toBeVisible()
    await expect(inspector).toBeVisible()
    const tops = await inspector
      .getByRole('tab')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(tops).toHaveLength(6)
    expect(new Set(tops).size).toBe(1)
    const [e, i] = [await events.boundingBox(), await inspector.boundingBox()]
    const centre = await page.getByRole('region', { name: 'Preview' }).boundingBox()
    // Side by side, with a gap between each card.
    expect(centre!.x).toBeGreaterThan(e!.x + e!.width + 4)
    expect(i!.x).toBeGreaterThan(centre!.x + centre!.width + 4)
  })

  test('the bar: three quick backdrops and More backdrops, the sound switch, Play once | Live', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const b = bar(page)
    // "Backdrop" is kept for screen readers, not shown on screen.
    await expect(b.getByText('Backdrop', { exact: true })).toHaveClass(/sr-only/)
    for (const label of quickBackdrops)
      await expect(b.getByRole('button', { name: label })).toBeVisible()
    await expect(b.getByRole('button', { name: 'More backdrops' })).toHaveClass(
      /outline-accent-text/,
    )
    const swatchOrder = await b
      .locator('[role="group"][aria-labelledby] button')
      .evaluateAll((bs) => bs.map((el) => el.getAttribute('aria-label')))
    expect(swatchOrder).toEqual(quickBackdrops)
    await expect(b.getByRole('button', { name: /preview sound|Mute preview/ })).toBeVisible()
    const mode = b.getByRole('group', { name: 'Preview mode' })
    await expect(mode.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'true')
    await expect(mode.getByRole('button', { name: 'Play once' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(page.getByTestId('live-badge')).toBeVisible()
    // Play once: the badge goes, the choice is remembered across a reload.
    await mode.getByRole('button', { name: 'Play once' }).click()
    await expect(page.getByTestId('live-badge')).toHaveCount(0)
    await b.getByRole('button', { name: 'Backdrop black' }).click()
    await page.reload()
    await expect(
      bar(page)
        .getByRole('group', { name: 'Preview mode' })
        .getByRole('button', { name: 'Play once' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(bar(page).getByRole('button', { name: 'Backdrop black' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      page.getByRole('region', { name: 'Preview' }).getByTestId('backdrop-colour'),
    ).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  })

  test('under the preview is one row at 1440px and 1280px (Tip & Follow, connected & not connected), and two tidy rows at 375px', async ({
    page,
  }) => {
    const checkOneRow = async (label: string, hasAmount: boolean, canSend: boolean) => {
      const b = bar(page)
      const barBox = (await b.boundingBox())!
      expect(barBox.width).toBeGreaterThanOrEqual(460)
      if (hasAmount) {
        const input = b.getByRole('spinbutton', { name: 'Test amount' })
        await expect(input).toBeVisible()
        const box = (await input.boundingBox())!
        expect(Math.round(box.height), `${label}: Amount height`).toBe(32)
        const phColor = await input.evaluate((el) => getComputedStyle(el, '::placeholder').color)
        expect(phColor, `${label}: placeholder visible`).not.toBe('rgba(0, 0, 0, 0)')
        expect(phColor, `${label}: placeholder visible`).not.toBe('transparent')
      } else {
        await expect(b.getByRole('spinbutton', { name: 'Test amount' })).toHaveCount(0)
      }
      if (canSend) {
        await expect(b.getByRole('button', { name: 'Send to stream' })).toBeVisible()
      } else {
        await expect(b.getByRole('link', { name: 'Connect to send' })).toBeVisible()
      }

      const controls = await b.locator('button, input, a').evaluateAll((els) =>
        els
          .map((el) => {
            const r = el.getBoundingClientRect()
            return { x: r.left, right: r.right, y: r.top, h: r.height, w: r.width }
          })
          .filter((r) => r.w > 0 && r.h > 0),
      )
      const centers = controls.map((c) => c.y + c.h / 2)
      expect(Math.max(...centers) - Math.min(...centers), `${label}: one row`).toBeLessThanOrEqual(
        6,
      )
      const sorted = [...controls].sort((a, b2) => a.x - b2.x)
      for (let i = 0; i < sorted.length; i++) {
        const c = sorted[i]!
        expect(c.x, `${label}: left bound`).toBeGreaterThanOrEqual(barBox.x - 1)
        expect(c.right, `${label}: right bound`).toBeLessThanOrEqual(barBox.x + barBox.width + 1)
        if (i > 0) {
          expect(sorted[i - 1]!.right, `${label}: no overlap`).toBeLessThanOrEqual(c.x + 1)
        }
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${label}: no page overflow`,
      ).toBe(true)
    }

    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page, 'alerts/tip')
      await expect(page.getByRole('complementary', { name: 'Events' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Inspector' })).toBeVisible()
      await checkOneRow(`${width} Tip connected`, true, true)

      if (width === 1280) {
        // Between 460 and 560: mode labels hidden, "Amount" hidden on screen, Send shows "Send".
        const b = bar(page)
        const modeTextW = await b
          .getByRole('group', { name: 'Preview mode' })
          .locator('button span')
          .evaluateAll((spans) => spans.map((s) => s.getBoundingClientRect().width))
        expect(modeTextW).toEqual([0, 0])
        const amountLabelW = await b
          .locator('label span')
          .first()
          .evaluate((s) => s.getBoundingClientRect().width)
        expect(amountLabelW).toBeLessThanOrEqual(2)
        const toStreamW = await b
          .getByRole('button', { name: 'Send to stream' })
          .locator('span > span')
          .evaluate((s) => s.getBoundingClientRect().width)
        expect(toStreamW).toBeLessThanOrEqual(2)
      }

      await open(page, 'alerts/follow')
      await checkOneRow(`${width} Follow connected`, false, true)
    }

    // Disconnect all connectors & tips in DemoEngine and re-check with "Connect to send" at both widths.
    await open(page, 'home')
    await page.evaluate(() => {
      const d = (
        window as unknown as {
          __ferrocastDemo: {
            connectors: Record<string, { state: string }>
            tips: {
              page_url: string | null
              razorpay: unknown
              kofi: unknown
              stripe: unknown
            }
            broadcastLive: (f: unknown) => void
          }
        }
      ).__ferrocastDemo
      for (const k of ['twitch', 'youtube', 'kick']) {
        if (d.connectors[k]) d.connectors[k].state = 'off'
      }
      d.tips = { ...d.tips, page_url: null, razorpay: null, kofi: null, stripe: null }
      d.broadcastLive({
        v: 1,
        type: 'status',
        data: { connectors: JSON.parse(JSON.stringify(d.connectors)) },
      })
    })
    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => (location.hash = '#/alerts/tip'))
      await checkOneRow(`${width} Tip not connected`, true, false)
      await page.evaluate(() => (location.hash = '#/alerts/follow'))
      await checkOneRow(`${width} Follow not connected`, false, false)
    }

    // At 375px (< 460px): two tidy rows, 40px Amount input, nothing sticks out of the card.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('./?autoplay=0&latency=0#/alerts/tip')
    await page.reload()
    await expect(page.locator('#main')).toBeVisible()
    const b375 = bar(page)
    const barBox375 = (await b375.boundingBox())!
    const row2 = b375.getByRole('spinbutton', { name: 'Test amount' })
    const row1 = b375.getByRole('button', { name: 'Backdrop Mixed arena' })
    const r1 = (await row1.boundingBox())!
    const r2 = (await row2.boundingBox())!
    expect(r2.y).toBeGreaterThan(r1.y + r1.height - 2)
    expect(Math.round(r2.height)).toBe(40)
    const boxes375 = await b375.locator('button, input, a').evaluateAll((els) =>
      els
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ x: r.left, right: r.right, cy: r.top + r.height / 2 })),
    )
    for (const c of boxes375) {
      expect(c.x).toBeGreaterThanOrEqual(barBox375.x - 1)
      expect(c.right).toBeLessThanOrEqual(barBox375.x + barBox375.width + 1)
    }
    // Exactly two rows on phone, with no horizontal overlap inside either row.
    const rows375: (typeof boxes375)[] = []
    for (const c of [...boxes375].sort((a, b2) => a.cy - b2.cy)) {
      const lastRow = rows375[rows375.length - 1]
      if (lastRow && Math.abs(lastRow[0]!.cy - c.cy) <= 8) lastRow.push(c)
      else rows375.push([c])
    }
    expect(rows375).toHaveLength(2)
    for (const row of rows375) {
      const sortedRow = [...row].sort((a, b2) => a.x - b2.x)
      for (let i = 1; i < sortedRow.length; i++) {
        expect(sortedRow[i - 1]!.right).toBeLessThanOrEqual(sortedRow[i]!.x + 1)
      }
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  })

  test('the rainbow dot opens the rest: scenes, flat colours, a full colour field, Fit or Real size', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await bar(page).getByRole('button', { name: 'More backdrops' }).click()
    const more = page.getByRole('group', { name: 'More backdrops' }).last()
    for (const label of ['Bright snow', 'Mixed arena', 'Dark night', 'Checker'])
      await expect(more.getByRole('button', { name: label })).toBeVisible()
    for (const name of ['white', 'black', 'green', 'blue'])
      await expect(more.getByRole('button', { name: `Backdrop ${name}` })).toBeVisible()
    await expect(more.getByRole('textbox', { name: 'Backdrop colour', exact: true })).toBeVisible()
    await more.getByRole('textbox', { name: 'Backdrop colour', exact: true }).fill('#336699')
    await more.getByRole('textbox', { name: 'Backdrop colour', exact: true }).press('Enter')
    await expect(
      page.getByRole('region', { name: 'Preview' }).getByTestId('backdrop-colour'),
    ).toHaveCSS('background-color', 'rgb(51, 102, 153)')
    // The stage starts Zoomed (to edit); Fit and Real size (as on stream) are the choices.
    await expect(more.getByRole('button', { name: 'Zoomed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await more.getByRole('button', { name: 'Fit' }).click()
    await expect(more.getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(more).toHaveCount(0)
  })

  test('under the timeline: Entrance, Text effect, Letter loop and Exit pickers', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const picks = page.getByTestId('motion-picks')
    for (const label of ['Entrance', 'Text effect', 'Letter loop', 'Exit'])
      await expect(picks.getByLabel(label, { exact: true })).toBeVisible()
    const region = page.getByRole('region', { name: 'Timeline' })
    await expect(region).toContainText(/s total/)
    const exit = picks.getByLabel('Exit', { exact: true })
    const options = await exit
      .locator('option')
      .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
    const other = options.find((v) => v !== 'none') ?? options[0]!
    await exit.selectOption(other)
    await expect(exit).toHaveValue(other)
    // It is an edit: the header's Discard turns on.
    await expect(page.getByRole('button', { name: 'Discard', exact: true })).toBeEnabled()
  })

  test('the Look tab: Character thumbnails, Layout, Size and Name colour; no frame styles', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const who = page.getByRole('radiogroup', { name: 'Character' })
    await expect(who.getByRole('radio')).toHaveCount(8)
    // Each tile is a real drawing of the alert, not a name alone.
    await expect(who.getByRole('figure')).toHaveCount(8)
    await expect.poll(() => who.locator('.fc-design-host').count()).toBeGreaterThan(0)
    for (const name of ['Layout', 'Size', 'Name colour'])
      await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
    // The names of Ferrocast's own designs are not offered as frames here.
    for (const old of ['Molten plate', 'Neon sign', 'Comic burst', 'Glass card', 'Pixel arcade'])
      await expect(page.getByRole('button', { name: old, exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Advanced' }).click()
    // The frame picker was removed (8 Dec): frames are no longer drawn.
    await expect(page.getByRole('button', { name: /^Style \d$/ })).toHaveCount(0)
    await expect(page.getByText('Frame style')).toHaveCount(0)
  })

  test('thumbnails are framed on the alert and held at the rest pose, Sparky with his head up', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const tile = page.getByRole('radiogroup', { name: 'Character' }).getByRole('radio', {
      name: 'Sparky peeks',
    })
    await expect(tile).toBeVisible()
    await expect
      .poll(() =>
        tile.evaluate((el) => {
          for (const d of Array.from(el.querySelectorAll('div'))) {
            const rise = d.shadowRoot?.querySelector('.sk-rise')
            if (rise) return new DOMMatrixReadOnly(getComputedStyle(rise).transform).f
          }
          return null
        }),
      )
      // Up (or at rest), not ducked behind the words (a duck is +36 px).
      .toBeLessThanOrEqual(0.5)
    // The character drawing fills the tile well: wider than 40% of the thumbnail box.
    const share = await tile.evaluate((el) => {
      const fig = el.querySelector('figure')!.getBoundingClientRect()
      for (const d of Array.from(el.querySelectorAll('div'))) {
        const g = d.shadowRoot?.querySelector('.fa-graphic')
        if (g) return g.getBoundingClientRect().width / fig.width
      }
      return 0
    })
    expect(share).toBeGreaterThan(0.4)
  })

  test('the Character grid is one tab stop and the arrow keys pick the next character', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const who = page.getByRole('radiogroup', { name: 'Character' })
    await expect(who.locator('[role=radio][tabindex="0"]')).toHaveCount(1)
    const checked = () => who.getByRole('radio', { checked: true }).getAttribute('data-character')
    const before = await checked()
    await who.getByRole('radio', { checked: true }).focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(checked).not.toBe(before)
    // Focus follows the pick, so the next arrow key goes on from there.
    const now = await checked()
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-character')))
      .toBe(now)
  })

  test('no setup banner, no Duplicate box and no built-in note', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByText(/No design plays your alerts yet/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Duplicate to edit' })).toHaveCount(0)
    await expect(page.getByTestId('built-in-note')).toHaveCount(0)
    await expect(page.getByText('Built-in. Apply saves your own copy.')).toHaveCount(0)
  })

  const cardAndStage = (page: Page) =>
    page.evaluate(() => {
      const f = document.querySelector('figure[aria-label$="alert preview"]')!
      const s = f.getBoundingClientRect()
      for (const el of Array.from(f.querySelectorAll('*'))) {
        const card = el.shadowRoot?.querySelector<HTMLElement>('.fa')
        if (!card) continue
        const c = card.getBoundingClientRect()
        return { sw: s.width, sx: s.left + s.width / 2, cw: c.width, cx: c.left + c.width / 2 }
      }
      return null
    })

  test('the stage starts Zoomed: the alert box is about 55% of the stage width, centred, labelled', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.waitForTimeout(6_000)
    await expect(page.getByTestId('zoom-label')).toHaveText('Zoomed')
    const m = await cardAndStage(page)
    expect(m).not.toBeNull()
    expect(m!.cw / m!.sw).toBeGreaterThan(0.5)
    expect(m!.cw / m!.sw).toBeLessThan(0.6)
    expect(Math.abs(m!.cx - m!.sx)).toBeLessThan(4)
  })

  test('Real size (as on stream) draws the 1920x1080 scene scaled evenly, with no Zoomed label', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByTestId('preview-bar').getByRole('button', { name: 'More backdrops' }).click()
    await page.getByRole('button', { name: /^Real size/ }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('zoom-label')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const m = await page.evaluate(() => {
      const f = document.querySelector('figure[aria-label$="alert preview"]')!
      for (const el of Array.from(f.querySelectorAll<HTMLElement>('div'))) {
        const k = /scale\(([\d.]+)\)/.exec(el.style.transform)?.[1]
        if (k && el.parentElement)
          return { k: Number(k), w: el.parentElement.clientWidth, h: el.parentElement.clientHeight }
      }
      return null
    })
    expect(m).not.toBeNull()
    // One scale in both directions: the stage width over 1920 (the height over 1080 when the
    // stage is wider than 16:9), never a zoom.
    expect(m!.k).toBeCloseTo(Math.min(m!.w / 1920, m!.h / 1080), 3)
    expect(m!.k).toBeLessThan(1)
  })

  test('the stage shows the whole alert: its box sits inside the stage, centred', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    // After it has played in (the preview holds it on screen).
    await page.waitForTimeout(6_000)
    const m = await page.evaluate(() => {
      const f = document.querySelector('figure[aria-label$="alert preview"]')!
      const s = f.getBoundingClientRect()
      for (const el of Array.from(f.querySelectorAll('*'))) {
        const card = el.shadowRoot?.querySelector<HTMLElement>('.fa')
        if (!card) continue
        const c = card.getBoundingClientRect()
        return { s: [s.left, s.top, s.right, s.bottom], c: [c.left, c.top, c.right, c.bottom] }
      }
      return null
    })
    expect(m).not.toBeNull()
    const [sl, st, sr, sb] = m!.s as number[]
    const [cl, ct, cr, cb] = m!.c as number[]
    expect(cl).toBeGreaterThanOrEqual(sl!)
    expect(ct).toBeGreaterThanOrEqual(st!)
    expect(cr).toBeLessThanOrEqual(sr!)
    expect(cb).toBeLessThanOrEqual(sb!)
    expect(Math.abs((cl! + cr!) / 2 - (sl! + sr!) / 2)).toBeLessThan(4)
    expect(Math.abs((ct! + cb!) / 2 - (st! + sb!) / 2)).toBeLessThan(6)
  })
})

test.describe('picking a character replays the preview', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Live: the stage restarts from the entrance with the picked character', async ({ page }) => {
    await open(page, 'alerts/follow')
    await pickAndExpectRestart(page, 'Sparky reacts', 'sparky-reacts')
    await pickAndExpectRestart(page, 'Spark burst', 'spark-burst')
  })

  test('Play once: the same', async ({ page }) => {
    await open(page, 'alerts/follow')
    await bar(page).getByRole('button', { name: 'Play once' }).click()
    await pickAndExpectRestart(page, 'Sparky reacts', 'sparky-reacts')
  })
})

test.describe('Live and Play once are different', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  // The least opacity the alert's card reaches over `ms`: a held alert never dims.
  const dimmest = (page: Page, ms: number) =>
    page.evaluate(
      (ms) =>
        new Promise<number>((done) => {
          let min = 1
          const end = performance.now() + ms
          const fig = document.querySelector('figure[aria-label$="alert preview"]')
          const card = () => {
            for (const el of Array.from(fig?.querySelectorAll('*') ?? [])) {
              const c = el.shadowRoot?.querySelector('.fa')
              if (c) return c
            }
            return null
          }
          const step = () => {
            const c = card()
            if (c) min = Math.min(min, Number(getComputedStyle(c).opacity))
            if (performance.now() < end) requestAnimationFrame(step)
            else done(min)
          }
          step()
        }),
      ms,
    )

  test('Live holds the alert on screen; Play once plays its whole run, exit included', async ({
    page,
  }) => {
    test.slow()
    await open(page, 'alerts/follow')
    // Live (the default): after its run the alert is still there, never faded out.
    await expect(bar(page).getByRole('button', { name: 'Live' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('tab', { name: 'Look' }).click()
    await page.getByRole('radiogroup', { name: 'Character' }).getByRole('radio').first().click()
    expect(await dimmest(page, 11_000), 'Live faded the alert out').toBeGreaterThan(0.9)
    // Play once: the stage marks the run (data-playing) from the entrance until its exit has
    // finished. That is watched rather than the exit's dip in opacity, which a loaded machine, drawing
    // only a few frames a second, can skip between two frames.
    const run = page.locator('[data-playing]')
    await bar(page).getByRole('button', { name: 'Play once' }).click()
    await expect(run, 'Play once never played').toHaveCount(1)
    await expect(run, 'Play once never played the exit').toHaveCount(0, { timeout: 20_000 })
  })
})

test.describe('the editor layout on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('picking a character plays the preview again from the start (375px)', async ({ page }) => {
    await open(page, 'alerts/follow')
    await pickAndExpectRestart(page, 'Sparky reacts', 'sparky-reacts')
  })

  test('the platform and event selects sit inside their card, with no stray icon or Custom row', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const platform = page.getByRole('combobox', { name: 'Show alerts for' })
    const event = page.getByRole('combobox', { name: 'Event' })
    await expect(platform).toBeVisible()
    await expect(event).toBeVisible()
    const card = await page
      .getByTestId('alerts-editor')
      .locator('div.rounded-panel')
      .filter({ has: platform })
      .first()
      .boundingBox()
    for (const sel of [platform, event]) {
      const b = (await sel.boundingBox())!
      expect(b.x).toBeGreaterThanOrEqual(card!.x)
      expect(b.x + b.width).toBeLessThanOrEqual(card!.x + card!.width)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    // Custom rules and New rule live in the event list, not in a row of their own.
    await expect(page.getByText('Custom', { exact: true })).toHaveCount(0)
    await expect(page.getByTestId('custom-rule-bar')).toHaveCount(0)
    await expect(event.locator('option', { hasText: '+ New rule' })).toHaveCount(1)
    await event.selectOption({ label: '+ New rule' })
    await expect(page.getByRole('dialog', { name: 'New rule' })).toBeVisible()
  })

  test('the whole preview bar and Send to stream can be scrolled clear of the bottom sheet', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByTestId('preview-bar')).toBeVisible()
    // The last thing on the page, scrolled to the bottom, ends above the Inspector sheet.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(300)
    const sheet = (await page.getByRole('region', { name: 'Inspector' }).boundingBox())!
    const last = (await page.getByTestId('motion-picks').boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual(sheet.y + 1)
    // Every control of the bar, and Send to stream, can be put on screen and is the thing hit.
    for (const target of [
      page.getByTestId('preview-bar').getByRole('button', { name: 'Backdrop white' }),
      page.getByTestId('preview-bar').getByRole('button', { name: 'More backdrops' }),
      page.getByTestId('preview-bar').getByRole('button', { name: /preview sound|Mute preview/ }),
      page.getByTestId('preview-bar').getByRole('button', { name: 'Play once' }),
      page.getByTestId('preview-bar').getByRole('button', { name: 'Live' }),
      page.getByRole('button', { name: 'Send to stream' }),
    ]) {
      await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(100)
      const hit = await target.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return !!top && (el === top || el.contains(top))
      })
      expect(hit, 'nothing covers it').toBe(true)
    }
  })

  test('no sideways scroll; the bar, header actions and pickers are reachable', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await expect(bar(page)).toBeVisible()
    await expect(page.getByTestId('motion-picks')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const actions = page.getByTestId('alerts-header-actions')
    await expect(actions.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect(actions.getByRole('button', { name: 'Redo' })).toBeVisible()
    await expect(actions.getByRole('button', { name: 'Discard' })).toBeVisible()
    await expect(actions.getByRole('button', { name: 'Save' })).toBeVisible()
    const actionsBox = (await actions.boundingBox())!
    expect(actionsBox.height).toBeLessThanOrEqual(44)
    expect(actionsBox.x + actionsBox.width).toBeLessThanOrEqual(375)
    for (const b of await bar(page).getByRole('button').all()) {
      const box = (await b.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(24)
    }
  })
})

// Review #7: the platform picked last time is kept, but a link to one event ("#/alerts/follow")
// and a plain "#/alerts" opened an event that platform has none of: an empty list, a header that
// read "YouTube · Follow" and a false "YouTube is not connected".
test.describe('the remembered platform and the event that opens', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fc.designer.platform', 'youtube'))
  })
  const list = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })

  test('a link to an event YouTube does not have shows it under All platforms', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByLabel('Show alerts for')).toContainText('All platforms')
    await expect(list(page).locator('[aria-current="true"]')).toContainText('Follow')
  })

  test('with no event named, the first event of that platform opens', async ({ page }) => {
    await open(page, 'alerts')
    await expect(page.getByLabel('Show alerts for')).toContainText('YouTube')
    await expect(list(page).locator('[aria-current="true"]')).toHaveCount(1)
  })
})

// Review #16: six tabs in equal cells with no scrolling; "Advanced" is wider than a cell at 375px
// and at the narrowest the panel can be dragged to.
test.describe('the six inspector tabs fit their cells', () => {
  const overflowing = (page: Page) =>
    page
      .getByRole('tablist', { name: 'Inspector sections' })
      .getByRole('tab')
      .evaluateAll((tabs) =>
        tabs
          .filter((t) => t.scrollWidth > t.clientWidth)
          .map((t) => `${t.textContent}: ${t.scrollWidth} > ${t.clientWidth}`),
      )
  test('at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await expect(page.getByRole('tab', { name: 'Advanced' })).toBeVisible()
    expect(await overflowing(page)).toEqual([])
  })
  test('with the panel dragged to its narrowest', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => localStorage.setItem('fc-alerts-dock-right', '300'))
    await open(page, 'alerts/follow')
    await expect(page.getByRole('tab', { name: 'Advanced' })).toBeVisible()
    expect(await overflowing(page)).toEqual([])
  })
})

// Review #17: the third size button's label wraps to three lines and ran out of its 36px box.
test.describe('the backdrop menu buttons hold their labels', () => {
  for (const width of [1440, 375]) {
    test(`at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      await open(page, 'alerts/follow')
      await page.getByRole('button', { name: 'More backdrops' }).click()
      const menu = page.getByRole('group', { name: 'More backdrops' })
      await expect(menu).toBeVisible()
      const cut = await menu
        .getByRole('button')
        .evaluateAll((bs) =>
          bs
            .filter((b) => b.scrollHeight > b.clientHeight + 1)
            .map((b) => `${b.textContent}: ${b.scrollHeight} > ${b.clientHeight}`),
        )
      expect(cut).toEqual([])
    })
  }
})

// Review #23: a screen reader heard "Show alerts for, combobox" with no word of which platform is
// picked, and aria-controls pointed at a list that is not in the page while it is closed.
test.describe('the platform picker for assistive tech', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test('names the picked platform, and points at the list only while it is open', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const picker = page.getByRole('combobox', { name: /^Show alerts for/ })
    await expect(picker).toHaveAccessibleName(/^Show alerts for\s+All platforms$/)
    await expect(picker).not.toHaveAttribute('aria-controls', /.+/)
    await picker.click()
    await expect(picker).toHaveAttribute('aria-controls', /.+/)
    const list = await picker.getAttribute('aria-controls')
    await expect(page.locator(`[id="${list}"]`)).toBeVisible()
  })
})

// Review #25a: the four motion pickers went to four columns by the window's width, whatever the
// width of the column they sit in (about 430px at 1280px), leaving each too narrow to read.
test.describe('the motion pickers follow their own column', () => {
  for (const width of [1280, 1440]) {
    test(`at ${width}px each one is wide enough to read`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await open(page, 'alerts/follow')
      await expect(page.getByTestId('motion-picks').getByRole('combobox')).toHaveCount(4)
      const widths = await page
        .getByTestId('motion-picks')
        .getByRole('combobox')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)))
      expect(widths).toHaveLength(4)
      for (const w of widths) expect(w).toBeGreaterThanOrEqual(120)
    })
  }
})

// Review #25b: the stage's cleanup. A redraw at rest ends a run, and a browser without CSS zoom
// still shows the magnified alert (with a scale instead).
test.describe('the preview stage’s bookkeeping', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a redraw at rest ends the run it cut short', async ({ page }) => {
    await open(page, 'alerts/follow')
    const run = page.locator('[data-playing]')
    await page.getByRole('tab', { name: 'Look' }).click()
    const first = page.getByRole('radiogroup', { name: 'Character' }).getByRole('radio').first()
    const picked = await first.getAttribute('data-character')
    await first.click()
    await expect.poll(() => stageCharacter(page), { timeout: 8_000 }).toBe(picked)
    await expect(run, 'the pick never played').toHaveCount(1, { timeout: 8_000 })
    // Live holds the alert on screen: a headline edit redraws it at rest, nothing is playing.
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByRole('textbox', { name: 'Headline' }).first().fill('Hello there')
    await expect(run, 'a run that was cut short still shows as playing').toHaveCount(0, {
      timeout: 8_000,
    })
  })

  test('without CSS zoom the magnified alert is scaled, not left small', async ({ page }) => {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS)
      CSS.supports = ((p: string, v?: string) =>
        p === 'zoom'
          ? false
          : v === undefined
            ? supports(p)
            : supports(p, v)) as typeof CSS.supports
    })
    await page.setViewportSize({ width: 2560, height: 1440 })
    await open(page, 'alerts/follow')
    const box = page.locator('figure[aria-label$="alert preview"] > div > div').nth(1)
    await expect(box).toBeVisible()
    const style = await box.evaluate((el) => (el as HTMLElement).getAttribute('style') ?? '')
    expect(style).not.toMatch(/zoom/)
    expect(style).toMatch(/scale\(/)
  })
})

// Review (smaller cases): a screen reader on the Headline field was not told what is wrong with it,
// and was not told how many platforms are connected where the Settings menu shows it.
test.describe('what assistive tech is told', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a headline with an unknown token describes its problem', async ({ page }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Text' }).click()
    const field = page.getByRole('textbox', { name: 'Headline' }).first()
    await field.fill('Thanks {nosuchthing}')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(/Unknown token '\{nosuchthing\}'/)
  })

  test('the Settings menu says how many platforms are connected', async ({ page }) => {
    await open(page, 'settings')
    const nav = page.getByRole('navigation', { name: 'Settings sections' })
    await expect(nav.getByRole('link', { name: /^Platforms\b.*\bconnected$/ })).toBeVisible()
  })
})

// Review (smaller cases): the editor's three columns must not run under the top bar and leave the
// page scrolling by the bar's height.
test.describe('the editor fits the window under the top bar', () => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    test(`${width}x${height}: the page itself does not scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await open(page, 'alerts/follow')
      await expect(page.getByTestId('alerts-editor')).toBeVisible()
      const over = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      )
      expect(over).toBeLessThanOrEqual(1)
    })
  }
})

test.describe('Preview mountain backdrop and persistence', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('renders Bright snow mountain backdrop by default and persists picks in fc-stage-canvas-backdrop', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const preview = page.getByRole('region', { name: 'Preview' })
    const layer = preview.locator('[data-backdrop-layer]')
    await expect(layer).toHaveAttribute('data-backdrop-layer', 'bright')
    await expect(layer.locator('svg')).toBeVisible()
    await expect(layer.locator('img')).toHaveCount(0)
    await expect(
      page.getByTestId('preview-bar').getByRole('button', { name: 'More backdrops' }),
    ).toHaveClass(/outline-accent-text/)

    await page
      .getByTestId('preview-bar')
      .getByRole('button', { name: 'Backdrop Mixed arena' })
      .click()
    await expect(layer).toHaveAttribute('data-backdrop-layer', 'mixed')
    expect(await page.evaluate(() => localStorage.getItem('fc-stage-canvas-backdrop'))).toBe(
      'mixed',
    )

    await page.reload()
    await expect(preview.locator('[data-backdrop-layer="mixed"]')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('fc-stage-canvas-backdrop'))).toBe(
      'mixed',
    )
    await expect(
      page.getByTestId('preview-bar').getByRole('button', { name: 'Backdrop Mixed arena' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })
})
