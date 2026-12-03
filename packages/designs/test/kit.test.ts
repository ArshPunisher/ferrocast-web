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
