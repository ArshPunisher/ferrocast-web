import type { AlertDesign, Design, LabelConfig, Widget } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { buildAllStorePackExports } from '../scripts/export-store-packs'
import { STORE_PACKS, THEME_STORE_PACKS } from '../src/store-packs'

// Copy rules for the shipped store packs: an alert never says the same verb twice, and a
// label's words fit its box (the overlay draws a label on one line and cuts what is too long).

function alertDesigns(): AlertDesign[] {
  return [
    ...STORE_PACKS.flatMap((p) => [p.layouts.landscape, p.layouts.vertical]),
    ...THEME_STORE_PACKS.map((p) => p.alert),
  ].filter((d): d is AlertDesign => d !== undefined && d.kind === 'alert')
}

/** Lower-case word stem: "joined", "joins" and "joining" all become "join". */
function stem(word: string): string {
  const w = word.toLowerCase()
  const cut = w.replace(/(?:ers|er|ed|ing|s)$/, '')
  return cut.length >= 3 ? cut : w
}

/** Words of a title or body template that carry meaning (placeholders and short words dropped). */
function stems(template: string): Set<string> {
  const words = template
    .replace(/\{[^}]*\}/g, ' ')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4)
  return new Set(words.map(stem))
}

describe('store pack alert copy', () => {
  it('has a case for the stem helper', () => {
    expect(stem('joined')).toBe(stem('JOINED'))
    expect(stem('raided')).toBe(stem('raiders'))
    expect(stem('follower')).toBe(stem('followed'))
    expect(stem('crew')).not.toBe(stem('crown'))
  })

  it('never repeats the title verb in the body', () => {
    const designs = alertDesigns()
    expect(designs.length).toBeGreaterThanOrEqual(8)
    const repeats: string[] = []
    for (const design of designs) {
      for (const [key, group] of Object.entries(design.content.events)) {
        for (const v of group?.variations ?? []) {
          const title = stems(v.look.title)
          for (const word of stems(v.look.body)) {
            if (title.has(word)) {
              repeats.push(
                `${design.id}/${key}/${v.id}: "${v.look.title}" then "${v.look.body}" (${word})`,
              )
            }
          }
        }
      }
    }
    expect(repeats).toEqual([])
  })
})

/** Longest value the dashboard's sample labels give each source (the widest real-looking text). */
const WIDE_VALUES: Record<string, string> = {
  top_supporter_session: 'MeeraDraws (₹2,500, 2 subs)',
  top_supporter_monthly: 'Devika (15 subs, ₹3,500)',
  top_supporter_alltime: 'Devika (45 subs, ₹8,000)',
  top_tip_session: 'MeeraDraws ₹2,500',
  latest_tip: 'Kavya_Plays ₹750',
  latest_bits: 'Ananya 1,200 bits',
  latest_gifter: 'Devika (5)',
  latest_raid: 'VikramGG (48)',
  hype_train: 'Lv.2 · 8 events · 01:45',
}
const DEFAULT_VALUE = 'rohanbuilds'
const LABEL_FONT_PX = 24
/** Widget padding 20px each side, plus the 2px outline of a neon label, with a little air. */
const LABEL_CHROME_PX = 48

/** Width of `text` in px: a mono face is 0.6em a letter, others up to 0.58em (bold, capitals). */
function textWidth(text: string, font: string | undefined, px: number): number {
  const em = /mono/i.test(font ?? '') ? 0.6 : 0.58
  return [...text].length * px * em
}

function labelBoxes(
  design: Design,
): Array<{ where: string; w: number; text: string; font?: string; px: number }> {
  if (design.kind !== 'theme') return []
  const out: Array<{ where: string; w: number; text: string; font?: string; px: number }> = []
  for (const scene of design.content.scenes) {
    for (const layer of scene.layers as Widget[]) {
      if (layer.kind !== 'label' || layer.hidden === true) continue
      const cfg = layer.config as LabelConfig & { style?: { font?: string; font_size?: number } }
      const value = WIDE_VALUES[cfg.source] ?? DEFAULT_VALUE
      out.push({
        where: `${design.id}/${scene.key}/${layer.id}`,
        w: layer.w,
        text: cfg.template.replace('{value}', value),
        ...(cfg.style?.font ? { font: cfg.style.font } : {}),
        px: cfg.style?.font_size ?? LABEL_FONT_PX,
      })
    }
  }
  return out
}

describe('store pack labels fit their box', () => {
  it('draws every label, with its widest sample value, inside the widget', () => {
    const boxes = THEME_STORE_PACKS.flatMap((p) => p.designs.flatMap(labelBoxes))
    expect(boxes.length).toBeGreaterThan(10)
    const cut = boxes
      .filter((b) => textWidth(b.text, b.font, b.px) + LABEL_CHROME_PX > b.w)
      .map(
        (b) =>
          `${b.where}: "${b.text}" needs ${Math.round(textWidth(b.text, b.font, b.px) + LABEL_CHROME_PX)}px, box is ${b.w}px`,
      )
    expect(cut).toEqual([])
  })

  it('catches a label that is too narrow', () => {
    const text = 'Top supporter: MeeraDraws (₹2,500, 2 subs)'
    expect(textWidth(text, 'JetBrains Mono', LABEL_FONT_PX) + LABEL_CHROME_PX).toBeGreaterThan(600)
  })
})

describe('store pack compatibility', () => {
  // Until 26 Dec 2026 the catalog was shared with Ferrocast 3.8.x, so packs stayed on schema 1.
  // The catalog is now signed with new keys that only the release carrying them reads (4.2+
  // features are fine), so a pack may use design format 4: alert characters. Never newer.
  it('exports design schema 4 at most, and only packs with a character use 4', () => {
    const exports = buildAllStorePackExports()
    expect(exports.length).toBe(5)
    for (const item of exports) {
      for (const design of item.sourceDesigns) {
        expect(design.schema, `${item.id}/${design.id}`).toBeLessThanOrEqual(4)
        const usesCharacter = JSON.stringify(design).includes('"kind":"graphic"')
        expect(design.schema, `${item.id}/${design.id}`).toBe(usesCharacter ? 4 : 1)
      }
    }
  })
})
