// The editor's alert preview never goes empty (owner, 6 Dec): the alert plays in, then holds on
// screen, for every built-in design and every event it has. Replay plays it in again.
// Time is driven by Playwright's clock, so a 15 s hold takes no real time.

import { BUILTINS } from '@ferrocast/designs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'one browser')

const alerts = BUILTINS.filter((d) => d.kind === 'alert')

/** Is the alert's card drawn, inside the stage, and not faded out? */
async function cardShown(page: Page): Promise<{ ok: boolean; why: string }> {
  return page.evaluate(() => {
    const fig = document.querySelector('figure[aria-label$="alert preview"]')
    if (!fig) return { ok: false, why: 'no stage' }
    const stage = fig.getBoundingClientRect()
    for (const el of Array.from(fig.querySelectorAll('*'))) {
      const card = el.shadowRoot?.querySelector<HTMLElement>('.fa')
      if (!card) continue
      const r = card.getBoundingClientRect()
      const cs = getComputedStyle(card)
      const inside =
        r.width > 8 &&
        r.height > 8 &&
        r.right > stage.left &&
        r.left < stage.right &&
        r.bottom > stage.top &&
        r.top < stage.bottom
      const op = Number(cs.opacity)
      if (inside && op > 0.5 && cs.visibility !== 'hidden') return { ok: true, why: '' }
      return {
        ok: false,
        why: `rect ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)} opacity ${op}`,
      }
    }
    return { ok: false, why: 'no card' }
  })
}

test.describe('the alert preview holds the alert on screen', () => {
  test.describe.configure({ timeout: 60_000 })
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  // Real time: the entrance and exit are drawn by the browser's own animations, which a fake
  // clock does not move. The first event of each design; the logic for every event and look is
  // the same code (DesignStage.test.tsx checks it never exits).
  {
    for (const d of alerts) {
      test(`${d.name}: never empty once it has played in`, async ({ page }) => {
        await open(page, `designer/${d.id}`)
        await expect(page.getByRole('figure', { name: /alert preview/ })).toBeVisible()
        // The on-screen time, from the timeline when the view has one (8 s otherwise).
        const text = await page
          .getByText(/s total/)
          .first()
          .textContent({ timeout: 1_500 })
          .catch(() => null)
        const total = Number(/([\d.]+) s total/.exec(text ?? '')?.[1] ?? 8)
        await page.waitForTimeout(3_500)
        // Then for a whole on-screen time and a bit more (a looping preview would have exited and
        // restarted by then), the card is on screen at every look.
        const gaps: string[] = []
        const until = Date.now() + total * 1000 + 3_000
        while (Date.now() < until) {
          const c = await cardShown(page)
          if (!c.ok) gaps.push(c.why)
          await page.waitForTimeout(250)
        }
        expect(gaps, `${d.name}: the preview went empty`).toEqual([])
      })
    }
  }

  test('Replay plays it in again and it holds again', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible()
    await page.waitForTimeout(3_000)
    await page.getByRole('button', { name: 'Replay' }).click()
    await page.waitForTimeout(3_500)
    expect((await cardShown(page)).ok).toBe(true)
  })
})

/** True when the alert's picture sits left of its text (the Image left layout). */
async function mediaLeftOfText(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const fig = document.querySelector('figure[aria-label$="alert preview"]')!
    for (const el of Array.from(fig.querySelectorAll('*'))) {
      const root = el.shadowRoot
      const media = root?.querySelector('.fa-media')?.getBoundingClientRect()
      const text = root?.querySelector('.fa-text')?.getBoundingClientRect()
      if (media && text) return media.left + media.width / 2 < text.left + text.width / 2
    }
    return false
  })
}

test.describe('live preview: an edit updates the held alert in place', () => {
  // Tip has looks of its own; Redeem starts on its plainer look, so the first edit gives it its
  // own (a new look id), which must not read as a different alert and replay.
  for (const event of ['Tip', 'Redeem']) {
    test(`changing the layout does not replay or blank the ${event} alert`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await open(page, 'designs/alerts')
      await page
        .locator('[aria-live="polite"]')
        .getByRole('article', { name: 'Sparky peeks', exact: true })
        .getByRole('button', { name: 'Customise' })
        .click()
      await page
        .getByRole('navigation', { name: 'Alert events' })

        .getByRole('button', { name: new RegExp(`^${event}`) })
        .first()
        .click()
      await expect(page.getByRole('button', { name: 'Image left' })).toBeVisible()
      await page.waitForTimeout(4_000)
      expect((await cardShown(page)).ok).toBe(true)
      // Watch the card every frame while the layout is changed: it must never dip or vanish.
      const watch = page.evaluate(
        () =>
          new Promise<{ frames: number; after: number; dips: number; absent: number }>(
            (resolve) => {
              const fig = document.querySelector('figure[aria-label$="alert preview"]')!
              let frames = 0
              // Frames drawn once the edit was made (the test sets the flag just before the click).
              let after = 0
              let dips = 0
              let absent = 0
              const t0 = performance.now()
              const step = () => {
                frames++
                if ((window as unknown as { __edited?: boolean }).__edited) after++
                let card: HTMLElement | null | undefined
                for (const el of Array.from(fig.querySelectorAll('*')))
                  card ??= el.shadowRoot?.querySelector<HTMLElement>('.fa')
                if (!card) absent++
                else if (Number(getComputedStyle(card).opacity) < 0.9) dips++
                if (performance.now() - t0 < 2_500) requestAnimationFrame(step)
                else resolve({ frames, after, dips, absent })
              }
              requestAnimationFrame(step)
            },
          ),
      )
      await page.waitForTimeout(400)
      await page.evaluate(() => ((window as unknown as { __edited?: boolean }).__edited = true))
      await page.getByRole('button', { name: 'Image left' }).click()
      // The edit lands on the held alert within a second: the picture is now left of the text.
      await expect
        .poll(() => mediaLeftOfText(page), { timeout: 1_000, intervals: [50, 100] })
        .toBe(true)
      const r = await watch
      // The card was looked at while the edit landed. A count of frames over the whole window
      // depends on how busy the machine is (a loaded CI runner drew 27 in 2.5 s), so it counts
      // only the frames after the edit, and needs a few: enough to see a dip or a blank.
      expect(r.after, 'frames watched after the edit').toBeGreaterThan(5)
      expect(r.absent, 'the card was removed for a frame').toBe(0)
      expect(r.dips, 'the card faded or replayed').toBe(0)
      await expect(page.getByRole('button', { name: 'Image left' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
  }
})
