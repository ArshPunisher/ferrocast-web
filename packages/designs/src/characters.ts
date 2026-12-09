// The eight built-in character alerts (Spark buddy / burst / glow / snap and Sparky cheers /
// reacts / peeks / presents). They share everything but the drawing: big bold Montserrat with
// a dark halo, no box behind the words, the name and amounts in the event's colour, and a
// looping character above (or beside) the words. The drawing and its motion are the overlay's
// (`media.kind: "graphic"`, API.md §4 Designs); this file only says which one, how big, and the
// event colours it takes from the look (`highlight` = the mockups' c1, `accent` = c2).

import type { AlertLook, EventKey, GraphicId } from '@ferrocast/api'
import { BASE_EVENT_KEYS } from '@ferrocast/api'
import { alertDesign, colors, font, type Meta, type PerEvent } from './kit'

/** What each event does to the character (the overlay's `graphicEvent` maps the same way). */
export type CharacterEvent = 'follow' | 'sub' | 'tip' | 'raid'

export const CHARACTER_EVENT: Record<EventKey, CharacterEvent> = {
  follow: 'follow',
  redeem: 'follow',
  sub: 'sub',
  resub: 'sub',
  member: 'sub',
  gift: 'sub',
  tip: 'tip',
  superchat: 'tip',
  bits: 'tip',
  kicks: 'tip',
  jewels: 'tip',
  raid: 'raid',
}

/** The event's two colours: the name and amounts, and the character's accent. */
export const CHARACTER_COLORS: Record<CharacterEvent, { c1: string; c2: string }> = {
  follow: { c1: '#ffa424', c2: '#33d4ff' },
  sub: { c1: '#33d4ff', c2: '#ffa424' },
  tip: { c1: '#ffd24a', c2: '#ffa424' },
  raid: { c1: '#ff7a45', c2: '#ffb02e' },
}

/**
 * Sparky peeks, the alert a new install starts with: the Ferrocast blue and orange together
 * (`--fc-brand-arc` and `--fc-brand-molten`, packages/ui tokens.css) on every event, so the
 * first alert a streamer sees is plainly Ferrocast's. One colour for the words, the other for
 * the character; they swap from event to event.
 */
export const BRAND_MIX: Record<CharacterEvent, { c1: string; c2: string }> = {
  follow: { c1: '#ffa424', c2: '#33d4ff' },
  sub: { c1: '#33d4ff', c2: '#ffa424' },
  tip: { c1: '#33d4ff', c2: '#ffa424' },
  raid: { c1: '#ffa424', c2: '#33d4ff' },
}

/** Headlines: the mockups' words for follow, sub, tip and raid, and the same voice elsewhere. */
const TITLE: Record<EventKey, string> = {
  follow: '{name} just followed!',
  sub: '{name} just subscribed!',
  resub: '{name} subscribed for {months_text}!',
  gift: '{name} gifted {count_text}!',
  member: '{name} just became a member!',
  bits: '{name} cheered {value}!',
  kicks: '{name} sent {value}!',
  jewels: '{name} sent {value}!',
  tip: '{name} just tipped {amount}!',
  superchat: '{name} sent {amount}!',
  raid: '{name} is raiding with {viewers_text}!',
  redeem: '{name} redeemed {reward}!',
}
/** Only a viewer's own message goes under the headline; the mockups carry no extra line. */
const BODY = (key: EventKey): string =>
  key === 'follow' || key === 'gift' || key === 'raid' ? '' : '{message}'

export interface CharacterOpts {
  graphic: GraphicId
  /** The picture's size on the 800×450 alert canvas (the mockup's px × 0.4167). */
  media_size: number
  /** Headline size on the same canvas (64 px → 27, 72 px → 30). */
  font_size: number
  layout?: 'above' | 'left'
  /** Wait before the headline starts, ms (the character comes in first). */
  text_delay_ms: number
  sound: AlertLook['sound']['builtin']
  duration_ms?: number
  /** The event colours when this one is not the shared set above. */
  palette?: Record<CharacterEvent, { c1: string; c2: string }>
}

export function characterDesign(meta: Meta, o: CharacterOpts) {
  const perEvent: PerEvent = {}
  for (const key of BASE_EVENT_KEYS) {
    const { c1, c2 } = (o.palette ?? CHARACTER_COLORS)[CHARACTER_EVENT[key]]
    perEvent[key] = {
      title: TITLE[key],
      body: BODY(key),
      colors: colors('#ffffff', c1, '#0b0c0f', c2, '#0b0c0f'),
    }
  }
  return alertDesign(
    meta,
    {
      frame: 'none',
      layout: o.layout ?? 'above',
      media: { kind: 'graphic', ref: null, graphic: o.graphic },
      media_size: o.media_size,
      font: font('Montserrat', o.font_size, 800, { letter_spacing: -0.005 }),
      colors: colors('#ffffff', '#ffa424', '#0b0c0f', '#33d4ff', '#0b0c0f'),
      plate: false,
      shadow: 'none',
      outline: 3,
      // The character brings itself in and the letters their own (design-graphics.css), so
      // the card only fades out.
      anim: {
        in: 'none',
        out: 'fade',
        text: 'none',
        in_ms: 0,
        out_ms: 360,
        text_delay_ms: o.text_delay_ms,
      },
      sound: { ref: null, builtin: o.sound, volume: 60 },
      duration_ms: o.duration_ms ?? 8000,
      // The character is the Ferrocast mark here; the overlay leaves the small Spark off.
      brand: 'corner',
    },
    perEvent,
  )
}
