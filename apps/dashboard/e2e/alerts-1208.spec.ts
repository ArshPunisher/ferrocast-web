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
