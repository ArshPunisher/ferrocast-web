import { expect, test } from '@playwright/test'
import { open, settled } from './helpers'

test.describe('Problem 5: Full-canvas Emote wall does not block canvas selection of widgets beneath it', () => {
  for (const vp of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
  ]) {
    test(`clicking underlying widgets works on canvas even when Emote wall is topmost (${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize(vp)
      await open(page, 'overlays/ov-main')

      const compact = vp.width < 1024
      const addFromDock = async (name: string) => {
        if (compact) {
          await page.getByRole('button', { name: 'Layers', exact: true }).click()
        }
        await page.getByRole('button', { name: /^Add layer/ }).click()
        await page
          .getByRole('dialog', { name: 'Add widget' })
          .getByRole('option', { name: new RegExp(`^${name}\\b`) })
          .click()
        await settled(page)
      }
      const getInspector = async () => {
        if (compact) {
          await page.getByRole('button', { name: 'Inspector', exact: true }).click()
          return page.getByRole('dialog', { name: 'Inspector' })
        }
        return page.getByRole('complementary', { name: 'Inspector' })
      }
      const closeInspector = async () => {
        if (compact) {
          await page.keyboard.press('Escape')
          await expect(page.getByRole('dialog', { name: 'Inspector' })).toHaveCount(0)
        }
      }

      // Ensure a Label widget exists underneath, then add full-canvas Emote wall on top.
      await addFromDock('Stream label')
      const inspector = await getInspector()
      await expect(inspector.getByRole('heading', { name: 'Label', level: 2 })).toBeVisible()
      await closeInspector()

      await addFromDock('Emote wall')
      const inspector2 = await getInspector()
      await expect(inspector2.getByRole('heading', { name: 'Emote wall', level: 2 })).toBeVisible()
      await closeInspector()

      // Clicking the underlying Label widget directly on the canvas must select it cleanly.
      const labelWidget = page.getByRole('button', { name: /Label widget/ }).first()
      await labelWidget.scrollIntoViewIfNeeded()
      await labelWidget.click({ timeout: 5000 })

      await expect(labelWidget).toHaveAttribute('aria-pressed', 'true')
      const inspector3 = await getInspector()
      await expect(inspector3.getByRole('heading', { name: 'Label', level: 2 })).toBeVisible()
      await closeInspector()

      // Clicking Emote wall's perimeter rail still selects Emote wall cleanly.
      const emoteEdge = page.locator('[data-emote-wall-edge="top"]').first()
      await expect(emoteEdge).toBeVisible()
      await emoteEdge.click()
      const inspector4 = await getInspector()
      await expect(inspector4.getByRole('heading', { name: 'Emote wall', level: 2 })).toBeVisible()
    })
  }
})
