// What a Counter widget adds up, and what to tell people about each number. Shared by the overlay
// that draws it and the dashboard that sets it up, so both always agree on the sum.

import { PLATFORM_LABEL } from './format'
import type {
  ChannelTotal,
  ChannelTotals,
  ChatPlatform,
  CounterConfig,
  CounterLook,
  CounterMotion,
  CounterPreset,
  TotalMetric,
} from './types'

export const COUNTER_PLATFORMS: readonly ChatPlatform[] = ['twitch', 'youtube', 'kick']
export const COUNTER_PRESETS: readonly CounterPreset[] = ['followers', 'paid_subs', 'custom']
export const COUNTER_LOOKS: readonly CounterLook[] = [
  'big_number',
  'compact_pill',
  'flip',
  'per_platform',
]
export const COUNTER_MOTIONS: readonly CounterMotion[] = ['roll', 'pop', 'none']
export const COUNTER_METRICS: readonly TotalMetric[] = ['followers', 'paid_subs']
export const COUNTER_MAX_GOAL = 100_000_000

/** Which (platform, total) pairs exist: YouTube has no paid-subscriber total a channel can read. */
export function hasTotal(platform: ChatPlatform, metric: TotalMetric): boolean {
  return platform !== 'youtube' || metric === 'followers'
}

export interface CounterSource {
  platform: ChatPlatform
  metric: TotalMetric
}

const only = <T>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback

export function counterPreset(cfg: Partial<CounterConfig> | undefined): CounterPreset {
  return only(cfg?.preset, COUNTER_PRESETS, 'followers')
}
export function counterLook(cfg: Partial<CounterConfig> | undefined): CounterLook {
  return only(cfg?.look, COUNTER_LOOKS, 'big_number')
}
export function counterMotion(cfg: Partial<CounterConfig> | undefined): CounterMotion {
  return only(cfg?.motion, COUNTER_MOTIONS, 'roll')
}

/** A list from the config: only known entries, no repeats; `fallback` when empty or missing. */
function pickList<T>(v: unknown, allowed: readonly T[], fallback: readonly T[]): T[] {
  if (!Array.isArray(v)) return [...fallback]
  const out = allowed.filter((a) => v.includes(a))
  return out.length ? out : [...fallback]
}

/** The totals a counter adds up: followers (Twitch, Kick, YouTube subscribers), paid subs
 *  (Twitch, Kick), or a custom mix of platforms and totals. */
export function counterSources(cfg: Partial<CounterConfig> | undefined): CounterSource[] {
  const preset = counterPreset(cfg)
  const platforms =
    preset === 'custom'
      ? pickList(cfg?.platforms, COUNTER_PLATFORMS, COUNTER_PLATFORMS)
      : COUNTER_PLATFORMS
  const metrics: readonly TotalMetric[] =
    preset === 'followers'
      ? ['followers']
      : preset === 'paid_subs'
        ? ['paid_subs']
        : pickList(cfg?.metrics, COUNTER_METRICS, ['followers'])
  const out: CounterSource[] = []
  for (const platform of platforms)
    for (const metric of metrics) if (hasTotal(platform, metric)) out.push({ platform, metric })
  return out
}

export function defaultCounterLabel(preset: CounterPreset): string {
  return preset === 'followers' ? 'Followers' : preset === 'paid_subs' ? 'Subscribers' : 'Community'
}

/** The label to show: the streamer's own, "" for none, else the preset's. */
export function counterLabel(cfg: Partial<CounterConfig> | undefined): string {
  return typeof cfg?.label === 'string' ? cfg.label : defaultCounterLabel(counterPreset(cfg))
}

export interface CounterPart {
  platform: ChatPlatform
  /** Added up over the counter's totals for this platform; null when none has a number. */
  value: number | null
  entries: Partial<Record<TotalMetric, ChannelTotal>>
}

export interface CounterReading {
  /** The sum, or null when no platform gave a number (nothing connected, all hidden). */
  total: number | null
  parts: CounterPart[]
}

/** A number counts when the platform gave one (an `error` keeps the last good number). */
const counts = (t: ChannelTotal | undefined): t is ChannelTotal & { value: number } =>
  !!t && typeof t.value === 'number' && Number.isFinite(t.value) && t.value >= 0

export function readCounter(
  cfg: Partial<CounterConfig> | undefined,
  totals: ChannelTotals | null | undefined,
): CounterReading {
  const sources = counterSources(cfg)
  const parts: CounterPart[] = []
  for (const platform of COUNTER_PLATFORMS) {
    const mine = sources.filter((s) => s.platform === platform)
    if (!mine.length) continue
    const have = totals?.[platform]
    // A platform that isn't connected isn't in the totals at all: it has no part.
    if (!have) continue
    let value: number | null = null
    const entries: CounterPart['entries'] = {}
    for (const { metric } of mine) {
      const t = have[metric]
      if (!t) continue
      entries[metric] = t
      if (counts(t)) value = (value ?? 0) + t.value
    }
    parts.push({ platform, value, entries })
  }
  const nums = parts.flatMap((p) => (p.value === null ? [] : [p.value]))
  return { total: nums.length ? nums.reduce((a, b) => a + b, 0) : null, parts }
}

export interface CounterNote {
  platform: ChatPlatform
  /** `info` explains a number; `warn` says one is missing or old. */
  level: 'info' | 'warn'
  text: string
}

const METRIC_WORD: Record<TotalMetric, string> = { followers: 'followers', paid_subs: 'subs' }

/** What to tell the streamer about each number: plain, short. Editor only, never on stream. */
export function counterNotes(
  cfg: Partial<CounterConfig> | undefined,
  totals: ChannelTotals | null | undefined,
): CounterNote[] {
  const notes: CounterNote[] = []
  // No answer yet (loading, or a page that gets no totals): nothing is known, so nothing is said.
  if (!totals) return notes
  const sources = counterSources(cfg)
  for (const platform of COUNTER_PLATFORMS) {
    const mine = sources.filter((s) => s.platform === platform)
    if (!mine.length) continue
    const name = PLATFORM_LABEL[platform]
    const have = totals?.[platform]
    if (!have) {
      notes.push({ platform, level: 'warn', text: `${name} isn’t connected.` })
      continue
    }
    for (const { metric } of mine) {
      const t = have[metric]
      if (!t) continue
      const word = METRIC_WORD[metric]
      if (t.status === 'hidden') {
        notes.push({ platform, level: 'warn', text: `${name} hides this count.` })
      } else if (t.status === 'unavailable') {
        notes.push({
          platform,
          level: 'warn',
          text:
            t.reason === 'needs_affiliate'
              ? `${name} ${word} need Affiliate or Partner.`
              : `${name} doesn’t give this number.`,
        })
      } else if (t.status === 'error') {
        const reconnect = t.reason === 'reconnect'
        notes.push({
          platform,
          level: 'warn',
          text: reconnect
            ? `Reconnect ${name} to read this.`
            : t.value === null
              ? `Couldn’t reach ${name}.`
              : `Couldn’t reach ${name}: showing the last number.`,
        })
      } else {
        if (t.rounded) notes.push({ platform, level: 'info', text: `${name} rounds big numbers.` })
        if (t.since_connected)
          notes.push({ platform, level: 'info', text: `${name} ${word}: counted since connected.` })
      }
    }
  }
  return notes
}
