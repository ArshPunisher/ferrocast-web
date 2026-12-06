// Looks the older Alerts editor saved per platform (`platform_events`). The stream checks that
// map before the design's own event list, so a look there hides an edit made in the list. The
// editor shows one list, so these are moved into it as looks limited to their platform (the same
// "Only on" a look can have), which plays the same way.

import { looksFor, type AlertDesign, type DesignVariation } from '@ferrocast/api'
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

export function mergePlatformLooks(d: AlertDesign): { design: AlertDesign; merged: number } {
  const merged = platformLookCount(d)
  if (merged === 0) return { design: d, merged: 0 }
  const events = structuredClone(d.content.events)
  for (const [platform, byEvent] of Object.entries(d.content.platform_events ?? {})) {
    for (const [key, looks] of Object.entries(byEvent ?? {})) {
      if (!looks) continue
      const k = key as keyof typeof events
      // An event with no look of its own keeps its plainer look for the other platforms.
      const own: DesignVariation[] =
        events[k]?.variations ??
        structuredClone(looksFor(d, k)).map((v, i) => ({ ...v, id: `${k}-${i}` }))
      // The tip page is the only source of tips, so its looks are the event's looks.
      if (!isChat(platform)) own.length = 0
      const taken = new Set(own.map((v) => v.id))
      for (const v of structuredClone(looks.variations)) {
        const condition = isChat(platform) ? withPlatform(v.condition, platform) : v.condition
        let id = `${v.id}-${platform}`
        while (taken.has(id)) id = `${id}x`
        taken.add(id)
        own.push({ ...v, id, condition, priority: priorityFor(condition, v.priority) })
      }
      events[k] = { variations: own }
    }
  }
  const { platform_events: _gone, ...content } = d.content
  return { design: { ...d, content: { ...content, events } }, merged }
}
