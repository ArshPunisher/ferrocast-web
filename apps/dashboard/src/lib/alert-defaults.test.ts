import { describe, expect, it } from 'vitest'
import { GRAPHIC_IDS, looksFor, type AlertDesign } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import {
  characterDesign,
  defaultLook,
  defaultSource,
  lookForCharacter,
  sameLook,
} from './alert-defaults'

const peeks = BUILTINS.find((d) => d.id === 'builtin.sparky-peeks') as AlertDesign
const lookOf = (d: AlertDesign, ev: Parameters<typeof looksFor>[1]) => looksFor(d, ev)[0]!.look

describe('alert defaults', () => {
  it('every character has the built-in that draws it', () => {
    for (const g of GRAPHIC_IDS) expect(characterDesign(g)?.id, g).toBe(`builtin.${g}`)
  })

  it('a built-in goes back to itself', () => {
    expect(defaultSource(peeks, lookOf(peeks, 'follow'))?.id).toBe('builtin.sparky-peeks')
  })

  it('a copy goes back to the character it shows, not to what it was copied from', () => {
    const copy = {
      ...structuredClone(peeks),
      id: 'd1',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks' },
    } as AlertDesign
    const look = {
      ...lookOf(copy, 'follow'),
      media: { kind: 'graphic' as const, ref: null, graphic: 'spark-buddy' as const },
    }
    expect(defaultSource(copy, look)?.id).toBe('builtin.spark-buddy')
  })

  it('a copy that dropped the character goes back to the design it was copied from', () => {
    const copy = {
      ...structuredClone(peeks),
      id: 'd1',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks' },
    } as AlertDesign
    const look = { ...lookOf(copy, 'follow'), media: { kind: 'emblem' as const, ref: null } }
    expect(defaultSource(copy, look)?.id).toBe('builtin.sparky-peeks')
  })

  it('a design made from scratch has no default', () => {
    const own = {
      ...structuredClone(peeks),
      id: 'd2',
      built_in: false,
      origin: { type: 'new' },
    } as unknown as AlertDesign
    const look = { ...lookOf(own, 'follow'), media: { kind: 'none' as const, ref: null } }
    expect(defaultSource(own, look)).toBeNull()
  })

  it('picking a character loads its own settings and keeps the words I wrote', () => {
    const mine = {
      ...lookOf(peeks, 'tip'),
      title: 'Legend {name}',
      body: 'thanks',
      media_size: 120,
      outline: 9,
      colors: { ...lookOf(peeks, 'tip').colors, highlight: '#ff00ff' },
    }
    const next = lookForCharacter('spark-burst', mine, 'tip')!
    const burst = defaultLook(characterDesign('spark-burst')!, 'tip')!
    expect(next.title).toBe('Legend {name}')
    expect(next.body).toBe('thanks')
    expect(next.media.graphic).toBe('spark-burst')
    expect(next.media_size).toBe(burst.media_size)
    expect(next.outline).toBe(burst.outline)
    expect(next.colors).toEqual(burst.colors)
    expect(next.font).toEqual(burst.font)
    expect(sameLook({ ...next, title: burst.title, body: burst.body }, burst)).toBe(true)
  })

  it('does not change the stored built-in', () => {
    const before = JSON.stringify(peeks)
    lookForCharacter('spark-burst', lookOf(peeks, 'tip'), 'tip')!.colors.highlight = '#000000'
    defaultLook(peeks, 'tip')!.colors.highlight = '#000000'
    expect(JSON.stringify(peeks)).toBe(before)
  })
})
