import { describe, expect, it } from 'vitest'
import { STORE_PACKS, THEME_STORE_PACKS } from '../src/store-packs'
import { FLOW_ALERT_PACKS, FLOW_STORE_PACKS } from '../src/store-packs/flow'

// Owner rule (hard): no store pack ever shows a moving light sweep, sheen, shine, shimmer
// or scan bar crossing an element. Calm alternatives only (soft glow pulse, still, a
// colour change without a bright band). This test walks every pack object (tokens,
// designs, CSS, motion settings, descriptions) and fails on any of them.

const PACKS: readonly { readonly id: string; readonly data: unknown }[] = [
  ...STORE_PACKS.map((p) => ({ id: p.id, data: p })),
  ...THEME_STORE_PACKS.map((p) => ({ id: p.id, data: p })),
  ...FLOW_STORE_PACKS.map((p) => ({ id: p.id, data: p })),
  ...FLOW_ALERT_PACKS.map((p) => ({ id: p.id, data: p })),
]

/** Words that name a travelling light, in ids, keys, CSS and the text people read. */
const SWEEP_WORDS =
  /sweep|sheen|shine|shimmer|specular|gleam|glisten|glint|scan[\s_-]?(?:bar|beam|band|sweep)|refresh[\s_-]?band|light[\s_-]?(?:bar|band|streak|beam)/i

/** Motion-designer ids that draw a light band (alert entrances, headline effects, idles). */
const SWEEP_MOTION_IDS = new Set(['flip_shine', 'shine', 'shimmer'])

/** Motion backgrounds with swinging light beams. */
const BANNED_FX = new Set(['arena'])

/** Frame variants whose ring carries a moving sheen or spinning highlight when a layer loops. */
const SHEEN_FRAMES = new Set(['gold', 'holo'])

interface Hit {
  readonly pack: string
  readonly path: string
  readonly why: string
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Every @keyframes body that moves something a whole element-width or more sideways. */
function cssHits(css: string): string[] {
  const hits: string[] = []
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const name = m[1] ?? ''
    let depth = 1
    let i = (m.index ?? 0) + m[0].length
    const start = i
    while (i < css.length && depth > 0) {
      const ch = css[i]
      if (ch === '{') depth++
      else if (ch === '}') depth--
      i++
    }
    const body = css.slice(start, i - 1)
    if (/background-position/i.test(body))
      hits.push(`@keyframes ${name} animates background-position`)
    const shifts = [...body.matchAll(/translate(?:X|3d)?\(\s*(-?[\d.]+)%/gi)].map((t) =>
      Number(t[1]),
    )
    if (shifts.length > 0) {
      const travel = Math.max(...shifts) - Math.min(...shifts)
      const far = Math.max(...shifts.map(Math.abs))
      if (far >= 100 || travel >= 100) {
        hits.push(
          `@keyframes ${name} slides an element by ${Math.max(far, travel)}% (a band crossing it)`,
        )
      }
    }
  }
  return hits
}

function scan(data: unknown, pack: string): Hit[] {
  const hits: Hit[] = []
  const add = (path: string, why: string) => hits.push({ pack, path, why })
  const walk = (v: unknown, path: string, key: string): void => {
    if (typeof v === 'string') {
      // A sound id such as "glint" is audio, never a visual.
      if (key !== 'builtin' && SWEEP_WORDS.test(v))
        add(path, `text matches a sweep word: ${v.slice(0, 80)}`)
      if (SWEEP_MOTION_IDS.has(v)) add(path, `motion id "${v}" draws a moving light`)
      if (/@keyframes/.test(v)) for (const why of cssHits(v)) add(path, why)
      return
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`, key))
      return
    }
    if (!isRecord(v)) return
    for (const [k, x] of Object.entries(v)) {
      if (SWEEP_WORDS.test(k)) add(`${path}.${k}`, `key matches a sweep word: ${k}`)
      walk(x, `${path}.${k}`, k)
    }
    // Layer rules: a scanlines pattern or a sheen frame must stay still, an fx preset must be calm.
    const config = isRecord(v['config']) ? v['config'] : null
    if (config) {
      const anim = isRecord(config['anim']) ? config['anim'] : null
      const loop = typeof anim?.['loop'] === 'string' && anim['loop'] !== 'none'
      if (config['pattern'] === 'scanlines' && loop) {
        add(path, 'scanlines with a loop: a refresh band rolls down over them')
      }
      if (typeof config['variant'] === 'string' && SHEEN_FRAMES.has(config['variant'])) {
        add(path, `frame variant "${String(config['variant'])}" carries a moving sheen`)
      }
      if (typeof config['preset'] === 'string' && BANNED_FX.has(config['preset'])) {
        add(path, `fx preset "${String(config['preset'])}" has swinging light beams`)
      }
    }
  }
  walk(data, '', '')
  return hits
}

describe('store packs never use a moving light sweep', () => {
  it('covers the five original packs and every Flow pack', () => {
    expect(PACKS.map((p) => p.id).sort()).toEqual(
      [
        'liquid-chrome',
        'minimal-ink',
        'neon-grid-night',
        'paper-cut-spring',
        'pixel-pop',
        ...FLOW_STORE_PACKS.map((p) => p.id),
        ...FLOW_ALERT_PACKS.map((p) => p.id),
      ].sort(),
    )
  })

  it('catches a sweep when one is present (self check)', () => {
    const bad = {
      look: {
        anim: { in: 'flip_shine', text: 'shine' },
        motion: { idle: 'shimmer' },
        description: 'liquid specular sweeps',
        css: '@keyframes x{from{transform:translateX(-110%) skewX(-18deg)}to{transform:translateX(220%)}}',
      },
      config: { pattern: 'scanlines', anim: { loop: 'pulse' }, variant: 'gold', preset: 'arena' },
    }
    const why = scan(bad, 'demo').map((h) => h.why)
    expect(why.some((w) => w.includes('flip_shine'))).toBe(true)
    expect(why.some((w) => w.includes('"shimmer"'))).toBe(true)
    expect(why.some((w) => w.includes('sweep word'))).toBe(true)
    expect(why.some((w) => w.includes('slides an element'))).toBe(true)
    // A band that starts and ends inside the element still crosses it.
    expect(
      scan(
        { css: '@keyframes y{from{transform:translateX(-60%)}to{transform:translateX(60%)}}' },
        'demo',
      ).length,
    ).toBe(1)
    expect(why.some((w) => w.includes('scanlines'))).toBe(true)
    expect(why.some((w) => w.includes('"gold"'))).toBe(true)
    expect(why.some((w) => w.includes('"arena"'))).toBe(true)
    // Sound ids stay allowed.
    expect(scan({ sound: { builtin: 'glint' } }, 'demo')).toEqual([])
  })

  for (const pack of PACKS) {
    it(`${pack.id}: no sweep, sheen, shine, shimmer or scan bar in tokens, CSS, motion or text`, () => {
      expect(scan(pack.data, pack.id)).toEqual([])
    })
  }
})
