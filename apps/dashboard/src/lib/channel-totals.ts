import { useNow, useResource } from './hooks'
import { useLive } from './store'

/**
 * The follower and subscriber totals of the connected channels. Read again every `everyMs`, when a
 * new event arrives (a follow or a subscriber moves a number at once) and when a platform
 * connects or drops. The engine keeps its own polling slow and cheap; this only reads what it holds.
 */
export function useChannelTotals(everyMs = 20_000, enabled = true) {
  const tick = useNow(everyMs)
  const lastEvent = useLive((s) => s.events.at(-1)?.id ?? null)
  const platforms = useLive((s) =>
    (['twitch', 'youtube', 'kick'] as const).map((p) => s.connectors?.[p]?.state ?? '').join(),
  )
  return useResource((c) => c.channelTotals(), [tick, lastEvent, platforms], { enabled })
}
