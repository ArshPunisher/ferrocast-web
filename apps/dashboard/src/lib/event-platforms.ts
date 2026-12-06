// Which platform can fire which alert, and the per-look "Only on" choice. The engine already
// picks the highest-priority look whose condition matches the event, else the default look, so
// "only on Kick" is a `platform_is` condition (alone, or together with another one) and needs
// no new field: old designs have none and play on every platform.

import type { Condition, EventKey, Platform } from '@ferrocast/api'
import { EVENT_KEYS } from '@ferrocast/api'

/** Where an alert can come from: the three chat platforms, Facebook, and the tip page. */
export type AlertSource = 'twitch' | 'youtube' | 'kick' | 'facebook' | 'tips'
export type PlatformFilter = 'all' | AlertSource

/**
 * The platforms each alert event comes from. Facebook is here but fires nothing: Ferrocast reads
 * only its live comments, so none of the alerts has a Facebook source (the engine rejects a
 * Facebook-only look set).
 */
export const EVENT_SOURCES: Record<EventKey, readonly AlertSource[]> = {
  follow: ['twitch', 'kick'],
  sub: ['twitch', 'kick'],
  resub: ['twitch'],
  gift: ['twitch', 'youtube', 'kick'],
  member: ['youtube'],
  bits: ['twitch'],
  kicks: ['kick'],
  jewels: ['youtube'],
  tip: ['tips'],
  superchat: ['youtube'],
  raid: ['twitch'],
  redeem: ['twitch'],
}

/** The dropdown's order, as in the owner's mock. */
export const FILTERS: readonly PlatformFilter[] = [
  'all',
  'youtube',
  'twitch',
  'kick',
  'facebook',
  'tips',
]

export const FILTER_LABEL: Record<PlatformFilter, string> = {
  all: 'All platforms',
  youtube: 'YouTube',
  twitch: 'Twitch',
  kick: 'Kick',
  facebook: 'Facebook',
  tips: 'Tip page',
}

export function isFilter(v: unknown): v is PlatformFilter {
  return typeof v === 'string' && (FILTERS as readonly string[]).includes(v)
}

/** The events a filter shows, in list order. */
export function eventsFor(filter: PlatformFilter): EventKey[] {
  return filter === 'all'
    ? [...EVENT_KEYS]
    : EVENT_KEYS.filter((k) => EVENT_SOURCES[k].includes(filter))
}

/** How many alerts a filter shows. */
export function alertCount(filter: PlatformFilter): number {
  return eventsFor(filter).length
}

/** The chat platforms a look of this event can be limited to. */
export function onlyOnChoices(event: EventKey): Array<'twitch' | 'youtube' | 'kick'> {
  return EVENT_SOURCES[event].filter(
    (p): p is 'twitch' | 'youtube' | 'kick' => p === 'twitch' || p === 'youtube' || p === 'kick',
  )
}

type Only = Platform

/** The platform a look is limited to (null: plays on all). */
export function onlyOn(c: Condition | null): Only | null {
  if (!c) return null
  if (c.type === 'platform_is') return c.platform
  if (c.type === 'all') {
    for (const x of c.of) {
      const p = onlyOn(x)
      if (p) return p
    }
  }
  return null
}

/** The condition without its platform part (null when nothing else is left). */
export function withoutPlatform(c: Condition | null): Condition | null {
  if (!c || c.type === 'platform_is') return null
  if (c.type !== 'all') return c
  const rest = c.of.map(withoutPlatform).filter((x): x is Condition => x !== null)
  if (rest.length === 0) return null
  return rest.length === 1 ? rest[0]! : { type: 'all', of: rest }
}

/** The condition limited to `platform` (null: not limited). */
export function withPlatform(c: Condition | null, platform: Only | null): Condition | null {
  const base = withoutPlatform(c)
  if (!platform) return base
  const only: Condition = { type: 'platform_is', platform }
  return base ? { type: 'all', of: [base, only] } : only
}

/**
 * A look limited to a platform must beat the looks for every platform, so it gets a higher
 * priority than any look without one (the engine takes the highest matching priority). The
 * bonus is larger than the whole range the field offers (-100..100) plus the old, unbounded
 * numbers people typed, so a boosted look's number can be told from a plain one: a priority this
 * high (see `isBoosted` in look-weight) came from the editor, a lower one is the look's own.
 */
export const PLATFORM_PRIORITY_BONUS = 1000
export function priorityFor(c: Condition | null, base: number): number {
  return onlyOn(c) ? base + PLATFORM_PRIORITY_BONUS : base
}
