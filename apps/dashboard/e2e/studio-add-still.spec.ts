import { expect, test, type Page } from '@playwright/test'
import { mountMockStudio } from './studio-mock'

// Add source, Video device, "Pick one": the tiles show each device's frame from now. Reopening
// the dialog shows the last picture only dimmed and asks for a fresh frame at once (past the
// engine's own cache). A device a source on the stage already has open keeps refreshing; any other
// is asked for once per open, since each ask switches a camera on. Mocked Studio engine, desktop
// and phone.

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
  let gate: { value: string; wait: Promise<void> } | null = null
  return {
    asks,
    /** Holds the next answer for `value` until `release()`, so the tile can be seen waiting. */
    hold(value: string) {
      let release!: () => void
      gate = { value, wait: new Promise<void>((r) => (release = r)) }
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
      // A source on the stage has the USB2 camera open.
      if (p === '/api/v1/studio/engine/scenes/Live/items') {
        await route.fulfill({
          json: [
            {
              id: 5,
              name: 'Desk cam',
              kind: KIND,
              visible: true,
              locked: false,
              audio: false,
              group: false,
              own_filters: false,
              blend: 'normal',
              scale_filter: 'off',
              frame: [640, 0, 0, 360, 0, 0],
              children: [],
            },
          ],
        })
        return true
      }
      if (p === '/api/v1/studio/engine/sources/Desk%20cam/settings') {
        await route.fulfill({ json: { device: 'usb2' } })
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
        const held = gate
        if (held && held.value === value) {
          gate = null
          await held.wait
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
  test(`${label}: reopening shows the old picture dimmed and asks fresh at once; only a device open on the stage keeps refreshing`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    const eng = engine()
    const m = await mountMockStudio(page, { handle: eng.handle })
    await page.clock.install()
    await page.goto('./#/studio/golive')
    const phone = size.width < 500
    await openAdd(page, phone)

    const tile = (name: string) => page.locator('button[aria-pressed]').filter({ hasText: name })
    const img = (name: string) => tile(name).locator('img')
    const state = (name: string) => tile(name).locator('[data-still-state]')
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'loaded')
    await expect(state('iPhone Camera')).toHaveAttribute('data-still-state', 'loaded')
    const firstSeen = textOf(await img('USB2 Video').getAttribute('src'))
    expect(firstSeen).toMatch(/^F\d+$/)
    // Every ask is for a frame taken now.
    expect(eng.asks.every((a) => a.fresh)).toBe(true)
    const askedFor = (value: string) => eng.asks.filter((a) => a.value === value).length
    // The device open on the stage keeps refreshing: a newer frame arrives by itself.
    await expect
      .poll(async () => textOf(await img('USB2 Video').getAttribute('src')), { timeout: 8000 })
      .not.toBe(firstSeen)
    // The other is asked for once only (every ask switches a camera on), however long it stays.
    expect(askedFor('iphone')).toBe(1)
    await page.clock.runFor(3_500)
    expect(askedFor('iphone')).toBe(1)
    expect(askedFor('usb2')).toBeGreaterThan(2)

    // Close, wait, and nothing more is asked.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Video device', exact: true })).toHaveCount(0)
    const settled = eng.asks.length
    await page.clock.runFor(2_600)
    expect(eng.asks.length).toBeLessThanOrEqual(settled + 2)
    const after = eng.asks.length
    await page.clock.runFor(2_600)
    expect(eng.asks.length).toBe(after)

    // Reopen with the USB2 answer held: the last picture shows only dimmed, as a placeholder.
    const release = eng.hold('usb2')
    const before = askedFor('usb2')
    const beforePhone = askedFor('iphone')
    await openAdd(page, phone)
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'stale')
    await expect(img('USB2 Video')).toBeVisible()
    await expect(img('USB2 Video')).toHaveClass(/opacity-40/)
    // The fresh frame was asked for straight away, not after a delay or the cache's lifetime.
    await expect.poll(() => askedFor('usb2'), { timeout: 2000 }).toBeGreaterThan(before)
    expect(eng.asks.filter((a) => a.value === 'usb2')[before]!.fresh).toBe(true)
    const old = textOf(await img('USB2 Video').getAttribute('src'))
    release()
    // As soon as it arrives it replaces the old picture and shows as current.
    await expect(state('USB2 Video')).toHaveAttribute('data-still-state', 'loaded')
    await expect(img('USB2 Video')).not.toHaveClass(/opacity-40/)
    const fresh = textOf(await img('USB2 Video').getAttribute('src'))
    expect(fresh).not.toBe(old)
    // The other device: one more ask for this visit, and no more.
    await expect(state('iPhone Camera')).toHaveAttribute('data-still-state', 'loaded')
    await page.clock.runFor(3_000)
    expect(askedFor('iphone')).toBe(beforePhone + 1)
    expect(m.errors).toEqual([])
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false)
  })
}
