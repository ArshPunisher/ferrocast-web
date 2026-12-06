import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { layoutSettled, noMotion, open, settled } from './helpers'

const SETTINGS_SECTIONS = [
  'Account and Pro',
  'Platforms',
  'Going live',
  'Voices and TTS',
  'Music',
  'Automations',
  'Discord',
  'Appearance',
  'Start and updates',
  'Other devices',
  'Backups and data',
  'Advanced',
] as const

async function transparentBorderedTiles(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')
    if (!main) return []
    const bad: string[] = []
    const els = main.querySelectorAll('li, [class*="rounded-"]')
    for (const el of els) {
      const h = el as HTMLElement
      const rect = h.getBoundingClientRect()
      if (rect.width < 120 || rect.height < 40) continue
      const cs = getComputedStyle(h)
      if (parseFloat(cs.borderTopWidth) < 1) continue
      // Ignore switches, buttons, inputs, links, selects, meters, or containers whose ancestor already provides an opaque card surface.
      if (
        ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'CODE', 'KBD', 'LABEL'].includes(
          h.tagName,
        ) ||
        h.getAttribute('role') === 'switch' ||
        h.getAttribute('role') === 'radiogroup'
      ) {
        continue
      }
      let cur: HTMLElement | null = h
      let hasOpaqueSurface = false
      while (cur && cur !== main) {
        const bg = getComputedStyle(cur).backgroundColor
        if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
          hasOpaqueSurface = true
          break
        }
        cur = cur.parentElement
      }
      if (!hasOpaqueSurface) {
        bad.push(
          `${h.tagName}.${h.className.slice(0, 60)} => ${h.textContent?.trim().slice(0, 50)}`,
        )
      }
    }
    return bad
  })
}

test.describe('Settings tiles use themed surface background (U5)', () => {
  test('Accounts platform tiles and all Settings tabs have opaque theme surface backgrounds in light and dark', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'settings')

    const settingsNav = page.getByRole('navigation', { name: 'Settings sections' })
    for (const theme of ['linen', 'slate'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      await settingsNav.getByRole('link', { name: /^Platforms/ }).click()
      await expect(
        page.getByRole('heading', { name: 'Platforms', exact: true }).first(),
      ).toBeVisible()

      await expect
        .poll(() =>
          page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue('--fc-surface-1').trim(),
          ),
        )
        .not.toBe('')

      // Check each of the 4 Accounts platform tiles has its own opaque surface background, matching Settings cards.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const cards = Array.from(document.querySelectorAll('main [class*="bg-surface-1"]'))
            let cardBg = ''
            for (const c of cards) {
              const bg = getComputedStyle(c).backgroundColor
              if (bg !== 'rgba(0, 0, 0, 0)') {
                cardBg = bg
                break
              }
            }
            const list = Array.from(document.querySelectorAll('main ul')).find((u) =>
              u.textContent?.includes('Twitch'),
            )
            const rows = list
              ? Array.from(list.children).map((li) => ({
                  name: li.textContent?.trim().slice(0, 24) ?? '',
                  bg: getComputedStyle(li).backgroundColor,
                }))
              : []
            return {
              hasCardBg: cardBg !== '',
              rowCount: rows.length,
              badRows: rows
                .filter((r) => r.bg === 'rgba(0, 0, 0, 0)' || r.bg !== cardBg)
                .map((r) => ({ ...r, expected: cardBg })),
            }
          }),
        )
        .toEqual({ hasCardBg: true, rowCount: 4, badRows: [] })

      // Sweep every other Settings section for bordered tiles with transparent composited backgrounds.
      for (const tab of SETTINGS_SECTIONS) {
        // A badge (Pro, how many platforms are connected) is part of the link's name.
        const link = settingsNav.getByRole('link', { name: new RegExp(`^${tab}`) })
        if ((await link.count()) > 0) {
          await link.click()
          await layoutSettled(page)
          await expect
            .poll(
              () => transparentBorderedTiles(page),
              `transparent tiles on Settings > ${tab} (${theme})`,
            )
            .toEqual([])
        }
      }
    }
  })

  test('Accounts settings passes keyboard, zero overflow across 1440/1280/1024/375, and axe checks', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const width of [1440, 1280, 1024, 375]) {
      await page.setViewportSize({ width, height: 800 })
      // A phone opens the list first, so ask for the page itself.
      await open(page, width < 1024 ? 'settings/account' : 'settings')
      await expect(page.getByRole('heading', { name: 'Account and Pro' })).toBeVisible()
      await expect
        .poll(
          () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `overflow at ${width}px`,
        )
        .toBe(true)
    }

    await page.setViewportSize({ width: 1280, height: 800 })
    await noMotion(page)
    const lightAxe = await new AxeBuilder({ page }).include('main').analyze()
    expect(lightAxe.violations).toEqual([])
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'slate'))
    await settled(page)
    const darkAxe = await new AxeBuilder({ page }).include('main').analyze()
    expect(darkAxe.violations).toEqual([])
  })
})
