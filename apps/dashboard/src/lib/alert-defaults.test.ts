import { describe, expect, it } from 'vitest'
import { DEFAULT_READABLE_SHADOW, GRAPHIC_IDS, looksFor, type AlertDesign } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import {
  characterDesign,
  defaultLook,
  defaultLookFor,
  defaultSource,
  lookForCharacter,
  sameLook,
} from './alert-defaults'

const builtinAlerts = BUILTINS.filter((d): d is AlertDesign => d.kind === 'alert')
const peeks = builtinAlerts.find((d) => d.id === 'builtin.sparky-peeks')!
const lookOf = (d: AlertDesign, ev: Parameters<typeof looksFor>[1]) => looksFor(d, ev)[0]!.look

describe('alert defaults', () => {
  it('every character has the built-in that draws it', () => {
    for (const g of GRAPHIC_IDS) {
      expect(characterDesign(g, builtinAlerts)?.id, g).toBe(`builtin.${g}`)
    }
  })

  it('a built-in goes back to itself', () => {
    expect(defaultSource(peeks, lookOf(peeks, 'follow'), builtinAlerts)?.id).toBe(
      'builtin.sparky-peeks',
    )
  })

  it('a copy goes back to the character it shows, not to what it was copied from', () => {
    const copy = {
      ...structuredClone(peeks),
      id: 'd1',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks', source: 'builtin.sparky-peeks' },
    } as AlertDesign
    const look = {
      ...lookOf(copy, 'follow'),
      media: { kind: 'graphic' as const, ref: null, graphic: 'spark-buddy' as const },
    }
    expect(defaultSource(copy, look, builtinAlerts)?.id).toBe('builtin.spark-buddy')
  })

  it('a copy that dropped the character matches origin.source across cloud renames before origin.from', () => {
    const cloudPeeks = { ...structuredClone(peeks), name: 'Sparky Peeks v2' }
    const copy = {
      ...structuredClone(peeks),
      id: 'd1',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks', source: 'builtin.sparky-peeks' },
    } as AlertDesign
    const look = { ...lookOf(copy, 'follow'), media: { kind: 'emblem' as const, ref: null } }
    expect(defaultSource(copy, look, [cloudPeeks])?.name).toBe('Sparky Peeks v2')

    const legacyCopy = {
      ...structuredClone(peeks),
      id: 'd-legacy',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks' },
    } as AlertDesign
    expect(defaultSource(legacyCopy, look, builtinAlerts)?.id).toBe('builtin.sparky-peeks')

    // If origin.source points to a removed built-in, it must not fall back to a stale origin.from name.
    const removedSourceCopy = {
      ...structuredClone(peeks),
      id: 'd-removed',
      built_in: false,
      origin: { type: 'duplicate', from: 'Sparky peeks', source: 'builtin.removed-alert' },
    } as AlertDesign
    expect(defaultSource(removedSourceCopy, look, [cloudPeeks])).toBeNull()

    // Non-graphic media with a leftover graphic property ignores look.media.graphic.
    const staleGraphicLook = {
      ...lookOf(copy, 'follow'),
      media: { kind: 'emblem' as const, ref: null, graphic: 'spark-buddy' as const },
    }
    expect(defaultSource(copy, staleGraphicLook, [cloudPeeks])?.id).toBe('builtin.sparky-peeks')
  })

  it('a design made from scratch has no default', () => {
    const own = {
      ...structuredClone(peeks),
      id: 'd2',
      built_in: false,
      origin: { type: 'scratch', from: null },
    } as unknown as AlertDesign
    const look = { ...lookOf(own, 'follow'), media: { kind: 'none' as const, ref: null } }
    expect(defaultSource(own, look, builtinAlerts)).toBeNull()
  })

  it('picking a character reads cloud-modified settings and keeps the words I wrote', () => {
    const cloudBurst = structuredClone(builtinAlerts.find((d) => d.id === 'builtin.spark-burst')!)
    cloudBurst.content.events.tip!.variations[0]!.look.colors.highlight = '#12abcd'

    const mine = {
      ...lookOf(peeks, 'tip'),
      title: 'Legend {name}',
      body: 'thanks',
      media_size: 120,
      outline: 9,
      colors: { ...lookOf(peeks, 'tip').colors, highlight: '#ff00ff' },
    }
    const next = lookForCharacter('spark-burst', mine, 'tip', [peeks, cloudBurst])!
    const burst = defaultLook(cloudBurst, 'tip')!
    expect(next.title).toBe('Legend {name}')
    expect(next.body).toBe('thanks')
    expect(next.media.graphic).toBe('spark-burst')
    expect(next.colors.highlight).toBe('#12abcd')
    expect(next.media_size).toBe(burst.media_size)
    expect(next.outline).toBe(burst.outline)
    expect(next.shadow).toBe('soft')
    expect(next.shadow_style).toEqual(DEFAULT_READABLE_SHADOW)
    expect(next.colors).toEqual(burst.colors)
    expect(next.font).toEqual(burst.font)
    expect(
      sameLook(
        {
          ...next,
          title: burst.title,
          body: burst.body,
          shadow: burst.shadow,
          shadow_style: burst.shadow_style,
        },
        burst,
      ),
    ).toBe(true)
  })

  it('returns null when only Sparky peeks is available offline for another character', () => {
    expect(characterDesign('spark-burst', [peeks])).toBeNull()
    expect(lookForCharacter('spark-burst', lookOf(peeks, 'tip'), 'tip', [peeks])).toBeNull()
  })

  it('does not change the stored built-in', () => {
    const before = JSON.stringify(peeks)
    lookForCharacter('spark-burst', lookOf(peeks, 'tip'), 'tip', builtinAlerts)!.colors.highlight =
      '#000000'
    defaultLook(peeks, 'tip')!.colors.highlight = '#000000'
    expect(JSON.stringify(peeks)).toBe(before)
  })

  it('defaultLookFor matches raw built-ins without shadow_style and readable-shadow character picks with shadow_style', () => {
    const burst = builtinAlerts.find((d) => d.id === 'builtin.spark-burst')!
    const rawBurst = defaultLook(burst, 'follow')!
    expect(rawBurst.shadow_style).toBeUndefined()

    // Untouched legacy/raw look (no shadow_style) stays at default against raw target.
    expect(defaultLookFor(burst, 'follow', rawBurst)).toEqual(rawBurst)
    expect(sameLook(rawBurst, defaultLookFor(burst, 'follow', rawBurst)!)).toBe(true)

    // Edited legacy look (no shadow_style) resets to raw built-in without adding shadow_style.
    const editedLegacy = { ...rawBurst, outline: 7 }
    const legacyReset = defaultLookFor(burst, 'follow', editedLegacy)!
    expect(legacyReset).toEqual(rawBurst)
    expect(legacyReset.shadow_style).toBeUndefined()
    expect(sameLook(editedLegacy, legacyReset)).toBe(false)

    // Untouched character pick (with DEFAULT_READABLE_SHADOW) is at default against readable target.
    const picked = lookForCharacter('spark-burst', rawBurst, 'follow', builtinAlerts)!
    const pickedTarget = defaultLookFor(burst, 'follow', picked)!
    expect(pickedTarget.shadow).toBe('soft')
    expect(pickedTarget.shadow_style).toEqual(DEFAULT_READABLE_SHADOW)
    expect(sameLook(picked, pickedTarget)).toBe(true)

    // Edited character pick (e.g. custom shadow_style or outline) is not at default and resets to readable target.
    const editedShadow = {
      ...picked,
      shadow_style: { ...DEFAULT_READABLE_SHADOW, blur: 20 },
    }
    const editedTarget = defaultLookFor(burst, 'follow', editedShadow)!
    expect(editedTarget.shadow_style).toEqual(DEFAULT_READABLE_SHADOW)
    expect(sameLook(editedShadow, editedTarget)).toBe(false)
  })
})
