import { expect, test, type Page } from '@playwright/test'
import { demo, frames, layoutSettled, open, openSidebar, settled } from './helpers'

interface PreviewReqLog {
  method: string
  path: string
  rect: { x: number; y: number; w: number; h: number; opacity?: number } | null
}

async function openDesktopStudio(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.addInitScript(() => {
    ;(window as unknown as { __FERROCAST__: unknown }).__FERROCAST__ = { desktop: true }
    localStorage.setItem('fc-golive-picture', 'ferrocast')
    localStorage.removeItem('fc-studio-scenes-grid')
    localStorage.removeItem('fc-studio-layout')
  })
  await open(page, 'studio/golive', 'autoplay=0&latency=0&studioEngine=1')
  await page.getByRole('button', { name: 'Start the Studio' }).click()
  await expect(page.locator('[data-canvas-box]').first()).toBeVisible()

  await page.evaluate(() => {
    const w = window as unknown as {
      __previewPuts?: PreviewReqLog[]
      __ferrocastDemo?: {
        studioEngine: {
          route: (method: string, seg: string[], body: unknown, url?: URL) => unknown
        }
      }
    }
    w.__previewPuts = []
    const orig = w.__ferrocastDemo?.studioEngine.route
    if (orig && w.__ferrocastDemo) {
      w.__ferrocastDemo.studioEngine.route = function (
        method: string,
        seg: string[],
        body: unknown,
        url?: URL,
      ) {
        if (method === 'PUT' && seg.join('/') === 'studio/engine/preview') {
          const payload = (body ?? {}) as { rect?: PreviewReqLog['rect'] }
          w.__previewPuts?.push({ method, path: seg.join('/'), rect: payload.rect ?? null })
        }
        return orig.call(this, method, seg, body, url)
      }
    }
  })
}

const putCount = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __previewPuts?: PreviewReqLog[] }).__previewPuts?.length ?? 0,
  )
const hasStill = (page: Page) =>
  page.evaluate(() =>
    Boolean(document.querySelector<HTMLElement>('[data-canvas-box]')?.style.backgroundImage),
  )

test.describe('Studio CSS layout and resize stability', () => {
  test.skip(({ isMobile }) => !!isMobile, 'Desktop resize sweep tests desktop + phone breakpoints.')

  test('keeps PreviewBox mounted across 900px and 640px with compact desktop stack and instant fold', async ({
    page,
  }) => {
    await openSidebar(page)
    await openDesktopStudio(page, 1440, 900)

    await page.evaluate(() => {
      const w = window as unknown as { __stageEl?: Element | null }
      w.__stageEl = document.querySelector('[data-canvas-box]')
    })

    // Studio sidebar fold is instant (no 300ms slide on Studio).
    const side = page.getByRole('complementary', { name: 'Sidebar' })
    const foldBtn = side.getByRole('button', { name: /Hide the menu|Show the menu/ })
    await expect
      .poll(() =>
        side.evaluate((el) => {
          const td = getComputedStyle(el).transitionDuration
          return td === '0s' || td === '0ms'
        }),
      )
      .toBe(true)
    await foldBtn.click()
    await expect(side.getByRole('button', { name: 'Show the menu' })).toBeVisible()
    await foldBtn.click()

    for (const [vw, vh] of [
      [1440, 900],
      [1200, 780],
      [1024, 700],
      [890, 650],
      [768, 600],
      [375, 812],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width: vw, height: vh })
      await layoutSettled(page)

      await expect
        .poll(() =>
          page.evaluate((wWidth) => {
            const w = window as unknown as { __stageEl?: Element | null }
            const cur = document.querySelector('[data-canvas-box]')
            const ws = document.querySelector<HTMLElement>('[data-dock-ws]')
            const scrollW = document.documentElement.scrollWidth
            const innerW = window.innerWidth
            const scrollH = document.documentElement.scrollHeight
            const innerH = window.innerHeight
            return {
              sameStage: Boolean(cur && cur === w.__stageEl),
              inlineHeight: ws?.style.height ?? '',
              hFits: scrollW <= innerW + 1,
              vFits: wWidth < 1024 || scrollH <= innerH + 2,
              scrollW,
              innerW,
              scrollH,
              innerH,
            }
          }, vw),
        )
        .toMatchObject({
          sameStage: true,
          inlineHeight: '',
          hFits: true,
          vFits: true,
        })

      if (vw < 900 && vw >= 640) {
        await expect(page.getByRole('radiogroup', { name: 'Panel' })).toHaveCount(0)
        for (const id of ['scenes', 'sources', 'audio', 'golive']) {
          await expect
            .poll(
              async () => (await page.locator(`[data-dock="${id}"]`).boundingBox())?.height ?? 0,
            )
            .toBeGreaterThan(40)
        }
      }

      if (vw < 640) {
        const switcher = page.getByRole('radiogroup', { name: 'Panel' })
        await expect(switcher).toBeVisible()
        await switcher.getByText('Audio', { exact: true }).click()
        await expect(page.locator('[data-dock="audio"]')).toBeVisible()
      }
    }
  })

  test('coalesces divider drag writes and honors fc://preview-live-resize and fc://scale-changed', async ({
    page,
  }) => {
    await openDesktopStudio(page, 1280, 800)

    await page.evaluate(() => {
      const w = window as unknown as { __layoutWrites?: number }
      w.__layoutWrites = 0
      const orig = Storage.prototype.setItem
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'fc-studio-layout') w.__layoutWrites = (w.__layoutWrites ?? 0) + 1
        return orig.call(this, k, v)
      }
      if (w as { __previewPuts?: PreviewReqLog[] }) {
        ;(w as { __previewPuts: PreviewReqLog[] }).__previewPuts = []
      }
    })

    const sep = page.getByRole('separator', { name: 'Resize the left panels' })
    const box = (await sep.boundingBox())!
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2

    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 60, cy, { steps: 10 })
    // Writes are batched onto a frame: let two frames run while still dragging, then look.
    await frames(page)

    const midWrites = await page.evaluate(() => {
      const w = window as unknown as { __layoutWrites?: number }
      return w.__layoutWrites ?? 0
    })
    expect(midWrites).toBe(0)

    await page.mouse.up()
    const writes = () =>
      page.evaluate(() => (window as unknown as { __layoutWrites?: number }).__layoutWrites ?? 0)
    await expect.poll(writes).toBeGreaterThanOrEqual(1)
    // One write for the whole drag, and no second one trailing behind it.
    await frames(page, 3)
    expect(await writes()).toBe(1)

    // Test fc://preview-live-resize freeze (0 PUTs while active) -> restore (1 PUT on active:false).
    await page.evaluate(() => {
      const w = window as unknown as { __previewPuts?: PreviewReqLog[] }
      if (w.__previewPuts) w.__previewPuts.length = 0
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: true, reason: 'window', seq: 1, scale: 1 },
        }),
      )
    })

    await page.setViewportSize({ width: 1120, height: 700 })
    // The still goes up on a frame callback, and no PUT may go out while the resize is live:
    // wait for the still, then let more frames run before counting.
    await expect.poll(() => hasStill(page)).toBe(true)
    await frames(page, 3)
    expect(await putCount(page)).toBe(0)

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: false, reason: 'window', seq: 2, scale: 1 },
        }),
      )
    })
    // One PUT goes out on the next frame, and it stays one.
    await expect.poll(() => putCount(page)).toBeGreaterThanOrEqual(1)
    await frames(page, 3)
    expect(await putCount(page)).toBe(1)

    // Test fc://preview-live-resize equal seq active:false + trailing grace absorption (F2).
    await page.evaluate(() => {
      const w = window as unknown as { __previewPuts?: PreviewReqLog[] }
      if (w.__previewPuts) w.__previewPuts.length = 0
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: true, reason: 'window', seq: 9, scale: 1 },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: false, reason: 'window', seq: 9, scale: 1 },
        }),
      )
    })
    // A window resize 180 ms into the 350 ms grace window is absorbed: no still goes up and
    // nothing hides the live picture. The page fires it from its own clock (a Playwright round
    // trip takes seconds on a slow CI browser and would land after the window, which is a
    // different case) and reads the still in the same task, right after the app has handled it.
    const stillRightAfterResize = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          window.setTimeout(() => {
            window.dispatchEvent(new Event('resize'))
            resolve(
              Boolean(
                document.querySelector<HTMLElement>('[data-canvas-box]')?.style.backgroundImage,
              ),
            )
          }, 180)
        }),
    )
    expect(stillRightAfterResize).toBe(false)
    await frames(page, 3)
    expect(await hasStill(page)).toBe(false)
    const hiddenPuts = await page.evaluate(() => {
      const w = window as unknown as { __previewPuts?: PreviewReqLog[] }
      return (w.__previewPuts ?? []).filter((p) => p.rect?.opacity === 0).length
    })
    expect(hiddenPuts).toBe(0)

    // Test fc://scale-changed triggers 1 atomic resync.
    await page.evaluate(() => {
      const w = window as unknown as { __previewPuts?: PreviewReqLog[] }
      if (w.__previewPuts) w.__previewPuts.length = 0
      window.dispatchEvent(
        new CustomEvent('fc://scale-changed', {
          detail: { scale: 2, previousScale: 1, display: 'Retina' },
        }),
      )
    })
    await expect.poll(() => putCount(page)).toBeGreaterThanOrEqual(1)
    await frames(page, 3)
    expect(await putCount(page)).toBe(1)
  })

  test('paints the vertical picture its own tall still during a live window resize, then restores', async ({
    page,
  }) => {
    await openDesktopStudio(page, 1280, 800)
    await page.getByRole('button', { name: 'Go live to panel: move, pop out or hide' }).click()
    await page.getByRole('menuitem', { name: 'Hide this panel' }).click()
    await settled(page)
    await page.getByRole('button', { name: 'Vertical', exact: true }).click()
    const stages = page.locator('[data-stage-bg]')
    await expect(stages).toHaveCount(2)
    const tall = stages.nth(1).locator('div').first()
    const main = page.locator('[data-canvas-box]').first()
    await expect(tall).toBeVisible()
    // Begin a live resize as the desktop app announces it.
    await page.evaluate(() => {
      const w = window as unknown as { __previewPuts?: PreviewReqLog[] }
      if (w.__previewPuts) w.__previewPuts.length = 0
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: true, reason: 'window', seq: 1, scale: 1 },
        }),
      )
    })
    await page.setViewportSize({ width: 1120, height: 700 })
    // Both slots hold a still while it lasts (the vertical one is not left empty).
    await expect(main).not.toHaveCSS('background-image', 'none')
    await expect(tall).not.toHaveCSS('background-image', 'none')
    const during = await page.evaluate(async () => {
      const shape = async (el: HTMLElement | null) => {
        const m = /url\("(.*)"\)/.exec(el?.style.backgroundImage ?? '')
        if (!m) return null
        const img = new Image()
        img.src = m[1]!
        await img.decode()
        return { w: img.naturalWidth, h: img.naturalHeight }
      }
      const stage = document.querySelectorAll<HTMLElement>('[data-stage-bg]')[1]
      return {
        main: await shape(document.querySelector<HTMLElement>('[data-canvas-box]')),
        tall: await shape(stage?.firstElementChild as HTMLElement | null),
      }
    })
    // Each picture shows a still of its own canvas: wide for the main one, tall for the vertical.
    expect(during.main).not.toBeNull()
    expect(during.tall).not.toBeNull()
    expect(during.main!.w).toBeGreaterThan(during.main!.h)
    expect(during.tall!.h).toBeGreaterThan(during.tall!.w)

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('fc://preview-live-resize', {
          detail: { active: false, reason: 'window', seq: 2, scale: 1 },
        }),
      )
    })
    await expect(tall).toHaveCSS('background-image', 'none')
    await expect(main).toHaveCSS('background-image', 'none')
  })

  test('restores divider drag on 900px unmount and avoids overflow in 375px Studio Mode (F7, F16)', async ({
    page,
  }) => {
    await openDesktopStudio(page, 1024, 700)
    await settled(page)

    const ws = page.locator('[data-dock-ws]')
    const initialLw = await ws.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--fc-lw').trim(),
    )
    const sep = page.getByRole('separator', { name: 'Resize the left panels' })
    const box = (await sep.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 80, box.y + box.height / 2, { steps: 6 })
    await frames(page)

    // Crossing below 900px mid-drag unmounts the Divider cleanly: restores committed CSS var, userSelect, and live preview.
    await page.setViewportSize({ width: 820, height: 680 })
    await layoutSettled(page)
    await page.mouse.up()
    await expect
      .poll(() =>
        ws.evaluate((el) => ({
          lw: el.style.getPropertyValue('--fc-lw').trim(),
          userSelect: document.body.style.userSelect,
        })),
      )
      .toEqual({ lw: initialLw, userSelect: '' })

    // F16: Studio Mode wraps SwitchBar cleanly at 375px without horizontal overflow.
    await page.setViewportSize({ width: 1280, height: 800 })
    const studioBtn = page.getByRole('button', { name: /Studio Mode/i })
    await expect(studioBtn).toBeVisible()
    await studioBtn.click()
    await expect(page.locator('[data-studio-stage]')).toBeVisible()

    await page.setViewportSize({ width: 375, height: 812 })
    await layoutSettled(page)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const st = document.querySelector<HTMLElement>('[data-studio-stage]')
          const swapBtn = document.querySelector<HTMLElement>(
            'button[aria-label="Swap the preview and what\'s on air"]',
          )
          const fig = st?.querySelector('figure')
          if (!st || !fig) return { ready: false }
          const sb = swapBtn?.closest('div')
          const stR = st.getBoundingClientRect()
          const figR = fig.getBoundingClientRect()
          const sbR = sb?.getBoundingClientRect()
          const scrollW = document.documentElement.scrollWidth
          const innerW = window.innerWidth
          return {
            ready: true,
            hasSwap: Boolean(swapBtn),
            noHOverflow: scrollW <= innerW + 1,
            stageHMin: stR.height >= 240,
            figInsideStage: figR.top >= stR.top - 1 && figR.bottom <= (sbR?.top ?? stR.bottom) + 1,
            barInsideStage: sbR ? sbR.bottom <= stR.bottom + 1 : false,
            scrollW,
            innerW,
            stageH: stR.height,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        hasSwap: true,
        noHOverflow: true,
        stageHMin: true,
        figInsideStage: true,
        barInsideStage: true,
      })
  })
})

const WHOLE_APP_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 600 },
  { width: 900, height: 700 },
  { width: 375, height: 812 },
] as const

const SCREEN_GROUP_CORE = [
  'home',
  'studio/golive',
  'studio/vertical',
  'chat',
  'alerts',
  'alerts/sub',
  'overlays',
  'overlays/ov-main',
] as const

const SCREEN_GROUP_SECONDARY = [
  'designs',
  'designer/builtin.sparky-cheers',
  'store',
  'moderation',
  'bot',
  'community',
  'recap',
  'tips',
  'history',
  'plans',
  'account',
  'settings/appearance',
  'import',
] as const

async function sweepScreensAtViewports(page: Page, routes: readonly string[]) {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await openSidebar(page)
  await page.setViewportSize(WHOLE_APP_VIEWPORTS[0])
  await open(page, routes[0]!, 'autoplay=0&latency=0&studioEngine=1')

  for (const route of routes) {
    await page.evaluate((r) => {
      location.hash = `#/${r}`
    }, route)
    await expect(page.locator('#main')).toBeVisible()
    // Allow lazy route chunk & initial data fetch to settle cleanly before sizing assertions.
    await expect(page.locator('#main')).not.toHaveText(/^\s*$/)
    await settled(page)

    for (const vp of WHOLE_APP_VIEWPORTS) {
      await page.setViewportSize(vp)
      // The stage rescales from a ResizeObserver and a frame callback, and the shell eases its
      // padding when the sidebar width changes: measure once all of that has run.
      await layoutSettled(page)
      const fitsOuter =
        vp.width >= 1024 &&
        (route === 'alerts/sub' || route === 'chat' || route === 'overlays/ov-main')

      await expect
        .poll(
          () =>
            page.evaluate((withCulprits) => {
              const innerH = window.innerHeight
              const scrollW = document.documentElement.scrollWidth
              const innerW = window.innerWidth
              const scrollH = document.documentElement.scrollHeight
              const mainText = (document.getElementById('main')?.textContent ?? '').trim().length
              // Which elements run past the window, so a failure names the culprit.
              const lowest = !withCulprits
                ? []
                : Array.from(document.body.querySelectorAll('*'))
                    .map((e) => ({ e, bottom: e.getBoundingClientRect().bottom }))
                    .filter((x) => x.bottom > innerH + 2)
                    .sort((p, q) => q.bottom - p.bottom)
                    .slice(0, 4)
                    .map(
                      (x) =>
                        `${x.e.tagName.toLowerCase()}.${String(x.e.getAttribute('class') ?? '').slice(0, 50)} to ${Math.round(x.bottom)}`,
                    )
              return {
                rendered: mainText > 0,
                hOk: scrollW <= innerW + 1,
                vOk: !withCulprits || scrollH <= innerH + 2,
                scrollW,
                innerW,
                scrollH,
                innerH,
                lowest,
              }
            }, fitsOuter),
          `${route} layout at ${vp.width}x${vp.height}`,
        )
        .toMatchObject({ rendered: true, hOk: true, vOk: true })
    }
  }

  expect(errors, 'unexpected pageerror during screen resize sweep').toEqual([])
}

test.describe('Overlay editor below its viewport lock', () => {
  test.skip(({ isMobile }) => !!isMobile, 'The lock is a desktop window rule.')

  // The editor fits the window up to 640 px tall by pinning its canvas to the stage, and lets
  // the page flow below that. The window can cross 640 before the page's own scripts hear of it
  // (a media query's change event, a ResizeObserver, both arrive with a later frame, and a
  // software-painted browser draws a few frames a second). Whatever the scripts last measured
  // must never decide the layout once the CSS rule has stopped applying: here they are held
  // back for good, and the page must still fit the window.
  test('flows within a 1024x600 window even if its scripts never hear that the window shrank', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __hold?: boolean }
      const add = MediaQueryList.prototype.addEventListener
      MediaQueryList.prototype.addEventListener = function (
        this: MediaQueryList,
        type: string,
        fn: EventListenerOrEventListenerObject,
        opts?: boolean | AddEventListenerOptions,
      ) {
        if (type !== 'change') return add.call(this, type, fn, opts)
        const held = (e: Event) => {
          if (w.__hold) return
          if (typeof fn === 'function') fn.call(this, e)
          else fn.handleEvent(e)
        }
        return add.call(this, type, held, opts)
      } as typeof add
      const RO = window.ResizeObserver
      window.ResizeObserver = class extends RO {
        constructor(cb: ResizeObserverCallback) {
          super((entries, observer) => {
            if (!w.__hold) cb(entries, observer)
          })
        }
      }
    })
    await openSidebar(page)
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'overlays/ov-main', 'autoplay=0&latency=0&studioEngine=1')
    await expect(page.locator('.fc-overlay-workspace')).toBeVisible()
    await layoutSettled(page)
    await expect
      .poll(
        () => page.evaluate(() => document.documentElement.scrollHeight),
        'locked at 1280x800: the window is filled exactly',
      )
      .toBe(800)

    await page.evaluate(() => {
      ;(window as unknown as { __hold?: boolean }).__hold = true
    })
    await page.setViewportSize({ width: 1024, height: 600 })
    await frames(page, 4)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const scrollH = document.documentElement.scrollHeight
          const innerH = window.innerHeight
          const gridEl = document.querySelector('.fc-overlay-workspace')
          return {
            ok: scrollH <= innerH + 2,
            scrollH,
            innerH,
            grid: gridEl ? Math.round(gridEl.getBoundingClientRect().height) : 0,
          }
        }),
      )
      .toMatchObject({ ok: true })
  })
})

test.describe('Whole-app S3 stability sweep across main screens', () => {
  test.skip(({ isMobile }) => !!isMobile, 'Desktop resize sweep tests desktop + phone breakpoints.')

  test('core & editor screens remain overflow-free at 1280x800, 1024x600, 900x700, 375x812', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await sweepScreensAtViewports(page, SCREEN_GROUP_CORE)
  })

  test('creation, community, plans, settings & import screens remain overflow-free at all 4 viewports', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await sweepScreensAtViewports(page, SCREEN_GROUP_SECONDARY)
  })

  test('banners, sticky headers, StageView width, Chat 1024px continuity, DockHandle drag & dialog scroll-lock', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await openSidebar(page)
    await page.addInitScript(() => localStorage.setItem('fc-golive-picture', 'ferrocast'))
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'studio/golive', 'autoplay=0&latency=0&studioEngine=1')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    await expect(page.locator('footer[aria-label="Studio status"]')).toBeVisible()

    // Inject a persistent warning notice: rendered as a toast while [data-banners-wrap="true"] stays unmounted, alongside StudioStatusBar (--fc-statusbar).
    await demo(
      page,
      "(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 's3-banner', level: 'warn', message: 'Encoder bandwidth notice for viewport check.' } })",
    )
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Encoder bandwidth notice'),
    ).toBeVisible()
    await expect(page.locator('[data-banners-wrap="true"]')).toHaveCount(0)

    // 1. Alerts, Chat, OverlayEditor clear both banner and bottom Studio statusbar.
    for (const r of ['alerts/sub', 'chat', 'overlays/ov-main'] as const) {
      await page.evaluate((hash) => {
        location.hash = `#/${hash}`
      }, r)
      await settled(page)
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const sb = document.querySelector('footer[aria-label="Studio status"]')
              const ed =
                document.querySelector('[data-testid="alert-editor"]') ??
                document.querySelector('[data-testid="chat-pane-header"]')?.parentElement
                  ?.parentElement ??
                document.querySelector('#main > div')
              if (!ed) return { ready: false }
              const scrollH = document.documentElement.scrollHeight
              const innerH = window.innerHeight
              const sbTop = sb ? sb.getBoundingClientRect().top : window.innerHeight
              const edBottom = ed.getBoundingClientRect().bottom
              return {
                ready: true,
                fitsHeight: scrollH <= innerH + 2,
                clearsStatusbar: edBottom <= sbTop + 2,
                scrollH,
                innerH,
                sbTop,
                edBottom,
              }
            }),
          `${r} with notice toast + statusbar fits 1280x800`,
        )
        .toMatchObject({ ready: true, fitsHeight: true, clearsStatusbar: true })
    }

    // 2. Settings, Designs, Store sticky chrome clears sticky <header> on scroll and Studio statusbar at rest.
    await page.evaluate(() => {
      location.hash = '#/settings/appearance'
    })
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const nav = document.querySelector('nav[aria-label="Settings sections"]')
          const sb = document.querySelector('footer[aria-label="Studio status"]')
          if (!nav || !sb) return Number.POSITIVE_INFINITY
          return nav.getBoundingClientRect().bottom - sb.getBoundingClientRect().top
        }),
      )
      .toBeLessThanOrEqual(1)

    await page.evaluate(() => window.scrollTo(0, 600))
    await expect
      .poll(() =>
        page.evaluate(() => {
          const hdr = document.querySelector('header')
          const nav = document.querySelector('nav[aria-label="Settings sections"]')
          if (!hdr || !nav) return Number.NEGATIVE_INFINITY
          return nav.getBoundingClientRect().top - hdr.getBoundingClientRect().bottom
        }),
      )
      .toBeGreaterThanOrEqual(-1)

    for (const [route, selector] of [
      ['designs', 'aside[aria-label="Filters"]'],
      ['store', 'aside[aria-label="Store filters"]'],
    ] as const) {
      await page.evaluate((r) => {
        location.hash = `#/${r}`
      }, route)
      await expect(page.locator(selector)).toBeVisible()
      await page.evaluate(() => window.scrollTo(0, 500))
      await expect
        .poll(
          () =>
            page.evaluate((sel) => {
              const hdr = document.querySelector('header')
              const side = document.querySelector(sel)
              if (!hdr || !side) return Number.NEGATIVE_INFINITY
              return side.getBoundingClientRect().top - hdr.getBoundingClientRect().bottom
            }, selector),
          `${route} sticky filter clears header`,
        )
        .toBeGreaterThanOrEqual(-1)
    }

    // 3. Designer StageView keeps healthy preview width at 1024x600 with unfolded sidebar; GuidedView clears header at 375px.
    await page.evaluate(() => {
      localStorage.setItem('fc.designer.view', 'stage')
      location.hash = '#/designer/builtin.sparky-cheers'
    })
    await page.setViewportSize({ width: 1024, height: 600 })
    await expect(page.locator('figure[aria-label*="alert preview"]')).toBeVisible()
    await expect
      .poll(() =>
        page
          .locator('figure[aria-label*="alert preview"]')
          .evaluate((el) => el.getBoundingClientRect().width),
      )
      .toBeGreaterThanOrEqual(360)

    await page.evaluate(() => {
      localStorage.setItem('fc.designer.view', 'guided')
      location.hash = '#/designer/builtin.sparky-cheers'
    })
    await page.reload()
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(page.locator('aside[aria-label="Preview"]')).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 320))
    await expect
      .poll(() =>
        page.evaluate(() => {
          const hdr = document.querySelector('header')
          const aside = document.querySelector('aside[aria-label="Preview"]')
          if (!hdr || !aside) return Number.NEGATIVE_INFINITY
          return aside.getBoundingClientRect().top - hdr.getBoundingClientRect().bottom
        }),
      )
      .toBeGreaterThanOrEqual(-1)

    // 4. Chat stays mounted (preserves composer DOM node, typed text & focus) across 1024px.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => {
      location.hash = '#/chat'
    })
    const composer = page.getByRole('textbox', { name: 'Message' })
    await expect(composer).toBeVisible()
    await composer.focus()
    await composer.fill('persist across 1024px resize')
    await page.evaluate(() => {
      ;(window as unknown as { __composerEl?: Element | null }).__composerEl =
        document.activeElement
    })
    for (const vp of [
      { width: 900, height: 700 },
      { width: 1024, height: 600 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp)
      await layoutSettled(page)
      const preserved = await page.evaluate(() => {
        const w = window as unknown as { __composerEl?: HTMLInputElement | null }
        return {
          sameNode: document.activeElement === w.__composerEl,
          value: w.__composerEl?.value ?? '',
        }
      })
      expect(preserved.sameNode, `composer remounted at ${vp.width}px`).toBe(true)
      expect(preserved.value).toBe('persist across 1024px resize')
    }

    // 5. Alerts DockHandle writes localStorage once on mouseup, not mid-drag.
    await page.evaluate(() => {
      location.hash = '#/alerts/sub'
    })
    await expect(page.getByTestId('alert-editor')).toBeVisible()
    await page.evaluate(() => {
      const w = window as unknown as { __dockWrites?: number }
      w.__dockWrites = 0
      const orig = Storage.prototype.setItem
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === 'fc-alerts-dock-left') w.__dockWrites = (w.__dockWrites ?? 0) + 1
        return orig.call(this, k, v)
      }
    })
    const leftHandle = page.locator('[data-dock-handle="left"]')
    const hBox = (await leftHandle.boundingBox())!
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(hBox.x + 50, hBox.y + hBox.height / 2, { steps: 8 })
    await frames(page)
    const midDockWrites = await page.evaluate(
      () => (window as unknown as { __dockWrites?: number }).__dockWrites ?? 0,
    )
    expect(midDockWrites).toBe(0)
    await page.mouse.up()
    const dockWrites = () =>
      page.evaluate(() => (window as unknown as { __dockWrites?: number }).__dockWrites ?? 0)
    await expect.poll(dockWrites).toBeGreaterThanOrEqual(1)
    await frames(page, 3)
    expect(await dockWrites()).toBe(1)

    // 6. Opening a Dialog uses data-scroll-lock without mutating html.style.
    await page.evaluate(() => {
      location.hash = '#/overlays'
    })
    await page.getByRole('button', { name: 'New overlay' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => ({
          lock: document.documentElement.dataset.scrollLock,
          inlineOverflow: document.documentElement.style.overflow,
          inlineGutter: document.documentElement.style.scrollbarGutter,
        })),
      )
      .toEqual({ lock: 'true', inlineOverflow: '', inlineGutter: '' })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  })
})
