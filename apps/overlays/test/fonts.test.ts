// Every font a built-in design names ships with Ferrocast, so designs look the same offline.

import { describe, expect, it } from 'vitest'
import type { Design, Widget } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { DESIGN_FONTS, FONT_GROUPS, GOOGLE_FONTS, fontStack } from '../src/design/fonts'
import { DESIGN_FONT_FACES } from '../src/design/font-files'

const BUNDLED = ['Bricolage Grotesque', 'Hanken Grotesk', 'JetBrains Mono']

function fontsOf(d: Design): string[] {
  const out: string[] = []
  const fromLayers = (ls: Widget[]) => {
    for (const l of ls) {
      const c = l.config as { font?: unknown; style?: { font?: unknown } }
      if (typeof c.font === 'string') out.push(c.font)
      if (typeof c.style?.font === 'string') out.push(c.style.font)
    }
  }
  if (d.kind === 'alert')
    for (const e of Object.values(d.content.events))
      for (const v of e?.variations ?? []) out.push(v.look.font.family)
  if (d.kind === 'theme') for (const s of d.content.scenes) fromLayers(s.layers)
  if (d.kind === 'scene') fromLayers(d.content.layers)
  if (d.kind === 'widget' && d.content.style.font) out.push(d.content.style.font)
  return out
}

describe('design fonts', () => {
  it('every font a built-in uses is bundled with the app', () => {
    for (const d of BUILTINS)
      for (const f of fontsOf(d))
        expect([...BUNDLED, ...DESIGN_FONTS], `${d.id} uses ${f}`).toContain(f)
  })

  it('every bundled family has a face, and the stack names it first', () => {
    const faces = new Set(DESIGN_FONT_FACES.map((f) => f.family))
    for (const f of DESIGN_FONTS) {
      expect(faces.has(f), f).toBe(true)
      expect(fontStack(f).startsWith(`'${f}'`)).toBe(true)
    }
    expect(DESIGN_FONTS.length).toBeGreaterThanOrEqual(15)
  })

  it("turns End Credits' 'system' into the system UI stack, not a font called system", () => {
    const stack = fontStack('system')
    expect(stack).not.toContain("'system'")
    expect(stack.startsWith('ui-sans-serif')).toBe(true)
    expect(stack).toContain('system-ui')
  })

  it('offers 40 bundled fonts in eight style groups, each font in exactly one group', () => {
    expect(FONT_GROUPS.map((g) => g.id)).toEqual([
      'bold',
      'script',
      'retro',
      'pixel',
      'horror',
      'cute',
      'tech',
      'elegant',
    ])
    const all = FONT_GROUPS.flatMap((g) => g.fonts)
    expect(new Set(all).size).toBe(all.length)
    expect([...all].sort()).toEqual([...DESIGN_FONTS].sort())
    expect(all).toHaveLength(40)
    for (const g of FONT_GROUPS) expect(g.fonts.length, g.id).toBeGreaterThanOrEqual(3)
    // A picked font is saved as a Google font that ships with the app, with a fallback stack.
    for (const f of all) expect(f in GOOGLE_FONTS, f).toBe(true)
  })

  it('every shipped font file exists and has its licence (SIL OFL 1.1) beside it', () => {
    const root = `${process.cwd()}/src/fonts`
    const dirs = readdirSync(root)
    expect(dirs.length).toBeGreaterThanOrEqual(40)
    for (const d of dirs) {
      const ofl = `${root}/${d}/OFL.txt`
      expect(existsSync(ofl), `${d}/OFL.txt`).toBe(true)
      expect(readFileSync(ofl, 'utf8'), d).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i)
      const files = readdirSync(`${root}/${d}`).filter((f) => f.endsWith('.woff2'))
      expect(files.length, d).toBeGreaterThan(0)
      for (const f of files) {
        const head = readFileSync(`${root}/${d}/${f}`).subarray(0, 4).toString('latin1')
        expect(head, `${d}/${f} is a woff2`).toBe('wOF2')
      }
    }
  })

  it('never asks the internet for a font: every face is a local file', () => {
    for (const f of DESIGN_FONT_FACES) expect(f.url).not.toMatch(/^https?:/)
  })
})
