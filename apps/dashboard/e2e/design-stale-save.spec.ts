// Two screens, one design: the Designer holds an old copy while the Alerts screen splits a rule
// per platform (the engine adds the new rule to the design's Alerts widget). Saving the old
// copy would silently drop that rule, so the save is refused, the draft stays, and Reload
// brings the latest. The second screen is played through the demo engine's own API.

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demo, open, settled } from './helpers'

const AUTH = `{ Authorization: 'Bearer demo-session', 'content-type': 'application/json' }`

type Layer = { id: string; kind: string; config: { rule_ids?: string[] } }
type ThemeLike = {
  id: string
  name: string
  content: { scenes: { key: string; layers: Layer[] }[] }
}

const api = <T>(page: Page, method: string, path: string, body?: unknown) =>
  demo<T>(
    page,
    `async (d) => { const r = await d.fetch(d.base + '/api/v1${path}', { method: '${method}', headers: ${AUTH}${
      body === undefined ? '' : `, body: JSON.stringify(${JSON.stringify(body)})`
    } }); return r.status === 204 ? null : r.json() }`,
  )

const ruleIds = (d: ThemeLike) =>
  d.content.scenes.flatMap((s) => s.layers).find((l) => l.id === 'alerts-1')?.config.rule_ids

/** A design of your own whose screen has an Alerts widget listing the follow and sub rules. */
async function makeDesign(page: Page): Promise<ThemeLike> {
  const copy = await api<ThemeLike>(page, 'POST', '/designs/builtin.forge/duplicate', {})
  const scenes = copy.content.scenes.map((s) =>
    s.key === 'in_game'
      ? {
          ...s,
          layers: [
            ...s.layers,
            {
              id: 'alerts-1',
              kind: 'alerts',
              x: 100,
              y: 100,
              w: 800,
              h: 300,
              config: { theme: 'molten', rule_ids: ['follow', 'sub'] },
            },
          ],
        }
      : s,
  )
  return api<ThemeLike>(page, 'PUT', `/designs/${copy.id}`, {
    ...copy,
    content: { ...copy.content, scenes },
  })
}

for (const viewport of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile-375', width: 375, height: 812 },
] as const) {
  test.describe(`stale design save (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('a save from before a per-platform split is refused, keeps the draft, and Reload brings the latest', async ({
      page,
    }) => {
      await open(page, 'designs')
      const made = await makeDesign(page)
      await open(page, `designer/${made.id}`)
      const name = page.getByRole('textbox', { name: 'Design name' })
      await expect(name).toHaveValue(made.name)
      await settled(page)

      // Screen A (this one): an edit, not saved yet.
      await name.fill('Edited here')
      // Screen B: the Alerts screen splits the Follow rule for Kick.
      const cloned = await api<{ created: { id: string }; updated_design_ids: string[] }>(
        page,
        'POST',
        '/alert-rules/follow/clone-platform',
        { platform: 'kick' },
      )
      expect(cloned.updated_design_ids).toContain(made.id)

      // Saving the old copy is refused; the edit stays and the notice says why.
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      const notice = page.getByTestId('design-stale')
      await expect(notice).toBeVisible()
      await expect(notice).toContainText('changed in another screen')
      await expect(name).toHaveValue('Edited here')
      const axe = await new AxeBuilder({ page }).include('[data-testid="design-stale"]').analyze()
      expect(axe.violations).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      // Nothing was written: the new rule is still on the design, the name is the old one.
      const kept = await api<ThemeLike>(page, 'GET', `/designs/${made.id}`)
      expect(ruleIds(kept)).toEqual(['follow', 'sub', 'follow_kick'])
      expect(kept.name).toBe(made.name)

      // Reload asks first; the latest design replaces the draft.
      await notice.getByRole('button', { name: 'Reload' }).click()
      const dialog = page.getByRole('dialog', { name: 'Reload the latest design?' })
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Reload' }).click()
      await expect(notice).toHaveCount(0)
      await expect(name).toHaveValue(made.name)

      // Saved from the latest copy, the save lands and the new rule is still there.
      await name.fill('Edited again')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Design saved.')).toBeVisible()
      const after = await api<ThemeLike>(page, 'GET', `/designs/${made.id}`)
      expect(after.name).toBe('Edited again')
      expect(ruleIds(after)).toEqual(['follow', 'sub', 'follow_kick'])
    })
  })
}
