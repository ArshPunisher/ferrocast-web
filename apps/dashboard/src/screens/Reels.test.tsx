import { describe, expect, it } from 'vitest'
import { href, parseRoute } from '../lib/router'

describe('Reels addresses', () => {
  it.each([
    ['#/reels', { name: 'reels' }],
    ['#/reels/resources', { name: 'reels', resources: true }],
    ['#/reels/c667ae749a8d68fc', { name: 'reels', id: 'c667ae749a8d68fc' }],
  ])('%s opens the right page and comes back the same', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route)
    expect(href(parseRoute(hash))).toBe(hash)
  })
})
