import { describe, expect, it } from 'vitest'
import { requiredDesignSchema, validateDesign } from '@ferrocast/api'
import { alertDesign } from '../src/kit'

const meta = {
  slug: 'kit-test',
  name: 'Kit test',
  description: '',
  style: 'bold',
  motion: 'smooth',
} as const

describe('alertDesign picks the schema the finished design needs', () => {
  it('a plain design is format 1', () => {
    const d = alertDesign(meta, {})
    expect(d.schema).toBe(1)
    expect(requiredDesignSchema(d)).toBe(1)
  })

  it('a tier_is look makes it format 2 (no Jewels involved)', () => {
    const d = alertDesign(meta, {}, {}, [
      {
        event: 'sub',
        id: 'sub-t2',
        name: 'Tier 2',
        condition: { type: 'tier_is', tier: 2 },
        look: {},
      },
    ])
    expect(requiredDesignSchema(d)).toBe(2)
    expect(d.schema).toBe(2)
    expect(validateDesign(d)).toBeNull()
  })

  it('Jewels still make it format 2', () => {
    const d = alertDesign(meta, {}, { jewels: { title: '{name} sent Jewels' } })
    expect(d.schema).toBe(2)
  })
})

describe('no built-in design carries a retired light sweep (owner rule)', () => {
  it('has no shimmer pattern, shimmer loop, flip_shine, shine or shimmer idle', async () => {
    const { BUILTINS: BUILTIN_DESIGNS } = await import('../src')
    const text = JSON.stringify(BUILTIN_DESIGNS)
    expect(text.length).toBeGreaterThan(1000)
    expect(text).not.toMatch(
      /"pattern":"shimmer"|"loop":"shimmer"|"in":"flip_shine"|"text":"shine"|"idle":"shimmer"/,
    )
  })
})

describe('no built-in design uses a retired frame ring (owner rule, 4 Dec)', () => {
  it('has no gold or holo variant on a frame or a webcam layer', async () => {
    const { BUILTINS: BUILTIN_DESIGNS } = await import('../src')
    const hits: string[] = []
    const walk = (v: unknown, path: string): void => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`))
      if (typeof v !== 'object' || v === null) return
      const o = v as Record<string, unknown>
      if (
        (o['type'] === 'frame' || o['type'] === 'webcam') &&
        (o['variant'] === 'gold' || o['variant'] === 'holo')
      )
        hits.push(`${path}: ${String(o['variant'])}`)
      for (const [k, x] of Object.entries(o)) walk(x, `${path}.${k}`)
    }
    walk(BUILTIN_DESIGNS, 'builtins')
    expect(JSON.stringify(BUILTIN_DESIGNS).length).toBeGreaterThan(1000)
    expect(hits).toEqual([])
  })
})
