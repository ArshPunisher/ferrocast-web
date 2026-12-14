// The Alerts page is ONE editor, the A2 alert editor: events with on/off switches on the left,
// the stage in the middle, the inspector on the right, and Test / Send to stream / Clear queue.

import { expect, test, type Page } from '@playwright/test'
import { demo, open } from './helpers'

const pick = async (page: Page, platform: string) => {
  await page.getByRole('combobox', { name: 'Show alerts for' }).click()
  await page
    .getByRole('listbox', { name: 'Show alerts for' })
    .getByRole('option', { name: new RegExp(platform) })
    .click()
}
const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })
const follow = (page: Page) => events(page).getByRole('switch', { name: 'Follow alerts' })

test.describe('Alerts page = the A2 editor', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('opens the editor, with the design, switches and the page’s actions', async ({ page }) => {
    await open(page, 'alerts')
    await expect(page.getByRole('heading', { level: 1, name: 'Alerts' })).toBeVisible()
    // No link away to the gallery: Change design is an in-page modal button now.
    await expect(page.getByRole('link', { name: /Change design$/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Change design' })).toBeVisible()
    await expect(page.getByTestId('used-by')).toHaveCount(0)
    // The old page's layout and Classic editor link are gone.
    await expect(page.getByTestId('alerts-stage')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Classic editor' })).toHaveCount(0)
    // The A2 parts.
    await expect(events(page)).toBeVisible()
    await expect(page.getByRole('tablist', { name: 'Inspector sections' })).toBeVisible()
    for (const name of ['Discard', 'Save', 'Apply'])
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Preview mode' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send to stream' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^More test options/ })).toBeVisible()
    await page.getByRole('button', { name: /^More test options/ }).click()
    await expect(page.getByRole('menuitem', { name: /^Clear queue/ })).toBeVisible()
    await page.keyboard.press('Escape')
    // Every listed event has a switch.
    await expect(events(page).getByRole('switch')).toHaveCount(12)
  })

  test('Advanced tab shows only one Custom CSS box at a time without losing either CSS', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await page.getByRole('tab', { name: 'Advanced' }).click()
    const pane = page.getByRole('tabpanel')
    const designCss = pane.getByLabel('Custom CSS', { exact: true })
    await expect(designCss).toHaveCount(1)
    await designCss.fill('.fa-title { color: gold; }')
    // Turning custom code on hides design Custom CSS and shows the custom code CSS box.
    await pane.getByRole('switch', { name: 'Use custom HTML & CSS' }).click()
    const customCss = pane.getByLabel('Custom CSS', { exact: true })
    await expect(customCss).toHaveCount(1)
    await expect(customCss).not.toHaveValue('.fa-title { color: gold; }')
    await customCss.fill('.custom-title { color: cyan; }')
    // Turning custom code back off restores design Custom CSS with its text intact.
    await pane.getByRole('switch', { name: 'Use custom HTML & CSS' }).click()
    await expect(pane.getByLabel('Custom CSS', { exact: true })).toHaveCount(1)
    await expect(pane.getByLabel('Custom CSS', { exact: true })).toHaveValue(
      '.fa-title { color: gold; }',
    )
    // Turning custom code back on restores the custom-code CSS with its text intact.
    await pane.getByRole('switch', { name: 'Use custom HTML & CSS' }).click()
    await expect(pane.getByLabel('Custom CSS', { exact: true })).toHaveCount(1)
    await expect(pane.getByLabel('Custom CSS', { exact: true })).toHaveValue(
      '.custom-title { color: cyan; }',
    )
  })

  test('a switch under one platform sets that platform only; All platforms shows the mix', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await expect(follow(page)).toHaveAttribute('aria-checked', 'true')
    await pick(page, 'Twitch')
    await follow(page).click()
    await expect(follow(page)).toHaveAttribute('aria-checked', 'false')
    await expect(
      page.getByText('Follow alerts turned off for Twitch.', { exact: false }),
    ).toHaveCount(0)
    await pick(page, 'Kick')
    await expect(follow(page)).toHaveAttribute('aria-checked', 'true')

    // All platforms: on for Kick, off for Twitch = mixed, said in words.
    await pick(page, 'All platforms')
    await expect(follow(page)).toHaveAttribute('data-mixed', 'true')
    await expect(page.getByTestId('switch-note-follow')).toHaveText('On for Kick only')
    await expect(follow(page)).toHaveAccessibleDescription('On for Kick only')

    // A press from mixed turns every platform on.
    await follow(page).click()
    await expect(follow(page)).toHaveAttribute('aria-checked', 'true')
    await expect(follow(page)).not.toHaveAttribute('data-mixed', 'true')
    await expect(page.getByTestId('switch-note-follow')).toHaveCount(0)
    await pick(page, 'Twitch')
    await expect(follow(page)).toHaveAttribute('aria-checked', 'true')

    // Off under All platforms sets every platform.
    await pick(page, 'All platforms')
    await follow(page).click()
    await expect(follow(page)).toHaveAttribute('aria-checked', 'false')
    await pick(page, 'Kick')
    await expect(follow(page)).toHaveAttribute('aria-checked', 'false')
  })

  test('Resub shares Sub’s switch on Twitch, and says so', async ({ page }) => {
    await open(page, 'alerts')
    const resub = events(page).getByRole('switch', { name: 'Resub alerts' })
    const sub = events(page).getByRole('switch', { name: 'Sub alerts', exact: true })
    await expect(page.getByTestId('switch-note-resub')).toHaveText('Switches with Sub on Twitch')
    await sub.click()
    await expect(resub).toHaveAttribute('aria-checked', 'false')
    // Resub is Twitch only, so turning it on leaves Sub on for Twitch and still off for Kick.
    await resub.click()
    await expect(resub).toHaveAttribute('aria-checked', 'true')
    await expect(sub).toHaveAttribute('data-mixed', 'true')
    await expect(page.getByTestId('switch-note-sub')).toHaveText('On for Twitch only')
  })

  test('Send to stream queues the alert, and Clear queue empties it', async ({ page }) => {
    await open(page, 'alerts')
    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect(page.getByText('Alert sent to stream.')).toBeVisible()
    await page.getByRole('button', { name: /^More test options/ }).click()
    await page.getByRole('menuitem', { name: /^Clear queue/ }).click()
    await expect(page.getByText('Alert queue cleared.')).toBeVisible()
  })

  test('the old routes open this editor on the rule’s event', async ({ page }) => {
    await open(page, 'alerts/legacy')
    await expect(events(page)).toBeVisible()
    await open(page, 'alerts/raid')
    await expect(events(page).getByRole('button', { name: /^Raid/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  test('with a built-in open, Save makes your copy and stays on the page (it does not play yet)', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await expect(page.getByTestId('built-in-note')).toHaveCount(0)
    await expect(page.getByText('Built-in. Apply saves your own copy.')).toHaveCount(0)
    await page.getByRole('button', { name: 'Image left' }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    await expect(page).toHaveURL(/#\/alerts$/)
    // The page now shows your copy ("Mine"), not the built-in. Nothing is live until Apply.
    await expect(page.getByRole('textbox', { name: 'Design name' })).toBeVisible()
    await expect(page.getByTestId('built-in-note')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await expect(page.getByText('Live: your alerts use this design')).toHaveCount(0)
  })
})

test.describe('Alerts page without the event list (phone, narrow window)', () => {
  for (const size of [
    { name: '375', width: 375, height: 812 },
    { name: '1100', width: 1100, height: 800 },
  ]) {
    test(`the event on screen has its switch at ${size.name} px`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await open(page, 'alerts')
      const row = page.getByTestId('event-switch-row')
      const sw = row.getByRole('switch', { name: 'Follow alerts' })
      await expect(sw).toHaveAttribute('aria-checked', 'true')
      await sw.click()
      await expect(sw).toHaveAttribute('aria-checked', 'false')
      await expect(page.getByText('Follow alerts turned off for Twitch, Kick.')).toBeVisible()
      // The page does not scroll sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
    })
  }
})

test.describe('what only the old rule editor had, now in the When tab', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Interrupt is a rule setting: off by default, on after a press, kept by the engine', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
    const sw = page.getByRole('switch', { name: 'Interrupt the alert on screen' })
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(await demo<boolean>(page, '(d) => d.rules.find((r) => r.id === "tip").interrupt')).toBe(
      true,
    )
    // Under one platform's switch it is that platform's: Follow on Twitch only.
    await pick(page, 'Twitch')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('switch', { name: 'Interrupt the alert on screen' }).click()
    await pick(page, 'Kick')
    await expect(
      page.getByRole('switch', { name: 'Interrupt the alert on screen' }),
    ).toHaveAttribute('aria-checked', 'false')
  })

  test('a variation has a Chance (default Equal) and a Priority, saved on the look', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    // The default look has no chance; the new variation starts at 1 (an equal share), under More options.
    await page.getByRole('button', { name: 'More options' }).click()
    const chance = page.getByLabel('Chance', { exact: true })
    await expect(chance).toHaveValue('1')
    await chance.fill('7')
    await expect(chance).toHaveValue('7')
    await page.getByLabel('Priority').fill('9')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    const saved = await demo<{ weight?: number; priority: number }[]>(
      page,
      '(d) => d.designs.all().filter((x) => !x.built_in)[0].content.events.tip.variations.slice(1)',
    )
    expect(saved[0]!.weight).toBe(7)
    expect(saved[0]!.priority).toBe(9)
    // Back to Equal: the field goes away, so the file is what 4.1 would write.
    // The page reopened on your copy: pick the variation again, then Equal.
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await events(page)
      .getByRole('button', { name: /^Amount ≥ 500/ })
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    // A look with its own chance opens with More options already shown.
    await expect(page.getByLabel('Chance', { exact: true })).toHaveValue('7')
    await page.getByLabel('Chance', { exact: true }).fill('1')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Design saved.')).toBeVisible()
    const after = await demo<Record<string, unknown>[]>(
      page,
      '(d) => d.designs.all().filter((x) => !x.built_in)[0].content.events.tip.variations.slice(1)',
    )
    expect('weight' in after[0]!).toBe(false)
  })

  test('Chance saved on a rule’s look by the old page moves onto the design look on opening', async ({
    page,
  }) => {
    await open(page, 'home')
    // What 4.1 left behind: the rule's look has a Chance; the design look with its id has none.
    const id = await demo<string>(
      page,
      `(d) => {
        const design = d.designs.all().find((x) => x.id === 'builtin.sparky-peeks')
        const lookId = design.content.events.tip.variations[0].id
        const rule = d.rules.find((r) => r.id === 'tip')
        rule.variations[0].id = lookId
        rule.variations[0].weight = 4
        return lookId
      }`,
    )
    await page.goto('./?autoplay=0&latency=0#/alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await expect(page.getByTestId('moved-chance')).toContainText('A Chance value')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    const weight = await demo<number | undefined>(
      page,
      `(d) => d.designs.all().filter((x) => !x.built_in)[0].content.events.tip.variations.find((v) => v.id === ${JSON.stringify(id)}).weight`,
    )
    expect(weight).toBe(4)
    await expect(page.getByTestId('moved-chance')).toHaveCount(0)
    // Review #15b: on a design of my own (the page stays on it when saving), a later edit is not
    // "moved Chance values" again. Another old chance is put on the rule, and the copy opened.
    const copy = (
      await demo<string[]>(
        page,
        '(d) => d.designs.all().filter((x) => !x.built_in).map((x) => x.id)',
      )
    )[0]!
    await demo(
      page,
      `(d) => {
        const design = d.designs.all().find((x) => x.id === ${JSON.stringify(copy)})
        const rule = d.rules.find((r) => r.id === 'follow')
        rule.variations[0].id = design.content.events.follow.variations[0].id
        rule.variations[0].weight = 6
      }`,
    )
    await page.evaluate((id) => (location.hash = '#/designer/' + id), copy)
    await expect(page.getByTestId('moved-chance')).toContainText('A Chance value')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Design saved.')).toBeVisible()
    await expect(page.getByTestId('moved-chance')).toHaveCount(0)
    await page.getByRole('button', { name: 'Image left' }).click()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
    await expect(page.getByTestId('moved-chance')).toHaveCount(0)
  })
  // Review #19a: Only on Twitch, then back to All, gave a Follow look an Amount condition, which a
  // follow can never match.
  test('a Follow look taken off a platform gets a condition a follow can meet', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    // A follow look starts as a Twitch look (a follow has no amount or message to tell it by), and
    // can only be moved to another platform, never to "All" with no rule at all.
    const only = page.getByLabel('Only on')
    await expect(only).toHaveValue('twitch')
    await expect(only.locator('option')).toHaveText(['Twitch', 'Kick'])
    await expect(page.getByLabel('Plays when')).toHaveCount(0)
    await expect(page.getByLabel('Amount', { exact: true })).toHaveCount(0)
  })
  // Review #24a: Move up on the second look disables it (it is now first); focus fell to the page.
  test('moving a look to the end of the list keeps the keyboard on the Move buttons', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    const up = page.getByRole('button', { name: /^Move .* up$/ })
    const down = page.getByRole('button', { name: /^Move .* down$/ })
    await up.focus()
    await page.keyboard.press('Enter')
    await expect(up).toBeDisabled()
    await expect(down).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(down).toBeDisabled()
    await expect(up).toBeFocused()
  })

  test('shows heading and switches within 2 s while the active design request is still pending', async ({
    page,
  }) => {
    // Hold only the active design payload fetch (designs/builtin.*) for 2.5 s; rules and active-alert finish right away.
    await page.goto('./?autoplay=0&latency=2500&latency_path=/api/v1/designs/builtin.#/alerts')
    await expect(page.getByRole('heading', { level: 1, name: 'Alerts' })).toBeVisible({
      timeout: 2_000,
    })
    await expect(follow(page)).toBeVisible({ timeout: 2_000 })
    // Preview and settings show their own small loading states while active design requests wait.
    await expect(page.getByTestId('alerts-preview-loading')).toBeVisible()
    await expect(page.getByTestId('alerts-inspector-loading')).toBeVisible()
    await expect(page.locator('figure[aria-label$="alert preview"] .fc-design-host')).toHaveCount(0)

    // Event switches are interactive before the active design finishes loading.
    await follow(page).click()
    await expect(follow(page)).toHaveAttribute('aria-checked', 'false')

    // Once the active design requests complete, preview and inspector load without dropping switch state.
    await expect(page.locator('figure[aria-label$="alert preview"] .fc-design-host')).toBeVisible()
    await expect(page.getByTestId('alerts-preview-loading')).toHaveCount(0)
    await expect(page.getByTestId('alerts-inspector-loading')).toHaveCount(0)
    await expect(follow(page)).toHaveAttribute('aria-checked', 'false')
  })

  const gateBuiltinDesign = async (page: Page) => {
    await open(page, 'home')
    await page.evaluate(() => {
      const d = window.__ferrocastDemo as unknown as {
        route: (method: string, url: URL, body: unknown) => Promise<unknown>
      }
      const realRoute = d.route.bind(d)
      let release!: () => void
      ;(window as unknown as { __releaseDesign: () => void }).__releaseDesign = () => release?.()
      const gate = new Promise<void>((r) => {
        release = r
      })
      d.route = async (method, url, body) => {
        if (url.pathname.includes('/api/v1/designs/builtin.')) await gate
        return realRoute(method, url, body)
      }
    })
    await page.evaluate(() => (location.hash = '#/alerts'))
    return () =>
      page.evaluate(() => (window as unknown as { __releaseDesign: () => void }).__releaseDesign())
  }

  test('does not shift switches, preview bar, or inspector when the design finishes loading', async ({
    page,
  }) => {
    const releaseDesign = await gateBuiltinDesign(page)
    const subSwitch = events(page).getByRole('switch', { name: 'Sub alerts', exact: true })
    await expect(subSwitch).toBeVisible()
    await expect(page.getByTestId('alerts-timeline-loading')).toBeVisible()

    const subBefore = (await subSwitch.boundingBox())!.y
    const sendBefore = (await page.getByRole('button', { name: 'Send to stream' }).boundingBox())!.y
    const barBefore = (await page.getByTestId('preview-bar').boundingBox())!.y

    await releaseDesign()
    await expect(page.locator('figure[aria-label$="alert preview"] .fc-design-host')).toBeVisible()
    await expect(page.getByTestId('alerts-timeline-loading')).toHaveCount(0)

    const subAfter = (await subSwitch.boundingBox())!.y
    const sendAfter = (await page.getByRole('button', { name: 'Send to stream' }).boundingBox())!.y
    const barAfter = (await page.getByTestId('preview-bar').boundingBox())!.y

    expect(Math.abs(subAfter - subBefore)).toBeLessThanOrEqual(4)
    expect(Math.abs(sendAfter - sendBefore)).toBeLessThanOrEqual(4)
    expect(Math.abs(barAfter - barBefore)).toBeLessThanOrEqual(4)
  })

  test('does not shift the inspector down on narrow viewports when the design finishes loading', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 })
    const releaseDesign = await gateBuiltinDesign(page)
    const inspector = page.getByRole('region', { name: 'Inspector' })
    await expect(inspector).toBeVisible()
    await expect(page.getByTestId('alerts-timeline-loading')).toBeVisible()

    const inspectorBefore = (await inspector.boundingBox())!.y
    await releaseDesign()
    await expect(page.locator('figure[aria-label$="alert preview"] .fc-design-host')).toBeVisible()
    await expect(page.getByTestId('alerts-timeline-loading')).toHaveCount(0)
    const inspectorAfter = (await inspector.boundingBox())!.y

    expect(Math.abs(inspectorAfter - inspectorBefore)).toBeLessThanOrEqual(4)
  })
})

test.describe('Alert design card & Change design dialog', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('Alert design card keeps thumbnail (16:9), name/origin, and Change design on one row on desktop, wrapping only at 375 px, with sentence-case headings', async ({
    page,
  }) => {
    await open(page, 'alerts')
    const card = page.getByTestId('alert-design-card')
    await expect(card).toBeVisible()

    const desktopMetrics = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-testid="alert-design-card"]')!
      const thumb = cardEl.querySelector<HTMLElement>('.fc-design-thumb-mini')!
      const btn = cardEl.querySelector<HTMLElement>('.fc-change-design-btn')!
      const titles = [...document.querySelectorAll<HTMLElement>('.fc-look-card-title')]
      const tr = thumb.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return {
        thumbW: tr.width,
        thumbH: tr.height,
        thumbRight: tr.right,
        btnLeft: br.left,
        centerDiffY: Math.abs(tr.top + tr.height / 2 - (br.top + br.height / 2)),
        titles: titles.map((el) => ({
          text: el.textContent?.trim(),
          transform: getComputedStyle(el).textTransform,
        })),
      }
    })

    expect(desktopMetrics.thumbW).toBeGreaterThanOrEqual(80)
    expect(desktopMetrics.thumbH).toBeGreaterThanOrEqual(45)
    expect(Math.abs(desktopMetrics.thumbW / desktopMetrics.thumbH - 16 / 9)).toBeLessThan(0.1)
    expect(desktopMetrics.btnLeft).toBeGreaterThan(desktopMetrics.thumbRight)
    expect(desktopMetrics.centerDiffY).toBeLessThan(16)
    expect(desktopMetrics.titles).toEqual([
      { text: 'Alert design', transform: 'none' },
      { text: 'Colours and plate', transform: 'none' },
    ])

    // At 375 px, Change design wraps cleanly under thumbnail + name/source with >= 40 px height.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByRole('tab', { name: 'Look' }).click()
    const phoneMetrics = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-testid="alert-design-card"]')!
      const thumb = cardEl.querySelector<HTMLElement>('.fc-design-thumb-mini')!
      const btn = cardEl.querySelector<HTMLElement>('.fc-change-design-btn')!
      const tr = thumb.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return {
        btnTop: br.top,
        thumbBottom: tr.bottom,
        btnHeight: br.height,
        noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
      }
    })
    expect(phoneMetrics.btnTop).toBeGreaterThanOrEqual(phoneMetrics.thumbBottom - 2)
    expect(phoneMetrics.btnHeight).toBeGreaterThanOrEqual(40)
    expect(phoneMetrics.noOverflow).toBe(true)
  })

  test('Finding 14: Alert design card wraps Change design cleanly on narrow desktop docks (350 px) so design name is not crushed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      localStorage.setItem('fc-alerts-dock-right', '350')
    })
    await open(page, 'alerts')
    await expect(page.getByTestId('alert-design-card')).toBeVisible()
    const narrowMetrics = await page.evaluate(() => {
      const cardEl = document.querySelector('[data-testid="alert-design-card"]')!
      const thumb = cardEl.querySelector<HTMLElement>('.fc-design-thumb-mini')!
      const btn = cardEl.querySelector<HTMLElement>('.fc-change-design-btn')!
      const summary = cardEl.querySelector<HTMLElement>('.fc-design-summary')!
      const nameBlock = summary.children[1] as HTMLElement
      return {
        nameWidth: nameBlock.getBoundingClientRect().width,
        btnTop: btn.getBoundingClientRect().top,
        thumbBottom: thumb.getBoundingClientRect().bottom,
      }
    })
    expect(narrowMetrics.btnTop).toBeGreaterThanOrEqual(narrowMetrics.thumbBottom - 2)
    expect(narrowMetrics.nameWidth).toBeGreaterThanOrEqual(120)
  })

  test('opens grouped design list (3/2/1 cols, <=140px thumbs), In use badge without Use button, outline-to-accent card click & keyboard Use, Escape focus restore, and unsaved guard', async ({
    page,
  }) => {
    await open(page, 'alerts')
    // Seed a custom design and install a store theme with content.alert_design so "Your designs" includes both.
    await demo(
      page,
      `async (d) => {
        const hdrs = { Authorization: 'Bearer demo-session', 'content-type': 'application/json' }
        const r = await d.fetch(d.base + '/api/v1/designs/builtin.sparky-peeks/duplicate', { method: 'POST', headers: hdrs, body: '{}' })
        const copy = await r.json()
        copy.name = 'Custom Stream Alert'
        copy.content.events.follow.variations[0].look.layout = 'right'
        await d.fetch(d.base + '/api/v1/designs/' + copy.id, { method: 'PUT', headers: hdrs, body: JSON.stringify(copy) })
        await d.fetch(d.base + '/api/v1/store/install', { method: 'POST', headers: hdrs, body: JSON.stringify({ id: 'aurora-pulse' }) })
      }`,
    )

    const card = page.getByTestId('alert-design-card')
    await expect(card).toContainText('Sparky peeks')
    await expect(card).toContainText('Built-in')
    const changeBtn = card.getByRole('button', { name: 'Change design' })

    const miniStageMetrics = await card.evaluate((el) => {
      const thumb = el.querySelector<HTMLElement>('.fc-design-thumb-mini')!
      const fig = thumb.querySelector<HTMLElement>('figure')!
      const tr = thumb.getBoundingClientRect()
      const fr = fig.getBoundingClientRect()
      return {
        figRadius: getComputedStyle(fig).borderTopLeftRadius,
        figBorder: getComputedStyle(fig).borderTopWidth,
        gapLeft: Math.abs(fr.left - (tr.left + 1)),
        gapTop: Math.abs(fr.top - (tr.top + 1)),
        gapRight: Math.abs(tr.right - 1 - fr.right),
        gapBottom: Math.abs(tr.bottom - 1 - fr.bottom),
      }
    })
    expect(miniStageMetrics.figRadius).toBe('0px')
    expect(miniStageMetrics.figBorder).toBe('0px')
    expect(miniStageMetrics.gapLeft).toBeLessThanOrEqual(1.5)
    expect(miniStageMetrics.gapTop).toBeLessThanOrEqual(1.5)
    expect(miniStageMetrics.gapRight).toBeLessThanOrEqual(1.5)
    expect(miniStageMetrics.gapBottom).toBeLessThanOrEqual(1.5)

    // Opening Change design lists "Your designs" first (incl. theme alerts), then "Built-in", 3 per row on wide screens.
    await changeBtn.focus()
    await changeBtn.click()
    const dlg = page.getByRole('dialog', { name: 'Change alert design' })
    await expect(dlg).toBeVisible()
    const list = dlg.getByTestId('change-design-list')
    const headings = await list.locator('h3').allTextContents()
    expect(headings).toEqual(['Your designs', 'Built-in'])

    // Built-in group puts Sparky characters before Spark characters, and dialog thumbnails fill edge-to-edge without inner rounded corners.
    const dialogMetrics = await list.evaluate((el) => {
      const grids = [...el.querySelectorAll<HTMLElement>('.grid')]
      const builtInNames = [
        ...grids[1]!.querySelectorAll<HTMLElement>('article p.font-display'),
      ].map((p) => p.textContent?.trim())
      const figRadii = [...el.querySelectorAll<HTMLElement>('figure')].map(
        (f) => getComputedStyle(f).borderTopLeftRadius,
      )
      return { builtInNames, figRadii }
    })
    expect(dialogMetrics.builtInNames.slice(0, 8)).toEqual([
      'Sparky peeks',
      'Sparky cheers',
      'Sparky reacts',
      'Sparky presents',
      'Spark buddy',
      'Spark burst',
      'Spark glow',
      'Spark snap',
    ])
    expect(dialogMetrics.figRadii.every((r) => r === '0px')).toBe(true)

    const auroraCard = list.getByRole('article', { name: 'Aurora Pulse Alerts' })
    await expect(auroraCard).toContainText('From Aurora Pulse theme')
    await expect(list.getByRole('article', { name: 'Custom Stream Alert' })).toBeVisible()
    await expect(list.getByRole('article', { name: 'Sparky peeks' })).toBeVisible()

    // In-use card has "In use" tag and NO "Use" button.
    const inUseCard = list.getByRole('article', { name: 'Sparky peeks' })
    await expect(inUseCard).toContainText('In use')
    await expect(inUseCard.getByRole('button', { name: 'Use' })).toHaveCount(0)

    // Non-live card has outline Use button (neutral bg) that turns accent on hover, and <= 140px 16:9 thumbnail.
    const customCard = list.getByRole('article', { name: 'Custom Stream Alert' })
    const customUseBtn = customCard.getByRole('button', { name: 'Use' })
    const idleBg = await customUseBtn.evaluate((el) => getComputedStyle(el).backgroundColor)
    await customCard.hover()
    await expect
      .poll(() => customUseBtn.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(idleBg)

    const wideLayout = await list.evaluate((el) => {
      const grids = [...el.querySelectorAll<HTMLElement>('.grid')]
      const builtInCols = grids[1]!.style.gridTemplateColumns
        ? grids[1]!.style.gridTemplateColumns.split(/\s+/).length
        : getComputedStyle(grids[1]!).gridTemplateColumns.trim().split(/\s+/).length
      const figs = [...el.querySelectorAll<HTMLElement>('figure')].map((f) =>
        f.getBoundingClientRect(),
      )
      return {
        builtInCols,
        maxThumbH: Math.max(...figs.map((r) => r.height)),
      }
    })
    expect(wideLayout.builtInCols).toBe(3)
    expect(wideLayout.maxThumbH).toBeLessThanOrEqual(142)

    // Escape closes dialog and restores focus to Change design button.
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    await expect(changeBtn).toBeFocused()

    // Medium (768px) -> 2 columns; Phone (375px) -> 1 column.
    await changeBtn.click()
    await expect(list).toBeVisible()
    await page.setViewportSize({ width: 768, height: 800 })
    await expect
      .poll(() =>
        list
          .locator('.grid')
          .nth(1)
          .evaluate((el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length),
      )
      .toBe(2)
    await page.setViewportSize({ width: 375, height: 812 })
    await expect
      .poll(() =>
        list
          .locator('.grid')
          .nth(1)
          .evaluate((el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length),
      )
      .toBe(1)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)

    // Edit without saving -> clicking anywhere on the whole card (top-left thumbnail area) prompts unsaved guard first.
    await page.getByRole('button', { name: 'Image left', exact: true }).click()
    await changeBtn.click()
    await expect(list).toBeVisible()
    await customCard.click({ position: { x: 40, y: 40 } })
    const unsavedDlg = page.getByRole('dialog', { name: 'Save your design first?' })
    await expect(unsavedDlg).toBeVisible()
    await unsavedDlg.getByRole('button', { name: 'Discard' }).click()

    // The picked design becomes live and loads into the editor.
    await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue(
      'Custom Stream Alert',
    )
    await expect(card).toContainText('Your design')
    await expect(page.getByRole('button', { name: 'Image right', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await demo<string>(page, '(d) => d.designs.activeAlert()')).toMatch(/^d/)

    // Clean switch via keyboard Enter on a card button switches without unsaved prompt.
    await changeBtn.click()
    const buddyBtn = list
      .getByRole('article', { name: 'Spark buddy' })
      .getByRole('button', { name: 'Use' })
    await buddyBtn.focus()
    await page.keyboard.press('Enter')
    await expect(card).toContainText('Spark buddy')
    await expect(card).toContainText('Built-in')
  })

  test('shows store theme origin on the Alert design card', async ({ page }) => {
    await open(page, 'alerts')
    await demo(
      page,
      `async (d) => {
        const hdrs = { Authorization: 'Bearer demo-session', 'content-type': 'application/json' }
        const all = await (await d.fetch(d.base + '/api/v1/designs/builtin.sparky-peeks', { headers: hdrs })).json()
        all.name = 'Viper Sight Alerts'
        all.built_in = false
        all.branded = false
        all.origin = { type: 'scratch', from: 'store:viper-sight' }
        const r = await d.fetch(d.base + '/api/v1/designs', { method: 'POST', headers: hdrs, body: JSON.stringify(all) })
        const copy = await r.json()
        await d.fetch(d.base + '/api/v1/designs/' + copy.id + '/use', { method: 'POST', headers: hdrs, body: '{}' })
      }`,
    )
    await page.evaluate(() => {
      location.hash = '#/home'
    })
    await expect(page).toHaveURL(/#\/home$/)
    await page.evaluate(() => {
      location.hash = '#/alerts'
    })
    const card = page.getByTestId('alert-design-card')
    await expect(card).toContainText('Viper Sight Alerts')
    await expect(card).toContainText('From Viper Sight theme')
  })

  test('shows theme origin on the Alert design card when using a theme with content.alert_design', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await demo(
      page,
      `async (d) => {
        const hdrs = { Authorization: 'Bearer demo-session', 'content-type': 'application/json' }
        const installed = await (await d.fetch(d.base + '/api/v1/store/install', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ id: 'aurora-pulse' }),
        })).json()
        const themeId = installed.installed.design_ids.find((id) =>
          d.designs.all().some((x) => x.id === id && x.kind === 'theme'),
        )
        await d.fetch(d.base + '/api/v1/designs/' + themeId + '/use', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ alert_style: true }),
        })
      }`,
    )
    // Remount AlertsEditor without resetting DemoEngine's in-memory session state.
    await page.evaluate(() => {
      location.hash = '#/home'
    })
    await expect(page).toHaveURL(/#\/home$/)
    await page.evaluate(() => {
      location.hash = '#/alerts'
    })
    const card = page.getByTestId('alert-design-card')
    await expect(card).toContainText('Aurora Pulse Alerts')
    await expect(card).toContainText('From Aurora Pulse theme')
  })
})
