import { expect, test, type Page } from '@playwright/test'
import type {
  EngineKinds,
  EngineScenes,
  EngineSourceUse,
  Overlay,
  StudioEngineStatus,
  ThemeDesign,
  UseDesignResult,
} from '@ferrocast/api'
import { fault, open, settled } from './helpers'

const DEMO_TOKEN = 'demo-session'

const tile = (page: Page, name: string) =>
  page.locator('[aria-live="polite"]').getByRole('article', { name, exact: true })

async function useFerrocastStudio(page: Page) {
  await page.addInitScript(() => {
    ;(window as unknown as { __FERROCAST__: unknown }).__FERROCAST__ = { desktop: true }
    localStorage.setItem('fc-golive-picture', 'ferrocast')
  })
}

async function startStudio(page: Page) {
  await open(page, 'studio/golive', 'autoplay=0&latency=0&studioEngine=1')
  await page.getByRole('button', { name: 'Start the Studio' }).click()
  await expect(page.locator('[data-canvas-box]').first()).toBeVisible()
}

/** Seeds a partial theme import and its Studio scenes through the same API calls the app makes. */
async function seedThemeImport(page: Page, designId: string, scenes: string[]) {
  await page.evaluate(
    async ({ id, picked, token }) => {
      const demo = window.__ferrocastDemo
      if (!demo) throw new Error('demo engine missing')
      const enc = encodeURIComponent
      const req = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
        const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
        if (body !== undefined) headers['Content-Type'] = 'application/json'
        const res = await demo.fetch(`${demo.base}${path}`, {
          method,
          headers,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        })
        if (!res.ok) {
          throw new Error(`${method} ${path} failed (${res.status}): ${await res.text()}`)
        }
        if (res.status === 204) return undefined as T
        return (await res.json()) as T
      }

      await req<StudioEngineStatus>('POST', '/api/v1/studio/engine/start', {})
      const theme = await req<ThemeDesign>('GET', `/api/v1/designs/${enc(id)}`)
      const used = await req<UseDesignResult>('POST', `/api/v1/designs/${enc(id)}/use`, {
        scenes: picked,
        alert_style: true,
      })

      const status = await req<StudioEngineStatus>('GET', '/api/v1/studio/engine')
      if (!status.running) throw new Error('Studio engine did not start')
      const [kinds, list, sources] = await Promise.all([
        req<EngineKinds>('GET', '/api/v1/studio/engine/kinds'),
        req<EngineScenes>('GET', '/api/v1/studio/engine/scenes'),
        req<EngineSourceUse[]>('GET', '/api/v1/studio/engine/sources'),
      ])
      const kind = ['ferrocast_web', 'browser_source'].find((k) =>
        kinds.inputs.some((i) => i.id === k),
      )
      if (!kind) throw new Error('No browser input kind available')

      const byScene = new Map<string, Overlay>()
      for (const overlay of used.overlays) {
        const key = overlay.design?.scene
        if (key && !byScene.has(key)) byScene.set(key, overlay)
      }

      const taken = new Set([...list.scenes.map((s) => s.name), ...sources.map((s) => s.name)])
      const free = (base: string) => {
        if (!taken.has(base)) return base
        for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`
      }
      const yours = list.current
      const gameplay = new Set(['in_game', 'just_chatting'])

      for (const screen of theme.content.scenes) {
        const overlay = byScene.get(screen.key)
        if (!overlay) continue
        const scene = free(`${theme.name} · ${screen.name || screen.key}`)
        taken.add(scene)
        await req<void>('POST', '/api/v1/studio/engine/scenes', { name: scene })
        if (gameplay.has(screen.key) && yours) {
          await req('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, { existing: yours })
        }
        const name = free(overlay.name)
        taken.add(name)
        await req('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, {
          kind,
          name,
          settings: { url: overlay.url, width: overlay.width, height: overlay.height },
          fit: true,
        })
        await req<void>('PUT', `/api/v1/studio/engine/sources/${enc(name)}/audio`, {
          monitor: 'me_and_stream',
        })
      }
    },
    { id: designId, picked: scenes, token: DEMO_TOKEN },
  )
}

test.describe('partial theme import (Group D)', () => {
  test('ticks only selected screens into Studio', async ({ page }) => {
    await useFerrocastStudio(page)
    await startStudio(page)
    await page.evaluate(() => (location.hash = '#/designs/themes'))
    await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible()

    await tile(page, 'Lo-fi loft').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Lo-fi loft' })
    await expect(dialog.getByText('Screens (5 of 5)')).toBeVisible()
    await expect(dialog.getByRole('switch', { name: 'Set it up in the Studio' })).toBeChecked()

    // Untick three screens, leaving In game (gameplay with addExisting) and Ending.
    await dialog.getByRole('button', { name: 'Just chatting', pressed: true }).click()
    await dialog.getByRole('button', { name: 'Starting soon', pressed: true }).click()
    await dialog.getByRole('button', { name: 'Be right back', pressed: true }).click()
    await expect(dialog.getByText('Screens (2 of 5)')).toBeVisible()
    // Unticked tiles keep zero <svg> checkmark nodes; ticked tile keeps 1.
    await expect(
      dialog.getByRole('button', { name: 'Just chatting' }).locator('[data-screen-check] svg'),
    ).toHaveCount(0)
    await expect(
      dialog.getByRole('button', { name: 'In game' }).locator('[data-screen-check] svg'),
    ).toHaveCount(1)

    await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(dialog.getByRole('button', { name: 'Make 2 overlays' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Make 2 overlays' }).click()

    await expect(page.getByText(/2 scenes made in the Studio/)).toBeVisible()
    await expect(page).toHaveURL(/#\/studio/)

    const scenesTab = page.getByRole('tab', { name: 'Scenes' })
    if (await scenesTab.isVisible()) await scenesTab.click()

    // Only the two ticked scenes were added to Studio (and matched to the right overlays).
    await expect(page.getByRole('button', { name: /Lo-fi loft · In game/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Lo-fi loft · Ending/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Lo-fi loft · Just chatting/ })).toHaveCount(0)
  })

  test('detects already added screens on re-import', async ({ page }) => {
    await useFerrocastStudio(page)
    await open(page, 'home', 'autoplay=0&latency=0&studioEngine=1')
    await seedThemeImport(page, 'builtin.lofi-loft', ['in_game', 'ending'])

    // Open Lo-fi loft: In game and Ending now show "Already added" and default unticked.
    await page.evaluate(() => (location.hash = '#/designs/themes'))
    await expect(page.getByRole('heading', { name: 'Designs', level: 1 })).toBeVisible()
    await tile(page, 'Lo-fi loft').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Lo-fi loft' })
    await expect(dialog.getByText('Already added')).toHaveCount(2)
    // "Already added" fits cleanly without horizontal text truncation at desktop width.
    await expect
      .poll(() =>
        dialog
          .getByText('Already added')
          .evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1)),
      )
      .toBe(true)
    await expect(dialog.getByText('Screens (3 of 5)')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'In game' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(dialog.getByRole('button', { name: 'Ending' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(dialog.getByRole('button', { name: 'Just chatting' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // Manually ticking an already-added screen displays the duplicate notice.
    await dialog.getByRole('button', { name: 'Ending' }).click()
    await expect(dialog.getByText(/Already-added screens will be created/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Ending' }).click()

    await dialog.getByRole('switch', { name: 'Set it up in the Studio' }).click()
    await dialog.getByRole('button', { name: 'Next' }).click()
    await dialog.getByRole('button', { name: 'Make 3 overlays' }).click()

    await expect(page).toHaveURL(/#\/overlays$/)
    await expect(page.getByText('In game (Lo-fi loft)')).toHaveCount(1)
    await expect(page.getByText('Just chatting (Lo-fi loft)')).toHaveCount(1)
    await expect(page.getByText('Starting soon (Lo-fi loft)')).toHaveCount(1)
    await expect(page.getByText('Ending (Lo-fi loft)')).toHaveCount(1)
  })

  test('supports alert-style-only import via Select none', async ({ page }) => {
    await useFerrocastStudio(page)
    await open(page, 'designs')

    await tile(page, 'Forge').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Forge' })
    await dialog.getByRole('button', { name: 'Select none' }).click()
    await expect(dialog.getByText('Screens (0 of 5)')).toBeVisible()

    const useAlert = dialog.getByRole('button', { name: 'Use alert style' })
    await expect(useAlert).toBeEnabled()
    await dialog.getByRole('switch', { name: 'Use its alert style' }).click()
    await expect(useAlert).toBeDisabled()
    await dialog.getByRole('switch', { name: 'Use its alert style' }).click()
    await expect(useAlert).toBeEnabled()

    await useAlert.click()
    await expect(page.getByText(/Forge’s alert style now plays your alerts/)).toBeVisible()

    // No Forge screen overlays should have been created.
    await page.evaluate(() => (location.hash = '#/overlays'))
    await expect(page.getByText(/\(Forge\)/)).toHaveCount(0)
  })

  test('Use just this screen from ThemeSheet and One part copy into existing overlay', async ({
    page,
  }) => {
    await useFerrocastStudio(page)
    await open(page, 'designs')

    // Preview Forge and switch to Ending, then click "Use just this screen".
    await tile(page, 'Forge').getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Forge' })
    await sheet.getByRole('tab', { name: 'Ending' }).click()
    await sheet.getByRole('button', { name: 'Use just this screen' }).click()

    const useDialog = page.getByRole('dialog', { name: 'Use Forge' })
    await expect(useDialog.getByText('Screens (1 of 5)')).toBeVisible()
    await expect(useDialog.getByRole('button', { name: 'Ending', pressed: true })).toBeVisible()
    await expect(useDialog.getByRole('button', { name: 'Starting soon' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await useDialog.getByRole('switch', { name: 'Set it up in the Studio' }).click()
    await useDialog.getByRole('button', { name: 'Next' }).click()
    await useDialog.getByRole('button', { name: 'Make 1 overlay' }).click()
    await expect(page).toHaveURL(/#\/overlays\//)
    // The heading, not the "now shows" toast, which can still be up.
    await expect(page.getByRole('heading', { name: 'Ending (Forge)' })).toBeVisible()

    // Switch back to Designs and test "One part" mode adding a widget into an existing overlay.
    await page.evaluate(() => (location.hash = '#/designs/themes'))
    await tile(page, 'Lo-fi loft').getByRole('button', { name: 'Use theme' }).click()
    const partDialog = page.getByRole('dialog', { name: 'Use Lo-fi loft' })
    await settled(page)
    await partDialog.getByText('One part', { exact: true }).click()
    await expect
      .poll(async () => {
        const partOptions = await partDialog.getByLabel('Part').locator('option').allTextContents()
        return partOptions.length > 0 && !partOptions.some((o) => o.includes('Alert box'))
      })
      .toBe(true)
    await partDialog.getByLabel('Add to overlay').selectOption({ index: 1 })
    await partDialog.getByRole('button', { name: 'Add part' }).click()
    await expect(page).toHaveURL(/#\/overlays\//)
    await expect(page.getByText(/added to/)).toBeVisible()
  })

  test('handles overlay discovery failure and Retry cleanly in Screens and One part tabs', async ({
    page,
  }) => {
    await useFerrocastStudio(page)
    await open(page, 'designs')
    await fault(page, {
      path: '/api/v1/overlays',
      method: 'GET',
      status: 503,
      code: 'unavailable',
      message: 'Overlay store unavailable.',
      times: 1,
    })

    await tile(page, 'Lo-fi loft').getByRole('button', { name: 'Use theme' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Lo-fi loft' })
    await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible()

    // One part tab shows error + Retry instead of falsely telling the user to create an overlay first.
    await dialog.getByText('One part', { exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(dialog.getByText(/Create an overlay first/)).toHaveCount(0)

    // Clicking Retry recovers and populates the overlay picker.
    await dialog.getByRole('button', { name: 'Retry' }).click()
    await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0)
    await expect(dialog.getByLabel('Add to overlay')).toBeEnabled()
  })

  test('layout stays fit without horizontal overflow at 375 px viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await useFerrocastStudio(page)
    await open(page, 'designs')

    await tile(page, 'Lo-fi loft').getByRole('button', { name: 'Preview' }).click()
    const sheet = page.getByRole('dialog', { name: 'Lo-fi loft' })
    await expect(sheet.getByRole('button', { name: 'Use just this screen' })).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      )
      .toBe(true)

    await sheet.getByRole('button', { name: 'Use just this screen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Use Lo-fi loft' })
    await expect(dialog.getByText('Screens (1 of 5)')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      )
      .toBe(true)
  })
})
