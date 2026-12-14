import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { layoutSettled, noMotion, open } from './helpers'

const SCREENS = [
  'home',
  'chat',
  'alerts',
  'overlays',
  'overlays/ov-main',
  'moderation',
  'bot',
  'tips',
  'settings',
  'community',
  'recap',
  'import',
  'import/streamlabs',
  'designs',
  'store',
  'store/creator/mira-atelier',
  'designer/builtin.sparky-peeks',
  'designer/builtin.forge',
  'designer/builtin.goal-segments',
]

for (const scheme of ['dark', 'light'] as const) {
  for (const s of SCREENS) {
    test(`${s} has no serious accessibility problems (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await open(page, s)
      // Axe reads computed colours: have no transition still easing, and the layout at rest.
      await noMotion(page)
      await layoutSettled(page)
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        // Overlay previews are the stream's own art (checked in the overlays package).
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
  }
}

test('first run has no serious accessibility problems', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, 'home', 'firstrun&autoplay=0&latency=0')
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(
    r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([])
})

test('keyboard only: skip link, test alert menu and panic', async ({ page }) => {
  await open(page)
  // The app is interactive (its own controls are there) before keys are pressed at it.
  await expect(page.getByRole('button', { name: 'Test alert' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  // Open the menu and move down one item. The menu can close under a very busy page (its
  // focus handling settles late), so the whole step is retried from the state it ends in.
  await expect(async () => {
    if ((await page.getByRole('menu').count()) === 0) {
      await page.getByRole('button', { name: 'Test alert' }).focus()
      await page.keyboard.press('Enter')
    }
    await expect(page.getByRole('menuitem').first()).toBeFocused({ timeout: 1500 })
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem').nth(1)).toBeFocused({ timeout: 1500 })
  }).toPass()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/Test sub sent/)).toBeVisible()
  await page.keyboard.press('Control+Alt+Shift+KeyP')
  // The state is what counts: the button is pressed (its toast can be swept away by the one
  // before it closing at the same moment).
  await expect(page.getByRole('button', { name: /^Panic/ })).toHaveAttribute('aria-pressed', 'true')
})

test('the menu closes on Escape and gives focus back', async ({ page }) => {
  await open(page)
  const trigger = page.getByRole('button', { name: 'Test alert' })
  await trigger.click()
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(trigger).toBeFocused()
})

for (const scheme of ['dark', 'light'] as const) {
  test(`the designer's Text and Motion tabs (font picker, letter loops) have no serious accessibility problems (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await open(page, 'designer/builtin.sparky-peeks')
    for (const tab of ['Text', 'Motion']) {
      await page.getByRole('tab', { name: tab }).click()
      if (tab === 'Text') {
        // A style opens, a font is picked from the keyboard-reachable buttons.
        await page.getByRole('button', { name: 'Script', exact: true }).click()
        await expect(page.getByTestId('font-tiles')).toBeVisible()
      } else {
        await page.getByRole('combobox', { name: /^Letters while showing/ }).click()
        await expect(
          page.getByTestId('motion-loop-listbox').getByRole('option', { name: /^Jello/ }),
        ).toBeVisible()
      }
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
        tab,
      ).toEqual([])
    }
  })
}
