import { describe, expect, it } from 'vitest'
import { sparkyFirst } from './alert-order'

const d = (id: string) => ({ id })

describe('sparkyFirst', () => {
  it('puts Sparky peeks first (the default), the other Sparky alerts next, then Spark, then the rest', () => {
    const list = [
      d('builtin.molten-plate'),
      d('builtin.spark-glow'),
      d('builtin.sparky-presents'),
      d('builtin.neon-sign'),
      d('builtin.sparky-peeks'),
      d('builtin.spark-buddy'),
      d('builtin.sparky-cheers'),
      d('mine.copy'),
      d('builtin.sparky-reacts'),
    ]
    expect(sparkyFirst(list).map((x) => x.id)).toEqual([
      'builtin.sparky-peeks',
      'builtin.sparky-presents',
      'builtin.sparky-cheers',
      'builtin.sparky-reacts',
      'builtin.spark-glow',
      'builtin.spark-buddy',
      'builtin.molten-plate',
      'builtin.neon-sign',
      'mine.copy',
    ])
  })

  it('keeps the order it was given inside each group and does not change the input', () => {
    const list = [d('b.x'), d('b.y')]
    const out = sparkyFirst(list)
    expect(out.map((x) => x.id)).toEqual(['b.x', 'b.y'])
    expect(out).not.toBe(list)
  })
})
