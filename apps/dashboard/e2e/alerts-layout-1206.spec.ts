// The editor's layout the owner picked on 6 Dec (design/editor-1206/option-a.png with bar A):
// classic centre (preview, bar, timeline, four motion pickers) between the A2 events sidebar
// and the A2 tabbed inspector. No Guided view, no Stage/Guided switch, no platform toggles on
// the preview; the page header has the event, its state and Discard / Save / Apply.
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const bar = (page: Page) => page.getByTestId('preview-bar')
const dots = ['white', 'black', 'green', 'blue']

test.describe('the editor layout', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the header holds the crumb, the event state and the three buttons', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByRole('heading', { level: 1, name: 'Alerts' })).toBeVisible()
    await expect(page.getByTestId('crumb')).toHaveText('All platforms · Follow')
    await expect(page.getByTestId('event-state')).toHaveText('On')
    for (const name of ['Discard', 'Save', 'Apply'])
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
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

  test('the bar: Backdrop dots and a picker, the sound switch, Play once | Live', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const b = bar(page)
    await expect(b.getByText('Backdrop', { exact: true })).toBeVisible()
    for (const d of dots)
      await expect(b.getByRole('button', { name: `Backdrop ${d}` })).toBeVisible()
    await expect(b.getByRole('button', { name: 'More backdrops' })).toBeVisible()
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
  })

  test('the rainbow dot opens the rest: scenes, a full colour field, Fit or Real size', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await bar(page).getByRole('button', { name: 'More backdrops' }).click()
    const more = page.getByRole('group', { name: 'More backdrops' }).last()
    await expect(more.getByRole('button', { name: 'Game' })).toBeVisible()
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

  test('the Look tab: Character thumbnails, Layout, Size and Name colour; frame styles under Advanced', async ({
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
    await expect(page.getByRole('button', { name: /^Style \d$/ })).toHaveCount(8)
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
    // The alert's own box fills the tile: its text is wider than a third of the thumbnail.
    const share = await tile.evaluate((el) => {
      const fig = el.querySelector('figure')!.getBoundingClientRect()
      for (const d of Array.from(el.querySelectorAll('div'))) {
        const t = d.shadowRoot?.querySelector('.fa-text')
        if (t) return t.getBoundingClientRect().width / fig.width
      }
      return 0
    })
    expect(share).toBeGreaterThan(0.45)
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

  test('no setup banner and no Duplicate box; a built-in gets one short line', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(page.getByText(/No design plays your alerts yet/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Duplicate to edit' })).toHaveCount(0)
    await expect(page.getByTestId('built-in-note')).toHaveText(
      'Built-in. Apply saves your own copy.',
    )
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

test.describe('the editor layout on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } })
  test('no sideways scroll; the bar and the pickers are reachable', async ({ page }) => {
    await open(page, 'alerts/follow')
    await expect(bar(page)).toBeVisible()
    await expect(page.getByTestId('motion-picks')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const b of await bar(page).getByRole('button').all()) {
      const box = (await b.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(24)
    }
  })
})
