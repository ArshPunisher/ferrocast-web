import { expect, test } from '@playwright/test'
import { demo, open, settled } from './helpers'

type Rule = {
  id: string
  kinds: string[]
  platforms: string[]
  enabled: boolean
  name: string
  variations: { id: string; title: string; layout: string; condition: unknown }[]
}

const rulesOf = (page: import('@playwright/test').Page) =>
  demo<Rule[]>(
    page,
    `async (d) => (await d.fetch(d.base + '/api/v1/alert-rules', { headers: { Authorization: 'Bearer demo-session' } })).json()`,
  )

/** The first enabled rule that answers the kind on the platform: what the engine fires. */
const picked = (rules: Rule[], platform: string, kind: string) =>
  rules.find(
    (r) =>
      r.enabled &&
      r.kinds.includes(kind) &&
      (r.platforms.length === 0 || r.platforms.includes(platform)),
  )

for (const viewport of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile-375', width: 375, height: 812 },
] as const) {
  test.describe(`Alerts: the rule is the truth (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('shows every look of the rule and a Save of one look keeps the others', async ({
      page,
    }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await expect(stage).toBeVisible()
      await settled(page)
      const before = picked(await rulesOf(page), 'twitch', 'subscription')!
      const conditioned = before.variations.filter((v) => v.condition !== null)
      expect(conditioned.length).toBeGreaterThan(0)

      await stage.getByRole('list', { name: 'Twitch events' }).getByText('Sub & Resub').click()
      const looks = stage.getByRole('group', { name: 'Looks for this event' })
      await expect(looks.getByRole('button')).toHaveCount(before.variations.length)
      await expect(looks.getByRole('button', { name: 'A year or more' })).toBeVisible()

      await looks.getByRole('button', { name: 'Default' }).click()
      await stage.getByRole('tab', { name: 'Message' }).click()
      await stage.getByRole('textbox', { name: 'Headline' }).fill('Edited {name}')
      await stage.getByRole('button', { name: 'Save' }).click()
      await expect(stage.getByText('Unsaved changes')).toHaveCount(0)

      const after = picked(await rulesOf(page), 'twitch', 'subscription')!
      expect(after.variations.map((v) => v.id).sort()).toEqual(
        before.variations.map((v) => v.id).sort(),
      )
      // Only the look that was edited changed; every other look keeps its title and condition.
      const edited = before.variations.find((v) => v.condition === null)!
      for (const was of before.variations) {
        const now = after.variations.find((v) => v.id === was.id)!
        expect(now.condition, `${was.id} condition`).toEqual(was.condition)
        expect(now.title, `${was.id} title`).toBe(
          was.id === edited.id ? 'Edited {name}' : was.title,
        )
      }
      for (const v of after.variations) expect(['stack', 'side', 'banner']).toContain(v.layout)
    })

    test('says that Kick gets its own copy of a shared rule before the Save, and names it', async ({
      page,
    }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await stage.getByRole('tab', { name: 'Kick' }).click()
      await expect(stage.getByTestId('alerts-split-note')).toHaveCount(0)
      await stage.getByRole('button', { name: '+ Look' }).click()
      await expect(stage.getByTestId('alerts-split-note')).toContainText(
        'Kick gets its own copy of this rule',
      )
      await stage.getByRole('button', { name: 'Why this rule is copied' }).click()
      await expect(page.getByText(/Follow \(Kick\)/)).toBeVisible()
      await page.keyboard.press('Escape')
      await stage.getByRole('button', { name: 'Save' }).click()
      await expect(stage.getByText('Unsaved changes')).toHaveCount(0)
      expect((await rulesOf(page)).map((r) => r.name)).toContain('Follow (Kick)')
    })

    test('remembers the platform that was picked across a reload', async ({ page }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await stage.getByRole('tab', { name: 'Kick' }).click()
      await expect(stage.getByRole('tab', { name: 'Kick' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      await page.reload()
      await expect(page.getByTestId('alerts-stage')).toBeVisible()
      await expect(
        page.getByTestId('alerts-stage').getByRole('tab', { name: 'Kick' }),
      ).toHaveAttribute('aria-selected', 'true')
    })

    test('the platform icons fill their box', async ({ page }) => {
      await open(page, 'alerts')
      const stage = page.getByTestId('alerts-stage')
      await expect(stage).toBeVisible()
      const icon = stage.getByRole('tab', { name: 'Twitch' }).locator('svg').first()
      const sizes = await icon.evaluate((svg) => {
        const outer = svg.getBoundingClientRect()
        const drawn = svg.querySelector('path')!.getBoundingClientRect()
        return { outer: outer.width, drawn: drawn.width, drawnHeight: drawn.height }
      })
      expect(sizes.outer).toBeGreaterThanOrEqual(14)
      // The drawing spans most of the icon's box (it was a few pixels in a corner before).
      expect(sizes.drawn).toBeGreaterThan(sizes.outer * 0.7)
      expect(sizes.drawnHeight).toBeGreaterThan(sizes.outer * 0.7)
    })
  })
}

test.describe('Alerts on a phone (375 px)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('Save and Discard stay in view and are big enough to tap, and so are the switches', async ({
    page,
  }) => {
    await open(page, 'alerts')
    const stage = page.getByTestId('alerts-stage')
    await expect(stage).toBeVisible()
    await stage.getByRole('button', { name: '+ Look' }).click()
    const save = stage.getByRole('button', { name: 'Save' })
    const discard = stage.getByRole('button', { name: 'Discard' })
    // At the end of the page and again part-way up: the bar stays put, and a tap on the middle
    // of each button lands on that button, not on the tab bar or the content behind it.
    const scrollEnd = () =>
      page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const scrollMiddle = () =>
      page.evaluate(() => window.scrollTo(0, Math.floor(document.documentElement.scrollHeight / 3)))
    for (const position of [scrollEnd, scrollMiddle]) {
      await position()
      for (const button of [save, discard]) {
        await expect(button).toBeInViewport({ ratio: 1 })
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40)
        const box = (await button.boundingBox())!
        const landed = await button.evaluate(
          (el, p) => document.elementFromPoint(p.x, p.y)?.closest('button') === el,
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        )
        expect(landed).toBe(true)
      }
    }
    await scrollEnd()
    // The page still scrolls to its end, and the bar covers nothing it cannot be scrolled past.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    await page.evaluate(() => window.scrollTo(0, 0))
    const sw = stage.getByRole('switch', { name: 'Twitch Follow alerts' })
    const r = (await sw.boundingBox())!
    const tap = await sw.evaluate((el) => {
      // The tap area is the button plus its ::after, which reaches past it on every side.
      const after = getComputedStyle(el, '::after')
      const reach = (v: string) => Math.abs(parseFloat(v))
      return {
        position: after.position,
        height: el.getBoundingClientRect().height + reach(after.top) + reach(after.bottom),
      }
    })
    expect(tap.position).toBe('absolute')
    expect(tap.height).toBeGreaterThanOrEqual(40)
    // And a touch above and below the track really lands on the switch, not on the row behind it.
    const hits = await page.evaluate(
      ({ x, top, bottom }) => {
        const at = (px: number, py: number) =>
          document.elementFromPoint(px, py)?.closest('[role="switch"]')?.getAttribute('aria-label')
        return [at(x, top - 6), at(x, bottom + 6)]
      },
      { x: r.x + r.width / 2, top: r.y, bottom: r.y + r.height },
    )
    expect(hits).toEqual(['Twitch Follow alerts', 'Twitch Follow alerts'])
  })
})
