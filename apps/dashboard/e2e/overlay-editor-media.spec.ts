import { expect, test, type Locator, type Page } from '@playwright/test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addFromPanel, layoutSettled, open } from './helpers'

const here = dirname(fileURLToPath(import.meta.url))
const PICTURE = join(here, 'fixtures', 'picture.png')
const CLIP = join(here, 'fixtures', 'clip.webm')

// The live view in the editor must load the streamer's own files the way the pickers do (the
// engine's media route needs the session). It once used `media/<id>`, which from /app/ is the
// dashboard's own HTML, so pictures and videos never showed (and the demo's inline files hid it
// from every test that did not look at the live view).

async function addLayer(page: Page, kind: 'Picture' | 'Video'): Promise<void> {
  if (kind === 'Video') return addFromPanel(page, /^Video\b/)
  // With no picture in the library yet, the Picture item opens the file picker straight away.
  const chooser = page.waitForEvent('filechooser')
  await addFromPanel(page, /^Picture\b/)
  await (await chooser).setFiles(PICTURE)
}

const liveView = (page: Page): Locator => page.locator('[data-overlay-preview] > div')

async function inLiveView<T>(page: Page, fn: (root: ShadowRoot) => T): Promise<T> {
  return page.evaluate(
    ([src]) => {
      const host = document.querySelector('[data-overlay-preview] > div')
      const root = host?.shadowRoot
      if (!root) throw new Error('no live view')
      return new Function('root', `return (${src})(root)`)(root) as never
    },
    [fn.toString()],
  )
}

test.describe('Overlay editor live view shows uploaded pictures and videos', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== 'chromium', 'WebM playback is checked in Chromium')
  })

  test('an uploaded picture loads in the live view', async ({ page }) => {
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await addLayer(page, 'Picture')
    await expect(liveView(page)).toBeAttached()
    await expect
      .poll(() =>
        inLiveView(page, (root) => {
          const img = root.querySelector('.fc-w-layer[data-type="image"] img') as HTMLImageElement
          return img
            ? {
                loaded: img.naturalWidth > 0,
                relative: /^media\//.test(img.getAttribute('src') ?? ''),
              }
            : null
        }),
      )
      .toEqual({ loaded: true, relative: false })
  })

  test('an uploaded video plays in the live view and keeps playing while it is moved and resized', async ({
    page,
  }) => {
    await open(page, 'overlays/ov-main')
    await layoutSettled(page)
    await addLayer(page, 'Video')
    await page
      .getByRole('button', { name: /^Upload a video/ })
      .first()
      .click({ trial: true })
    const chooser = page.waitForEvent('filechooser')
    await page
      .getByRole('button', { name: /^Upload a video/ })
      .first()
      .click()
    await (await chooser).setFiles(CLIP)
    await expect
      .poll(() =>
        inLiveView(page, (root) => {
          const v = root.querySelector('video') as HTMLVideoElement | null
          return v ? v.readyState >= 2 && v.videoWidth > 0 && !v.paused : false
        }),
      )
      .toBe(true)

    // "Not paused" is not "playing": the frames the video has decoded must keep growing (a clip
    // that loops resets currentTime, the frame count never goes back).
    const frames = () =>
      inLiveView(page, (root) => {
        const v = root.querySelector('video') as HTMLVideoElement
        return v.getVideoPlaybackQuality().totalVideoFrames
      })
    const f0 = await frames()
    await expect.poll(frames).toBeGreaterThan(f0)

    // Mark the element, then move it with the keyboard and with the mouse and resize it.
    await inLiveView(page, (root) => {
      const v = root.querySelector('video') as HTMLVideoElement & {
        __mark?: string
        __events?: string[]
      }
      v.__mark = 'orig'
      v.__events = []
      for (const n of ['loadstart', 'emptied', 'seeking', 'waiting', 'abort', 'pause'])
        v.addEventListener(n, () => v.__events!.push(n))
    })
    const box = page.getByRole('button', { name: /^Video layer at/ })
    // The layer's own numbers ("... at x, y, w by h."), so a move or resize that did nothing fails.
    const geom = async () => {
      const m = /at (-?\d+), (-?\d+), (\d+) by (\d+)\./.exec(
        (await box.getAttribute('aria-label')) ?? '',
      )
      if (!m) throw new Error('the layer has no position in its label')
      return { x: +m[1]!, y: +m[2]!, w: +m[3]!, h: +m[4]! }
    }
    const g0 = await geom()
    await box.focus()
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight')
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Alt+ArrowDown')
    const g1 = await geom()
    expect(g1.x).toBeGreaterThan(g0.x)
    expect(g1.y).toBe(g0.y)
    expect(g1.h).toBeGreaterThan(g0.h)
    expect(g1.w).toBe(g0.w)
    const b = (await box.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 15; i += 1)
      await page.mouse.move(b.x + b.width / 2 - i * 3, b.y + b.height / 2 + i * 2)
    await page.mouse.up()
    await page.waitForTimeout(400)
    const g2 = await geom()
    expect(g2.x).toBeLessThan(g1.x)
    expect(g2.y).toBeGreaterThan(g1.y)
    expect(g2.w).toBe(g1.w)
    expect(g2.h).toBe(g1.h)
    const after = await inLiveView(page, (root) => {
      const v = root.querySelector('video') as HTMLVideoElement & {
        __mark?: string
        __events?: string[]
      }
      return {
        same: v.__mark === 'orig',
        events: v.__events,
        paused: v.paused,
        count: root.querySelectorAll('video').length,
      }
    })
    expect(after).toEqual({ same: true, events: [], paused: false, count: 1 })
    // And it is still advancing after the edits, not just "not paused".
    const f1 = await frames()
    await expect.poll(frames).toBeGreaterThan(f1)
  })
})
