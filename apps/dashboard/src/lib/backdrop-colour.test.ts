import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_BACKDROP,
  parseHex,
  readBackdropColour,
  saveBackdropColour,
} from './backdrop-colour'

describe('parseHex', () => {
  it('takes #rgb, #rrggbb and the same without the hash, in any case', () => {
    expect(parseHex('#abc')).toBe('#aabbcc')
    expect(parseHex('ABC')).toBe('#aabbcc')
    expect(parseHex('#1A2b3C')).toBe('#1a2b3c')
    expect(parseHex('  336699 ')).toBe('#336699')
  })
  it('refuses anything else', () => {
    for (const bad of [
      '',
      '#',
      '#12',
      '#12345',
      '#1234567',
      'red',
      '#ggg',
      'rgb(1,2,3)',
      '#12 34 56',
    ])
      expect(parseHex(bad)).toBeNull()
  })
})

describe('the remembered backdrop colour', () => {
  afterEach(() => localStorage.clear())
  it('starts at the default, keeps a saved one, and ignores a damaged one', () => {
    expect(readBackdropColour()).toBe(DEFAULT_BACKDROP)
    saveBackdropColour('#ff00aa')
    expect(readBackdropColour()).toBe('#ff00aa')
    localStorage.setItem('fc.previewColour', 'javascript:alert(1)')
    expect(readBackdropColour()).toBe(DEFAULT_BACKDROP)
  })
})
