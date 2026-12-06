// Montserrat ships as one variable font (100 to 900), so every weight a design asks for is a
// real weight, never the one bundled face stretched or a faux bold.

import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'

type Demo = {
  client: {
    testAlert(r: { kind: string; design_id?: string }): Promise<unknown>
    setActiveAlertDesign(id: string | null): Promise<unknown>
    duplicateDesign(id: string): Promise<{ id: string }>
    design(id: string): Promise<{
      content: { events: Record<string, { variations: { look: { font: { weight: number } } }[] }> }
    }>
    saveDesign(d: unknown): Promise<unknown>
  }
}

async function open(page: Page) {
  await page.goto('/?demo&quiet')
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
}

test('each weight from 100 to 900 is its own width, and the rupee sign is in the font', async ({
  page,
}) => {
  await open(page)
  // Measured big: on Linux the browser rounds each glyph's advance to whole pixels, so at 40px
  // two neighbouring weights can come out the same width although the font differs.
  const widths = await page.evaluate(async () => {
    const out: Record<number, number> = {}
    const c = document.createElement('canvas').getContext('2d')!
    for (let w = 100; w <= 900; w += 100) {
      await document.fonts.load(`${w} 400px Montserrat`, 'Ferrocast ₹3,999')
      c.font = `${w} 400px Montserrat`
      out[w] = c.measureText('Ferrocast tips ₹3,999').width
    }
    return out
  })
  const list = Object.values(widths)
  // A single bundled weight gives the same width at every weight; a variable font grows.
  for (let i = 1; i < list.length; i++)
    expect(list[i], `weight ${(i + 1) * 100} is wider than ${i * 100}`).toBeGreaterThan(
      list[i - 1]!,
    )
  // The rupee sign comes from Montserrat itself: whatever the fallback is, it is the same width.
  const rupee = await page.evaluate(async () => {
    await document.fonts.load('400 40px Montserrat', '₹')
    const c = document.createElement('canvas').getContext('2d')!
    const w = (fallback: string) => {
      c.font = `400 40px Montserrat, ${fallback}`
      return c.measureText('₹').width
    }
    return [w('monospace'), w('serif'), w('cursive')]
  })
  expect(rupee[0]).toBeGreaterThan(0)
  expect(rupee[1]).toBe(rupee[0])
  expect(rupee[2]).toBe(rupee[0])
  const faces = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts]
      .filter((f) => f.family.replace(/["']/g, '') === 'Montserrat')
      .map((f) => ({ weight: f.weight, status: f.status, display: f.display }))
  })
  expect(faces.length).toBeGreaterThanOrEqual(2)
  for (const f of faces) {
    expect(f.weight).toBe('100 900')
    expect(f.display).toBe('swap')
  }
  expect(faces.some((f) => f.status === 'loaded')).toBe(true)
})

const diag: string[] = []

/** The title's width for an alert drawn at font weight `weight`, once the letters have settled. */
async function titleWidth(page: Page, weight: number) {
  const shot = process.env.FC_SHOT_DIR
  if (shot) mkdirSync(shot, { recursive: true })
  await page.evaluate(async (w) => {
    const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
    const copy = await d.client.duplicateDesign('builtin.sparky-peeks')
    const full = await d.client.design(copy.id)
    for (const e of Object.values(full.content.events))
      for (const v of e.variations) v.look.font.weight = w
    await d.client.saveDesign(full)
    await d.client.setActiveAlertDesign(copy.id)
    await d.client.testAlert({ kind: 'tip', design_id: copy.id })
  }, weight)
  const title = page.locator('.fc-design-host').locator('.fa-title').first()
  await expect(title).toBeVisible()
  // `fonts.ready` can be early: the font file starts loading when the words are first laid out.
  // Until a Montserrat face is loaded both weights draw in the fallback font, at one width.
  await page.waitForFunction(() =>
    [...document.fonts].some(
      (f) => f.family.replace(/["']/g, '') === 'Montserrat' && f.status === 'loaded',
    ),
  )
  await page.evaluate(() => document.fonts.ready)
  // The entry animation (the letters settle) is over after a moment.
  await page.waitForTimeout(1800)
  // The words' own width (a range over the text), not the title's box: in a layout where the
  // title block stretches to its card (an alert with the event icon, not a character) the box is
  // the same width at every weight, though the words are not.
  const width = await title.evaluate((el) => {
    const r = document.createRange()
    r.selectNodeContents(el)
    return r.getBoundingClientRect().width
  })
  const box = (await title.boundingBox())!.width
  const seen = await title.evaluate((el, w) => {
    const cs = getComputedStyle(el)
    return {
      family: cs.fontFamily.slice(0, 80),
      weight: cs.fontWeight,
      size: cs.fontSize,
      checks: document.fonts.check(`${w} 56px Montserrat`),
      faces: [...document.fonts]
        .filter((f) => f.family.includes('Montserrat'))
        .map((f) => `${f.weight}:${f.status}`),
      text: (el.textContent ?? '').slice(0, 40),
    }
  }, weight)
  diag.push(`w${weight}=${width} box=${box} ${JSON.stringify(seen)}`)
  if (shot)
    await page.locator('.fc-design-host').screenshot({ path: `${shot}/montserrat-${weight}.png` })
  await expect
    .poll(() => page.locator('.fc-design-host').locator('.fa').count(), { timeout: 14_000 })
    .toBe(0)
  return width
}

test('an alert in Montserrat 300 is lighter than the same alert in 800', async ({ page }) => {
  await open(page)
  const light = await titleWidth(page, 300)
  const heavy = await titleWidth(page, 800)
  // If this ever fails again, the message says what the page had when each width was taken.
  const seen = diag.splice(0).join(' | ')
  expect(light, `light ${light}, heavy ${heavy} :: ${seen}`).toBeLessThan(heavy - 4)
})
