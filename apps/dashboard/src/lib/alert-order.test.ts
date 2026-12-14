import { describe, expect, it } from 'vitest'
import { GRAPHIC_IDS } from '@ferrocast/api'
import {
  CHARACTER_ORDER,
  builtinCharacterFirst,
  orderedCharacterIds,
  sparkyFirst,
} from './alert-order'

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

describe('orderedCharacterIds & builtinCharacterFirst', () => {
  it('orders Sparky characters first (peeks, cheers, reacts, presents), then Spark (buddy, burst, glow, snap)', () => {
    expect(orderedCharacterIds(GRAPHIC_IDS)).toEqual([
      'sparky-peeks',
      'sparky-cheers',
      'sparky-reacts',
      'sparky-presents',
      'spark-buddy',
      'spark-burst',
      'spark-glow',
      'spark-snap',
    ])
    expect(CHARACTER_ORDER).toHaveLength(8)

    const shuffled = [
      d('builtin.molten-plate'),
      d('builtin.spark-snap'),
      d('builtin.spark-buddy'),
      d('builtin.sparky-presents'),
      d('builtin.sparky-reacts'),
      d('builtin.spark-glow'),
      d('builtin.sparky-cheers'),
      d('builtin.spark-burst'),
      d('builtin.sparky-peeks'),
    ]
    expect(builtinCharacterFirst(shuffled).map((x) => x.id)).toEqual([
      'builtin.sparky-peeks',
      'builtin.sparky-cheers',
      'builtin.sparky-reacts',
      'builtin.sparky-presents',
      'builtin.spark-buddy',
      'builtin.spark-burst',
      'builtin.spark-glow',
      'builtin.spark-snap',
      'builtin.molten-plate',
    ])
  })
})
