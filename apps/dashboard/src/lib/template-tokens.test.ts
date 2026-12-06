import { describe, expect, it } from 'vitest'
import { insertTokenAt, scanTokens, tokensForEvent, TOKEN_LABELS } from './template-tokens'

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

describe('tokensForEvent: the palette for an event', () => {
  const keys = (ev: Parameters<typeof tokensForEvent>[0]) => tokensForEvent(ev).map((t) => t.key)
  it('lists what the event carries first, with the viewer name leading', () => {
    expect(keys('sub')[0]).toBe('name')
    expect(keys('sub').slice(0, 5)).toEqual(expect.arrayContaining(['months_text', 'tier']))
    expect(keys('raid')).toEqual(expect.arrayContaining(['viewers_text']))
    expect(keys('tip')).toEqual(expect.arrayContaining(['amount', 'currency']))
  })
  it('marks which tokens the event really carries, and the rest as extra', () => {
    const follow = tokensForEvent('follow')
    expect(follow.find((t) => t.key === 'name')?.own).toBe(true)
    expect(follow.find((t) => t.key === 'amount')?.own).toBe(false)
    expect(follow.find((t) => t.key === 'tier')?.own).toBe(false)
    // Every known token is still reachable, own ones first.
    expect(follow.length).toBe(18)
    const firstExtra = follow.findIndex((t) => !t.own)
    expect(follow.slice(firstExtra).every((t) => !t.own)).toBe(true)
  })
  it('names each token in plain words', () => {
    for (const t of tokensForEvent('sub')) expect(t.label, t.key).not.toBe(t.key)
    expect(TOKEN_LABELS.name).toBe('Viewer name')
  })
})
