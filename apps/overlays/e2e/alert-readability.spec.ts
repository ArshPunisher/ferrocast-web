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
  client: { testAlert(r: { kind: string; design_id?: string }): Promise<unknown> }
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
      await page.waitForFunction(
        () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-title'),
      )
      const shown = await page.evaluate(() => {
        const root = document.querySelector('.fc-design-host')!.shadowRoot!
        return ['.fa-title', '.fa-body'].flatMap((sel) => {
          const el = root.querySelector(sel)
          if (!el || !el.textContent) return []
          const cs = getComputedStyle(el)
          return [{ sel, filter: cs.filter, size: parseFloat(cs.fontSize) }]
        })
      })
      expect(shown.length, `${kind}: headline shown`).toBeGreaterThan(0)
      for (const { sel, filter, size } of shown) {
        // `drop-shadow(rgb(11, 12, 15) 2.3px 0px 0px)`: a hard shadow (no blur) is an outline.
        const hard = [
          ...filter.matchAll(
            /drop-shadow\(rgba?\(([^)]*)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px\)/g,
          ),
        ]
          .filter((m) => parseFloat(m[4]!) === 0)
          .map((m) => ({ rgb: m[1]!, x: parseFloat(m[2]!), y: parseFloat(m[3]!) }))
        const need = size * MIN_OUTLINE_EM
        const side = {
          left: hard.some((s) => s.x <= -need),
          right: hard.some((s) => s.x >= need),
          up: hard.some((s) => s.y <= -need),
          down: hard.some((s) => s.y >= need),
        }
        expect(side, `${slug} ${kind} ${sel} (${size}px) outline >= ${need.toFixed(2)}px`).toEqual({
          left: true,
          right: true,
          up: true,
          down: true,
        })
        // Dark (the page's near-black), so light words read on it and it shows on a pale backdrop.
        expect(hard.every((s) => /^1[01], 1[0-3], 1[3-7]/.test(s.rgb))).toBe(true)
        // Thin: no side reaches past the cap.
        const widest = Math.max(...hard.map((s) => Math.max(Math.abs(s.x), Math.abs(s.y))))
        expect(widest, `${slug} ${kind} ${sel} outline too heavy`).toBeLessThanOrEqual(
          size * (sel === '.fa-body' ? MAX_BODY_OUTLINE_EM : MAX_OUTLINE_EM),
        )
        // Soft: whatever blurs is tight and faint (no wide black halo, no boxy glow).
        const soft = [
          ...filter.matchAll(
            /drop-shadow\(rgba?\(([^)]*)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px\)/g,
          ),
        ].filter((m) => parseFloat(m[4]!) > 0)
        for (const m of soft) {
          expect(parseFloat(m[4]!), 'soft shadow blur').toBeLessThanOrEqual(size * MAX_SOFT_BLUR_EM)
          const alpha = parseFloat(m[1]!.split(',')[3] ?? '1')
          expect(alpha, 'soft shadow alpha').toBeLessThanOrEqual(MAX_SOFT_ALPHA)
        }
      }
    }
  })
}
