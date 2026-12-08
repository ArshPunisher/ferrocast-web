// Alert editor round of 8 Dec (owner): the Live preview keeps moving after an edit (47), a
// motion pick draws no grey box and keeps the design's own font (49), nothing is clipped by an
// invisible box (55), Play alert left the Motion tab for the preview bar (52), the preview bar
// stays tidy on a phone (51), and the frame styles are gone (53).

import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

const stage = '[aria-label$="alert preview"]'

/** What the editor's stage shows right now: its shadow DOM, flattened to what these tests ask. */
const inStage = (page: Page) =>
  page.evaluate((sel) => {
    const f = document.querySelector(sel)
    const root = Array.from(f?.querySelectorAll('*') ?? [])
      .map((e) => e.shadowRoot)
      .find((r) => r?.querySelector('.fa'))
    if (!root) return null
    const title = root.querySelector<HTMLElement>('.fa-title')
    return {
      loops: root
        .getAnimations()
        .filter(
          (a) =>
            (a.effect?.getComputedTiming().iterations ?? 1) === Infinity &&
            a.playState === 'running',
        ).length,
      vignette: !!root.querySelector('.fa-vig'),
      font: title ? getComputedStyle(title).fontFamily : '',
      frameDeco: !!root.querySelector('.fa-deco'),
    }
  }, stage)

test.describe('Live preview', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('keeps its idle motion after a value is changed (47: it froze on the first edit)', async ({
    page,
  }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.getByRole('button', { name: 'Live', exact: true }).click()
    // A look with a loop of its own (Jelly), which the redraw has to start again.
    await page.locator('#tab-motion').click()
    await page.getByRole('button', { name: /^While on screen/ }).click()
    await page.getByRole('button', { name: /^Jelly/ }).click()
    await page.waitForTimeout(3000)
    const before = (await inStage(page))?.loops ?? 0
    // The pick plays its loop on top of the character's own.
    expect(before).toBeGreaterThan(0)
    await page.getByRole('tab', { name: 'Look', exact: true }).click()
    const colour = page.getByRole('textbox', { name: 'Name colour hex' })
    await colour.fill('#ff7a1a')
    await colour.blur()
    // Give the redraw time to land (it is made at once, but on the next frames).
    await page.waitForTimeout(1500)
    expect((await inStage(page))?.loops ?? 0).toBe(before)
  })
})

test.describe('Motion pick', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('plays with no grey box and in the design font, with no Play alert button (49, 52, 55)', async ({
    page,
  }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.locator('#tab-motion').click()
    await expect(page.getByRole('button', { name: 'Play alert' })).toHaveCount(0)
    await page.getByRole('button', { name: /^Bolt strike/ }).click()
    await page.getByRole('button', { name: 'Play once', exact: true }).click()
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(250)
      const s = await inStage(page)
      expect(s?.vignette, 'no vignette box').toBe(false)
      expect(s?.font, 'the design font, never a serif fallback').toMatch(/Montserrat/i)
    }
  })
})

test.describe('Frames', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('there is no frame picker and no frame is drawn (53)', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.getByRole('tab', { name: 'Advanced' }).click()
    await expect(page.getByRole('button', { name: /^Style \d$/ })).toHaveCount(0)
    await expect(page.getByText('Frame style')).toHaveCount(0)
    await expect.poll(async () => (await inStage(page)) !== null).toBe(true)
    expect((await inStage(page))?.frameDeco).toBe(false)
  })
})

test.describe('Preview bar on a phone (51)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('every control is inside the screen, with no sideways scroll', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    const bar = page.getByTestId('preview-bar')
    await expect(bar).toBeVisible()
    await bar.scrollIntoViewIfNeeded()
    const out = await bar.evaluate((el) => {
      const w = document.documentElement.clientWidth
      return {
        scroll: document.documentElement.scrollWidth - w,
        outside: Array.from(el.querySelectorAll('button')).filter((b) => {
          const r = b.getBoundingClientRect()
          return r.width > 0 && (r.left < -0.5 || r.right > w + 0.5)
        }).length,
      }
    })
    expect(out).toEqual({ scroll: 0, outside: 0 })
    // Playing lives here: Play once, Live and the sound switch are all reachable.
    await expect(bar.getByRole('button', { name: 'Play once', exact: true })).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Live', exact: true })).toBeVisible()
  })
})

test.describe('Editor height (57)', () => {
  for (const [w, h] of [
    [1440, 900],
    [1920, 1080],
  ] as const)
    test(`the editor reaches the bottom of a ${w}x${h} window, with no empty band`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h })
      await open(page, 'alerts/follow')
      const editor = page.getByTestId('alerts-editor')
      await expect(editor).toBeVisible()
      // Measured, not guessed: what sits above it moves it.
      await expect
        .poll(async () => {
          const r = await editor.evaluate((e) => ({
            bottom: e.getBoundingClientRect().bottom,
            vh: innerHeight,
            scroll: document.documentElement.scrollHeight - innerHeight,
          }))
          return r.bottom >= r.vh - 40 && r.bottom <= r.vh && r.scroll <= 0
        })
        .toBe(true)
    })

  test('it follows a window that is resized', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts/follow')
    const editor = page.getByTestId('alerts-editor')
    const gap = () => editor.evaluate((e) => innerHeight - e.getBoundingClientRect().bottom)
    await expect.poll(gap).toBeLessThanOrEqual(40)
    await page.setViewportSize({ width: 1440, height: 1000 })
    await expect.poll(gap).toBeLessThanOrEqual(40)
    await expect.poll(gap).toBeGreaterThanOrEqual(0)
  })
})

test.describe('Sound tab (59)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('suggested sounds is a plain row with an (i) tip, not a dashed box', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.getByRole('tab', { name: 'Sound' }).click()
    const pane = page.getByRole('tabpanel')
    await expect(pane.getByRole('button', { name: 'Use for all events' })).toBeVisible()
    await expect(pane.getByRole('button', { name: 'About suggested sounds' })).toBeVisible()
    expect(await pane.locator('.border-dashed').count()).toBe(0)
    // The long explanation is behind the tip, not on the panel.
    await expect(pane.getByText(/Glint for follows/)).toHaveClass(/sr-only/)
  })
})

test.describe('Looks list (60)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a look reads as what it plays for, is never cut off, and Add look has a tip', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Sub/ })
      .first()
      .click()
    const looks = page.getByRole('list', { name: 'Sub looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    const row = looks.getByRole('button', { name: /^With a message/ })
    await expect(row).toBeVisible()
    await expect(row).not.toContainText('Variation')
    // Not truncated: its text fits its box.
    const cut = await row.evaluate((b) => {
      const t = b.querySelector('span.truncate') as HTMLElement
      return t.scrollWidth > t.clientWidth
    })
    expect(cut).toBe(false)
    // The tip next to Add look says in plain words what a look is.
    const tip = looks.getByRole('button', { name: 'About looks' })
    await tip.click()
    await expect(page.getByText(/A look can play instead of the normal one/)).toBeVisible()
    await page.keyboard.press('Escape')
    // Two looks with the same words are told apart by a number that stays with each.
    await looks.getByRole('button', { name: 'Add look' }).click()
    await expect(looks.getByRole('button', { name: /^With a message \(1\)/ })).toBeVisible()
    await expect(looks.getByRole('button', { name: /^With a message \(2\)/ })).toBeVisible()
  })
})

test.describe('Motion tiles (58)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('no more than four tiles play at once, however many are on screen', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.locator('#tab-motion').click()
    await expect(page.getByRole('button', { name: /^Slam/ }).first()).toBeVisible()
    const awake = () =>
      page.evaluate(
        () =>
          Array.from(document.querySelectorAll('#designer-pane .fc-swatch')).filter((h) =>
            h.shadowRoot?.querySelector('.fa-graphic.on'),
          ).length,
      )
    const tiles = () =>
      page.evaluate(() => document.querySelectorAll('#designer-pane .fc-swatch').length)
    await expect.poll(tiles).toBeGreaterThan(4)
    // Sampled over three seconds: it never goes past the limit, and something is playing.
    let most = 0
    for (let i = 0; i < 12; i++) {
      most = Math.max(most, await awake())
      await page.waitForTimeout(250)
    }
    expect(most).toBeGreaterThan(0)
    expect(most).toBeLessThanOrEqual(4)
  })
})
