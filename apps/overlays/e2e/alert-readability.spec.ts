// Every built-in character alert must read on any backdrop (white, black, chroma green, blue)
// with its default settings. Its words are white and a light event colour (light blue, yellow,
// orange) with no box behind them, so what keeps them readable on a pale backdrop is the dark
// outline the overlay draws round them (design-graphics.css). That outline used to be a hair
// of fixed pixels: it went thin when the cards grew to a third of the stream, and "Meera Plays"
// in light blue was lost on a white backdrop (owner round, 7 Dec). It is sized from the
// words' font size now. This reads the outline the browser really computed on the shown words,
// for the four event looks of each of the eight alerts, so a change to either the look's size
// or the stylesheet that thins the outline again fails here. It is also capped: the owner found
// the first fix too heavy and too black (8 Dec; the model is Streamlabs: thin, soft, clean), so
// the outline may not grow past a thin line and the soft shadow stays faint and tight.

import { expect, test } from '@playwright/test'

type Demo = {
  engine: {
    designs: {
      mine: Array<{ id: string; branded: boolean }>
    }
  }
  client: {
    testAlert(r: { kind: string; design_id?: string }): Promise<unknown>
    duplicateDesign(id: string): Promise<{ id: string }>
    design(id: string): Promise<{
      content: { events: Record<string, { variations: { look: Record<string, unknown> }[] }> }
    }>
    saveDesign(d: unknown): Promise<unknown>
  }
}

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
// The event, and the engine kind that plays it (a Sub is a subscription).
const KINDS = ['follow', 'subscription', 'tip', 'raid'] as const

/** The thinnest outline that still reads: this share of the words' font size, on each side. */
const MIN_OUTLINE_EM = 0.02
/** ...and the thickest it may be (a heavy black rim looked crude). */
const MAX_OUTLINE_EM = 0.036
/** The message is half the headline's size but its outline is sized from the headline's. */
const MAX_BODY_OUTLINE_EM = 0.055
/** The soft shadow under the words: no wider than this, and no darker than this. */
const MAX_SOFT_BLUR_EM = 0.08
const MAX_SOFT_ALPHA = 0.45

for (const slug of CHARACTERS) {
  test(`${slug}: the headline and message keep a dark outline on every side`, async ({ page }) => {
    for (const kind of KINDS) {
      await page.goto('/?demo&quiet')
      await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
      await page.evaluate(
        async ({ id, k }) => {
          const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
          await d.client.testAlert({ kind: k, design_id: id })
        },
        { id: `builtin.${slug}`, k: kind },
      )
      await page.waitForFunction(() => {
        const root = document.querySelector('.fc-design-host')?.shadowRoot
        if (!root) return false
        const title = root.querySelector<HTMLElement>('.fa-title')
        if (!title || parseFloat(getComputedStyle(title).opacity) <= 0.5) return false
        const chs = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
        if (chs.some((c) => parseFloat(getComputedStyle(c).opacity) <= 0.5)) return false
        const ol = root.querySelector<HTMLElement>('.fa-ol')
        if (ol) {
          if (parseFloat(getComputedStyle(ol).opacity) <= 0.5) return false
          const olChs = Array.from(root.querySelectorAll<HTMLElement>('.fa-title-ol .ch-ol'))
          if (olChs.some((c) => parseFloat(getComputedStyle(c).opacity) <= 0.5)) return false
        }
        const body = root.querySelector<HTMLElement>('.fa-body')
        if (body?.textContent && parseFloat(getComputedStyle(body).opacity) <= 0.5) return false
        return true
      })
      const shown = await page.evaluate(() => {
        const root = document.querySelector('.fc-design-host')!.shadowRoot!
        const previewScale =
          (document.querySelector('.fc-design-host') as HTMLElement)?.style.getPropertyValue(
            '--fc-preview-scale',
          ) ?? ''
        const isVisible = (node: HTMLElement | null) => {
          if (!node) return false
          const cs = getComputedStyle(node)
          const r = node.getBoundingClientRect()
          if (
            cs.display === 'none' ||
            cs.visibility === 'hidden' ||
            parseFloat(cs.opacity) <= 0.5 ||
            r.width <= 0 ||
            r.height <= 0
          ) {
            return false
          }
          const olParent = node.closest<HTMLElement>('.fa-ol')
          if (olParent) {
            const pcs = getComputedStyle(olParent)
            if (
              pcs.display === 'none' ||
              pcs.visibility === 'hidden' ||
              parseFloat(pcs.opacity) <= 0.5
            ) {
              return false
            }
          }
          return true
        }
        return ['.fa-title', '.fa-body'].flatMap((sel) => {
          const el = root.querySelector<HTMLElement>(sel)
          if (!el || !el.textContent) return []
          const olEl = root.querySelector<HTMLElement>(`${sel}-ol`)
          const wordsCs = getComputedStyle(el)
          const olCs = olEl ? getComputedStyle(olEl) : null
          return [
            {
              sel,
              size: parseFloat(wordsCs.fontSize),
              previewScale,
              wordsTextShadow: wordsCs.textShadow,
              wordsVisible: isVisible(el),
              olTextShadow: olCs?.textShadow ?? null,
              olVisible: olEl ? isVisible(olEl) : null,
            },
          ]
        })
      })
      expect(shown.length, `${kind}: headline shown`).toBeGreaterThan(0)
      const parseShadows = (css: string) =>
        [...css.matchAll(/rgba?\(([^)]*)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)].map(
          (m) => {
            const rawColor = m[1]!
            const slashIdx = rawColor.indexOf('/')
            let alpha = 1
            let rgb = rawColor
            if (slashIdx >= 0) {
              rgb = rawColor.slice(0, slashIdx).trim()
              const rawA = rawColor.slice(slashIdx + 1).trim()
              alpha = rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA)
            } else {
              const parts = rawColor.split(',').map((p) => p.trim())
              if (parts.length >= 4) {
                alpha = parseFloat(parts[3]!)
                rgb = parts.slice(0, 3).join(', ')
              }
            }
            return {
              rgb,
              alpha: Number.isFinite(alpha) ? alpha : 1,
              x: parseFloat(m[2]!),
              y: parseFloat(m[3]!),
              blur: parseFloat(m[4]!),
            }
          },
        )
      for (const {
        sel,
        size,
        previewScale,
        wordsTextShadow,
        wordsVisible,
        olTextShadow,
        olVisible,
      } of shown) {
        expect(previewScale, `${slug} ${kind} stream has no preview scale`).toBe('')
        expect(wordsVisible, `${slug} ${kind} ${sel} words layer visible`).toBe(true)
        if (olTextShadow !== null) {
          expect(olVisible, `${slug} ${kind} ${sel}-ol outline layer visible`).toBe(true)
        }
        const wordsShadows = parseShadows(wordsTextShadow)
        const olShadows = olTextShadow !== null ? parseShadows(olTextShadow) : []
        const coverShadows = olTextShadow !== null ? olShadows : wordsShadows
        // `rgb(11, 12, 15) 1.5px 0px 0px`: a visible hard text-shadow (no blur, alpha > 0) is an outline.
        const coverHard = coverShadows.filter((s) => s.blur === 0 && s.alpha > 0)
        const need = size * MIN_OUTLINE_EM
        const side = {
          left: coverHard.some((s) => s.x <= -need),
          right: coverHard.some((s) => s.x >= need),
          up: coverHard.some((s) => s.y <= -need),
          down: coverHard.some((s) => s.y >= need),
        }
        expect(side, `${slug} ${kind} ${sel} (${size}px) outline >= ${need.toFixed(2)}px`).toEqual({
          left: true,
          right: true,
          up: true,
          down: true,
        })
        // Check both the words and outline copy layers so neither leaks an off-colour, heavy, or haloed shadow.
        const allShadows = [...wordsShadows, ...olShadows]
        const allHard = allShadows.filter((s) => s.blur === 0 && s.alpha > 0)
        expect(allHard.length, `${slug} ${kind} ${sel} has opaque dark outline`).toBeGreaterThan(0)
        // Dark (the page's near-black) and opaque, so light words read on it and it shows on a pale backdrop.
        expect(allHard.every((s) => /^1[01][,\s]+1[0-3][,\s]+1[3-7]$/.test(s.rgb))).toBe(true)
        expect(allHard.every((s) => s.alpha >= 0.9)).toBe(true)
        // Thin: no side on either layer reaches past the cap.
        const widest = Math.max(...allHard.map((s) => Math.max(Math.abs(s.x), Math.abs(s.y))))
        expect(widest, `${slug} ${kind} ${sel} outline too heavy`).toBeLessThanOrEqual(
          size * (sel === '.fa-body' ? MAX_BODY_OUTLINE_EM : MAX_OUTLINE_EM),
        )
        // Soft: whatever blurs on either layer is tight and faint (no wide black halo, no boxy glow).
        const soft = allShadows.filter((s) => s.blur > 0 && s.alpha > 0)
        for (const s of soft) {
          expect(s.blur, 'soft shadow blur').toBeLessThanOrEqual(size * MAX_SOFT_BLUR_EM)
          expect(s.alpha, 'soft shadow alpha').toBeLessThanOrEqual(MAX_SOFT_ALPHA)
        }
      }
    }
  })
}

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
)

test('branded image alert with brand spot divider aligns outline copy with body across layouts, outline 0/3, and empty message', async ({
  page,
}) => {
  await page.route('**/designs/assets/test-divider.png', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 }),
  )

  const cases = [
    { layout: 'above', outline: 3, body: 'Thanks for following along!' },
    { layout: 'left', outline: 3, body: 'Thanks for following along!' },
    { layout: 'right', outline: 3, body: 'Thanks for following along!' },
    { layout: 'over', outline: 3, body: 'Thanks for following along!' },
    { layout: 'above', outline: 0, body: 'Thanks for following along!' },
    { layout: 'above', outline: 3, body: '' },
  ] as const

  for (const c of cases) {
    await page.goto('/?demo&quiet')
    await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
    await page.evaluate(async ({ layout, outline, body }) => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      const copy = await d.client.duplicateDesign('builtin.sparky-peeks')
      const full = await d.client.design(copy.id)
      for (const group of Object.values(full.content.events)) {
        for (const v of group.variations) {
          v.look.layout = layout
          v.look.brand = 'divider'
          v.look.outline = outline
          v.look.body = body
          v.look.media = { kind: 'image', ref: 'asset:test-divider.png', graphic: null }
          v.look.anim = {
            in: 'none',
            out: 'none',
            text: 'none',
            in_ms: 0,
            out_ms: 0,
            text_delay_ms: 0,
          }
        }
      }
      await d.client.saveDesign(full)
      const stored = d.engine.designs.mine.find((x) => x.id === copy.id)!
      stored.branded = true
      await d.client.testAlert({ kind: 'follow', design_id: copy.id })
    }, c)
    await page.waitForFunction(
      () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-divider'),
    )
    const result = await page.evaluate(() => {
      const sr = document.querySelector('.fc-design-host')!.shadowRoot!
      const title = sr.querySelector<HTMLElement>('.fa-title')!
      const titleOl = sr.querySelector<HTMLElement>('.fa-title-ol')
      const body = sr.querySelector<HTMLElement>('.fa-body')!
      const bodyOl = sr.querySelector<HTMLElement>('.fa-body-ol')
      const divider = sr.querySelector<HTMLElement>('.fa-divider')!
      const dividerOl = sr.querySelector<HTMLElement>('.fa-divider-ol')
      const olLayer = sr.querySelector<HTMLElement>('.fa-ol')
      const r = (el: Element | null) => {
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { top: b.top, left: b.left, width: b.width, height: b.height }
      }
      return {
        olAriaHidden: olLayer?.getAttribute('aria-hidden') ?? null,
        titleRect: r(title),
        titleOlRect: r(titleOl),
        bodyRect: r(body),
        bodyOlRect: r(bodyOl),
        bodyDisplay: getComputedStyle(body).display,
        bodyOlDisplay: bodyOl ? getComputedStyle(bodyOl).display : null,
        dividerRect: r(divider),
        dividerOlRect: r(dividerOl),
        dividerOlStyle: dividerOl
          ? {
              visibility: getComputedStyle(dividerOl).visibility,
              bg: getComputedStyle(dividerOl).backgroundColor,
              childCount: dividerOl.childElementCount,
            }
          : null,
        sparkCount: sr.querySelectorAll('.fa-spark').length,
      }
    })

    expect(result.sparkCount, `${c.layout} ol=${c.outline}`).toBe(1)
    if (c.outline === 0) {
      expect(result.titleOlRect).toBeNull()
      expect(result.bodyOlRect).toBeNull()
      expect(result.dividerOlRect).toBeNull()
      continue
    }
    expect(result.olAriaHidden).toBe('true')
    if (c.body === '') {
      expect(result.bodyDisplay).toBe('none')
      expect(result.bodyOlDisplay).toBe('none')
    } else {
      expect(
        Math.abs(result.bodyOlRect!.top - result.bodyRect!.top),
        `${c.layout}: bodyOl.top=${result.bodyOlRect!.top} vs body.top=${result.bodyRect!.top}`,
      ).toBeLessThanOrEqual(0.5)
      expect(Math.abs(result.bodyOlRect!.left - result.bodyRect!.left)).toBeLessThanOrEqual(0.5)
    }
    expect(result.dividerOlStyle).toEqual({
      visibility: 'hidden',
      bg: 'rgba(0, 0, 0, 0)',
      childCount: 0,
    })
    expect(Math.abs(result.titleOlRect!.top - result.titleRect!.top)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(result.dividerOlRect!.top - result.dividerRect!.top)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(result.dividerOlRect!.height - result.dividerRect!.height)).toBeLessThanOrEqual(
      0.5,
    )
  }
})

test('left and right layouts with media.kind none do not subtract media gap in name fitter', async ({
  page,
}) => {
  for (const layout of ['left', 'right'] as const) {
    await page.goto('/?demo&quiet')
    await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
    await page.evaluate(async (lay) => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      const copy = await d.client.duplicateDesign('builtin.sparky-peeks')
      const full = await d.client.design(copy.id)
      for (const group of Object.values(full.content.events)) {
        for (const v of group.variations) {
          v.look.layout = lay
          v.look.media = { kind: 'none', ref: null, graphic: null }
          v.look.text_width = 'wide'
          v.look.text_lines = 1
          v.look.title = '{name}'
          v.look.anim = {
            in: 'none',
            out: 'none',
            text: 'none',
            in_ms: 0,
            out_ms: 0,
            text_delay_ms: 0,
          }
        }
      }
      await d.client.saveDesign(full)
      await d.client.testAlert({ kind: 'follow', design_id: copy.id })
    }, layout)
    await page.waitForFunction(
      () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-title'),
    )
    const info = await page.evaluate(() => {
      const sr = document.querySelector('.fc-design-host')!.shadowRoot!
      const media = sr.querySelector<HTMLElement>('.fa-media')!
      const text = sr.querySelector<HTMLElement>('.fa-text')!
      const card = sr.querySelector<HTMLElement>('.fa')!
      return {
        mediaHidden: media.hidden,
        mediaDisplay: getComputedStyle(media).display,
        mediaWidth: media.getBoundingClientRect().width,
        cardWidth: card.getBoundingClientRect().width,
        textWidth: text.getBoundingClientRect().width,
      }
    })
    expect(info.mediaHidden).toBe(true)
    expect(info.mediaDisplay).toBe('none')
    expect(info.mediaWidth).toBe(0)
    expect(Math.abs(info.cardWidth - info.textWidth)).toBeLessThanOrEqual(1)
  }
})
