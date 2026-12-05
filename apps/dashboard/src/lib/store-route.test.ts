import { describe, expect, it } from 'vitest'
import { canonicalHash, href, parseRoute } from './router'

describe('store routing', () => {
  it('parses and serializes store, item, creator, and ferrocast:// install links', () => {
    expect(parseRoute('#/store')).toEqual({ name: 'store' })
    expect(parseRoute('#/store/creator/mira-atelier')).toEqual({
      name: 'store',
      creator: 'mira-atelier',
    })
    expect(parseRoute('#/store/item/aurora-pulse')).toEqual({
      name: 'store',
      item: 'aurora-pulse',
    })
    const uri = 'ferrocast://store/install/aurora-pulse'
    const encoded = `#/store?link=${encodeURIComponent(uri)}`
    expect(parseRoute(encoded)).toEqual({ name: 'store', install: uri })
    expect(href({ name: 'store', install: uri })).toBe(encoded)
    expect(parseRoute('#/store?install=foundry-goal-widget')).toEqual({
      name: 'store',
      install: 'ferrocast://store/install/foundry-goal-widget',
    })
  })

  it('an item id is its own page; a bare word that is not an id is the list', () => {
    expect(parseRoute('#/store/aurora-pulse')).toEqual({ name: 'store', item: 'aurora-pulse' })
    expect(href({ name: 'store', item: 'aurora-pulse' })).toBe('#/store/aurora-pulse')
    expect(parseRoute('#/store/mine')).toEqual({ name: 'store', view: 'mine' })
    expect(href({ name: 'store', view: 'mine' })).toBe('#/store/mine')
    // An item whose id is a reserved word round-trips through /item/.
    expect(href({ name: 'store', item: 'mine' })).toBe('#/store/item/mine')
    expect(parseRoute('#/store/item/mine')).toEqual({ name: 'store', item: 'mine' })
    expect(parseRoute('#/store?kind=alert')).toEqual({ name: 'store', kind: 'alert' })
    expect(parseRoute('#/store?kind=nonsense')).toEqual({ name: 'store' })
    expect(href({ name: 'store', kind: 'theme', orientation: 'vertical' })).toBe(
      '#/store?kind=theme&orientation=vertical',
    )
  })

  it('every old Designs address opens the Store view it meant', () => {
    expect(parseRoute('#/designs')).toEqual({ name: 'store', kind: 'theme' })
    expect(parseRoute('#/designs/themes')).toEqual({ name: 'store', kind: 'theme' })
    expect(parseRoute('#/designs?tab=alerts')).toEqual({ name: 'store', kind: 'alert' })
    expect(parseRoute('#/designs?tab=widgets')).toEqual({ name: 'store', kind: 'widget' })
    expect(parseRoute('#/designs?tab=mine')).toEqual({ name: 'store', view: 'mine' })
    expect(parseRoute('#/designs?orientation=vertical')).toEqual({
      name: 'store',
      kind: 'theme',
      orientation: 'vertical',
    })
    // A tab nobody knows falls back to themes, never to a blank page.
    expect(parseRoute('#/designs?tab=zzz')).toEqual({ name: 'store', kind: 'theme' })
    // The designer with no id used to mean the gallery.
    expect(parseRoute('#/designer')).toEqual({ name: 'store' })
    expect(parseRoute('#/designer/custom.abc')).toEqual({ name: 'designer', id: 'custom.abc' })
  })

  it('canonicalHash rewrites an old address and leaves a current one alone', () => {
    expect(canonicalHash('#/designs?tab=alerts')).toBe('#/store?kind=alert')
    expect(canonicalHash('#/designs?tab=mine')).toBe('#/store/mine')
    expect(canonicalHash('#/designs')).toBe('#/store?kind=theme')
    expect(canonicalHash('#/store/item/aurora-pulse')).toBe('#/store/aurora-pulse')
    expect(canonicalHash('#/store')).toBeNull()
    expect(canonicalHash('#/store/aurora-pulse')).toBeNull()
    expect(canonicalHash('#/designer/custom.abc')).toBeNull()
    expect(canonicalHash('#/alerts')).toBeNull()
  })
})
