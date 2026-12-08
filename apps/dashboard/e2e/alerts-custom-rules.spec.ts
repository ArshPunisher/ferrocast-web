// Custom alert rules live in the A2 editor: a "Custom" group at the bottom of the events list
// with New rule, rename, delete and an on/off switch; their looks, Interrupt, platform scope,
// priority and Chance are edited in the same editor and saved through the rules API.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, layoutSettled, noMotion, open } from './helpers'

const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })
const custom = (page: Page) => events(page).getByRole('list', { name: 'Custom rules' })
const rules = (page: Page) =>
  demo<
    {
      id: string
      name: string
      enabled: boolean
      kinds: string[]
      platforms: string[]
      interrupt: boolean
      variations: { id: string; title: string; weight: number; priority: number }[]
    }[]
  >(page, '(d) => d.rules')

async function newRule(page: Page, name: string, type: string) {
  await events(page).getByRole('button', { name: 'New rule' }).click()
  const dlg = page.getByRole('dialog', { name: 'New rule' })
  await dlg.getByLabel('Rule name').fill(name)
  await dlg.getByLabel('Alert type').selectOption({ label: type })
  await dlg.getByRole('button', { name: 'Create rule' }).click()
  await expect(dlg).toHaveCount(0)
}

test.describe('custom rules in the A2 editor', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the list ends with a Custom group; with none it says so and offers New rule', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await expect(events(page).getByRole('heading', { name: 'Custom' })).toBeVisible()
    await expect(events(page).getByText('No custom rules yet.')).toBeVisible()
    await expect(events(page).getByRole('button', { name: 'New rule' })).toBeVisible()
  })

  // Review #1: a rule keeps its text, picture, sound and timing only. Its colours, font and frame
  // were offered but thrown away on Save (the preview went back to the defaults).
  test('a custom rule offers only what it keeps, and says where the rest comes from', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await newRule(page, 'Big raids', 'Raid')
    await expect(page.getByTestId('rule-design-note')).toBeVisible()
    await expect(page.getByText('Name colour')).toHaveCount(0)
    await expect(page.getByRole('radiogroup', { name: 'Character' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Text' }).click()
    await expect(page.getByRole('textbox', { name: 'Headline' })).toBeVisible()
    await expect(page.getByText('Font', { exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Advanced' }).click()
    await expect(page.getByText('Frame style')).toHaveCount(0)
    // A standard event's editor still has all of it.
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'Look' }).click()
    await expect(page.getByTestId('rule-design-note')).toHaveCount(0)
    await expect(page.getByText('Name colour')).toBeVisible()
  })

  test('New rule makes a rule of the chosen type, opens it, and Save writes its looks', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await newRule(page, 'Big raids', 'Raid')
    const made = (await rules(page)).find((r) => r.name === 'Big raids')!
    expect(made.id).toMatch(/^custom-/)
    expect(made.kinds).toEqual(['raid'])
    expect(made.enabled).toBe(true)
    await expect(custom(page).getByRole('button', { name: /^Big raids/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
    // Clean: nothing to save. Edit a look, then Save writes it to the rule (not to a design).
    const save = page.getByRole('button', { name: /^Saved?$/ })
    await expect(save).toBeDisabled()
    await page.getByRole('tab', { name: 'Text' }).click()
    const title = page.getByLabel('Headline').first()
    await title.fill('{name} raided with {viewers}!')
    await expect(save).toBeEnabled()
    await save.click()
    await expect(page.getByText(/saved/i).first()).toBeVisible()
    const after = (await rules(page)).find((r) => r.id === made.id)!
    expect(after.variations[0]!.title).toBe('{name} raided with {viewers}!')
    await expect(save).toBeDisabled()
  })

  // Review #11: with the starter Tip rule off, the Tip switch picked the custom Tip rule as "the"
  // rule for the event and split or switched that one instead.
  test('an event switch never rewrites a custom rule of the same kind', async ({ page }) => {
    await open(page, 'alerts')
    await newRule(page, 'Big tips', 'Tip')
    const before = (await rules(page)).find((r) => r.name === 'Big tips')!
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    const sw = events(page).getByRole('switch', { name: 'Tip alerts' })
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    const after = await rules(page)
    const mine = after.find((r) => r.id === before.id)!
    expect(mine).toMatchObject({ enabled: true, kinds: before.kinds, platforms: before.platforms })
    expect(after.filter((r) => r.name === 'Big tips')).toHaveLength(1)
    expect(after.filter((r) => r.kinds.includes('tip') && r.id.startsWith('custom-'))).toHaveLength(
      1,
    )
  })

  test('rename, switch and delete a custom rule', async ({ page }) => {
    await open(page, 'alerts')
    await newRule(page, 'Tip jar', 'Tip')
    const id = (await rules(page)).find((r) => r.name === 'Tip jar')!.id
    // Switch
    const sw = custom(page).getByRole('switch', { name: 'Tip jar alerts' })
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    expect((await rules(page)).find((r) => r.id === id)!.enabled).toBe(false)
    // Rename
    await custom(page).getByRole('button', { name: 'Rename Tip jar' }).click()
    const dlg = page.getByRole('dialog', { name: 'Rename rule' })
    await dlg.getByLabel('Rule name').fill('Tip jar 2')
    await dlg.getByRole('button', { name: 'Save name' }).click()
    await expect(custom(page).getByRole('button', { name: /^Tip jar 2/ })).toBeVisible()
    expect((await rules(page)).find((r) => r.id === id)!.name).toBe('Tip jar 2')
    // Delete asks first; Cancel keeps it.
    await custom(page).getByRole('button', { name: 'Delete Tip jar 2' }).click()
    const del = page.getByRole('dialog', { name: /Delete .Tip jar 2/ })
    await del.getByRole('button', { name: 'Cancel' }).click()
    expect((await rules(page)).some((r) => r.id === id)).toBe(true)
    await custom(page).getByRole('button', { name: 'Delete Tip jar 2' }).click()
    await page
      .getByRole('dialog', { name: /Delete .Tip jar 2/ })
      .getByRole('button', { name: 'Delete rule' })
      .click()
    await expect(custom(page).getByRole('button', { name: /^Tip jar 2/ })).toHaveCount(0)
    expect((await rules(page)).some((r) => r.id === id)).toBe(false)
    // The page is back on the design's events.
    await expect(events(page).getByRole('button', { name: /^Follow/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  test('When tab: Interrupt, platform scope, priority and Chance of a custom rule', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await newRule(page, 'Gifts', 'Gifted subs')
    const id = (await rules(page)).find((r) => r.name === 'Gifts')!.id
    await page.getByRole('tab', { name: 'When' }).click()
    const intr = page.getByRole('switch', { name: 'Interrupt the alert on screen' })
    await intr.click()
    await expect(intr).toHaveAttribute('aria-checked', 'true')
    expect((await rules(page)).find((r) => r.id === id)!.interrupt).toBe(true)
    // Scope: only Twitch.
    const scope = page.getByRole('group', { name: 'Plays on' })
    await scope.getByRole('checkbox', { name: 'YouTube' }).click()
    await expect(scope.getByRole('checkbox', { name: 'YouTube' })).not.toBeChecked()
    await scope.getByRole('checkbox', { name: 'Kick' }).click()
    await expect(scope.getByRole('checkbox', { name: 'Kick' })).not.toBeChecked()
    await expect
      .poll(async () => (await rules(page)).find((r) => r.id === id)!.platforms)
      .toEqual(['twitch'])
    // The last one stays: an empty list would mean every platform.
    await expect(scope.getByRole('checkbox', { name: 'Twitch' })).toBeDisabled()
    // A look with a Chance and a Priority, saved on the rule's variation (weight is 1 by default).
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    await page.getByRole('button', { name: 'More options' }).click()
    await page.getByLabel('Chance', { exact: true }).fill('5')
    await page.getByLabel('Priority').fill('7')
    await page.getByRole('button', { name: /^Saved?$/ }).click()
    await expect
      .poll(async () => (await rules(page)).find((r) => r.id === id)!.variations.length)
      .toBe(2)
    const v = (await rules(page)).find((r) => r.id === id)!.variations[1]!
    expect(v.weight).toBe(5)
    expect(v.priority).toBe(7)
  })

  test('an old rule with Chance values opens with them, and nothing is lost on Save', async ({
    page,
  }) => {
    await open(page, 'home')
    await demo(
      page,
      `(d) => {
        const base = d.rules.find((r) => r.id === 'tip')
        d.rules.push({
          ...structuredClone(base),
          id: 'big-tips',
          name: 'Big tips',
          variations: [
            { ...structuredClone(base.variations[0]), id: 'bt-0', name: 'Every tip', condition: null, priority: 0, weight: 1 },
            { ...structuredClone(base.variations[0]), id: 'bt-1', name: 'Huge', condition: { type: 'has_message' }, priority: 5, weight: 4, css: '.fa{outline:1px solid red}' },
          ],
        })
      }`,
    )
    await page.goto('./?autoplay=0&latency=0#/alerts')
    await custom(page)
      .getByRole('button', { name: /^Big tips/ })
      .click()
    await events(page).getByRole('button', { name: /^Huge/ }).click()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Chance', { exact: true })).toHaveValue('4')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByLabel('Headline').first().fill('Huge tip from {name}!')
    await page.getByRole('button', { name: /^Saved?$/ }).click()
    await expect
      .poll(async () => (await rules(page)).find((r) => r.id === 'big-tips')!.variations[1]!.title)
      .toBe('Huge tip from {name}!')
    const saved = (await rules(page)).find((r) => r.id === 'big-tips')!.variations[1]! as Record<
      string,
      unknown
    >
    expect(saved.weight).toBe(4)
    expect(saved.css).toBe('.fa{outline:1px solid red}')
  })

  test('leaving with unsaved edits asks first; Stay keeps them, Discard drops them', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await newRule(page, 'Raids x', 'Raid')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByLabel('Headline').first().fill('Edited title')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .click()
    const dlg = page.getByRole('dialog', { name: 'Save your changes first?' })
    await expect(dlg).toBeVisible()
    await dlg.getByRole('button', { name: 'Stay' }).click()
    await expect(page.getByLabel('Headline').first()).toHaveValue('Edited title')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .click()
    await page
      .getByRole('dialog', { name: 'Save your changes first?' })
      .getByRole('button', { name: 'Discard' })
      .click()
    await expect(events(page).getByRole('button', { name: /^Follow/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })
})

test.describe('custom rules on a phone', () => {
  test.use({ viewport: { width: 375, height: 800 } })

  test('the Event menu lists custom rules and New rule; the open rule has rename and delete', async ({
    page,
  }) => {
    await open(page, 'alerts')
    // New rule and the rules themselves are in the Event menu; the open rule shows Rename and Delete.
    await page.getByRole('combobox', { name: 'Event' }).selectOption({ label: '+ New rule' })
    const dlg = page.getByRole('dialog', { name: 'New rule' })
    await dlg.getByLabel('Rule name').fill('Phone raids')
    await dlg.getByLabel('Alert type').selectOption({ label: 'Raid' })
    await dlg.getByRole('button', { name: 'Create rule' }).click()
    const bar = page.getByTestId('custom-rule-bar')
    await expect(bar).toContainText('Phone raids')
    await expect(
      page.getByRole('combobox', { name: 'Event' }).locator('option', { hasText: 'Phone raids' }),
    ).toHaveCount(1)
    // Its own switch sits above the stage; the Event menu lists it; no sideways scroll.
    await expect(page.getByRole('switch', { name: 'Phone raids alerts' })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Event' })).toHaveValue(/^custom:/)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await bar.getByRole('button', { name: 'Rename Phone raids' }).click()
    await page
      .getByRole('dialog', { name: 'Rename rule' })
      .getByLabel('Rule name')
      .fill('Phone raids 2')
    await page
      .getByRole('dialog', { name: 'Rename rule' })
      .getByRole('button', { name: 'Save name' })
      .click()
    await expect(bar).toContainText('Phone raids 2')
    await bar.getByRole('button', { name: 'Delete Phone raids 2' }).click()
    await page
      .getByRole('dialog', { name: /Delete/ })
      .getByRole('button', { name: 'Delete rule' })
      .click()
    await expect(page.getByTestId('custom-rule-bar')).toHaveCount(0)
  })
})

for (const scheme of ['dark', 'light'] as const)
  test(`an open custom rule and its When tab have no serious accessibility problems (${scheme})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await open(page, 'alerts')
    await newRule(page, 'Big raids', 'Raid')
    await page.getByRole('tab', { name: 'When' }).click()
    await page.getByRole('button', { name: 'Add a variation' }).last().click()
    await noMotion(page)
    await layoutSettled(page)
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('[data-overlay-preview]')
      .analyze()
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(
      bad.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(' | ')}`,
      ),
    ).toEqual([])
  })
