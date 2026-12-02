import type { Page } from '@playwright/test'

/** Resolves once the page has drawn `n` more animation frames (default 2): the unit the overlay
 *  does its work in, so a wait holds on a fast desktop and on a software-painted CI browser. */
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

/** Resolves once no finite CSS or Web Animation is still running (an alert's entrance), so
 *  positions and sizes are read at rest. Infinite and paused ones are ignored. */
export async function settled(page: Page): Promise<void> {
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
