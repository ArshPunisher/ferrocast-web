import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { layoutSettled, noMotion, open } from './helpers'

// S6, New overlay: size first. Demo mode, at a desktop window and at 375 px.
const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: '375 px', viewport: { width: 375, height: 812 } },
] as const

async function openDialog(page: Page, query?: string) {
  await open(page, 'overlays', query)
  await page.getByRole('button', { name: 'New overlay' }).click()
  const dialog = page.getByRole('dialog', { name: 'New overlay' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** A size or start card: the label around its radio. */
const card = (page: Page, title: string) =>
  page
    .getByRole('dialog')
    .locator('label')
    .filter({ has: page.getByText(title, { exact: true }) })

type Saved = {
  id: string
  name: string
  width: number
  height: number
  widgets: { id: string; x: number; y: number; w: number; h: number }[]
}

/** What the demo engine saved, by name: the page has no size on screen below 1024 px. */
async function saved(page: Page, name: string): Promise<Saved> {
  const all = await page.evaluate(async () => {
    const d = window.__ferrocastDemo as unknown as { fetch: typeof fetch; base: string }
    const res = await d.fetch(`${d.base}/api/v1/overlays`, {
      headers: { authorization: 'Bearer demo-session' },
    })
    return (await res.json()) as Saved[]
  })
  const o = all.find((x) => x.name === name)
  expect(o, `an overlay called ${name}`).toBeTruthy()
  return o!
}

/** Every widget is inside the canvas the overlay was made for. */
function expectFits(o: Saved) {
  for (const w of o.widgets) {
    expect(w.w).toBeGreaterThan(0)
    expect(w.h).toBeGreaterThan(0)
    expect(w.x).toBeGreaterThanOrEqual(0)
    expect(w.y).toBeGreaterThanOrEqual(0)
    expect(w.x + w.w).toBeLessThanOrEqual(o.width)
    expect(w.y + w.h).toBeLessThanOrEqual(o.height)
  }
}

for (const view of VIEWS) {
  test.describe(`New overlay size, ${view.name}`, () => {
    test.use({ viewport: view.viewport })

    test('1080p is picked first and makes a 1920 × 1080 overlay', async ({ page }) => {
      const dialog = await openDialog(page)
      await expect(dialog.getByRole('radio', { name: /1080p/ })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: /Blank/ })).toBeChecked()
      await expect(dialog.getByText('Pick its size.', { exact: true })).toBeVisible()
      await dialog.getByLabel('Name', { exact: true }).fill('Plain HD')
      await dialog.getByRole('button', { name: 'Create' }).click()
      await expect(page.getByText('“Plain HD” is ready.')).toBeVisible()
      await expect.poll(() => page.url()).toMatch(/#\/overlays\/ov-/)
      const o = await saved(page, 'Plain HD')
      expect([o.width, o.height]).toEqual([1920, 1080])
    })

    test('Vertical makes a 1080 × 1920 overlay', async ({ page }) => {
      const dialog = await openDialog(page)
      await card(page, 'Vertical').click()
      await expect(dialog.getByRole('radio', { name: /Vertical/ })).toBeChecked()
      await dialog.getByLabel('Name', { exact: true }).fill('Phone portrait')
      await dialog.getByRole('button', { name: 'Create' }).click()
      await expect.poll(() => page.url()).toMatch(/#\/overlays\/ov-/)
      const o = await saved(page, 'Phone portrait')
      expect([o.width, o.height]).toEqual([1080, 1920])
      expect(o.widgets).toHaveLength(0)
    })

    test('Custom says what is wrong, then takes a good size', async ({ page }) => {
      const dialog = await openDialog(page)
      await dialog.getByLabel('Name', { exact: true }).fill('Custom canvas')
      await card(page, 'Custom').click()
      const w = dialog.getByLabel('Width', { exact: true })
      const h = dialog.getByLabel('Height', { exact: true })
      await w.fill('100')
      await h.fill('100')
      await expect(dialog.getByRole('alert')).toContainText('between 320×180 and 7680×4320')
      await dialog.getByRole('button', { name: 'Create' }).click()
      // Nothing was made: the dialog is still open with the same words.
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('alert')).toContainText('between 320×180 and 7680×4320')
      await w.fill('12x4')
      await expect(dialog.getByRole('alert')).toContainText('whole numbers')
      await w.fill('1280')
      await h.fill('720')
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      await dialog.getByRole('button', { name: 'Create' }).click()
      await expect.poll(() => page.url()).toMatch(/#\/overlays\/ov-/)
      const o = await saved(page, 'Custom canvas')
      expect([o.width, o.height]).toEqual([1280, 720])
    })

    test('Copy one scales the overlay to the size you picked', async ({ page }) => {
      await open(page, 'overlays')
      const before = await saved(page, 'Main scene')
      const dialog = await openDialog(page)
      await card(page, 'Copy one').click()
      await expect(dialog.getByLabel('Overlay to copy')).toContainText('Main scene (1920 × 1080)')
      await dialog.getByLabel('Overlay to copy').selectOption({ label: 'Main scene (1920 × 1080)' })
      await card(page, 'Vertical').click()
      await dialog.getByLabel('Name', { exact: true }).fill('Main scene tall')
      await dialog.getByRole('button', { name: 'Create' }).click()
      await expect.poll(() => page.url()).toMatch(/#\/overlays\/ov-/)
      const copy = await saved(page, 'Main scene tall')
      expect([copy.width, copy.height]).toEqual([1080, 1920])
      expect(copy.widgets.length).toBe(before.widgets.length)
      expect(copy.widgets.length).toBeGreaterThan(0)
      expect(copy.widgets[0]!.w).toBeLessThan(before.widgets[0]!.w)
      expectFits(copy)
      // The original keeps its size and its layout (its URL and time are the engine's own).
      const after = await saved(page, 'Main scene')
      expect({ w: after.width, h: after.height, widgets: after.widgets }).toEqual({
        w: before.width,
        h: before.height,
        widgets: before.widgets,
      })
    })

    test('From a theme opens the themes and makes no overlay', async ({ page }) => {
      const dialog = await openDialog(page)
      await card(page, 'From a theme').click()
      await expect(dialog.getByLabel('Name', { exact: true })).toHaveCount(0)
      await dialog.getByRole('button', { name: 'Choose a theme' }).click()
      await expect.poll(() => page.url()).toContain('#/store?kind=theme')
      await open(page, 'overlays')
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2)
    })

    test('Match my Studio shows only when the Studio size is known', async ({ page }) => {
      const without = await openDialog(page)
      await expect(without.getByRole('radio', { name: /Match my Studio/ })).toHaveCount(0)
      await page.keyboard.press('Escape')
      const dialog = await openDialog(page, 'autoplay=0&latency=0&studioEngine=1')
      await expect(dialog.getByRole('radio', { name: /Match my Studio/ })).toHaveCount(1)
      await expect(dialog.getByText('Your Studio is 1920 × 1080.')).toBeVisible()
    })

    test('fits the screen and the cards work from the keyboard', async ({ page }) => {
      const dialog = await openDialog(page)
      await layoutSettled(page)
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(0)
      await expect(dialog.getByRole('button', { name: 'Create' })).toBeVisible()
      const first = dialog.getByRole('radio', { name: /1080p/ })
      await first.focus()
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await expect(dialog.getByRole('radio', { name: /Vertical/ })).toBeChecked()
      // Small text stays readable: nothing in the dialog is under 12 px.
      const smallest = await dialog.evaluate((d) =>
        Math.min(
          ...[...d.querySelectorAll('*')]
            .filter(
              (e) =>
                e.childNodes.length &&
                [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()),
            )
            .map((e) => parseFloat(getComputedStyle(e).fontSize)),
        ),
      )
      expect(smallest).toBeGreaterThanOrEqual(12)
    })
  })
}

for (const scheme of ['dark', 'light'] as const) {
  test(`the New overlay dialog has no serious accessibility problems (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await openDialog(page)
    await card(page, 'Custom').click()
    await noMotion(page)
    await layoutSettled(page)
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('dialog[open]')
      .analyze()
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
      [],
    )
  })
}
