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
    await page.getByTestId('motion-idle-trigger').click()
    await page
      .getByTestId('motion-idle-listbox')
      .getByRole('option', { name: /^Jelly/ })
      .click()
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
    await page.getByTestId('motion-in-trigger').click()
    await page
      .getByTestId('motion-in-listbox')
      .getByRole('option', { name: /^Bolt strike/ })
      .click()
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
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    const looks = page.getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    const row = looks.getByRole('button', { name: /^Amount ≥ 500/ })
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
    await expect(looks.getByRole('button', { name: /^Amount ≥ 500 \(1\)/ })).toBeVisible()
    await expect(looks.getByRole('button', { name: /^Amount ≥ 500 \(2\)/ })).toBeVisible()
  })
})

test.describe('Motion tiles (58)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('no more than four tiles play at once, however many are on screen', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await page.locator('#tab-motion').click()
    await expect(page.getByTestId('motion-in-trigger')).toBeVisible()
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

const eventsNav = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })

test.describe('Rules a look can have (61)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  // A new look starts with a rule its event can carry, never "With a message" for a follow.
  const starts: Array<[RegExp, string, RegExp]> = [
    [/^Sub/, 'Sub looks', /^Tier 2\+/],
    [/^Resub/, 'Resub looks', /^Months ≥ 6/],
    [/^Gift/, 'Gift looks', /^Amount ≥ 5/],
    [/^Tip/, 'Tip looks', /^Amount ≥ 500/],
    [/^Raid/, 'Raid looks', /^Amount ≥ 10/],
    [/^Redeem/, 'Redeem looks', /^Amount ≥ 1,000/],
  ]
  for (const [event, list, row] of starts)
    test(`Add look on ${list.replace(' looks', '')} starts with ${row.source}`, async ({
      page,
    }) => {
      await open(page, 'alerts')
      await eventsNav(page).getByRole('button', { name: event }).first().click()
      const looks = page.getByRole('list', { name: list })
      await looks.getByRole('button', { name: 'Add look' }).click()
      await expect(looks.getByRole('button', { name: row })).toBeVisible()
      await expect(looks).not.toContainText('With a message')
    })

  test('Add look on Follow makes a look for a platform, one per platform', async ({ page }) => {
    await open(page, 'alerts')
    await eventsNav(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    const looks = page.getByRole('list', { name: 'Follow looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await expect(looks.getByRole('button', { name: /^Twitch follow/ })).toBeVisible()
    await looks.getByRole('button', { name: 'Add look' }).click()
    await expect(looks.getByRole('button', { name: /^Kick follow/ })).toBeVisible()
    await expect(looks.getByRole('button', { name: /^Twitch follow/ })).toBeVisible()
    await expect(looks).not.toContainText('With a message')
  })

  test('the When tab offers only what the event carries', async ({ page }) => {
    await open(page, 'alerts')
    // A tip can have an amount or a message.
    await eventsNav(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Plays when').locator('option')).toHaveText([
      'Amount at least',
      'Has a message',
    ])
    // A raid has an amount, no message.
    await eventsNav(page).getByRole('button', { name: /^Raid/ }).first().click()
    await page
      .getByRole('list', { name: 'Raid looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Plays when').locator('option')).toHaveText(['Amount at least'])
    // A follow has neither: it is told by platform, and says so.
    await eventsNav(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page
      .getByRole('list', { name: 'Follow looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Plays when')).toHaveCount(0)
    await expect(page.getByTestId('when-platform-only')).toContainText('carry no amount or message')
  })

  test('the Look tab says when the look plays, and Change opens the When tab', async ({ page }) => {
    await open(page, 'alerts')
    await eventsNav(page).getByRole('button', { name: /^Tip/ }).first().click()
    // One look only: nothing to say yet.
    await expect(page.getByTestId('plays-when')).toHaveCount(0)
    await page
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    // Add look moves to the When tab (65); the Look tab is one click back.
    await expect(page.getByRole('tab', { name: 'When' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: 'Look', exact: true }).click()
    const line = page.getByTestId('plays-when')
    await expect(line).toContainText('Plays when: the tip is 500 or more')
    await line.getByRole('button', { name: /Change/ }).click()
    await expect(page.getByRole('tab', { name: 'When' })).toHaveAttribute('aria-selected', 'true')
    // The look's rule is open to edit.
    await expect(page.getByLabel('Plays when')).toBeVisible()
  })
})

test.describe('The When tab (62)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const openWhen = async (page: Page) => {
    await open(page, 'alerts')
    await eventsNav(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
  }

  test('each look is one line; only one is open; Done folds it', async ({ page }) => {
    await openWhen(page)
    const pane = page.getByRole('tabpanel')
    // The normal look says what it is.
    await expect(
      pane.getByRole('button', { name: 'Normal look plays when nothing else matches' }),
    ).toBeVisible()
    const add = pane.getByRole('button', { name: 'Add a variation' })
    await add.click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(1)
    // The new look is open; its name, priority and chance are not in the way.
    await expect(pane.getByLabel('Plays when')).toBeVisible()
    await expect(pane.getByLabel('Name', { exact: true })).toHaveCount(0)
    await expect(pane.getByLabel('Priority')).toHaveCount(0)
    expect(await pane.locator('input[type="range"]').count()).toBe(0)
    // A second look opens, and the first folds to its one line.
    await add.click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(1)
    const rows = pane.locator('li:not([data-look-open]) button[aria-expanded="false"]')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Plays when')
    await expect(rows.first()).toContainText('Amount ≥ 500')
    // Done folds the open one; its edits are already in the design.
    await pane.getByRole('button', { name: 'Done' }).click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Discard' })).toBeEnabled()
    // Clicking a folded row opens it, and clicking its header again folds it.
    await rows.first().click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(1)
    await pane.locator('[data-look-open] button[aria-expanded="true"]').click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(0)
  })

  test('More options holds Name, Priority and Chance (one number, with a tip)', async ({
    page,
  }) => {
    await openWhen(page)
    const pane = page.getByRole('tabpanel')
    await pane.getByRole('button', { name: 'Add a variation' }).click()
    await pane.getByRole('button', { name: 'More options' }).click()
    await expect(pane.getByLabel('Name', { exact: true })).toHaveValue('Variation 1')
    await expect(pane.getByLabel('Priority')).toBeVisible()
    const chance = pane.getByLabel('Chance', { exact: true })
    await expect(chance).toHaveValue('1')
    // No slider, no second "exact" box, no long paragraph.
    expect(await pane.locator('input[type="range"]').count()).toBe(0)
    await expect(pane.getByLabel('Exact chance (0 to 1000)')).toHaveCount(0)
    await expect(pane.getByText(/share the alerts by this number/)).toHaveClass(/sr-only/)
    await chance.fill('5000')
    await expect(chance).toHaveValue('1000')
    // The box can be emptied to type a new number; leaving it empty goes back to the saved one.
    await chance.fill('')
    await expect(chance).toHaveValue('')
    await chance.fill('3')
    await expect(chance).toHaveValue('3')
    await chance.fill('')
    await pane.getByLabel('Priority').focus()
    await expect(chance).toHaveValue('3')
  })

  test('Done puts the keyboard back on the folded look, not on the page', async ({ page }) => {
    await openWhen(page)
    const pane = page.getByRole('tabpanel')
    await pane.getByRole('button', { name: 'Add a variation' }).click()
    await pane.getByRole('button', { name: 'Done' }).focus()
    await page.keyboard.press('Enter')
    await expect(pane.locator('[data-look-open]')).toHaveCount(0)
    await expect(pane.locator('li button[aria-expanded="false"]').first()).toBeFocused()
  })

  test('the add button and the cards use the neutral theme colours', async ({ page }) => {
    await openWhen(page)
    const pane = page.getByRole('tabpanel')
    await pane.getByRole('button', { name: 'Add a variation' }).click()
    const card = pane.locator('[data-look-open]')
    const colours = await card.evaluate((el) => {
      const probe = document.createElement('i')
      document.body.appendChild(probe)
      const resolve = (v: string) => {
        probe.style.color = `var(${v})`
        return getComputedStyle(probe).color
      }
      const out = {
        border: getComputedStyle(el).borderTopColor,
        line: resolve('--fc-line-strong'),
        accentLine: resolve('--fc-accent-line'),
      }
      probe.remove()
      return out
    })
    // Neutral border, not the accent-tinted one.
    expect(colours.border).toBe(colours.line)
    expect(colours.border).not.toBe(colours.accentLine)
    // "Add a variation" is the plain outlined button, not the brown tinted one.
    const add = pane.getByRole('button', { name: 'Add a variation' })
    await expect(add).toHaveClass(/border-line-strong/)
  })
})

test.describe('The When tab on a phone (62)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('rows fit the screen and the open card does not scroll sideways', async ({ page }) => {
    await open(page, 'alerts/tip')
    await page.locator('#tab-when').click()
    const pane = page.getByRole('tabpanel')
    await pane.getByRole('button', { name: 'Add a variation' }).click()
    await expect(pane.locator('[data-look-open]')).toHaveCount(1)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    const box = await pane.locator('[data-look-open]').boundingBox()
    expect(box!.width).toBeLessThanOrEqual(375)
  })
})

test.describe('The words always arrive (63)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  /** How visible the shown words and card are: 1 is fully drawn, 0 is hidden. */
  const shownWords = (page: Page) =>
    page.evaluate((sel) => {
      const f = document.querySelector(sel)
      const root = Array.from(f?.querySelectorAll('*') ?? [])
        .map((e) => e.shadowRoot)
        .find((r) => r?.querySelector('.fa'))
      if (!root) return null
      const card = root.querySelector<HTMLElement>('.fa')!
      const words = Array.from(root.querySelectorAll<HTMLElement>('.fa-text > *')).filter(
        (n) => !n.classList.contains('fa-spark') && (n.textContent ?? '').trim() !== '',
      )
      return {
        card: Number(getComputedStyle(card).opacity),
        words: words.map((n) => Number(getComputedStyle(n).opacity)),
        text: words.map((n) => n.textContent ?? '').join(' '),
      }
    }, stage)

  // Sparky peeks brings its words in after 0.8 s. An edit in the first moments of a play drew the
  // alert "at rest" 0.6 s in, with the words' arrival still waiting in its delay and held there:
  // only the character showed, for good (the owner, 8 Dec).
  for (const wait of [0, 150, 400, 700])
    test(`an edit ${wait} ms into a play leaves the words on stage`, async ({ page }) => {
      await open(page, 'designer/builtin.sparky-peeks')
      await page.getByRole('tab', { name: 'Text' }).click()
      const headline = page.getByLabel('Headline', { exact: true })
      await expect(headline).toBeVisible()
      await page.getByRole('button', { name: 'Replay' }).click()
      await page.waitForTimeout(wait)
      await headline.fill(`{name} just joined ${wait}`)
      // Past every entrance (held: nothing plays again by itself).
      await page.waitForTimeout(2500)
      const s = await shownWords(page)
      expect(s).not.toBeNull()
      expect(s!.words.length).toBeGreaterThan(0)
      // The edit itself reached the stage, not the headline from before it.
      expect(s!.text).toContain(`just joined ${wait}`)
      for (const o of s!.words) expect(o).toBeGreaterThan(0.99)
      expect(s!.card).toBeGreaterThan(0.99)
    })
})

test.describe('Add look goes to the When tab (65)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('from any tab: the When tab opens with the new look open and its rule focused', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await eventsNav(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page.getByRole('tab', { name: 'Text' }).click()
    await page
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await expect(page.getByRole('tab', { name: 'When' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('[data-look-open]')).toHaveCount(1)
    await expect(page.getByLabel('Plays when')).toBeFocused()
  })

  test('a follow look has no rule to pick: the platform choice takes the focus', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await eventsNav(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page
      .getByRole('list', { name: 'Follow looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await expect(page.getByRole('tab', { name: 'When' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByLabel('Only on')).toBeFocused()
  })

  test('picking an existing look does not change the tab', async ({ page }) => {
    await open(page, 'alerts')
    await eventsNav(page).getByRole('button', { name: /^Tip/ }).first().click()
    const looks = page.getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    // Back to the Look tab, then pick the normal look and the new one again: the tab stays put.
    await page.getByRole('tab', { name: 'Look' }).click()
    await looks.getByRole('button', { name: /^Every tip/ }).click()
    await expect(page.getByRole('tab', { name: 'Look' })).toHaveAttribute('aria-selected', 'true')
    await looks.getByRole('button', { name: /^Amount ≥ 500/ }).click()
    await expect(page.getByRole('tab', { name: 'Look' })).toHaveAttribute('aria-selected', 'true')
    // On the When tab it stays on the When tab.
    await page.getByRole('tab', { name: 'When' }).click()
    await looks.getByRole('button', { name: /^Every tip/ }).click()
    await expect(page.getByRole('tab', { name: 'When' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('[data-look-open]')).toHaveCount(0)
    // And the look picked on the left is the card that is open on the right.
    await looks.getByRole('button', { name: /^Amount ≥ 500/ }).click()
    await expect(page.locator('[data-look-open]')).toHaveCount(1)
    await expect(page.getByLabel('Plays when')).toBeVisible()
  })
})
