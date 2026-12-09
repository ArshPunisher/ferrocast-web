// A character alert's own settings: what "Reset to default" puts back, and what picking another
// character loads. The eight character alerts are built-in designs whose id is
// `builtin.<character>` (the Character grid's picks are those same eight ids), so the defaults of
// a character are that built-in's look for the event on screen.

import type { AlertDesign, AlertLook, Design, EventKey, GraphicId } from '@ferrocast/api'
import { DEFAULT_TEXT_LINES, DEFAULT_TEXT_WIDTH, looksFor } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { sameJson } from './json-equal'

const builtinAlerts = (): AlertDesign[] =>
  BUILTINS.filter((d): d is AlertDesign => d.kind === 'alert')

/** The built-in alert that draws this character, if there is one. */
export function characterDesign(g: GraphicId | null | undefined): AlertDesign | null {
  return g ? (builtinAlerts().find((d) => d.id === `builtin.${g}`) ?? null) : null
}

/**
 * The built-in a look of `design` goes back to: the character it shows now (picking another
 * character made that one the design's own look); failing that, the design it was copied from (a
 * copy that has swapped the character for a picture of its own still has a start to go back to);
 * a built-in is its own start. A design made from scratch has none.
 */
export function defaultSource(design: Design, look: AlertLook): AlertDesign | null {
  const own = characterDesign(look.media.graphic)
  if (own) return own
  if (design.kind !== 'alert') return null
  if (design.built_in) return builtinAlerts().find((d) => d.id === design.id) ?? null
  return design.origin.from
    ? (builtinAlerts().find((d) => d.name === design.origin.from) ?? null)
    : null
}

/** The source's look for this event (an event it has no look of its own for takes its fallback). */
export function defaultLook(source: AlertDesign, ev: EventKey): AlertLook | null {
  const look = looksFor(source, ev)[0]?.look
  return look ? structuredClone(look) : null
}

/** Whether two looks are the same, apart from the brand spot and omitted default text-box values. */
export function sameLook(a: AlertLook, b: AlertLook): boolean {
  const canon = (l: AlertLook) => {
    const { brand: _brand, text_width, text_lines, ...rest } = l
    return {
      ...rest,
      text_width: text_width ?? DEFAULT_TEXT_WIDTH,
      text_lines: text_lines ?? DEFAULT_TEXT_LINES,
    }
  }
  return sameJson(canon(a), canon(b))
}

/**
 * What a look becomes when picking `character`: that character's own settings (its colours,
 * outline, size, layout, motion and sound), with what the streamer wrote kept: the headline and
 * message and the text to speech setting. The brand spot stays as it was on this look.
 */
export function lookForCharacter(
  character: GraphicId,
  current: AlertLook,
  ev: EventKey,
): AlertLook | null {
  const source = characterDesign(character)
  const fresh = source && defaultLook(source, ev)
  if (!fresh) return null
  return {
    ...fresh,
    title: current.title,
    body: current.body,
    tts: current.tts,
    brand: current.brand,
  }
}
