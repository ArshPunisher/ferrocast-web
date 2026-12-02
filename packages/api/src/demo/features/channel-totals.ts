// Channel totals in the demo: believable follower and subscriber numbers per connected platform,
// with the same honesty flags as the engine (YouTube rounds, Twitch subscribers need Affiliate,
// Kick followers are counted since connected), moving when a demo follow or subscription arrives.

import type {
  ChannelTotal,
  ChannelTotals,
  ChatPlatform,
  FerroEvent,
  TotalMetric,
} from '../../types'
import { clone, NOT_MINE, type DemoFeature, type DemoHost, type Routed } from './host'

export interface ChannelTotalsHost extends DemoHost {
  /** Tells the overlays that have a counter the new numbers. */
  pushChannelTotals(totals: ChannelTotals): void
}

const ok = (value: number, extra: Partial<ChannelTotal> = {}): ChannelTotal => ({
  value,
  status: 'ok',
  rounded: false,
  since_connected: false,
  updated_at: Date.now(),
  ...extra,
})

export class DemoChannelTotals implements DemoFeature {
  private readonly all: ChannelTotals = {
    twitch: { followers: ok(1904), paid_subs: ok(87) },
    // YouTube's number is rounded (3 digits above 1,000) and it has no paid-subscriber total.
    youtube: { followers: ok(4250, { rounded: true }) },
    // Kick has no follower total: the demo counts what it saw since connected.
    kick: { followers: ok(23, { since_connected: true }), paid_subs: ok(41) },
  }

  constructor(
    private readonly host: ChannelTotalsHost,
    private readonly connected: () => ChatPlatform[],
  ) {}

  /** Only the platforms that are connected, as the engine serves them. */
  view(): ChannelTotals {
    const out: ChannelTotals = {}
    for (const p of this.connected()) {
      const t = this.all[p]
      if (t) out[p] = clone(t)
    }
    return out
  }

  route(method: string, seg: string[]): Routed {
    if (method === 'GET' && seg.length === 1 && seg[0] === 'channel-totals')
      return { totals: this.view() }
    return NOT_MINE
  }

  /** A live follow or new subscriber moves its number now (a gift batch moves it by its size). */
  onEvent(e: FerroEvent): void {
    // Only someone who just arrived: not a test button, a replay or a backfill.
    if (e.origin !== 'live') return
    const p = e.platform
    if (p !== 'twitch' && p !== 'youtube' && p !== 'kick') return
    const k = e.kind
    let metric: TotalMetric | null = null
    let by = 0
    if (k.type === 'follow') [metric, by] = ['followers', 1]
    else if (k.type === 'subscription' && !k.gifted_by && k.months <= 1)
      [metric, by] = ['paid_subs', 1]
    else if (k.type === 'gift_batch') [metric, by] = ['paid_subs', k.count]
    if (!metric) return
    const t = this.all[p]?.[metric]
    // YouTube's number is a rounded count that only changes at a poll; hidden ones don't move.
    if (!t || t.value === null || (p === 'youtube' && metric === 'followers')) return
    t.value += by
    t.updated_at = Date.now()
    this.host.pushChannelTotals(this.view())
  }
}
