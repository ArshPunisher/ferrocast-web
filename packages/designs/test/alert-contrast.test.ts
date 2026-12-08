// Words on a light pane must be dark enough to read (WCAG 3:1 for large text, which every alert
// headline is). Chrome pop (pale lilac chrome on a white pill) and Glass card (white on white)
// both slipped through. Checked here for the looks that say what their pane is: a plate colour,
// or the background a design's own CSS paints behind its text, and the colours of the text
// (the look's, a highlight rule, and the stops of a gradient painted into the letters).

import type { AlertLook, Design } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../src'

function lin(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function hexRgb(h: string): [number, number, number] | null {
  const s = h.replace('#', '')
  const f =
    s.length === 3 || s.length === 4
      ? [...s.slice(0, 3)].map((x) => x + x).join('')
      : s.length === 6 || s.length === 8
        ? s.slice(0, 6)
        : ''
  if (!/^[0-9a-f]{6}$/i.test(f)) return null
  return [0, 2, 4].map((i) => Number.parseInt(f.slice(i, i + 2), 16)) as [number, number, number]
}
function lum(h: string): number | null {
  const c = hexRgb(h)
  return c ? 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) : null
}
export function contrast(a: string, b: string): number | null {
  const la = lum(a)
  const lb = lum(b)
  if (la === null || lb === null) return null
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const HEX = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g
const rule = (css: string, selector: string): string | null => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[}\\s,])${esc}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? null
}

/** The pane colour behind the headline, when the look says what it is. */
function paneOf(look: AlertLook): string | null {
  const own = rule(look.css, '.f-none .fa-text') ?? rule(look.css, '.fa-text')
  const painted = own && /background[^;]*?(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)/.exec(own)?.[1]
  if (painted) return painted
  return look.plate !== false && look.frame === 'plate' ? look.colors.plate : null
}

/** Every colour the headline can be painted in. */
function textColors(look: AlertLook): string[] {
  const out = [look.colors.text, look.colors.highlight]
  for (const sel of ['.fa-title .hl', '.fa-title']) {
    const r = rule(look.css, sel)
    const m = r && /(?:^|;)\s*color:\s*(#[0-9a-fA-F]{3,6})\b/.exec(r)
    if (m?.[1]) out.push(m[1])
  }
  // Letters painted with a gradient: every stop must read.
  for (const sel of ['.fa-title .ch', '.fa-title .hl .ch']) {
    const r = rule(look.css, sel)
    if (r && /background-clip:\s*text/.test(r)) out.push(...(r.match(HEX) ?? []).slice(0, 8))
  }
  return out
}

describe('alert headline contrast', () => {
  it('reads on the pane behind it, wherever the look says what that is', () => {
    const bad: string[] = []
    const designs: Design[] = BUILTINS.filter((d) => d.kind === 'alert')
    for (const d of designs) {
      if (d.kind !== 'alert') continue
      for (const [key, group] of Object.entries(d.content.events))
        for (const v of group?.variations ?? []) {
          const pane = paneOf(v.look)
          if (!pane) continue
          // A glass pane is the plate tinted over a dark surface, not the plate itself.
          if (v.look.frame === 'glass') continue
          for (const c of textColors(v.look)) {
            const r = contrast(c, pane)
            if (r !== null && r < 3)
              bad.push(`${d.id}/${key}: ${c} on ${pane} is ${r.toFixed(2)}:1`)
          }
        }
    }
    expect([...new Set(bad)]).toEqual([])
  })
})

// The eight character alerts have no pane: their words sit straight on the stream, held up by the
// dark outline the overlay draws round them (apps/overlays/src/styles/design-graphics.css, sized
// from the font; apps/overlays/e2e/alert-readability.spec.ts measures it). That outline only works
// if every colour the words are painted in reads against it (so the words stand out on a white,
// green or blue backdrop) and against black (the outline melts into a black backdrop, so the
// words must read there on their own). Owner round 7 Dec: light-blue words were lost on white.
describe('character alerts: words read on white, black, green and blue', () => {
  const OUTLINE = '#0b0c0f'
  const alerts = BUILTINS.filter(
    (d) =>
      d.kind === 'alert' &&
      Object.values(d.content.events).some((g) =>
        g?.variations.some((v) => v.look.media.kind === 'graphic'),
      ),
  )
  it('there are eight', () => expect(alerts).toHaveLength(8))
  it.each(alerts.map((d) => [d.id, d] as const))('%s', (_id, d) => {
    const bad: string[] = []
    if (d.kind !== 'alert') return
    for (const [key, group] of Object.entries(d.content.events))
      for (const v of group?.variations ?? []) {
        const { text, highlight, outline } = v.look.colors
        for (const c of [text, highlight]) {
          const against = (name: string, bg: string) => {
            const r = contrast(c, bg)
            if (r === null || r < 4.5) bad.push(`${key}: ${c} on ${name} is ${r?.toFixed(2)}:1`)
          }
          // The overlay's halo is this near-black whatever the look's outline colour says.
          against('its outline', OUTLINE)
          against('black', '#000000')
        }
        // The look's own outline colour is a dark one too, for a streamer who turns it up.
        const dark = contrast(outline, '#ffffff')
        if (dark === null || dark < 7) bad.push(`${key}: outline ${outline} is not dark`)
      }
    expect(bad).toEqual([])
  })
})
