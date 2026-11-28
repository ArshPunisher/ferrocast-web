import { expect, test, type Page } from '@playwright/test'
import { mountMockStudio } from './studio-mock'

// Add source, Video device, "Pick one": the tiles show each device's frame from now. Reopening
// the dialog shows the last picture only dimmed, asks for a fresh frame at once (past the engine's
// own cache) and keeps asking while the dialog is open. Mocked Studio engine, desktop and phone.

const KIND = 'av_capture_input_v2'

const svg = (text: string) =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="135"><rect width="240" height="135" fill="#235"/><text x="12" y="70" fill="#fff" font-size="28">${text}</text></svg>`,
  ).toString('base64')}`

const textOf = (src: string | null) =>
  src
    ? Buffer.from(src.replace(/^data:[^,]*,/, ''), 'base64')
        .toString()
        .match(/>(F\d+)</)?.[1]
    : null

interface Ask {
  value: string
  fresh: boolean
  at: number
}

function engine() {
  const asks: Ask[] = []
  const counter: Record<string, number> = {}
  let gate: Promise<void> | null = null
  return {
    asks,
    /** Holds the next answer until `release()`, so the tile can be seen waiting. */
    hold() {
      let release!: () => void
      gate = new Promise<void>((r) => (release = r))
      return release
    },
    handle: async (route: import('@playwright/test').Route, url: URL) => {
      const p = url.pathname
      if (p === '/api/v1/studio/engine/kinds') {
        await route.fulfill({
          json: {
            inputs: [{ id: KIND, name: 'Video Capture Device' }],
            filters: [],
            transitions: [],
            encoders: [],
            outputs: [],
          },
        })
        return true
      }
      if (p === `/api/v1/studio/engine/kinds/${KIND}/options`) {
        await route.fulfill({
          json: [
            {
              key: 'device',
              label: 'Device',
              kind: 'list',
              help: '',
              visible: true,
              enabled: true,
              min: null,
              max: null,
              step: null,
              slider: false,
              suffix: '',
              choices: ['USB2 Video', 'iPhone Camera'],
              values: ['usb2', 'iphone'],
              group: [],
            },
          ],
        })
        return true
      }
      if (/\/studio\/engine\/kinds\/[^/]+\/options$/.test(p)) {
        await route.fulfill({ json: [] })
        return true
      }
      if (p === '/api/v1/studio/engine/still') {
        const value = url.searchParams.get('value') ?? ''
        asks.push({ value, fresh: url.searchParams.get('fresh') === '1', at: Date.now() })
        const wait = gate
        if (wait) {
          gate = null
          await wait
        }
        counter[value] = (counter[value] ?? 0) + 1
        await route.fulfill({ json: { image: svg(`F${counter[value]}`) } })
        return true
      }
      return false
    },
  }
}

async function openAdd(page: Page, phone: boolean) {
  if (phone) {
    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Sources', { exact: true })
      .click()
  }
  await page.getByRole('button', { name: /^Add a source to / }).click()
  await page.getByRole('button', { name: 'Video device', exact: true }).click()
}

for (const [label, size] of [
  ['desktop 1280px', { width: 1280, height: 800 }],
  ['phone 375px', { width: 375, height: 812 }],
] as const) {
  test(`${label}: reopening shows the old picture dimmed, asks for a fresh frame at once and keeps refreshing`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    const eng = engine()
    const m = await mountMockStudio(page, { handle: eng.handle })
    await page.goto('./#/studio/golive')
    const phone = size.width < 500
    await openAdd(page, phone)

    const tile = (name: string) => page.locator('button[aria-pressed]').filter({ hasText: name })
    const img = (name: string) => tile(name).locator('img')
    const state = (name: string) => tile(name).locator('[data-still-state]')
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'loaded')
    const firstSeen = textOf(await img('USB2 Video').getAttribute('src'))
    expect(firstSeen).toMatch(/^F\d+$/)
    // Every ask is for a frame taken now.
    expect(eng.asks.every((a) => a.fresh)).toBe(true)
    // It keeps refreshing while open: a newer frame arrives by itself.
    await expect
      .poll(async () => textOf(await img('USB2 Video').getAttribute('src')), { timeout: 8000 })
      .not.toBe(firstSeen)

    // Close, wait, and nothing more is asked.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Video device', exact: true })).toHaveCount(0)
    const settled = eng.asks.length
    await page.waitForTimeout(2600)
    expect(eng.asks.length).toBeLessThanOrEqual(settled + 2)
    const after = eng.asks.length
    await page.waitForTimeout(2600)
    expect(eng.asks.length).toBe(after)

    // Reopen with the answer held: the last picture shows only dimmed, as a placeholder.
    const release = eng.hold()
    const before = eng.asks.length
    await openAdd(page, phone)
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'stale')
    await expect(img('USB2 Video')).toBeVisible()
    await expect(img('USB2 Video')).toHaveClass(/opacity-40/)
    // The fresh frame was asked for straight away, not after a delay or the cache's lifetime.
    await expect.poll(() => eng.asks.length, { timeout: 2000 }).toBeGreaterThan(before)
    expect(eng.asks[before]!.fresh).toBe(true)
    const old = textOf(await img('USB2 Video').getAttribute('src'))
    release()
    // As soon as it arrives it replaces the old picture and shows as current.
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'loaded')
    await expect(img('USB2 Video')).not.toHaveClass(/opacity-40/)
    const fresh = textOf(await img('USB2 Video').getAttribute('src'))
    expect(fresh).not.toBe(old)
    expect(m.errors).toEqual([])
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(over).toBe(false)
  })
}
