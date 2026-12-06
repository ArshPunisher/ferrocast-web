import { describe, expect, it } from 'vitest'
import { insertTokenAt, scanTokens } from './template-tokens'

describe('insertTokenAt', () => {
  it('inserts at the caret and over a selection', () => {
    expect(insertTokenAt('Hello !', 6, 6, '{name}', 40)).toBe('Hello {name}!')
    expect(insertTokenAt('Hello XXX!', 6, 9, '{name}', 40)).toBe('Hello {name}!')
  })
  it('refuses a token that does not fit instead of cutting it', () => {
    expect(insertTokenAt('abcdefghij', 5, 5, '{name}', 10)).toBeNull()
    expect(insertTokenAt('abcd', 4, 4, '{name}', 10)).toBe('abcd{name}')
  })
})

describe('scanTokens', () => {
  it('finds tokens and says which are known', () => {
    const t = scanTokens('Hi {name} and {nope|upper}', new Set(['name']))
    expect(t.map((x) => [x.key, x.valid])).toEqual([
      ['name', true],
      ['nope', false],
    ])
  })
  it('skips escaped braces and an unclosed one', () => {
    expect(scanTokens('{{name}} {name', new Set(['name']))).toEqual([])
  })
})
