// Looks the older Alerts editor saved per platform (`platform_events`). The stream checks that
// map before the design's own event list, so a look there hides an edit made in the list. The
// editor shows one list, so these are moved into it as looks limited to their platform (the same
// "Only on" a look can have), which plays the same way.

import { looksFor, MAX_VARIATIONS, type AlertDesign, type DesignVariation } from '@ferrocast/api'
import { priorityFor, withPlatform } from './event-platforms'

type Chat = 'twitch' | 'youtube' | 'kick'
const isChat = (p: string): p is Chat => p === 'twitch' || p === 'youtube' || p === 'kick'

/** How many looks sit in the per-platform map. */
export function platformLookCount(d: AlertDesign): number {
  let n = 0
  for (const events of Object.values(d.content.platform_events ?? {}))
    for (const looks of Object.values(events ?? {})) n += looks?.variations.length ?? 0
  return n
}

/** The longest look id the design file accepts. */
const MAX_ID = 64

/** `base` plus `suffix`, cut to the id limit (the suffix kept whole) and not one already taken. */
function freeId(base: string, suffix: string, taken: Set<string>): string {
  let tail = suffix
  for (;;) {
    const id = base.slice(0, Math.max(1, MAX_ID - tail.length)) + tail
    if (!taken.has(id)) return id
    tail += 'x'
  }
}

export function mergePlatformLooks(d: AlertDesign): { design: AlertDesign; merged: number } {
  if (platformLookCount(d) === 0) return { design: d, merged: 0 }
  const events = structuredClone(d.content.events)
  // What could not move (the event would pass the look limit) stays where it was.
  const left: NonNullable<AlertDesign['content']['platform_events']> = {}
  let merged = 0
  for (const [platform, byEvent] of Object.entries(d.content.platform_events ?? {})) {
    for (const [key, looks] of Object.entries(byEvent ?? {})) {
      if (!looks || looks.variations.length === 0) continue
      const k = key as keyof typeof events
      // An event with no look of its own keeps its plainer look for the other platforms.
      const own: DesignVariation[] =
        events[k]?.variations ??
        structuredClone(looksFor(d, k)).map((v, i) => ({ ...v, id: `${k}-${i}` }))
      // The tip page is the only source of tips, so its looks are the event's looks.
      const kept = isChat(platform) ? own : []
      if (kept.length + looks.variations.length > MAX_VARIATIONS) {
        const l = left as Record<string, Record<string, typeof looks>>
        ;(l[platform] ??= {})[key] = looks
        continue
      }
      const taken = new Set(kept.map((v) => v.id))
      for (const v of structuredClone(looks.variations)) {
        const condition = isChat(platform) ? withPlatform(v.condition, platform) : v.condition
        const id = freeId(v.id, `-${platform}`, taken)
        taken.add(id)
        kept.push({ ...v, id, condition, priority: priorityFor(condition, v.priority) })
      }
      events[k] = { variations: kept }
      merged += looks.variations.length
    }
  }
  const { platform_events: _gone, ...content } = d.content
  const rest = Object.keys(left).length > 0 ? { platform_events: left } : {}
  return { design: { ...d, content: { ...content, events, ...rest } }, merged }
}
