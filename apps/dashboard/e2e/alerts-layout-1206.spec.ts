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
    await expect(page.getByTestId('backdrop-colour')).toHaveCSS(
      'background-color',
      'rgb(51, 102, 153)',
    )
    await more.getByRole('button', { name: 'Real size' }).click()
    await expect(more.getByRole('button', { name: 'Real size' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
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

  test('the stage is a sharp 1:1 draw, never empty', async ({ page }) => {
    await open(page, 'alerts/follow')
    await page.waitForTimeout(3_000)
    const fig = page.getByRole('figure', { name: /alert preview/ })
    await expect(fig).toBeVisible()
    // Drawn at its own size and scaled down only: no blurring zoom-in transform bigger than 1.
    const scale = await page.evaluate(() => {
      const f = document.querySelector('figure[aria-label$="alert preview"]')!
      for (const el of Array.from(f.querySelectorAll('div'))) {
        const t = getComputedStyle(el).transform
        const m = /matrix\(([-\d.]+),/.exec(t)
        if (
          m &&
          el.getBoundingClientRect().width > 0 &&
          el.parentElement?.className.includes('inset')
        )
          return Number(m[1])
      }
      return 1
    })
    expect(scale).toBeLessThanOrEqual(1.001)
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
