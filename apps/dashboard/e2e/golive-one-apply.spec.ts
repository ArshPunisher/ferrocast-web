import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { settled } from './helpers'

// Your platforms window: every change in it (quality, ticks, order, upload protection, auto
// quality) waits for the one Apply, rows say which platforms carry an edit, and closing with
// edits asks "Discard changes?" in the window. Demo engine, desktop and phone.

const SHOT_DIR = process.env.FC_SHOTS
const DEMO_TOKEN = 'demo-session'

async function snap(page: Page, name: string) {
  if (!SHOT_DIR) return
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: false })
}

async function openWindow(page: Page, testInfo: TestInfo) {
  const phone = testInfo.project.name === 'mobile'
  await page.setViewportSize(phone ? { width: 375, height: 812 } : { width: 1280, height: 800 })
  await page.addInitScript(() => {
    localStorage.setItem('fc-theme', 'slate')
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-standby-scene')
  })
  await page.goto('./?autoplay=0&latency=0&studioEngine=1#/studio')
  const start = page.getByRole('button', { name: 'Start the Studio' })
  await expect(start).toBeVisible({ timeout: 10_000 })
  await page.evaluate(
    async ({ token }) => {
      const demo = window.__ferrocastDemo!
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
      const cur = (await (
        await demo.fetch(`${demo.base}/api/v1/studio/engine/settings`, { headers })
      ).json()) as Record<string, unknown>
      await demo.fetch(`${demo.base}/api/v1/studio/engine/settings`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ ...cur, width: 2560, height: 1440, fps: 60, video_kbps: 16000 }),
      })
    },
    { token: DEMO_TOKEN },
  )
  await start.click()
  if (phone) {
    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Go live to', { exact: true })
      .click()
  }
  await expect(page.locator('[data-golive-row="twitch"]')).toBeVisible({ timeout: 10_000 })
  await settled(page)
  const gear = page.getByRole('button', { name: 'Manage platforms' })
  await gear.click()
  const modal = page.locator('[data-platforms-modal]')
  await expect(modal).toBeVisible()
  return { modal, gear, phone }
}

const toList = async (modal: ReturnType<Page['locator']>, phone: boolean) => {
  if (phone) await modal.getByRole('button', { name: 'Back to platforms' }).click()
}

test.describe('Your platforms: one Apply', () => {
  test('quality, a tick and upload protection wait for Apply, rows carry a dot, and Apply saves them together', async ({
    page,
  }, testInfo) => {
    const { modal, phone } = await openWindow(page, testInfo)
    const apply = modal.locator('[data-apply-quality]')
    const protection = modal.getByRole('switch', { name: 'Upload protection' })
    // The phone opens on the list, where Apply already is.
    if (phone) await expect(modal.locator('[data-step]')).toHaveAttribute('data-step', 'list')
    const wasProtected = await protection.isChecked()
    await expect(apply).toBeDisabled()
    await snap(page, `after-platforms-${phone ? 375 : 1280}-clean.png`)

    // Edit Twitch's quality.
    await modal.locator('[data-select-platform="twitch"]').click()
    await modal.locator('[data-soft-fix="1080p"]').click()
    await expect(apply).toBeEnabled()
    await toList(modal, phone)
    // Edit something else on the list: upload protection.
    await protection.click()
    // Which rows carry an edit.
    await expect(modal.locator('[data-platform-tile="twitch"] [data-unsaved]')).toBeVisible()
    await expect(modal.locator('[data-platform-tile="youtube"] [data-unsaved]')).toHaveCount(0)
    // Apply is on while another platform (or the list) shows, and says what is waiting.
    await expect(apply).toBeEnabled()
    await expect(modal.locator('[data-apply-summary]')).toContainText(
      'Not applied yet: Twitch, upload protection.',
    )
    // The row still shows what is saved, not the edit.
    await expect(modal.locator('[data-row-quality="twitch"]')).not.toContainText('1080p60 · 6 Mbps')
    await snap(page, `after-platforms-${phone ? 375 : 1280}-edited.png`)
    // Apply reaches the phone on its list step, inside the screen.
    await expect
      .poll(async () => {
        const box = await apply.boundingBox()
        return box ? box.y + box.height : Number.POSITIVE_INFINITY
      })
      .toBeLessThanOrEqual(page.viewportSize()!.height)
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false)

    await apply.click()
    await expect(modal.locator('[data-row-quality="twitch"]')).toContainText('1080p60 · 6 Mbps')
    await expect(modal.locator('[data-unsaved]')).toHaveCount(0)
    await expect(modal.locator('[data-apply-summary]')).toContainText('Saved:')
    await expect(apply).toBeDisabled()
    await expect(protection).toBeChecked({ checked: !wasProtected })
    await snap(page, `after-platforms-${phone ? 375 : 1280}-saved.png`)
  })

  test('closing with edits asks Discard changes? in the window; Cancel throws them away', async ({
    page,
  }, testInfo) => {
    const { modal, gear, phone } = await openWindow(page, testInfo)
    const auto = modal.getByRole('switch', { name: 'Auto quality' })
    const before = await auto.isChecked()
    await auto.click()
    await expect(auto).toBeChecked({ checked: !before })
    // X, Escape and the backdrop all ask, in the window: still one dialog.
    await modal.getByRole('button', { name: 'Close' }).click()
    const question = modal.locator('[data-discard-question]')
    await expect(question).toContainText('Discard changes?')
    await expect(question).toContainText('auto quality')
    await expect(page.locator('[role="dialog"], dialog[open]')).toHaveCount(1)
    await snap(page, `after-platforms-${phone ? 375 : 1280}-discard.png`)
    // Escape is "keep editing".
    await page.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(question).toBeVisible()
    await question.getByRole('button', { name: 'Discard' }).click()
    await expect(modal).toBeHidden()
    await expect(gear).toBeFocused()
    // Opened again: as it was. Edit again and Cancel: no question, gone.
    await gear.click()
    await expect(modal.getByRole('switch', { name: 'Auto quality' })).toBeChecked({
      checked: before,
    })
    await expect(modal.locator('[data-apply-quality]')).toBeDisabled()
    await modal.getByRole('switch', { name: 'Auto quality' }).click()
    await modal.locator('[data-cancel-all]').click()
    await expect(modal).toBeHidden()
    await gear.click()
    await expect(modal.getByRole('switch', { name: 'Auto quality' })).toBeChecked({
      checked: before,
    })
    // With nothing edited, Close does not ask.
    await modal.getByRole('button', { name: 'Close' }).click()
    await expect(modal).toBeHidden()
  })

  test('backdrop dims in light mode with the standard Dialog scrim and no blur', async ({
    page,
  }, testInfo) => {
    const phone = testInfo.project.name === 'mobile'
    await page.setViewportSize(phone ? { width: 375, height: 812 } : { width: 1280, height: 800 })
    await page.addInitScript(() => {
      localStorage.setItem('fc-theme', 'daylight')
      localStorage.setItem('fc-golive-picture', 'ferrocast')
      localStorage.removeItem('fc-studio-standby-scene')
    })
    await page.goto('./?autoplay=0&latency=0&studioEngine=1#/studio')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    if (phone) {
      await page
        .getByRole('radiogroup', { name: 'Panel' })
        .getByText('Go live to', { exact: true })
        .click()
    }
    await expect(page.locator('[data-golive-row="twitch"]')).toBeVisible({ timeout: 10_000 })
    await settled(page)
    await page.getByRole('button', { name: 'Manage platforms' }).click()
    const modal = page.locator('[data-platforms-modal]')
    await expect(modal).toBeVisible()
    const backdrop = await modal.evaluate((el) => {
      const style = getComputedStyle(el, '::backdrop')
      const std = document.createElement('dialog')
      std.className = 'fc-dialog'
      document.body.append(std)
      std.showModal()
      const stdBg = getComputedStyle(std, '::backdrop').backgroundColor
      std.close()
      std.remove()
      return {
        bg: style.backgroundColor,
        stdBg,
        filter: style.backdropFilter || 'none',
      }
    })
    expect(backdrop.bg).toBe('rgba(4, 5, 8, 0.62)')
    expect(backdrop.bg).toBe(backdrop.stdBg)
    expect(backdrop.filter).toBe('none')
  })
})
