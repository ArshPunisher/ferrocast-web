// One-click studio audio channel strip presets built on Ferrocast's existing DSP filters.
// Every preset skips filters already present on the source and rolls back cleanly on failure.

import type { EngineAudio, EngineFilter, NewEngineSource } from '@ferrocast/api'
import { MIC_KINDS, NOISE_KINDS, freeName } from './cleanmic'
import type { EngineApi } from './common'

export type ChannelStripId = 'clean_voice' | 'duck_under_mic' | 'late_night_mic'

export interface ChannelStripMeta {
  id: ChannelStripId
  label: string
  description: string
  audience: 'mic' | 'other'
}

export const CHANNEL_STRIPS: readonly ChannelStripMeta[] = [
  {
    id: 'clean_voice',
    label: 'Clean Voice',
    description: 'Noise removal, voice gate, leveling, and ceiling',
    audience: 'mic',
  },
  {
    id: 'late_night_mic',
    label: 'Late-Night Mic',
    description: 'Gentle boost for quiet speech with soft ceiling',
    audience: 'mic',
  },
  {
    id: 'duck_under_mic',
    label: 'Duck under voice',
    description: 'Lowers this sound automatically while you speak',
    audience: 'other',
  },
]

export const DUCK_FILTER_NAME = 'Duck under voice'

/** True when an audio source is explicitly marked as a mic or uses a microphone capture kind. */
export function isMicAudio(audio: Pick<EngineAudio, 'kind' | 'mic'>): boolean {
  return audio.mic === true || MIC_KINDS.has(audio.kind)
}

/** Finds the primary microphone name, preferring sources marked `mic: true`, excluding `excludeName`. */
export function findPrimaryMic(
  audioList: readonly EngineAudio[],
  excludeName?: string,
): string | null {
  const candidates = audioList.filter((a) => a.name !== excludeName)
  const explicit = candidates.find((a) => a.mic === true)
  if (explicit) return explicit.name
  const byKind = candidates.find((a) => MIC_KINDS.has(a.kind))
  return byKind?.name ?? null
}

const GATE_OR_EXPANDER = new Set(['noise_gate_filter', 'expander_filter'])
const COMP_KINDS = new Set(['compressor_filter', 'upward_compressor_filter'])

function voicePresetFilters(
  existingKinds: readonly string[],
  id: 'clean_voice' | 'late_night_mic',
): NewEngineSource[] {
  const late = id === 'late_night_mic'
  const out: NewEngineSource[] = []

  if (!existingKinds.some((k) => NOISE_KINDS.has(k))) {
    out.push({
      kind: 'noise_suppress_filter_v2',
      name: 'Remove background noise',
      settings: { method: 'rnnoise' },
    })
  }
  if (!existingKinds.some((k) => GATE_OR_EXPANDER.has(k))) {
    out.push({
      kind: 'noise_gate_filter',
      name: late ? 'Soft voice gate' : 'Voice gate',
      settings: late
        ? {
            voice_only: true,
            open_threshold: -38,
            close_threshold: -44,
            attack_time: 8,
            hold_time: 220,
            release_time: 180,
          }
        : {
            voice_only: true,
            open_threshold: -34,
            close_threshold: -40,
            attack_time: 10,
            hold_time: 180,
            release_time: 150,
          },
    })
  }
  if (!existingKinds.some((k) => COMP_KINDS.has(k))) {
    out.push({
      kind: 'compressor_filter',
      name: late ? 'Late-night boost' : 'Even out loud moments',
      settings: late
        ? { ratio: 2.5, threshold: -32, attack_time: 12, release_time: 180, output_gain: 12 }
        : { ratio: 3, threshold: -26, attack_time: 8, release_time: 150, output_gain: 9 },
    })
  }
  if (!existingKinds.includes('limiter_filter')) {
    out.push({
      kind: 'limiter_filter',
      name: 'Stop clipping',
      settings: { threshold: late ? -1.5 : -3, release_time: 60 },
    })
  }
  return out
}

export type StripPlanResult =
  { ok: true; filters: NewEngineSource[] } | { ok: false; reason: string }

/** Computes the filters needed to apply a channel strip preset without duplicating existing stages. */
export function planChannelStrip(
  id: ChannelStripId,
  opts: {
    existingKinds: readonly string[]
    existingNames?: readonly string[]
    existingFilters?: readonly Pick<EngineFilter, 'kind' | 'name'>[]
    primaryMic?: string | null
    sourceName: string
  },
): StripPlanResult {
  if (id === 'clean_voice' || id === 'late_night_mic') {
    return { ok: true, filters: voicePresetFilters(opts.existingKinds, id) }
  }

  const mic = opts.primaryMic?.trim() || null
  if (!mic || mic === opts.sourceName) {
    return {
      ok: false,
      reason: 'Add or mark a microphone first so this sound knows what to duck under.',
    }
  }
  const hasDuck = opts.existingFilters
    ? opts.existingFilters.some(
        (f) => f.kind === 'compressor_filter' && f.name === DUCK_FILTER_NAME,
      )
    : false
  if (hasDuck) {
    return { ok: true, filters: [] }
  }
  return {
    ok: true,
    filters: [
      {
        kind: 'compressor_filter',
        name: DUCK_FILTER_NAME,
        settings: {
          ratio: 4,
          threshold: -28,
          attack_time: 10,
          release_time: 260,
          output_gain: 0,
          sidechain_source: mic,
          voice_only: true,
        },
      },
    ],
  }
}

export type ApplyStripResult =
  { ok: true; added: string[]; skippedAll: boolean } | { ok: false; reason: string }

/** Applies a channel strip preset to `sourceName`, rolling back added filters in reverse order on error. */
export async function applyChannelStrip(
  api: Pick<EngineApi, 'addFilter' | 'removeFilter'>,
  sourceName: string,
  id: ChannelStripId,
  existingFilters: readonly EngineFilter[],
  audioList: readonly EngineAudio[],
): Promise<ApplyStripResult> {
  const primaryMic = findPrimaryMic(audioList, sourceName)
  const existingKinds = existingFilters.map((f) => f.kind)
  const existingNames = existingFilters.map((f) => f.name)
  const plan = planChannelStrip(id, {
    existingKinds,
    existingNames,
    existingFilters,
    primaryMic,
    sourceName,
  })
  if (!plan.ok) return plan
  if (plan.filters.length === 0) return { ok: true, added: [], skippedAll: true }

  const taken = [...existingNames]
  const added: string[] = []
  try {
    for (const f of plan.filters) {
      const name = freeName(f.name, taken)
      taken.push(name)
      await api.addFilter(sourceName, { ...f, name })
      added.push(name)
    }
    return { ok: true, added, skippedAll: false }
  } catch (e) {
    for (const name of [...added].reverse()) {
      await api.removeFilter(sourceName, name).catch(() => undefined)
    }
    throw e
  }
}
