// Ferrocast voices in the demo, like the engine and relay (`crates/engine/src/speech/cloud.rs`,
// `crates/relay/src/tts`): listed only with Pro and the feature, 402 / 404 when picking, the
// month's characters counted per preview (each voice's preview once), and the demo's chime
// standing in for the audio (the demo can't reach Google).

import type { ProView } from '../../pro'
import type { TtsVoice } from '../../types'
import {
  CLOUD_TTS_MAX_CHARS,
  CLOUD_TTS_MONTHLY_CHARS,
  isCloudVoice,
  isLocalNeuralVoice,
  type CloudVoice,
  type TtsCloudView,
  type TtsLocalModelState,
  type TtsLocalModelStatus,
  type TtsPreview,
  type TtsVoiceItem,
} from '../../tts-voices'
import { chimeDataUrl } from '../chime'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type Routed } from './host'

/** The local neural voices installed with the Kokoro pack. */
export const DEMO_LOCAL_VOICES: (CloudVoice & { local: true; unlimited: true })[] = [
  {
    id: 'local:kokoro:hf_alpha',
    name: 'Hindi, female (Local Neural)',
    language: 'hi-IN',
    gender: 'female',
    family: 'Kokoro',
    local: true,
    unlimited: true,
  },
  {
    id: 'local:kokoro:hm_omega',
    name: 'Hindi, male (Local Neural)',
    language: 'hi-IN',
    gender: 'male',
    family: 'Kokoro',
    local: true,
    unlimited: true,
  },
  {
    id: 'local:kokoro:af_heart',
    name: 'English, female (Local Neural)',
    language: 'en-US',
    gender: 'female',
    family: 'Kokoro',
    local: true,
    unlimited: true,
  },
  {
    id: 'local:kokoro:am_michael',
    name: 'English, male (Local Neural)',
    language: 'en-US',
    gender: 'male',
    family: 'Kokoro',
    local: true,
    unlimited: true,
  },
]

/** The relay's curated list (`crates/relay/src/tts/google.rs`). */
export const DEMO_CLOUD_VOICES: CloudVoice[] = [
  ['hi-IN-Neural2-A', 'hi-IN', 'female'],
  ['hi-IN-Neural2-B', 'hi-IN', 'male'],
  ['hi-IN-Wavenet-D', 'hi-IN', 'female'],
  ['hi-IN-Wavenet-C', 'hi-IN', 'male'],
  ['en-IN-Neural2-A', 'en-IN', 'female'],
  ['en-IN-Neural2-B', 'en-IN', 'male'],
  ['en-IN-Wavenet-D', 'en-IN', 'female'],
  ['en-IN-Wavenet-C', 'en-IN', 'male'],
  ['en-US-Neural2-F', 'en-US', 'female'],
  ['en-US-Neural2-D', 'en-US', 'male'],
].map(([name, language, gender]) => {
  const family = name!.includes('Neural2') ? 'Neural2' : 'WaveNet'
  const lang =
    language === 'hi-IN' ? 'Hindi' : language === 'en-IN' ? 'Indian English' : 'US English'
  return {
    id: `google:${name}`,
    name: `${lang}, ${gender} (${family})`,
    language: language!,
    gender: gender!,
    family,
  }
})

/** What a month looks like in the demo: some characters already used. */
export const DEMO_TTS_USED = 4_120

function sample(language: string): string {
  return language.startsWith('hi')
    ? 'आशा, टिप के लिए शुक्रिया! आपके मैसेज ऐसे सुनाई देंगे।'
    : 'Thanks for the tip, Asha! This is how your messages will sound.'
}

export class DemoTtsVoices implements DemoFeature {
  private voice: string | null = null
  private used = DEMO_TTS_USED
  private resting = false
  private localInstalled = false
  private localAvailable = true
  private localState: TtsLocalModelState = { state: 'missing' }
  private lastFallback: string | null = null
  private lastFallbackTier: 'local' | 'system' | null = null
  private previews = new Map<string, string>()
  private n = 0

  constructor(
    private readonly pro: () => ProView,
    /** This computer's voices (free). */
    private readonly system: () => TtsVoice[],
    /** The system voice picked in the TTS settings (the backup). */
    private readonly systemVoice: () => string,
  ) {}

  /** Tests: the relay's monthly cap for everyone reached, the month's characters set, or local model state. */
  setState(s: {
    resting?: boolean
    used?: number
    localInstalled?: boolean
    localAvailable?: boolean
    fallback?: string | null
    fallbackTier?: 'local' | 'system' | null
  }): void {
    if (s.resting !== undefined) this.resting = s.resting
    if (s.used !== undefined) this.used = s.used
    if (s.localAvailable !== undefined) this.localAvailable = s.localAvailable
    if (s.fallback !== undefined) this.lastFallback = s.fallback
    if (s.fallbackTier !== undefined) this.lastFallbackTier = s.fallbackTier
    if (s.localInstalled !== undefined) {
      this.localInstalled = s.localInstalled
      this.localState = s.localInstalled ? { state: 'ready' } : { state: 'missing' }
    }
  }

  private available(): boolean {
    const p = this.pro()
    return p.active && p.features.tts
  }

  private resetAt(): number {
    const d = new Date()
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
  }

  private localModelView(): TtsLocalModelStatus {
    return {
      id: 'kokoro-v1-q8',
      label: 'Ferrocast Local Voices (Kokoro)',
      mb: 110,
      installed: this.localInstalled,
      available: this.localInstalled || this.localAvailable,
      ...(this.localInstalled ? { state: 'ready' as const } : this.localState),
    }
  }

  private view(): TtsCloudView {
    const on = this.available()
    return clone({
      voice: this.voice,
      available: on,
      resting: on && this.resting,
      usage: on
        ? { used: this.used, limit: CLOUD_TTS_MONTHLY_CHARS, reset_at: this.resetAt() }
        : null,
      fallback: this.lastFallback,
      ...(this.lastFallbackTier ? { fallback_tier: this.lastFallbackTier } : {}),
      max_chars: CLOUD_TTS_MAX_CHARS,
      voices: on ? DEMO_CLOUD_VOICES : [],
      local_model: this.localModelView(),
    })
  }

  private known(id: string): CloudVoice {
    const v = DEMO_CLOUD_VOICES.find((x) => x.id === id)
    if (!v)
      throw new HttpError(
        404,
        'voice_not_found',
        'That Ferrocast voice doesn’t exist.',
        'Pick one from the list again.',
      )
    return v
  }

  private knownLocal(id: string): CloudVoice {
    const v = DEMO_LOCAL_VOICES.find((x) => x.id === id)
    if (!v)
      throw new HttpError(
        404,
        'voice_not_found',
        'That Ferrocast local voice doesn’t exist.',
        'Pick one from the list again.',
      )
    return v
  }

  private matchLocal(language: string, gender: string): CloudVoice {
    const wantHi = language.toLowerCase().startsWith('hi')
    const wantMale = gender.toLowerCase() === 'male'
    return (
      DEMO_LOCAL_VOICES.find(
        (v) =>
          v.language.toLowerCase().startsWith(wantHi ? 'hi' : 'en') &&
          v.gender === (wantMale ? 'male' : 'female'),
      ) ?? DEMO_LOCAL_VOICES[0]!
    )
  }

  private preview(body: unknown): TtsPreview {
    const b = requireObj(body)
    const asked = typeof b.voice === 'string' && b.voice.trim() ? b.voice.trim() : null
    const voice = asked ?? this.voice ?? (this.systemVoice() || null)
    const fallback = this.systemVoice() || null
    if (isLocalNeuralVoice(voice)) {
      const lv = this.knownLocal(voice!)
      const why = !this.pro().active
        ? 'Ferrocast local voices are part of Pro, and Pro isn’t active on this PC.'
        : !this.localInstalled
          ? 'Local neural voice model isn’t installed.'
          : null
      if (why) {
        return {
          media_id: `mprev${++this.n}`,
          url: chimeDataUrl(),
          voice: fallback,
          cloud: false,
          local: false,
          notice: why,
        }
      }
      return {
        media_id: `mprev${++this.n}`,
        url: chimeDataUrl(),
        voice: lv.id,
        cloud: false,
        local: true,
        notice: null,
      }
    }
    if (!isCloudVoice(voice)) {
      return {
        media_id: `mprev${++this.n}`,
        url: chimeDataUrl(),
        voice,
        cloud: false,
        local: false,
        notice: null,
      }
    }
    const v = this.known(voice!)
    const why = !this.available()
      ? 'Ferrocast voices are part of Pro, and Pro isn’t active on this PC.'
      : this.resting
        ? 'Ferrocast voices are resting until next month.'
        : null
    if (why) {
      if (this.pro().active && this.localInstalled && this.resting) {
        const localMatch = this.matchLocal(v.language, v.gender)
        return {
          media_id: `mprev${++this.n}`,
          url: chimeDataUrl(),
          voice: localMatch.id,
          cloud: false,
          local: true,
          notice: 'Monthly cloud limit reached. Using your installed local Pro voice.',
        }
      }
      return {
        media_id: `mprev${++this.n}`,
        url: chimeDataUrl(),
        voice: fallback,
        cloud: false,
        local: false,
        notice: why,
      }
    }
    const cached = this.previews.get(v.id)
    if (cached)
      return {
        media_id: cached,
        url: chimeDataUrl(),
        voice: v.id,
        cloud: true,
        local: false,
        notice: null,
      }
    const line = [...sample(v.language)].length
    if (this.used + line > CLOUD_TTS_MONTHLY_CHARS) {
      if (this.pro().active && this.localInstalled) {
        const localMatch = this.matchLocal(v.language, v.gender)
        return {
          media_id: `mprev${++this.n}`,
          url: chimeDataUrl(),
          voice: localMatch.id,
          cloud: false,
          local: true,
          notice: 'Monthly cloud limit reached. Using your installed local Pro voice.',
        }
      }
      return {
        media_id: `mprev${++this.n}`,
        url: chimeDataUrl(),
        voice: fallback,
        cloud: false,
        local: false,
        notice: 'You’ve used this month’s Ferrocast voice characters.',
      }
    }
    this.used += line
    const id = `mprev${++this.n}`
    this.previews.set(v.id, id)
    return {
      media_id: id,
      url: chimeDataUrl(),
      voice: v.id,
      cloud: true,
      local: false,
      notice: null,
    }
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (seg[0] !== 'tts') return NOT_MINE
    const sub = seg[1]
    if (seg.length === 2 && sub === 'voices' && method === 'GET') {
      const list: TtsVoiceItem[] = clone(this.system()).map((v) => ({ ...v, pro: false }))
      if (this.available()) {
        for (const v of DEMO_CLOUD_VOICES)
          list.push({ ...v, pro: true, local: false, unlimited: false })
      }
      if (this.pro().active && this.localInstalled) {
        for (const v of DEMO_LOCAL_VOICES) list.push({ ...v, pro: true })
      }
      return list
    }
    if (seg.length === 2 && sub === 'cloud') {
      if (method === 'GET') return this.view()
      if (method === 'PUT') {
        const b = requireObj(body)
        if (b.voice !== null && typeof b.voice !== 'string')
          throw new HttpError(400, 'invalid', 'voice: a Ferrocast voice id or null.')
        const voice = typeof b.voice === 'string' && b.voice.trim() ? b.voice.trim() : null
        if (voice) {
          if (isLocalNeuralVoice(voice)) {
            if (!this.pro().active)
              throw new HttpError(
                402,
                'pro_required',
                'Local neural voices are part of Ferrocast Pro.',
                'See Settings › Account and Pro. The voices on this computer stay free.',
              )
            this.knownLocal(voice)
            if (!this.localInstalled)
              throw new HttpError(
                409,
                'model_not_installed',
                'Local neural voices aren’t installed yet.',
                'Install the local voice pack first in Settings › Voices and TTS.',
              )
          } else {
            if (!this.available())
              throw new HttpError(
                402,
                'pro_required',
                'This runs on Ferrocast’s servers and is part of Pro.',
                'See Settings › Account and Pro. The voices on this computer stay free.',
              )
            this.known(voice)
          }
        }
        this.voice = voice
        return this.view()
      }
    }
    if (seg.length === 2 && sub === 'preview' && method === 'POST') return this.preview(body)
    if (seg.length === 2 && sub === 'local-model') {
      if (method === 'GET') return this.localModelView()
      if (method === 'DELETE') {
        this.localInstalled = false
        this.localState = { state: 'missing' }
        return this.localModelView()
      }
    }
    if (seg.length === 3 && sub === 'local-model' && seg[2] === 'install' && method === 'POST') {
      if (!this.pro().active)
        throw new HttpError(
          402,
          'pro_required',
          'Local neural voices are part of Ferrocast Pro.',
          'See Settings › Account and Pro. The voices on this computer stay free.',
        )
      this.localInstalled = true
      this.localState = { state: 'ready' }
      return this.localModelView()
    }
    return NOT_MINE
  }
}
