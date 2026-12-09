// The eight built-in character alerts: what each design says (the drawing and its motion are
// the overlay's, tested in apps/overlays/test/graphics.test.ts).

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BASE_EVENT_KEYS,
  GRAPHIC_IDS,
  intoUser,
  validateDesign,
  type AlertLook,
  type Design,
} from '@ferrocast/api'
import { BUILTINS, DEFAULT_ALERT_ID } from '../src'
import { BRAND_MIX, CHARACTER_COLORS, CHARACTER_EVENT } from '../src/characters'

const characters = BUILTINS.filter(
  (d): d is Extract<Design, { kind: 'alert' }> =>
    d.kind === 'alert' &&
    Object.values(d.content.events).some((e) => e?.variations[0]?.look.media.kind === 'graphic'),
)
const looks = (d: (typeof characters)[number]): [string, AlertLook][] =>
  Object.entries(d.content.events).flatMap(([k, e]) =>
    (e?.variations ?? []).map((v): [string, AlertLook] => [k, v.look]),
  )

describe('character alerts', () => {
  it('there are eight, one for each character, added after every older design', () => {
    expect(characters.map((d) => d.content.events.tip?.variations[0]?.look.media.graphic)).toEqual([
      ...GRAPHIC_IDS,
    ])
    expect(characters.map((d) => d.id)).toEqual(GRAPHIC_IDS.map((g) => `builtin.${g}`))
    // They are the last eight: nothing that shipped moves, and no existing user's design
    // choice changes (the design in use is a saved id, never a position).
    expect(BUILTINS.slice(-8).map((d) => d.id)).toEqual(characters.map((d) => d.id))
    expect(BUILTINS[0]?.id).toBe('builtin.forge')
  })

  it('every look passes the engine checks and is branded, free and built in', () => {
    for (const d of characters) {
      expect(validateDesign(d), d.id).toBeNull()
      expect([d.built_in, d.branded, d.pro], d.id).toEqual([true, true, false])
      expect(d.description).not.toMatch(/[—–]/)
    }
  })

  it('has no box, big bold Montserrat, and the event’s own colours for every event', () => {
    for (const d of characters)
      for (const [key, l] of looks(d)) {
        const where = `${d.id} ${key}`
        expect([l.frame, l.plate, l.shadow], where).toEqual(['none', false, 'none'])
        expect(l.outline, where).toBeGreaterThan(0)
        expect([l.font.family, l.font.weight], where).toEqual(['Montserrat', 800])
        expect(l.media.kind, where).toBe('graphic')
        expect(l.media.ref, where).toBeNull()
        const palette = d.id === DEFAULT_ALERT_ID ? BRAND_MIX : CHARACTER_COLORS
        const c = palette[CHARACTER_EVENT[key as keyof typeof CHARACTER_EVENT]]
        expect([l.colors.highlight, l.colors.accent], where).toEqual([c.c1, c.c2])
        expect(l.colors.text, where).toBe('#ffffff')
        // The character and the letters bring themselves in: nothing else animates the card.
        expect([l.anim.in, l.anim.text, l.anim.text_loop ?? 'none'], where).toEqual([
          'none',
          'none',
          'none',
        ])
        expect(l.title, where).toContain('{name}')
      }
  })

  it('covers every base event, with the mockups’ words for follow, sub, tip and raid', () => {
    for (const d of characters) {
      for (const k of BASE_EVENT_KEYS) expect(d.content.events[k], `${d.id} ${k}`).toBeDefined()
      const t = (k: 'follow' | 'sub' | 'tip' | 'raid') =>
        d.content.events[k]!.variations[0]!.look.title
      expect(t('follow')).toBe('{name} just followed!')
      expect(t('sub')).toBe('{name} just subscribed!')
      expect(t('tip')).toBe('{name} just tipped {amount}!')
      expect(t('raid')).toBe('{name} is raiding with {viewers_text}!')
    }
  })

  it('Sparky presents sits beside the words; the others sit above them', () => {
    for (const d of characters)
      expect(d.content.events.follow!.variations[0]!.look.layout, d.id).toBe(
        d.id === 'builtin.sparky-presents' ? 'left' : 'above',
      )
  })

  it('the streamer’s copy keeps its character (format 4), and passes the same checks', () => {
    for (const d of characters) {
      const mine = intoUser(d, 'mine', { type: 'duplicate', from: d.name }, 1)
      expect(validateDesign(mine), d.id).toBeNull()
      expect(mine.schema, d.id).toBe(4)
      expect(mine.built_in).toBe(false)
      const before = looks(d)
      const after = looks(mine as typeof d)
      expect(after.length).toBe(before.length)
      for (const [i, [, l]] of after.entries()) {
        expect(l.media.kind).toBe('graphic')
        expect(l.media.graphic).toBe(before[i]![1].media.graphic)
      }
    }
  })

  it('the alert a new install gets is Sparky peeks, and it is a built-in alert design', () => {
    expect(DEFAULT_ALERT_ID).toBe('builtin.sparky-peeks')
    const d = BUILTINS.find((x) => x.id === DEFAULT_ALERT_ID)
    expect(d?.kind).toBe('alert')
    expect([d?.built_in, d?.pro]).toEqual([true, false])
  })

  it('Sparky peeks wears the Ferrocast blue and orange together, the brand tokens exactly', () => {
    const css = readFileSync(new URL('../../ui/src/styles/tokens.css', import.meta.url), 'utf8')
    const orange = /--fc-brand-molten:\s*(#[0-9a-f]{6})/i.exec(css)?.[1]?.toLowerCase()
    const blue = /--fc-brand-arc:\s*(#[0-9a-f]{6})/i.exec(css)?.[1]?.toLowerCase()
    expect([orange, blue]).toEqual(['#ffa424', '#33d4ff'])
    const d = characters.find((x) => x.id === DEFAULT_ALERT_ID)!
    for (const [key, l] of looks(d)) {
      // Every event mixes the two: one is the words' colour, the other the character's.
      expect([l.colors.highlight, l.colors.accent].sort(), key).toEqual([blue, orange].sort())
      // Words stay white on the halo; orange is never a background here, so nothing needs
      // dark-on-orange or light-on-orange text.
      expect(l.colors.text, key).toBe('#ffffff')
    }
  })

  it('the other seven keep the colours they were approved with', () => {
    for (const d of characters.filter((x) => x.id !== DEFAULT_ALERT_ID))
      for (const [key, l] of looks(d)) {
        const c = CHARACTER_COLORS[CHARACTER_EVENT[key as keyof typeof CHARACTER_EVENT]]
        expect([l.colors.highlight, l.colors.accent], `${d.id} ${key}`).toEqual([c.c1, c.c2])
      }
  })
})
