import { expect, test, type Locator, type Page } from '@playwright/test'
import { open, settled } from './helpers'

// The Audio panel on the vertical picture drives the vertical canvas's own mix: its faders and
// mutes are its own (they follow the main ones until set), and the main picture's stay as they
// were.

/** Go live set up through the demo engine's own API, before the Studio screen first reads it. */
async function setUpGoLive(page: Page, body: string) {
  await page.evaluate(async (src) => {
    const d = window.__ferrocastDemo as unknown as { fetch: typeof fetch; base: string }
    const call = async (method: string, path: string, json?: unknown) => {
      const r = await d.fetch(`${d.base}/api/v1${path}`, {
        method,
        headers: { authorization: 'Bearer demo-session', 'content-type': 'application/json' },
        ...(json ? { body: JSON.stringify(json) } : {}),
      })
      return (await r.json()) as { destinations: { id: string; enabled: boolean }[] }
    }
    await (new Function('call', `return (${src})(call)`)(call) as Promise<unknown>)
  }, body)
}

/** The All / This scene switch: a segmented control when wide, one toggle button when narrow. */
async function showAll(audio: Locator) {
  const wide = audio.getByRole('radiogroup', { name: 'Which sounds' })
  if (await wide.isVisible()) await wide.getByText('All', { exact: true }).click()
  else await audio.getByRole('button', { name: 'Scene', exact: true }).click()
  await expect(audio.locator('[data-mix]').first()).toBeVisible()
}

async function openStudio(page: Page, before?: string) {
  await page.addInitScript(() => {
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-standby-scene')
    localStorage.removeItem('fc-preview-view')
  })
  if (before) {
    await open(page, 'home', 'autoplay=0&latency=0&studioEngine=1')
    await setUpGoLive(page, before)
    await page.evaluate(() => {
      location.hash = '#/studio'
    })
    await expect(page.getByRole('button', { name: 'Start the Studio' })).toBeVisible()
  } else {
    await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
  }
  await page.getByRole('button', { name: 'Start the Studio' }).click()
  await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10_000 })
  await settled(page)
  // The Go live panel gives its room to the picture buttons.
  await page.getByRole('button', { name: 'Go live to panel: move, pop out or hide' }).click()
  await page.getByRole('menuitem', { name: 'Hide this panel' }).click()
  await settled(page)
  const audio = page.getByRole('region', { name: 'Audio' })
  await expect(audio).toBeVisible()
  return audio
}

test.describe('Audio panel, vertical picture', () => {
  test('mutes a sound for the vertical mix only, and keeps it apart from the main one', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    // The main picture first: Desktop Audio is heard.
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()

    // Turn the vertical picture on: it becomes the one the panels edit.
    await page.getByRole('button', { name: 'Vertical', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Pictures shown' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()

    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()

    // The wide picture's own mix is as it was.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toHaveCount(0)

    // And the vertical one stays muted.
    await page.getByRole('button', { name: 'Vertical picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()

    // Muting on the wide picture leaves the vertical one where it was put.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await page.getByRole('button', { name: 'Vertical picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
  })

  /** The vertical picture on, the Audio panel on it. */
  async function onVertical(page: Page, before?: string) {
    const audio = await openStudio(page, before)
    await page.getByRole('button', { name: 'Vertical', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Pictures shown' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    return audio
  }

  test('a sound on the vertical side has a link icon: a vertical move unlinks it, a click links it again, and the dim meter follows the mute (rules 7, 9)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await onVertical(page)
    const link = audio.getByRole('button', { name: 'Follow main for Desktop Audio' })
    await expect(link).toHaveAttribute('aria-pressed', 'true')
    // Muting it on the vertical side unlinks it, and its meter dims like the main one's.
    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await expect(link).toHaveAttribute('aria-pressed', 'false')
    const row = audio.locator('div.border-b', {
      has: page.getByRole('button', { name: 'Unmute Desktop Audio' }),
    })
    await expect(row.locator('.grayscale').first()).toBeVisible()
    // Linking it again takes the main mute back (it is not muted there).
    await link.click()
    await expect(link).toHaveAttribute('aria-pressed', 'true')
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    // And a main mute then reaches the linked vertical side.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Follow main for Desktop Audio' })).toHaveCount(
      0,
    )
    await audio.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await page.getByRole('button', { name: 'Vertical picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
    // The keyboard reaches it and reads its state.
    await link.focus()
    await expect(link).toBeFocused()
  })

  test('All lists a Main and a Vertical group, a sound in both with its own fader (rule 6)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await onVertical(page)
    await showAll(audio)
    const main = audio.locator('section[data-mix="main"]')
    const tall = audio.locator('section[data-mix="vertical"]')
    await expect(main.getByRole('heading', { name: 'Main' })).toBeVisible()
    await expect(tall.getByRole('heading', { name: 'Vertical' })).toBeVisible()
    await expect(main.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await expect(tall.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    // Its own fader: muting it in one group leaves the other as it was.
    await tall.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await expect(tall.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
    await expect(main.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await main.getByRole('button', { name: 'Mute Desktop Audio' }).click()
    await expect(main.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
    await expect(tall.getByRole('button', { name: 'Unmute Desktop Audio' })).toBeVisible()
  })

  test('with the vertical picture off there is no vertical side: no link, no groups (rule 13)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await openStudio(page)
    await expect(audio.getByRole('button', { name: /^Follow main for/ })).toHaveCount(0)
    await showAll(audio)
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await expect(audio.getByRole('heading', { name: 'Vertical' })).toHaveCount(0)
    await expect(audio.locator('[data-mix="vertical"]')).toHaveCount(0)
  })

  test('does not say “Uses main sound” while the Studio sends its own vertical picture (rule 10)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    // A vertical destination ticked, its source the Studio's own vertical picture (the desk puts
    // Go live back on it if it was cut): the vertical stream has its own mix, so no note. The
    // note itself (every vertical destination cut from the main stream, over rows and over the
    // mixing desk) is covered in mixer.test.tsx: the desk's Go live panel turns a cut back to
    // the picture at once, so a browser can't hold that state steady.
    const audio = await onVertical(
      page,
      `async (call) => {
        const view = await call('GET', '/golive')
        await call('PUT', '/golive/destinations', {
          destinations: view.destinations.map((x) => ({ id: x.id, enabled: x.id === 'youtube_vertical' })),
        })
      }`,
    )
    await expect(audio.getByRole('button', { name: 'Follow main for Desktop Audio' })).toBeVisible()
    await expect(audio.locator('[data-uses-main-sound]')).toHaveCount(0)
    await showAll(audio)
    await expect(audio.locator('[data-uses-main-sound]')).toHaveCount(0)
  })

  test('a sound added on the vertical picture stays in that scene; the wide picture does the same (rule 5)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, 'The desktop layout: both pictures side by side.')
    await page.setViewportSize({ width: 1280, height: 800 })
    const audio = await onVertical(page)
    await audio.getByRole('button', { name: 'Add sound' }).click()
    const dialog = page.getByRole('dialog')
    // On the vertical picture it starts in that scene alone.
    await expect(dialog.getByRole('switch', { name: 'Every scene' })).not.toBeChecked()
    await dialog.getByRole('button', { name: /MacBook Pro Microphone/ }).click()
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Vertical mic')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(audio.getByRole('button', { name: 'Mute Vertical mic' })).toBeVisible()
    // It is not on the wide side, and it is not an Everywhere sound.
    await page.getByRole('button', { name: 'Wide picture only' }).click()
    await expect(audio.getByRole('button', { name: 'Mute Desktop Audio' })).toBeVisible()
    await expect(audio.getByRole('button', { name: 'Mute Vertical mic' })).toHaveCount(0)
    // The wide picture starts a new sound in its scene too (owner, 29 Nov); Every scene is one tap away.
    await audio.getByRole('button', { name: 'Add sound' }).click()
    await expect(
      page.getByRole('dialog').getByRole('switch', { name: 'Every scene' }),
    ).not.toBeChecked()
  })
})
