// The eight built-in character alerts: what each design says (the drawing and its motion are
// the overlay's, tested in apps/overlays/test/graphics.test.ts).

import { describe, expect, it } from 'vitest'
import {
  BASE_EVENT_KEYS,
  GRAPHIC_IDS,
  intoUser,
  validateDesign,
  type AlertLook,
  type Design,
} from '@ferrocast/api'
import { BUILTINS } from '../src'
import { CHARACTER_COLORS, CHARACTER_EVENT } from '../src/characters'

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
    expect(BUILTINS[0]?.id).toBe('builtin.molten-plate')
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
        expect([l.frame, l.plate, l.shadow, l.outline], where).toEqual(['none', false, 'none', 0])
        expect([l.font.family, l.font.weight], where).toEqual(['Montserrat', 800])
        expect(l.media.kind, where).toBe('graphic')
        expect(l.media.ref, where).toBeNull()
        const c = CHARACTER_COLORS[CHARACTER_EVENT[key as keyof typeof CHARACTER_EVENT]]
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

  it('the streamer’s copy gets the event icon, and passes the same checks', () => {
    for (const d of characters) {
      const mine = intoUser(d, 'mine', { type: 'duplicate', from: d.name }, 1)
      expect(validateDesign(mine), d.id).toBeNull()
      expect(JSON.stringify(mine)).not.toContain('"graphic"')
      for (const [, l] of looks(mine as typeof d)) expect(l.media.kind).toBe('emblem')
    }
  })
})
