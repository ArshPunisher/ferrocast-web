// What a character does depends on the kind of event, not on the platform's wording: a gift
// or a Twitch Bits cheer is "a sub" or "a tip" to Sparky. Twelve alert event keys map onto
// the four behaviours the approved mockups define.

import type { EventKey } from '@ferrocast/api/types'

export type GraphicEvent = 'follow' | 'sub' | 'tip' | 'raid'

const MAP: Record<EventKey, GraphicEvent> = {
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

/** The behaviour for an alert's event key (anything unknown behaves like a follow). */
export function graphicEvent(key: unknown): GraphicEvent {
  return typeof key === 'string' && Object.hasOwn(MAP, key) ? MAP[key as EventKey] : 'follow'
}
