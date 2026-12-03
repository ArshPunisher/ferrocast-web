import { expect, test } from '@playwright/test'
import { open, settled } from './helpers'

type Box = { x: number; y: number; width: number; height: number }

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

test.describe('Problem 11.3: Unsaved layout bar and selection tag avoid covering content', () => {
  for (const vp of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
  ]) {
    test(`Label selection tag sits outside widget box and Unsaved layout avoids Inspector Layers (${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize(vp)
      await open(page, 'overlays/ov-main')
      await expect(page.locator('#main')).toBeVisible()

      if (vp.width < 1024) {
        await page.getByRole('button', { name: 'Layers', exact: true }).click()
      }
      await page.getByRole('button', { name: /^Add layer/ }).click()
      await page
        .getByRole('dialog', { name: 'Add widget' })
        .getByRole('option', { name: /^Stream label\b/ })
        .click()
      await settled(page)

      const statusBar = page.getByTestId('overlay-status-bar')
      await expect(statusBar).toContainText('Unsaved')
      await expect(statusBar.getByRole('button', { name: 'Save', exact: true })).toBeVisible()

      const labelBtn = page.locator(
        '[role="button"][aria-label^="Label widget"][aria-pressed="true"]',
      )
      await expect(labelBtn).toBeVisible()
      const tag = labelBtn.locator('[data-widget-tag]').first()
      await expect(tag).toBeVisible()
      await expect
        .poll(async () => {
          const labelBox = await labelBtn.boundingBox()
          const tagBox = await tag.boundingBox()
          if (!labelBox || !tagBox) return Number.POSITIVE_INFINITY
          return tagBox.y + tagBox.height - labelBox.y
        })
        .toBeLessThanOrEqual(1)

      if (vp.width >= 1024) {
        const layers = page.locator('aside[aria-label="Layers dock"]').getByRole('region', {
          name: 'Layers',
        })
        await expect(layers).toBeVisible()
        await expect
          .poll(async () => {
            const layersBox = await layers.boundingBox()
            const barBox = await statusBar.boundingBox()
            return layersBox && barBox ? intersects(barBox, layersBox) : true
          })
          .toBe(false)
      }

      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
        )
        .toBe(false)
    })
  }
})
