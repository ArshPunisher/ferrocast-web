import { expect, test, type Page } from '@playwright/test'
import { layoutSettled, open } from './helpers'

async function enterStudio(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport)
  await page.addInitScript(() => {
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-standby-scene')
    localStorage.removeItem('fc-preview-view')
  })
  await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
  await page.getByRole('button', { name: 'Start the Studio', exact: true }).click()
  await expect(page.locator('[data-canvas-box]')).toBeVisible()
  await layoutSettled(page)
}

async function openAudioPanel(page: Page, isPhone: boolean) {
  if (isPhone) {
    const panel = page.getByRole('radiogroup', { name: 'Panel', exact: true })
    await expect(panel).toBeVisible()
    const audioRadio = panel.getByRole('radio', { name: 'Audio', exact: true })
    if (!(await audioRadio.isChecked())) {
      await panel.getByText('Audio', { exact: true }).click()
    }
    await expect(audioRadio).toBeChecked()
  }
  const audio = page.getByRole('region', { name: 'Audio', exact: true })
  await expect(audio).toBeVisible()
  return audio
}

async function switchToVerticalPicture(page: Page) {
  const more = page.getByRole('button', { name: 'More tools', exact: true })
  const moreGroup = page.getByRole('group', { name: 'More tools', exact: true })
  const verticalBtn = page.getByRole('button', { name: 'Vertical', exact: true })
  const tallOnly = page.getByRole('button', { name: 'Vertical picture only', exact: true })
  const verticalStage = page.getByRole('group', {
    name: 'Vertical picture. Click a source to pick it, drag to move it, drag a handle to resize it, arrow keys nudge it.',
    exact: true,
  })
  const wideStage = page.getByRole('group', {
    name: 'Wide picture. Click to edit it.',
    exact: true,
  })

  await expect(page.getByRole('combobox', { name: 'Switch with', exact: true })).toBeVisible()
  if (!(await verticalBtn.isVisible())) {
    await expect(more).toBeVisible()
    await more.click()
    await expect(moreGroup).toBeVisible()
  }
  await expect(verticalBtn).toBeVisible()
  await verticalBtn.click()
  await expect(verticalStage).toBeVisible()
  await layoutSettled(page)

  if (!(await tallOnly.isVisible())) {
    if (!(await moreGroup.isVisible())) {
      await expect(more).toBeVisible()
      await more.click()
      await expect(moreGroup).toBeVisible()
    }
  }
  await expect(tallOnly).toBeVisible()
  await tallOnly.click()
  await expect(tallOnly).toHaveAttribute('aria-pressed', 'true')
  await expect(wideStage).toBeHidden()

  if (await moreGroup.isVisible()) {
    await page.keyboard.press('Escape')
    await expect(moreGroup).toHaveCount(0)
  }
}

for (const [label, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['375 px', { width: 375, height: 812 }],
] as const) {
  test(`adding the main mic on the vertical side offers Use <name> first and does not create "<name> 2" (${label})`, async ({
    page,
  }) => {
    const isPhone = viewport.width < 640
    await enterStudio(page, viewport)

    // First add Shure MV7 USB as a new Everywhere mic on the main picture.
    let audio = await openAudioPanel(page, isPhone)
    await audio.getByRole('button', { name: 'Add sound', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: 'Add to Main', exact: true })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Shure MV7 USB', exact: true }).click()
    // New device: unchanged flow (no reuse choice offered).
    await expect(dialog.locator('[data-testid="sound-reuse-option"]')).toHaveCount(0)
    await dialog.getByRole('switch', { name: 'Every scene', exact: true }).check()
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(
      audio.getByRole('button', { name: 'Mute Shure MV7 USB', exact: true }),
    ).toBeVisible()

    // Switch to the vertical picture: the main-only mic is not there yet.
    await switchToVerticalPicture(page)
    audio = await openAudioPanel(page, isPhone)
    await expect(
      audio.getByRole('button', { name: 'Follow main for Desktop Audio', exact: true }),
    ).toBeVisible()
    await expect(
      audio.getByRole('button', { name: 'Mute Shure MV7 USB', exact: true }),
    ).toHaveCount(0)

    // Add the same mic device on the vertical side: only one Shure MV7 USB choice in Pick one,
    // which then offers "Use <name>" first, then separate copy.
    await audio.getByRole('button', { name: 'Add sound', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Add to Vertical', exact: true })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Shure MV7 USB', exact: true })).toHaveCount(1)
    await dialog.getByRole('button', { name: 'Shure MV7 USB', exact: true }).click()

    const reuse = dialog.locator('[data-testid="sound-reuse-option"]')
    const copy = dialog.locator('[data-testid="sound-copy-option"]')
    await expect(reuse).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Shure MV7 USB', exact: true })).toHaveCount(1)
    await expect(
      dialog.getByRole('button', { name: 'Use Shure MV7 USB', exact: true }),
    ).toHaveCount(1)
    await expect(reuse).toContainText('same filters')
    await expect(
      reuse.getByRole('button', { name: 'Use Shure MV7 USB', exact: true }),
    ).toBeVisible()
    await expect(copy).toBeVisible()
    await expect(copy).toContainText('Add a separate copy')
    await expect(
      dialog.getByRole('group', { name: 'Or use one you already have', exact: true }),
    ).toHaveCount(0)

    const reuseY = (await reuse.boundingBox())!.y
    const copyY = (await copy.boundingBox())!.y
    expect(reuseY).toBeLessThan(copyY)

    if (isPhone) {
      const over = await dialog.locator('[data-over-preview]').evaluate((el) => {
        if (el.scrollWidth > el.clientWidth + 1) return true
        return [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1)
      })
      expect(over).toBe(false)
    }

    await reuse.getByRole('button', { name: 'Use Shure MV7 USB', exact: true }).click()
    await expect(dialog).toHaveCount(0)

    // Shared cleanly onto vertical: no "Shure MV7 USB 2" source is created.
    await expect(
      audio.getByRole('button', { name: 'Mute Shure MV7 USB', exact: true }),
    ).toBeVisible()
    await expect(
      audio.getByRole('button', { name: 'Mute Shure MV7 USB 2', exact: true }),
    ).toHaveCount(0)

    const sourceNames = await page.evaluate(async () => {
      const d = window.__ferrocastDemo as unknown as { fetch: typeof fetch; base: string }
      const r = await d.fetch(`${d.base}/api/v1/studio/engine/sources`, {
        headers: { authorization: 'Bearer demo-session' },
      })
      const list = (await r.json()) as { name: string }[]
      return list.map((s) => s.name)
    })
    expect(sourceNames.filter((n) => n.startsWith('Shure MV7 USB'))).toEqual(['Shure MV7 USB'])
  })
}
