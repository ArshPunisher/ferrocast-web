// Alert designs and theme scenes in a real browser (real Web Animations, real fonts): the
// demo overlay page plays alerts dressed by built-in and own designs, and draws scenes.

import { expect, test, type Page } from '@playwright/test'

type Demo = {
  client: {
    testAlert(r: { kind: string; design_id?: string }): Promise<unknown>
    setActiveAlertDesign(id: string | null): Promise<unknown>
    duplicateDesign(id: string): Promise<{ id: string }>
    design(id: string): Promise<{
      schema: number
      content: {
        events: Record<string, { variations: { look: { anim: Record<string, unknown> } }[] }>
      }
    }>
    saveDesign(d: unknown): Promise<{ schema: number }>
    useDesign(id: string, r?: unknown): Promise<{ overlays: { id: string }[] }>
  }
  overlay: { id: string }
}

async function open(page: Page, query = 'quiet') {
  await page.goto(`/?demo&${query}`)
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
}

const inAlert = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const host = document.querySelector('.fc-design-host')
    return host?.shadowRoot?.querySelectorAll(s).length ?? 0
  }, sel)

test(
  'a built-in alert design plays with its character and highlight',
  { tag: '@smoke' },
  async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await open(page)
    await page.evaluate(async () => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      await d.client.setActiveAlertDesign('builtin.sparky-peeks')
      await d.client.testAlert({ kind: 'tip' })
    })
    await expect.poll(() => inAlert(page, '.fa')).toBe(1)
    expect(await inAlert(page, '.fa-title .hl')).toBeGreaterThan(0)
    // The character is the picture, and no small Spark sits beside it.
    expect(await inAlert(page, '.fa-media.is-graphic')).toBe(1)
    expect(await inAlert(page, '.fa-spark')).toBe(0)
    // It leaves after its length, acknowledged.
    await expect.poll(() => inAlert(page, '.fa'), { timeout: 12_000 }).toBe(0)
    expect(errors).toEqual([])
  },
)

// Owner pick 6 Dec (design/alert-size/sizes.png, B): the built-in character alerts show about a
// third of the stream wide (about 640 px on 1920), up from a sixth. The alerts box is 800 px wide
// in the default overlay, so the card is measured against the 1920x1080 page.
const CHARACTERS = [
  'spark-buddy',
  'spark-burst',
  'spark-glow',
  'spark-snap',
  'sparky-cheers',
  'sparky-peeks',
  'sparky-presents',
  'sparky-reacts',
]
const cardWidth = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('.fc-design-host')
    return host?.shadowRoot?.querySelector('.fa')?.getBoundingClientRect().width ?? 0
  })

for (const slug of CHARACTERS) {
  test(`${slug} shows 30 to 36 percent of the stream width`, async ({ page }) => {
    await open(page)
    await page.evaluate(async (id) => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      await d.client.testAlert({ kind: 'follow', design_id: `builtin.${id}` })
    }, slug)
    await expect.poll(() => inAlert(page, '.fa')).toBe(1)
    // The letters rise in and the card settles; wait until the width stops moving.
    await page.waitForTimeout(2500)
    const share = (await cardWidth(page)) / 1920
    expect(share).toBeGreaterThanOrEqual(0.3)
    expect(share).toBeLessThanOrEqual(0.36)
  })
}

test('a copy saved at the old size keeps it, and the size control still works', async ({
  page,
}) => {
  await open(page)
  const sizes = await page.evaluate(async () => {
    type Look = { media_size: number; font: { size: number } }
    type Full = {
      schema: number
      content: { events: Record<string, { variations: { look: Look }[] }> }
    }
    const d = (
      window as unknown as { __ferroDemo: Demo & { client: { design(id: string): Promise<Full> } } }
    ).__ferroDemo
    const mine = await d.client.duplicateDesign('builtin.sparky-peeks')
    const full = (await d.client.design(mine.id)) as unknown as Full
    const looks = Object.values(full.content.events).flatMap((e) => e.variations.map((v) => v.look))
    const builtin = looks[0]?.media_size ?? 0
    for (const l of looks) {
      l.media_size = 158
      l.font.size = 30
    }
    await d.client.saveDesign(full)
    await d.client.testAlert({ kind: 'follow', design_id: mine.id })
    return { builtin }
  })
  expect(sizes.builtin).toBeGreaterThan(158)
  await expect.poll(() => inAlert(page, '.fa')).toBe(1)
  await page.waitForTimeout(2500)
  expect((await cardWidth(page)) / 1920).toBeLessThan(0.25)
})

test('your own copy plays without the mark', async ({ page }) => {
  await open(page)
  await page.evaluate(async () => {
    const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
    const mine = await d.client.duplicateDesign('builtin.sparky-peeks')
    await d.client.testAlert({ kind: 'follow', design_id: mine.id })
  })
  await expect.poll(() => inAlert(page, '.fa')).toBe(1)
  expect(await inAlert(page, '.fa-spark, .al-spikes')).toBe(0)
})

test('reduced motion still shows the alert, with fades only', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await page.evaluate(async () => {
    const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
    await d.client.testAlert({ kind: 'raid', design_id: 'builtin.sparky-peeks' })
  })
  await expect.poll(() => inAlert(page, '.fa')).toBe(1)
  const moving = await page.evaluate(() => {
    const host = document.querySelector('.fc-design-host')
    const anims = host?.shadowRoot?.querySelector('.fa')?.getAnimations({ subtree: true }) ?? []
    return anims.filter((a) =>
      JSON.stringify((a.effect as KeyframeEffect).getKeyframes()).includes('transform'),
    ).length
  })
  expect(moving, 'nothing moves').toBe(0)
})

test('a theme scene renders its layers and the mark', async ({ page }) => {
  await open(page)
  const id = await page.evaluate(async () => {
    const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
    const r = await d.client.useDesign('builtin.forge', {
      overlay_id: d.overlay.id,
      scenes: ['brb'],
    })
    return r.overlays[0]?.id
  })
  expect(id).toBeTruthy()
  await expect(page.locator('.fc-w-layer')).not.toHaveCount(0)
  await expect(page.locator('.fc-brand')).toHaveCount(1)
  await expect(page.locator('.fc-layer-text').first()).toHaveText(/Be right back/)
})

test('a long name with no spaces wraps inside the alert instead of running off', async ({
  page,
}) => {
  await open(page)
  await page.evaluate(async () => {
    const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
    await d.client.setActiveAlertDesign('builtin.sparky-peeks')
    await d.client.testAlert({ kind: 'tip' })
  })
  await expect.poll(() => inAlert(page, '.fa-title')).toBe(1)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.querySelector('.fc-design-host')?.shadowRoot
        const title = root?.querySelector('.fa-title')
        const card = root?.querySelector('.fa-text')
        if (!title || !card) return null
        // Same shape the renderer builds: one box per word, one per letter.
        const w = document.createElement('span')
        w.className = 'w'
        for (const c of 'TheLegendaryChaiDrinker_9000xXxTheLegendary') {
          const ch = document.createElement('span')
          ch.className = 'ch'
          ch.textContent = c
          w.append(ch)
        }
        title.replaceChildren(w)
        return w.getBoundingClientRect().right <= card.getBoundingClientRect().right + 1
      }),
    )
    .toBe(true)
})

// 4.1: an entrance and a loop on the headline, in real Chromium.
async function ownLoopDesign(page: Page, text: string, loop: string): Promise<string> {
  return page.evaluate(
    async ([t, l]) => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      const mine = await d.client.duplicateDesign('builtin.sparky-peeks')
      const full = await d.client.design(mine.id)
      for (const ev of Object.values(full.content.events))
        for (const v of ev.variations) {
          // A card with a plain emblem: the shipped designs are all drawn characters now.
          const look = v.look as Record<string, unknown>
          look.frame = 'plate'
          look.media = { ...(look.media as object), kind: 'emblem', graphic: null }
          v.look.anim.text_delay_ms = 150
          v.look.anim.text = t
          v.look.anim.text_loop = l
        }
      const saved = await d.client.saveDesign(full)
      if (saved.schema !== 3) throw new Error(`schema ${saved.schema}`)
      return mine.id
    },
    [text, loop],
  )
}
const loopsOnLetters = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('.fc-design-host')
    const letters = Array.from(host?.shadowRoot?.querySelectorAll('.fa-title .ch') ?? [])
    const loops = letters.flatMap((c) =>
      c
        .getAnimations()
        .filter(
          (a) =>
            a.effect?.getTiming().iterations === Infinity &&
            !(a.effect as KeyframeEffect).pseudoElement,
        ),
    )
    const opacities = letters.map((c) => getComputedStyle(c).opacity)
    return { letters: letters.length, loops: loops.length, opacities }
  })

test('a text loop keeps playing on the letters while the alert shows', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await open(page)
  const id = await ownLoopDesign(page, 'fade_up', 'jello')
  await page.evaluate(
    (i) =>
      (window as unknown as { __ferroDemo: Demo }).__ferroDemo.client.testAlert({
        kind: 'tip',
        design_id: i,
      }),
    id,
  )
  await expect.poll(() => inAlert(page, '.fa-title .ch')).toBeGreaterThan(0)
  // Within a second every letter is on screen, and the loop is running on each of them.
  await page.waitForTimeout(1500)
  const a = await loopsOnLetters(page)
  expect(a.letters).toBeGreaterThan(0)
  expect(a.loops).toBe(a.letters)
  expect(a.opacities.every((o) => o === '1')).toBe(true)
  await page.waitForTimeout(800)
  const b = await loopsOnLetters(page)
  expect(b.letters).toBeGreaterThan(0)
  expect(b.loops).toBe(b.letters)
  expect(errors).toEqual([])
})

test('reduced motion plays neither the entrance effect nor the loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const id = await ownLoopDesign(page, 'zoom_in', 'tada')
  await page.evaluate(
    (i) =>
      (window as unknown as { __ferroDemo: Demo }).__ferroDemo.client.testAlert({
        kind: 'tip',
        design_id: i,
      }),
    id,
  )
  await expect.poll(() => inAlert(page, '.fa-title .ch')).toBeGreaterThan(0)
  await page.waitForTimeout(600)
  const r = await loopsOnLetters(page)
  expect(r.loops).toBe(0)
  expect(r.opacities.every((o) => o === '1')).toBe(true)
})

// Pausing with loops running: OBS hiding the source freezes the alert, showing it carries on.
// `obsSourceVisibleChanged` is the event OBS's browser source sends.
const setObsVisible = (page: Page, visible: boolean) =>
  page.evaluate(
    (v) =>
      window.dispatchEvent(new CustomEvent('obsSourceVisibleChanged', { detail: { visible: v } })),
    visible,
  )
/** All the loops are there (at least one) and in this state: an empty list never passes. */
const allLoops = async (get: () => Promise<string[]>, state: 'running' | 'paused') => {
  const s = await get()
  return s.length > 0 && s.every((x) => x === state)
}
const loopStates = (page: Page, hostSel: string, letterSel: string) =>
  page.evaluate(
    ([h, l]) => {
      const host = document.querySelector(h!)
      const letters = Array.from(host?.shadowRoot?.querySelectorAll(l!) ?? [])
      return letters.flatMap((c) =>
        c
          .getAnimations()
          .filter(
            (a) =>
              a.effect?.getTiming().iterations === Infinity &&
              !(a.effect as KeyframeEffect).pseudoElement,
          )
          .map((a) => a.playState),
      )
    },
    [hostSel, letterSel],
  )

test("hiding the source pauses a designed alert's loops and showing it resumes them", async ({
  page,
}) => {
  await open(page)
  const id = await ownLoopDesign(page, 'fade_up', 'wave')
  await page.evaluate(
    (i) =>
      (window as unknown as { __ferroDemo: Demo }).__ferroDemo.client.testAlert({
        kind: 'tip',
        design_id: i,
      }),
    id,
  )
  await expect.poll(() => inAlert(page, '.fa-title .ch')).toBeGreaterThan(0)
  const states = () => loopStates(page, '.fc-design-host', '.fa-title .ch')
  await expect.poll(async () => (await states()).length, { timeout: 8000 }).toBeGreaterThan(0)
  expect(await allLoops(states, 'running')).toBe(true)
  await setObsVisible(page, false)
  await expect.poll(() => allLoops(states, 'paused')).toBe(true)
  await setObsVisible(page, true)
  await expect.poll(() => allLoops(states, 'running')).toBe(true)
})

test("hiding the source pauses a rule alert's loops and showing it resumes them", async ({
  page,
}) => {
  await open(page)
  await page.evaluate(async () => {
    const d = (window as unknown as { __ferroDemo: Demo & { client: Record<string, unknown> } })
      .__ferroDemo
    const c = d.client as unknown as {
      setActiveAlertDesign(id: string | null): Promise<unknown>
      alertRules(): Promise<
        { id: string; kinds: string[]; variations: { anim?: Record<string, unknown> }[] }[]
      >
      saveAlertRule(r: unknown): Promise<unknown>
    }
    await c.setActiveAlertDesign(null)
    const rules = await c.alertRules()
    const tip = rules.find((r) => r.kinds.includes('tip'))!
    for (const v of tip.variations)
      v.anim = {
        in: 'fade',
        out: 'fade',
        text: 'fade_up',
        in_ms: 300,
        out_ms: 300,
        text_delay_ms: 100,
        text_loop: 'wave',
      }
    await c.saveAlertRule(tip)
    await d.client.testAlert({ kind: 'tip' })
  })
  const sel = ['.fc-alert-host', '.al-char'] as const
  await expect
    .poll(async () => (await loopStates(page, sel[0], sel[1])).length, { timeout: 8000 })
    .toBeGreaterThan(0)
  expect(await allLoops(() => loopStates(page, ...sel), 'running')).toBe(true)
  await setObsVisible(page, false)
  await expect.poll(() => allLoops(() => loopStates(page, ...sel), 'paused')).toBe(true)
  await setObsVisible(page, true)
  await expect.poll(() => allLoops(() => loopStates(page, ...sel), 'running')).toBe(true)
})

test('built overlay serves only designs/default-alert.json and skips demo chunks without ?demo', async ({
  page,
}) => {
  const def = await page.request.get('/designs/default-alert.json')
  expect(def.status()).toBe(200)
  const body = (await def.json()) as { format: string; version: number; designs: { id: string }[] }
  expect(body.format).toBe('ferrocast-designs')
  expect(body.version).toBe(1)
  expect(body.designs).toHaveLength(1)
  expect(body.designs[0]?.id).toBe('builtin.sparky-peeks')

  const legacy = await page.request.get('/designs/catalog.json')
  // Vite preview falls back to index.html (200 text/html) when an asset is absent.
  expect(legacy.headers()['content-type'] ?? '').not.toContain('json')

  const pendingBodies: Promise<string>[] = []
  page.on('response', (res) => {
    if (res.url().endsWith('.js') && res.status() === 200) {
      pendingBodies.push(res.text())
    }
  })
  const warned = page.waitForEvent(
    'console',
    (m) => m.type() === 'warning' && m.text().includes('needs an overlay URL'),
  )
  await page.goto('/')
  await warned
  const requestedBodies = await Promise.all(pendingBodies)
  expect(requestedBodies.length).toBeGreaterThanOrEqual(1)
  for (const js of requestedBodies) {
    expect(js).not.toContain('builtin.forge')
    expect(js).not.toContain('builtin.lofi-loft')
    expect(js).not.toContain('Lo-fi loft')
  }
})
