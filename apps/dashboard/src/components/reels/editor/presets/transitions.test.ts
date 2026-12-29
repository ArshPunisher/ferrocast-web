import { describe, expect, it } from 'vitest'
import { TRANSITIONS } from '../../player/xfade'
import { TRANSITION_GROUPS } from './transitions'

describe('TRANSITION_GROUPS preset catalog', () => {
  it('uses the 5 required group labels in order and covers every supported transition uniquely', () => {
    expect(TRANSITION_GROUPS.map((g) => g.label)).toEqual([
      'Fades',
      'Slides',
      'Wipes',
      'Shapes',
      'Digital',
    ])
    const items = TRANSITION_GROUPS.flatMap((g) => g.items)
    expect(items).toHaveLength(TRANSITIONS.length)
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set(TRANSITIONS))
    for (const item of items) {
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.dur).toBeGreaterThanOrEqual(60)
      expect(item.dur).toBeLessThanOrEqual(2000)
    }
  })
})
