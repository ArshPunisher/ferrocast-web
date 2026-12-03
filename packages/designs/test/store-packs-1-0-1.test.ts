import type { AlertDesign } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { buildAllStorePackExports } from '../scripts/export-store-packs'
import { liquidChrome, minimalInk } from '../src/store-packs'

// 1.0.1 of Liquid Chrome and Minimal Ink (live-store test, 4 Dec): the orange molten pour
// clashed with the chrome palette, and Minimal Ink's emblem vanished on a light stream
// (white box on white) with a glyph too small for its box.

function allLooks(design: AlertDesign) {
  return Object.entries(design.content.events).flatMap(([key, group]) =>
    (group?.variations ?? []).map((v) => ({ key, id: v.id, look: v.look })),
  )
}

describe('store pack versions', () => {
  it('ships Liquid Chrome and Minimal Ink as 1.0.1 and the others as 1.0.0', () => {
    const want: Record<string, string> = {
      'liquid-chrome': '1.0.1',
      'minimal-ink': '1.0.1',
      'pixel-pop': '1.0.0',
      'neon-grid-night': '1.0.0',
      'paper-cut-spring': '1.0.0',
    }
    const exports = buildAllStorePackExports()
    expect(exports.map((e) => e.id).sort()).toEqual(Object.keys(want).sort())
    for (const item of exports) {
      expect(item.metadata.version).toBe(want[item.id])
      expect(item.packageFileName).toBe(`${item.id}-${want[item.id]}.ferrodesign`)
      expect(item.metadata.package.url).toBe(`packages/${item.id}-${want[item.id]}.ferrodesign`)
    }
    expect(liquidChrome.version).toBe('1.0.1')
    expect(minimalInk.version).toBe('1.0.1')
  })
})

describe('Liquid Chrome entrances', () => {
  it('never use the orange molten pour', () => {
    const used: string[] = []
    for (const design of [liquidChrome.layouts.landscape, liquidChrome.layouts.vertical]) {
      for (const { key, id, look } of allLooks(design)) {
        if (look.anim.in === 'pour') used.push(`${design.id}/${key}/${id}`)
      }
    }
    expect(used).toEqual([])
  })
})

describe('Minimal Ink emblem', () => {
  function emblemRule(css: string): string {
    return /\.fa-emblem\{([^}]*)\}/.exec(css)?.[1] ?? ''
  }
  function emblemSvgRule(css: string): string {
    return /\.fa-emblem svg\{([^}]*)\}/.exec(css)?.[1] ?? ''
  }

  /** Relative luminance of a #rrggbb colour (0 black, 1 white). */
  function luma(hex: string): number {
    const n = Number.parseInt(hex.slice(1, 7), 16)
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
    return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0)
  }

  it('is a dark box with a light glyph in both polarities, so it shows on any backdrop', () => {
    const bad: string[] = []
    for (const design of [minimalInk.layouts.landscape, minimalInk.layouts.vertical]) {
      for (const { key, id, look } of allLooks(design)) {
        const rule = emblemRule(look.css)
        const resolve = (prop: string): string | null => {
          const v = new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`).exec(rule)?.[1]?.trim() ?? ''
          if (v === 'var(--c)') return look.colors.text
          if (v === 'var(--plate)') return look.colors.plate
          return /^#[0-9a-f]{6}$/i.test(v) ? v : null
        }
        const bg = resolve('background')
        const fg = resolve('color')
        if (!bg || !fg || luma(bg) > 0.1 || luma(fg) < 0.8) {
          bad.push(`${design.id}/${key}/${id}: bg ${bg} glyph ${fg}`)
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('draws the glyph large in its box and the box a readable size', () => {
    for (const design of [minimalInk.layouts.landscape, minimalInk.layouts.vertical]) {
      const vertical = design.id.endsWith('vertical')
      for (const { key, id, look } of allLooks(design)) {
        const m = /width:\s*(\d+)%/.exec(emblemSvgRule(look.css))
        expect(Number(m?.[1] ?? 0), `${design.id}/${key}/${id} glyph %`).toBeGreaterThanOrEqual(58)
        expect(look.media_size, `${design.id}/${key}/${id} box`).toBeGreaterThanOrEqual(
          vertical ? 96 : 104,
        )
      }
    }
  })
})
