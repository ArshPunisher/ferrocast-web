import { expect, type Page } from '@playwright/test'

export type Fault = {
  path: string
  status: number
  method?: string
  code?: string
  message?: string
  hint?: string
  times?: number
}

/**
 * The key that moves focus to the next control. macOS WebKit (Safari, WKWebView and Playwright's
 * WebKit) sends plain Tab only to text fields and elements with a tabindex; buttons and links
 * need Option+Tab unless the system's "Full Keyboard Access" is on.
 */
export function tabKey(page: Page): string {
  return page.context().browser()?.browserType().name() === 'webkit' &&
    process.platform === 'darwin'
    ? 'Alt+Tab'
    : 'Tab'
}

/** Opens a screen in demo mode. `autoplay=0` keeps the stream still so tests are stable. */
export async function open(
  page: Page,
  route = 'home',
  query = 'autoplay=0&latency=0',
): Promise<void> {
  await page.goto(`./?${query}#/${route}`)
  await expect(page.locator('#main')).toBeVisible()
}

/** The sidebar open (it starts folded to icons): its account bar and update item show. */
export async function openSidebar(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('fc-nav-folded', '0'))
}

/** First run: past Import ("Start fresh") and Camera & mic check to "What will you use Ferrocast for?". */
export async function pastImportAndMedia(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { name: 'Bring your scenes, or start fresh' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Camera and mic check' })).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('heading', { name: 'What will you use Ferrocast for?' }),
  ).toBeVisible()
}

/** First run: past Import, Camera & mic check, "What will you use Ferrocast for?" (Streaming),
 *  and Picture (as suggested), to "Connect where you stream". */
export async function pastSetupQuestions(page: Page): Promise<void> {
  await pastImportAndMedia(page)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Use these settings' }).click()
  await expect(page.getByRole('heading', { name: 'Connect where you stream' })).toBeVisible()
}

/** Turns CSS transitions and animations off for the rest of the page's life, so a colour
 *  change (a theme switch, a pressed button) is final the moment it is computed. Axe reads
 *  computed colours: while a 150 ms ease is still at its start value it sees the old colour
 *  against the new background, and on a slow browser that window lasts seconds. Call it
 *  before the change you are about to check, not after. */
export async function noMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*,*::before,*::after{transition:none!important;animation:none!important}',
  })
}

/** Resolves once the page has drawn `n` more animation frames (default 2). Use it instead of a
 *  fixed sleep when the app does its work on a frame callback (a ResizeObserver, a preview
 *  placement, an update batched to the next frame): a frame is the unit the app waits in, so
 *  this holds on a fast desktop and on a software-painted CI browser that draws a few a second. */
export async function frames(page: Page, n = 2): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const next = (left: number) =>
          requestAnimationFrame(() => (left <= 1 ? resolve() : next(left - 1)))
        next(count)
      }),
    n,
  )
}

/** The layout has caught up with a window resize or a route change: a frame has run (so
 *  ResizeObserver and frame-callback work was done), no transition is still easing, and the
 *  work those transitions caused has had its frames too. */
export async function layoutSettled(page: Page): Promise<void> {
  await frames(page, 2)
  await settled(page)
  await frames(page, 2)
}

/** Waits until no CSS or Web Animation in the page is still running (a dialog's scale-in,
 *  a sheet sliding up), so sizes and colours are measured at rest. Infinite, paused and
 *  stopped animations are ignored: they never finish. */
export async function settled(page: Page): Promise<void> {
  // Polled on frames rather than awaiting each animation's `finished` promise, which never
  // settled for a transition still pending when the page's colour scheme was switched.
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some(
          (a) =>
            a.playState === 'running' &&
            a.playbackRate !== 0 &&
            a.effect?.getComputedTiming().endTime !== Infinity,
        ),
  )
}

export async function fault(page: Page, f: Fault): Promise<void> {
  await page.evaluate((x) => {
    const d = window.__ferrocastDemo
    if (!d) throw new Error('not in demo mode')
    d.addFault({ ...x, path: x.path })
  }, f)
}

export async function demo<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate((src) => {
    const d = window.__ferrocastDemo as unknown as Record<string, (...a: unknown[]) => unknown>
    return new Function('d', `return (${src})(d)`)(d) as T
  }, fn)
}

/**
 * Adds an item from the overlay editor's Add panel (its "Add layer" button, then the item in the
 * "Add widget" list). Below 1024 px the Layers drawer holds the button and the Inspector opens
 * from its own button afterwards.
 */
export async function addFromPanel(page: Page, name: RegExp): Promise<void> {
  const compact = (page.viewportSize()?.width ?? 1280) < 1024
  if (compact) await page.getByRole('button', { name: 'Layers', exact: true }).click()
  await page.getByRole('button', { name: /^Add layer/ }).click()
  await page.getByRole('dialog', { name: 'Add widget' }).getByRole('option', { name }).click()
  if (compact) await page.getByRole('button', { name: 'Inspector', exact: true }).click()
}
