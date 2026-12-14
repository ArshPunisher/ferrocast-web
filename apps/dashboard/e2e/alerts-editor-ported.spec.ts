// Checks that used to live in the old rule editor's specs (alerts-a1, alerts-chance,
// alerts-editor-2, alerts-editor-v2, alerts-per-platform, alerts-rule-truth, alerts-layout-u4 and
// mentions in flows, platform-picker, resize-stability, sounds, ui-glitches), now on the A2
// editor at #/alerts. Each test names the old check it carries.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, open, settled } from './helpers'

const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })
const pickPlatform = async (page: Page, name: RegExp) => {
  await page.getByRole('combobox', { name: 'Show alerts for' }).click()
  await page.getByRole('listbox', { name: 'Show alerts for' }).getByRole('option', { name }).click()
}

test.describe('looks: multi-clause conditions and order (alerts-per-platform)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Add condition builds a match-all rule in the look list, and removing back to one goes plain', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Sub/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    const builderless = page.getByTestId('when-builder')
    await expect(builderless).toHaveCount(0)
    // One condition is the plain select; Add condition turns it into clauses.
    await page.getByRole('button', { name: 'Add condition' }).click()
    const when = page.getByTestId('when-builder')
    await expect(when).toBeVisible()
    // A new sub look starts at tier 2 (a rule a sub can meet), not at a message.
    await expect(when.getByRole('combobox', { name: 'Condition 1 rule' })).toHaveValue(
      'tier_at_least',
    )
    await when.getByRole('combobox', { name: 'Condition 2 rule' }).selectOption('months_at_least')
    await when.getByLabel('Months').fill('12')
    await expect(events(page).getByRole('button', { name: /Tier 2\+ and Months/ })).toBeVisible()
    await expect(when.getByRole('button', { name: 'Remove condition 2' })).toBeVisible()
    // Removing down to one clause goes back to the plain select.
    await when.getByRole('button', { name: 'Remove condition 2' }).click()
    await expect(page.getByTestId('when-builder')).toHaveCount(0)
    await expect(page.getByLabel('Plays when')).toBeVisible()
  })

  test('special looks reorder with Move up/down in the list; the default ends up last', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    const looks = events(page).getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await looks.getByRole('button', { name: 'Add look' }).click()
    // Two new looks, with the same condition, so each carries its own number; the default last.
    await looks.getByRole('button', { name: /^Amount ≥ 500 \(2\)/ }).click()
    const up = looks.getByRole('button', { name: 'Move Amount ≥ 500 (2) up' })
    const names = async () =>
      (await looks.getByRole('listitem').allTextContents()).map((t) => t.trim()).slice(0, 3)
    const before = await names()
    await up.click()
    const after = await names()
    // The number stays with its look when the order changes.
    expect(after[0]).toContain('(2)')
    expect(before[0]).not.toContain('(2)')
    // Priorities follow the order: the look moved to the top beats the other.
    await expect(looks.getByRole('button', { name: 'Move Amount ≥ 500 (2) up' })).toBeDisabled()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'More options' }).click()
    await expect(page.getByLabel('Priority').first()).not.toHaveValue('')
  })

  test('Priority is held to -100..100 in the field, and two looks added at once keep their own ids', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await page.getByRole('tab', { name: 'When' }).click()
    const add = page.getByRole('button', { name: 'Add a variation' }).last()
    await add.click()
    await add.click()
    // The look just added is the one open, and its priority is under More options.
    await page.getByRole('button', { name: 'More options' }).click()
    const priority = page.getByLabel('Priority').first()
    await priority.fill('500')
    await expect(priority).toHaveValue('100')
    await priority.fill('-500')
    await expect(priority).toHaveValue('-100')
    const looks = events(page).getByRole('list', { name: 'Tip looks' })
    await expect(looks.getByRole('listitem')).toHaveCount(4)
    // Saved as one design: the two new looks did not collide (a clash is refused on Save).
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
  })

  test('dragging a look row onto another reorders them', async ({ page }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    const looks = events(page).getByRole('list', { name: 'Tip looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await looks.getByRole('button', { name: 'Add look' }).click()
    const rows = looks.getByRole('listitem')
    await expect(rows.nth(2)).toContainText('(2)')
    await rows.nth(2).dragTo(rows.nth(1))
    // The dragged look now leads the special looks; the default look ends up last.
    await expect(rows.nth(0)).toContainText('(2)')
    await expect(rows.nth(2)).toContainText('Every tip')
  })
})

const pickEvent = (page: Page, event: RegExp) =>
  events(page).getByRole('button', { name: event }).first().click()
const headlineOf = (page: Page) => page.getByLabel('Headline', { exact: true })
const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('editing (alerts-a1, alerts-editor-v2, alerts-chance)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a1: an edit enables Discard, Discard puts it back, Save keeps it', async ({ page }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Follow/)
    await page.getByRole('tab', { name: 'Text' }).click()
    const headline = headlineOf(page)
    const original = await headline.inputValue()
    await expect(page.getByRole('button', { name: 'Discard' })).toBeDisabled()
    await headline.fill('{name} joined the crew!')
    await expect(page.getByRole('button', { name: 'Discard' })).toBeEnabled()
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(headline).toHaveValue(original)
    await expect(page.getByRole('button', { name: 'Discard' })).toBeDisabled()
    await headline.fill('{name} joined the crew!')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Discard' })).toBeDisabled()
  })

  test('a1/v2: a token chip inserts its token; one that does not fit changes nothing and keeps the focus', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Follow/)
    await page.getByRole('tab', { name: 'Text' }).click()
    const headline = headlineOf(page)
    await headline.fill('Hi ')
    await page.getByRole('button', { name: '{name}', exact: true }).first().click()
    await expect(headline).toHaveValue('Hi {name}')
    await headline.fill('x'.repeat(297))
    const chip = page.getByRole('button', { name: '{name}', exact: true }).first()
    await chip.focus()
    await page.keyboard.press('Enter')
    await expect(headline).toHaveValue('x'.repeat(297))
    await expect(chip).toBeFocused()
    await expect(page.getByText(/does not fit: Headline can be up to 300 characters/)).toBeVisible()
  })

  test('tokenchipfield: the palette shows what the event carries, in plain words, and the rest one click away', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Follow/)
    await page.getByRole('tab', { name: 'Text' }).click()
    const palette = page.getByRole('group', { name: 'Insert into headline' })
    const chip = (k: string) => palette.getByRole('button', { name: `{${k}}`, exact: true })
    await expect(chip('name')).toHaveAttribute('title', 'Viewer name')
    await expect(chip('platform')).toBeVisible()
    // A follow carries no amount or tier: those wait behind More tokens, and still work.
    await expect(chip('amount')).toHaveCount(0)
    await expect(chip('tier')).toHaveCount(0)
    // A sub carries its months and tier up front.
    await pickEvent(page, /^Sub/)
    await expect(chip('tier')).toBeVisible()
    await expect(chip('months_text')).toBeVisible()
    await pickEvent(page, /^Follow/)
    const more = palette.getByRole('button', { name: 'More tokens' })
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await more.click()
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    await expect(chip('amount')).toHaveAttribute('title', 'Amount')
    await headlineOf(page).fill('Hi ')
    await chip('amount').click()
    await expect(headlineOf(page)).toHaveValue('Hi {amount}')
  })

  test('a1: a look picked on the left opens on the right; Discard drops an added look and editing still lands', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Sub/)
    const looks = events(page).getByRole('list', { name: 'Sub looks' })
    await looks.getByRole('button', { name: 'Add look' }).click()
    await expect(looks.getByRole('button', { name: /^Tier 2\+/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('tab', { name: 'When' }).click()
    // The name is no longer in the way: it is under More options.
    await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'More options' }).click()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Variation 1')
    expect(await noSideScroll(page)).toBe(true)
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(looks.getByRole('button', { name: /^Tier 2\+/ })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Text' }).click()
    await headlineOf(page).fill('{name} again')
    await expect(page.getByRole('button', { name: 'Discard' })).toBeEnabled()
  })

  test('v2: the preview shows the headline as typed', async ({ page }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Sub/)
    await page.getByRole('tab', { name: 'Text' }).click()
    await headlineOf(page).fill('{name} subbed for {months}m!')
    await expect(page.getByRole('figure', { name: 'Sub alert preview' })).toContainText(
      'subbed for',
    )
  })

  test('live preview: a new entrance plays on the held preview by itself, without Replay', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await open(page, 'alerts')
    await pickEvent(page, /^Follow/)
    await page.getByRole('tab', { name: 'Motion' }).click()
    // The playhead (a red line on the timeline) is there while the alert plays in.
    const head = page.getByTestId('alerts-editor').locator('span.pointer-events-none.bg-danger')
    // The first play ends (the alert is held) and the playhead goes. A loaded browser can be past
    // that point already by the time the Motion tab is open, so only its end is waited for.
    await expect(head).toHaveCount(0, { timeout: 20_000 })
    const entrance = page.locator('section[data-sec="in"]')
    const header = entrance.getByRole('button', { name: /^Entrance/ })
    if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click()
    await entrance.getByRole('button', { name: /^Slam/ }).first().click()
    // No Replay press: the change plays the alert in again.
    await expect(head.first()).toBeVisible({ timeout: 5000 })
  })

  test('v2: the timeline sliders work from the keyboard', async ({ page }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Follow/)
    await page
      .getByTestId('motion-picks')
      .getByRole('combobox', { name: 'Entrance' })
      .selectOption('fade')
    for (const name of ['Entrance length', 'Exit length', 'Alert length']) {
      const slider = page.getByRole('slider', { name })
      const before = Number(await slider.getAttribute('aria-valuenow'))
      await slider.focus()
      await page.keyboard.press('ArrowRight')
      await expect(slider).not.toHaveAttribute('aria-valuenow', String(before))
    }
  })

  test('chance: the exact number is held between 0 and 1000', async ({ page }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Tip/)
    await events(page)
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'More options' }).click()
    const chance = page.getByLabel('Chance', { exact: true })
    await chance.fill('5000')
    await expect(chance).toHaveValue('1000')
    await chance.fill('-4')
    await expect(chance).toHaveValue('0')
  })

  test('chance: a refused save says why and what to do, and Save stays available', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Tip/)
    await page.getByRole('tab', { name: 'Text' }).click()
    await headlineOf(page).fill('Thanks {name}')
    await demo(
      page,
      `(d) => d.addFault({ path: /\\/api\\/v1\\/designs/, method: 'POST', status: 400, message: "variation 'x': weight must be 0 to 1000", hint: 'Pick a smaller number.' })`,
    )
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('weight must be 0 to 1000')).toBeVisible()
    await expect(page.getByText('Pick a smaller number.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  })

  test('v2: loading, an unknown token, a server error and a save that works', async ({ page }) => {
    // Only the design's own requests are slow (the save below too): slowing every request made the
    // app's start-up alone take five seconds, close to the seven the heading is given.
    await page.goto('index.html?autoplay=0&latency=900&latency_path=/design#/alerts')
    await expect(page.getByRole('heading', { name: 'Alerts', exact: true })).toBeVisible()
    await pickEvent(page, /^Follow/)
    await page.getByRole('tab', { name: 'Text' }).click()
    await headlineOf(page).fill('Hi {not_a_known_var}')
    await expect(page.getByRole('alert').filter({ hasText: 'not_a_known_var' })).toBeVisible()
    await headlineOf(page).fill('{name followed')
    await expect(page.getByRole('alert').filter({ hasText: /never closed/ })).toBeVisible()
    await headlineOf(page).fill('{name} followed live!')
    await demo(
      page,
      `(d) => d.addFault({ path: /\\/api\\/v1\\/designs/, method: 'POST', status: 500, message: 'Disk full' })`,
    )
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Disk full').first()).toBeVisible()
    await demo(page, '(d) => d.clearFaults()')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
  })

  test('chance: Home says alert sounds are muted and unmutes in one click', async ({ page }) => {
    await open(page, 'home')
    await demo(page, "(d) => d.queueControl('mute')")
    const banner = page.getByRole('status').filter({ hasText: 'Alert sounds are muted' })
    await expect(banner).toBeVisible()
    await banner.getByRole('button', { name: 'Unmute' }).click()
    await expect(banner).toHaveCount(0)
    expect(await demo<boolean>(page, '(d) => d.queue.isMuted')).toBe(false)
  })

  test('chance/a1: no serious accessibility problems, in light and dark, on the Look, When and Advanced tabs', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickEvent(page, /^Tip/)
    await events(page)
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    for (const tab of ['Look', 'When', 'Advanced']) {
      await page.getByRole('tab', { name: tab }).click()
      await settled(page)
      const r = await new AxeBuilder({ page }).include('[data-testid="alerts-editor"]').analyze()
      expect(r.violations.map((v) => `${tab} ${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual(
        [],
      )
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'slate'))
    await settled(page)
    const dark = await new AxeBuilder({ page }).include('[data-testid="alerts-editor"]').analyze()
    expect(dark.violations.map((v) => `dark ${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual(
      [],
    )
  })
})

test.describe('layout (alerts-a1, alerts-editor-2, alerts-layout-u4)', () => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    test(`the editor is one screen with the timeline and Send in view, and no inner sideways scroll, at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await open(page, 'alerts')
      await pickEvent(page, /^Follow/)
      await settled(page)
      for (const name of ['Send to stream', 'More test options']) {
        await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeInViewport({
          ratio: 1,
        })
      }
      await expect(page.getByRole('region', { name: 'Timeline' })).toBeInViewport()
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 2),
      ).toBe(true)
      await page.getByRole('tab', { name: 'Advanced' }).click()
      await page.getByRole('switch', { name: 'Use custom HTML & CSS' }).click()
      await expect
        .poll(() =>
          page.evaluate(() => {
            const out: string[] = []
            for (const el of document.querySelectorAll(
              '[data-testid="alerts-editor"], [data-testid="alerts-editor"] *',
            )) {
              const cs = getComputedStyle(el)
              if (
                (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
                el.scrollWidth > el.clientWidth + 1
              )
                out.push(
                  `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 60)}`,
                )
            }
            return out
          }),
        )
        .toEqual([])
    })
  }

  test('a phone: no sideways scroll, the actions are reachable and big enough to tap', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts')
    await settled(page)
    expect(await noSideScroll(page)).toBe(true)
    await page.getByRole('tab', { name: 'Text' }).click()
    await headlineOf(page).fill('{name} edited')
    for (const name of ['Discard', 'Save']) {
      const b = page.getByRole('button', { name })
      await b.scrollIntoViewIfNeeded()
      await expect(b).toBeInViewport({ ratio: 1 })
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36)
    }
    for (const name of ['Send to stream', 'More test options']) {
      const b = page.getByRole('button', { name: new RegExp(`^${name}`) })
      await b.scrollIntoViewIfNeeded()
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40)
    }
    for (const name of ['Backdrop white', 'More backdrops', 'Mute preview', 'Replay']) {
      const b = page.getByRole('button', { name: new RegExp(`^${name}`) })
      const box = (await b.boundingBox())!
      expect(box.height, `${name} tap height`).toBeGreaterThanOrEqual(32)
      expect(box.width, `${name} tap width`).toBeGreaterThanOrEqual(32)
    }
    expect(await noSideScroll(page)).toBe(true)
  })

  test('the platform marks fill their box (a drawing in a corner was the old bug)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'alerts')
    const icon = events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .getByRole('img', { name: 'Twitch' })
    const sizes = await icon.evaluate((el) => {
      const svg = el.tagName.toLowerCase() === 'svg' ? el : el.querySelector('svg')!
      const outer = svg.getBoundingClientRect()
      const drawn = svg.querySelector('path')!.getBoundingClientRect()
      return { outer: outer.width, drawn: drawn.width, drawnHeight: drawn.height }
    })
    expect(sizes.outer).toBeGreaterThanOrEqual(14)
    expect(sizes.drawn).toBeGreaterThan(sizes.outer * 0.7)
    expect(sizes.drawnHeight).toBeGreaterThan(sizes.outer * 0.7)
  })
})

test.describe('platforms, queue and empty rules (alerts-per-platform, alerts-a1)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('YouTube lists its four events and no new-subscriber one, and says why', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await pickPlatform(page, /^YouTube/)
    const names = await events(page)
      .locator(':scope > ul > li > div > button')
      .evaluateAll((bs) =>
        bs.map((b) => (b.textContent ?? '').replace(/YouTube|Twitch|Kick|Tip/g, '').trim()),
      )
    expect(names).toEqual(['Gift', 'Member', 'Jewels', 'Super Chat'])
    await expect(events(page).getByRole('button', { name: /^Follow/ })).toHaveCount(0)
    await events(page)
      .getByRole('button', { name: 'Why YouTube has no new-subscriber alert' })
      .click()
    await expect(page.getByText(/YouTube does not send live new-subscriber events/)).toBeVisible()
    expect(await noSideScroll(page)).toBe(true)
    // Facebook has no alerts and is not offered as a platform to limit a look to.
    await pickPlatform(page, /^Facebook/)
    await expect(page.getByText('Facebook sends chat only, no alerts yet.')).toBeVisible()
  })

  test('Test stays in the editor; Send to stream queues an alert; Clear queue empties it', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await page.getByRole('button', { name: /^More test options/ }).click()
    await page.getByRole('menuitem', { name: /^Clear queue/ }).click()
    const readQueue = async () =>
      demo<{ playing: unknown; waiting: unknown[] }>(
        page,
        `async (d) => (await d.fetch(d.base + '/api/v1/queue', { headers: { Authorization: 'Bearer demo-session' } })).json()`,
      )
    await demo(
      page,
      `(d) => { const real = d.test.bind(d); window.__streamTests = 0; d.test = (b) => { window.__streamTests += 1; return real(b) } }`,
    )
    const streamTests = () =>
      page.evaluate(() => (window as unknown as { __streamTests: number }).__streamTests)
    const before = await readQueue()
    await page.getByRole('button', { name: 'Play once' }).click()
    await settled(page)
    const afterTest = await readQueue()
    expect(afterTest.playing).toEqual(before.playing)
    expect(afterTest.waiting.length).toBe(before.waiting.length)
    expect(await streamTests()).toBe(0)
    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect.poll(streamTests).toBe(1)
    await expect.poll(async () => (await readQueue()).playing).not.toEqual(before.playing)
    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect.poll(async () => (await readQueue()).waiting.length).toBeGreaterThanOrEqual(1)
    const waitingCount = (await readQueue()).waiting.length
    const moreBtn = page.getByRole('button', {
      name: `More test options (${waitingCount} in queue)`,
    })
    await expect(moreBtn).toBeVisible()
    await expect(moreBtn).toHaveText(String(waitingCount))
    await moreBtn.click()
    const clearItem = page.getByRole('menuitem', { name: `Clear queue (${waitingCount})` })
    await expect(clearItem).toBeVisible()
    await clearItem.click()
    await expect.poll(async () => (await readQueue()).waiting.length).toBe(0)
  })

  test('with every rule deleted the switches are off, one switch makes its rule, and a refused create says why', async ({
    page,
  }) => {
    await open(page, 'home')
    await demo(
      page,
      `async (d) => {
        const hdr = { Authorization: 'Bearer demo-session' }
        const list = await (await d.fetch(d.base + '/api/v1/alert-rules', { headers: hdr })).json()
        for (const r of list)
          await d.fetch(d.base + '/api/v1/alert-rules/' + encodeURIComponent(r.id), { method: 'DELETE', headers: hdr })
        d.addFault({ path: '/api/v1/alert-rules', method: 'POST', status: 500, message: 'Disk full', times: 1 })
      }`,
    )
    await page.evaluate(() => (location.hash = '#/alerts'))
    await expect(events(page)).toBeVisible()
    const sw = events(page).getByRole('switch', { name: 'Raid alerts' })
    await expect(sw).not.toBeChecked()
    await sw.click()
    await expect(page.getByText('Disk full').first()).toBeVisible()
    await expect(sw).not.toBeChecked()
    await sw.click()
    await expect(sw).toBeChecked()
    expect(
      (await demo<{ kinds: string[] }[]>(page, '(d) => d.rules')).some((r) =>
        r.kinds.includes('raid'),
      ),
    ).toBe(true)
  })

  // Review #14: the platform's copy of a shared rule is named <rule>_<platform>; one that was already
  // there (kept off from an earlier split) made the API refuse the id and the switch fail.
  test('turning a platform off when its own copy already exists still works', async ({ page }) => {
    await open(page, 'home')
    await demo(
      page,
      `async (d) => {
        const hdr = { Authorization: 'Bearer demo-session', 'Content-Type': 'application/json' }
        const list = await (await d.fetch(d.base + '/api/v1/alert-rules', { headers: hdr })).json()
        const follow = list.find((r) => r.id === 'follow')
        await d.fetch(d.base + '/api/v1/alert-rules', {
          method: 'POST',
          headers: hdr,
          body: JSON.stringify({ ...follow, id: 'follow_twitch', name: 'Old Twitch follow', platforms: ['twitch'], enabled: false }),
        })
      }`,
    )
    await page.evaluate(() => (location.hash = '#/alerts'))
    await expect(events(page)).toBeVisible()
    await pickPlatform(page, /^Twitch/)
    const sw = events(page).getByRole('switch', { name: 'Follow alerts' })
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await expect(
      page.getByRole('alert').filter({ hasText: /already|exists|duplicate/i }),
    ).toHaveCount(0)
    const after = await demo<{ id: string; enabled: boolean; platforms: string[] }[]>(
      page,
      '(d) => d.rules.filter((r) => r.kinds.includes("follow"))',
    )
    // Twitch no longer fires a Follow alert; the shared rule still serves the other platforms.
    expect(
      after.some((r) => r.enabled && (r.platforms.length === 0 || r.platforms.includes('twitch'))),
    ).toBe(false)
  })

  test('editor-2: an event’s switch says its state once, to everyone', async ({ page }) => {
    await open(page, 'alerts')
    const sw = events(page).getByRole('switch', { name: 'Follow alerts' })
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await expect(events(page).getByRole('switch', { name: /Follow/ })).toHaveCount(1)
    await expect(events(page).getByText(/^On$/)).toHaveCount(0)
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
  })
})
