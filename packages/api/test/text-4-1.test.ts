// 4.1 text motion, the model side: the new entrance ids and the letters' loops, the design
// schema they need (3, so a 4.0.x engine says "made by a newer Ferrocast" instead of refusing
// the entrance or silently dropping the loop), their checks, and the one-second readability bound.

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MOTION,
  MAX_DESIGN_SCHEMA,
  MOTION_TEXT,
  NEW_TEXT_ANIMS_4_1,
  QUICK_MS,
  QUICK_TOTAL_MS,
  TEXT_ANIMS,
  TEXT_ANIM_LABEL,
  TEXT_INFO,
  TEXT_LOOPS,
  TEXT_LOOP_INFO,
  baseLook,
  intoUser,
  isMotionText,
  motionPlan,
  newAlertDesign,
  quickStagger,
  requiredDesignSchema,
  textLength,
  validateDesign,
  withMotionTiming,
  type Design,
  type TextLoop,
  type Widget,
} from '../src'

function alertWith(patch: { text?: string; text_loop?: TextLoop | undefined }): Design {
  const d = newAlertDesign('Letters', baseLook())
  if (d.kind !== 'alert') throw new Error('not an alert')
  const anim = d.content.events.follow!.variations[0]!.look.anim
  if (patch.text) anim.text = patch.text as never
  if (patch.text_loop !== undefined) anim.text_loop = patch.text_loop
  return d
}

describe('4.1 text ids', () => {
  it('lists the five quick entrances and thirteen loops, each with a name and a description', () => {
    expect(NEW_TEXT_ANIMS_4_1).toEqual(['fade_up', 'zoom_in', 'flip_in', 'slide_in', 'word_rise'])
    for (const id of NEW_TEXT_ANIMS_4_1) {
      expect(TEXT_ANIMS).toContain(id)
      expect(MOTION_TEXT).toContain(id)
      expect(isMotionText(id)).toBe(true)
      expect(TEXT_ANIM_LABEL[id]).toBeTruthy()
      expect(TEXT_INFO[id].desc).toBeTruthy()
    }
    expect(TEXT_LOOPS[0]).toBe('none')
    expect(TEXT_LOOPS.filter((l) => l !== 'none')).toHaveLength(13)
    for (const l of TEXT_LOOPS) {
      expect(TEXT_LOOP_INFO[l].name).toBeTruthy()
      expect(TEXT_LOOP_INFO[l].desc).toBeTruthy()
    }
    for (const l of ['wiggle', 'wave', 'bounce', 'jello', 'rubberband', 'swing', 'tada'] as const)
      expect(TEXT_LOOPS).toContain(l)
    for (const l of ['heartbeat', 'pulse', 'wobble', 'shake', 'float', 'halo'] as const)
      expect(TEXT_LOOPS).toContain(l)
    // No light sweep among them (the owner bans them).
    expect(TEXT_LOOPS.join(' ')).not.toMatch(/shine|sheen|sweep|shimmer/)
  })
})

describe('design schema 3', () => {
  it('needs schema 3 for a 4.1 entrance, and for a loop, but not for 4.0 or older ids', () => {
    expect(requiredDesignSchema(alertWith({}))).toBe(1)
    expect(requiredDesignSchema(alertWith({ text: 'slice' }))).toBe(2)
    for (const id of NEW_TEXT_ANIMS_4_1)
      expect(requiredDesignSchema(alertWith({ text: id })), id).toBe(3)
    for (const l of TEXT_LOOPS.filter((x) => x !== 'none'))
      expect(requiredDesignSchema(alertWith({ text_loop: l })), l).toBe(3)
    // "Still" is the same as no loop at all.
    expect(requiredDesignSchema(alertWith({ text_loop: 'none' }))).toBe(1)
    expect(requiredDesignSchema(alertWith({ text: 'slice', text_loop: 'none' }))).toBe(2)
  })

  it('stamps schema 3 on the user copy, and the validator accepts it', () => {
    const d = alertWith({ text: 'fade_up', text_loop: 'jello' })
    const mine = intoUser(d, 'mine', { type: 'scratch', from: null }, 1)
    expect(mine.schema).toBe(3)
    expect(validateDesign(mine)).toBeNull()
  })

  it('a design from a newer format than this build reads is still refused', () => {
    const d = alertWith({})
    ;(d as { schema: number }).schema = MAX_DESIGN_SCHEMA + 1
    expect(validateDesign(d)).toMatch(/newer Ferrocast/)
  })

  it('refuses a loop that is not one of ours, and names the field', () => {
    const d = alertWith({ text_loop: 'explode' as TextLoop })
    expect(validateDesign(d)).toMatch(/anim\.text_loop: "explode" isn't one of none, wave/)
  })

  it('a scene layer with a 4.1 entrance is schema 3 too (4.0.x validation refuses it there)', () => {
    const theme = newThemeWithLayer({ type: 'text', text: 'Hi', text_anim: 'fade_up' })
    expect(requiredDesignSchema(theme)).toBe(3)
    expect(
      requiredDesignSchema(newThemeWithLayer({ type: 'text', text: 'Hi', text_anim: 'cascade' })),
    ).toBe(1)
    // Loops are not a layer field in 4.1: nothing else changes for a layer.
    expect(
      requiredDesignSchema(newThemeWithLayer({ type: 'text', text: 'Hi', text_anim: 'slice' })),
    ).toBe(1)
  })

  it('a live label in a scene or a label widget design counts as well', () => {
    const label = (text_anim: string) => ({ source: 'latest_follower', text_anim })
    expect(requiredDesignSchema(newThemeWithLayer(label('slide_in'), 'label'))).toBe(3)
    expect(requiredDesignSchema(newThemeWithLayer(label('wave'), 'label'))).toBe(1)
    const widget = (text_anim: string) =>
      ({
        kind: 'widget',
        content: { widget: 'label', w: 300, h: 60, config: label(text_anim), style: {} },
      }) as unknown as Design
    expect(requiredDesignSchema(widget('word_rise'))).toBe(3)
    expect(requiredDesignSchema(widget('cascade'))).toBe(1)
  })
})

/** Only `kind` and the scenes' layers matter to the schema check. */
function newThemeWithLayer(config: Record<string, unknown>, kind = 'layer'): Design {
  const layer = { id: 'l', kind, x: 0, y: 0, w: 100, h: 100, config } as unknown as Widget
  return { kind: 'theme', content: { scenes: [{ layers: [layer] }] } } as unknown as Design
}

describe('readable within a second', () => {
  const speeds = [60, 100, 160]
  const counts = [1, 2, 12, 60, 150]
  const quick = ['fade_up', 'zoom_in', 'flip_in', 'slide_in'] as const

  it('the last letter has landed within QUICK_TOTAL_MS of real time at any speed and length', () => {
    for (const speed of speeds)
      for (const n of counts) {
        const m = { ...DEFAULT_MOTION, speed }
        for (const id of quick) {
          const realMs = textLength(id, m, n) / (speed / 100)
          expect(realMs, `${id} n=${n} speed=${speed}`).toBeLessThanOrEqual(QUICK_TOTAL_MS + 1)
          // The gap is never negative and never wider than the look's own stagger.
          const gap = quickStagger(m, n)
          expect(gap).toBeGreaterThanOrEqual(0)
          expect(gap).toBeLessThanOrEqual(m.stagger)
        }
        expect(textLength('word_rise', m, n) / (speed / 100)).toBeLessThanOrEqual(QUICK_TOTAL_MS)
      }
    expect(QUICK_MS).toBeLessThan(QUICK_TOTAL_MS)
  })

  it('the alert plan counts the entrance in its text time', () => {
    const look = withMotionTiming(baseLook({}))
    look.anim = { ...look.anim, text: 'zoom_in' }
    const p = motionPlan(look, { chars: 12 })
    expect(p.text).toBeGreaterThan(0)
    expect(p.text).toBeLessThanOrEqual(QUICK_TOTAL_MS + 1)
  })
})
