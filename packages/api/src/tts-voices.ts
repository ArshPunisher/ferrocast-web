// Ferrocast voices (Pro, API.md §9.4): Google Cloud voices read through the relay. Only lines
// that passed the local TTS rules are sent; the system voice stays as the backup and reads
// whenever a Ferrocast voice can't (Pro lapsed, relay down or slow, month used up).

import type { FerroClient } from './client'
import type { ChatTtsConfig, TtsVoice } from './types'

export const DEFAULT_CHAT_TTS: ChatTtsConfig = {
  enabled: false,
  mode: 'subs_mods',
  command: '!tts',
  cooldown_s: 15,
  global_cooldown_s: 3,
  queue_limit: 5,
  max_chars: 160,
  skip_links: true,
  skip_emote_spam: true,
}

export const CHAT_TTS_LIMITS = {
  cooldown_s: [0, 300] as const,
  global_cooldown_s: [0, 60] as const,
  queue_limit: [1, 20] as const,
  max_chars: [10, 300] as const,
}

export function validateChatTts(cfg: ChatTtsConfig): Partial<Record<keyof ChatTtsConfig, string>> {
  const err: Partial<Record<keyof ChatTtsConfig, string>> = {}
  const cmd = cfg.command.trim()
  if (!/^![a-zA-Z0-9_-]{1,19}$/.test(cmd)) {
    err.command = 'Start with ! followed by 1 to 19 letters, numbers, - or _.'
  }
  if (!Number.isInteger(cfg.cooldown_s) || cfg.cooldown_s < 0 || cfg.cooldown_s > 300) {
    err.cooldown_s = 'Enter 0 to 300 seconds.'
  }
  if (
    !Number.isInteger(cfg.global_cooldown_s) ||
    cfg.global_cooldown_s < 0 ||
    cfg.global_cooldown_s > 60
  ) {
    err.global_cooldown_s = 'Enter 0 to 60 seconds.'
  }
  if (!Number.isInteger(cfg.queue_limit) || cfg.queue_limit < 1 || cfg.queue_limit > 20) {
    err.queue_limit = 'Enter 1 to 20 messages.'
  }
  if (!Number.isInteger(cfg.max_chars) || cfg.max_chars < 10 || cfg.max_chars > 300) {
    err.max_chars = 'Enter 10 to 300 characters.'
  }
  return err
}

/** Ferrocast cloud voice ids start with their provider. */
export const CLOUD_VOICE_PREFIX = 'google:'
/** Ferrocast local neural voice ids start with `local:`. */
export const LOCAL_NEURAL_VOICE_PREFIX = 'local:'
/** The relay reads up to this many characters per line. */
export const CLOUD_TTS_MAX_CHARS = 300
/** Characters per subscription per month. */
export const CLOUD_TTS_MONTHLY_CHARS = 20_000

export interface CloudVoice {
  id: string
  name: string
  /** BCP 47: `hi-IN`, `en-IN`, `en-US`. */
  language: string
  gender: string
  /** `Neural2`, `WaveNet`. */
  family: string
}

export interface CloudTtsUsage {
  used: number
  limit: number
  /** When the month starts again (ms, UTC). */
  reset_at: number
}

export type TtsLocalModelState =
  | { state: 'ready' }
  | { state: 'missing' }
  | { state: 'downloading'; percent: number }
  | { state: 'failed'; reason: string }

export type TtsLocalModelStatus = {
  id: string
  label: string
  mb: number
  installed: boolean
  /** True when the local neural voice pack can be installed or used on this build. */
  available?: boolean
} & TtsLocalModelState

/** `GET /api/v1/tts/cloud`. */
export interface TtsCloudView {
  /** The Ferrocast voice that reads alerts; `null`: the system voice does. */
  voice: string | null
  /** Pro is active and the relay has Ferrocast voices. */
  available: boolean
  /** The relay's monthly cap for everyone is reached: back on the 1st. */
  resting: boolean
  usage: CloudTtsUsage | null
  /** Why the last line used a fallback voice, until a Ferrocast cloud voice works again. */
  fallback: string | null
  /** Which tier handled `fallback`: `'local'` (installed Pro local voice) or `'system'` (OS voice). */
  fallback_tier?: 'local' | 'system' | null
  max_chars: number
  voices: CloudVoice[]
  /** On-disk status of the optional local neural TTS model (Pro). */
  local_model?: TtsLocalModelStatus
}

/** `POST /api/v1/tts/preview`. */
export interface TtsPreview {
  media_id: string
  /** `/api/v1/media/<id>` from the engine (add the session with `client.mediaUrl`), or a data URL in the demo. */
  url: string
  voice: string | null
  cloud: boolean
  local?: boolean
  notice: string | null
}

export type TtsVoiceItem = TtsVoice & {
  local?: boolean
  unlimited?: boolean
}

export function isCloudVoice(id: string | null | undefined): boolean {
  return !!id && id.startsWith(CLOUD_VOICE_PREFIX)
}

export function isLocalNeuralVoice(id: string | null | undefined): boolean {
  return !!id && id.startsWith(LOCAL_NEURAL_VOICE_PREFIX)
}

export function isFerrocastVoice(id: string | null | undefined): boolean {
  return isCloudVoice(id) || isLocalNeuralVoice(id)
}

const LANG_ORDER = ['hi-IN', 'en-IN']

/** Ferrocast voices for the picker: Hindi, then Indian English, then the rest, keeping the relay's order within each. */
export function orderCloudVoices<T extends { language: string }>(voices: readonly T[]): T[] {
  const rank = (l: string) => {
    const i = LANG_ORDER.indexOf(l)
    return i === -1 ? LANG_ORDER.length : i
  }
  return voices
    .map((v, i) => ({ v, i }))
    .sort((a, b) => rank(a.v.language) - rank(b.v.language) || a.i - b.i)
    .map((x) => x.v)
}

/** System voices, Ferrocast cloud voices, and installed local neural voices from `GET /api/v1/tts/voices`. */
export function splitVoices(list: readonly TtsVoiceItem[]): {
  system: TtsVoiceItem[]
  cloud: TtsVoiceItem[]
  local: TtsVoiceItem[]
} {
  return {
    system: list.filter((v) => !v.pro && !isFerrocastVoice(v.id)),
    cloud: orderCloudVoices(
      list.filter((v) => (v.pro || isCloudVoice(v.id)) && !v.local && !isLocalNeuralVoice(v.id)),
    ),
    local: orderCloudVoices(list.filter((v) => !!v.local || isLocalNeuralVoice(v.id))),
  }
}

/** "4,120 of 20,000 characters this month". */
export function cloudUsageLine(u: CloudTtsUsage): string {
  const n = (x: number) => Math.max(0, Math.trunc(x)).toLocaleString('en-US')
  return `${n(u.used)} of ${n(u.limit)} characters this month`
}

/** Share of the month used, 0 to 1. */
export function cloudUsageShare(u: CloudTtsUsage): number {
  return u.limit > 0 ? Math.min(1, Math.max(0, u.used / u.limit)) : 1
}

/** Ferrocast voices' routes on a dashboard client. */
export function ttsVoicesApi(c: FerroClient) {
  return {
    cloud: () => c.request<TtsCloudView>('GET', '/api/v1/tts/cloud'),
    setCloud: (voice: string | null) =>
      c.request<TtsCloudView>('PUT', '/api/v1/tts/cloud', { voice }),
    /** A short sample line in `voice` (default: what alerts use), through the same path as alerts. */
    preview: (voice?: string) =>
      c.request<TtsPreview>('POST', '/api/v1/tts/preview', voice ? { voice } : {}),
    localModel: () => c.request<TtsLocalModelStatus>('GET', '/api/v1/tts/local-model'),
    installLocalModel: () =>
      c.request<TtsLocalModelStatus>('POST', '/api/v1/tts/local-model/install', {}),
    removeLocalModel: () => c.request<TtsLocalModelStatus>('DELETE', '/api/v1/tts/local-model'),
  }
}
