// Sponsor Desk (docs/plan/CREATOR-PAGE.md): PC-only sponsor overlays, timer, and local HTML
// reports. Never open to a phone, a mod, or a producer.

import type { FerroClient } from './client'

export type SponsorLabel = 'ad' | 'sponsored' | 'paid_partnership'
export type SponsorLanguage = 'en' | 'de' | 'fr' | 'es' | 'pt' | 'it' | 'hi'
export type SponsorPosition = 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right'
export type SponsorSize = 'small' | 'medium' | 'large'
export type SponsorWaiting = 'alert' | 'oops' | 'brb' | 'offline'

export const SPONSOR_LABELS: readonly SponsorLabel[] = ['ad', 'sponsored', 'paid_partnership']
export const SPONSOR_LANGUAGES: readonly SponsorLanguage[] = [
  'en',
  'de',
  'fr',
  'es',
  'pt',
  'it',
  'hi',
]
export const SPONSOR_POSITIONS: readonly SponsorPosition[] = [
  'top_left',
  'top_right',
  'bottom_left',
  'bottom_right',
]
export const SPONSOR_SIZES: readonly SponsorSize[] = ['small', 'medium', 'large']
export const SPONSOR_WAITINGS: readonly SponsorWaiting[] = ['alert', 'oops', 'brb', 'offline']

export const SPONSOR_LABEL_NAMES: Record<SponsorLabel, string> = {
  ad: 'Ad',
  sponsored: 'Sponsored',
  paid_partnership: 'Paid partnership',
}

export const SPONSOR_LANGUAGE_NAMES: Record<SponsorLanguage, string> = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  pt: 'Português',
  it: 'Italiano',
  hi: 'हिन्दी',
}

export const SPONSOR_POSITION_NAMES: Record<SponsorPosition, string> = {
  top_left: 'Top left',
  top_right: 'Top right',
  bottom_left: 'Bottom left',
  bottom_right: 'Bottom right',
}

export const SPONSOR_SIZE_NAMES: Record<SponsorSize, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
}

export const SPONSOR_DISCLOSURE_WORDS: Record<SponsorLanguage, Record<SponsorLabel, string>> = {
  en: { ad: 'Ad', sponsored: 'Sponsored', paid_partnership: 'Paid partnership' },
  de: { ad: 'Werbung', sponsored: 'Gesponsert', paid_partnership: 'Bezahlte Partnerschaft' },
  fr: {
    ad: 'Publicité',
    sponsored: 'Sponsorisé',
    paid_partnership: 'Collaboration commerciale',
  },
  es: {
    ad: 'Publicidad',
    sponsored: 'Patrocinado',
    paid_partnership: 'Colaboración pagada',
  },
  pt: { ad: 'Publicidade', sponsored: 'Patrocinado', paid_partnership: 'Parceria paga' },
  it: {
    ad: 'Pubblicità',
    sponsored: 'Sponsorizzato',
    paid_partnership: 'Collaborazione a pagamento',
  },
  hi: {
    ad: 'विज्ञापन',
    sponsored: 'प्रायोजित',
    paid_partnership: 'सशुल्क साझेदारी',
  },
}

/** Fixed disclosure text drawn inside the sponsor picture for `language` and `label`. */
export function sponsorDisclosureText(language: SponsorLanguage, label: SponsorLabel): string {
  return SPONSOR_DISCLOSURE_WORDS[language]?.[label] ?? SPONSOR_DISCLOSURE_WORDS.en[label]
}

export const SPONSOR_LIMITS = {
  maxSponsors: 20,
  nameMax: 60,
  everyMinMin: 5,
  everyMinMax: 180,
  showSMin: 5,
  showSMax: 120,
  imageBytes: 10_000_000,
  placeWMax: 0.6,
} as const

export const SPONSOR_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** Fraction placement on the 16:9 program picture (top-left corner + width; null uses corner/size). */
export interface SponsorPlace {
  x: number
  y: number
  w: number
}

export interface Sponsor {
  id: string
  name: string
  label: SponsorLabel
  language: SponsorLanguage
  position: SponsorPosition
  size: SponsorSize
  place?: SponsorPlace | null
  every_min: number | null
  show_s: number
  enabled: boolean
  has_image: boolean
  image_version: number
}

export interface SponsorInput {
  name: string
  label: SponsorLabel
  language: SponsorLanguage
  position: SponsorPosition
  size: SponsorSize
  place?: SponsorPlace | null
  every_min: number | null
  show_s: number
  enabled: boolean
}

export interface SponsorShowing {
  id: string
  since: number
  until: number
}

export interface SponsorDue {
  id: string
  at: number
}

/** `GET /api/v1/sponsors` and the `sponsors` live frame. */
export interface SponsorsView {
  sponsors: Sponsor[]
  showing: SponsorShowing | null
  waiting: SponsorWaiting | null
  due: SponsorDue | null
}

/** `GET /api/v1/sponsors/reports` entry, newest first. */
export interface SponsorReport {
  session_id: string
  sponsor_id: string
  sponsor: string
  started_at: number
  ended_at: number | null
  shown: number
  planned: number
  seconds: Record<string, number>
}

const REPORT_PLATFORM_ORDER = ['twitch', 'youtube', 'kick', 'facebook'] as const

const REPORT_PLATFORM_NAMES: Record<string, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  facebook: 'Facebook',
}

function reportPlatformLabel(platform: string): string {
  const known = REPORT_PLATFORM_NAMES[platform.toLowerCase()]
  if (known) return known
  return platform ? platform[0]!.toUpperCase() + platform.slice(1) : platform
}

function formatPlatformReportDuration(sec: number): string {
  const whole = Math.max(0, Math.round(sec))
  if (whole >= 60) return `${Math.round(whole / 60)} min`
  return `${whole}s`
}

/** Formats per-platform sponsor screen time, e.g. `"Twitch 12 min, YouTube 11 min"`. */
export function formatSponsorReportSeconds(seconds: Record<string, number>): string {
  const entries = Object.entries(seconds).filter(
    ([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0,
  )
  if (entries.length === 0) return '0s'
  entries.sort(([a], [b]) => {
    const la = a.toLowerCase()
    const lb = b.toLowerCase()
    const ia = REPORT_PLATFORM_ORDER.indexOf(la as (typeof REPORT_PLATFORM_ORDER)[number])
    const ib = REPORT_PLATFORM_ORDER.indexOf(lb as (typeof REPORT_PLATFORM_ORDER)[number])
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return la.localeCompare(lb)
  })
  return entries
    .map(([k, v]) => `${reportPlatformLabel(k)} ${formatPlatformReportDuration(v)}`)
    .join(', ')
}

export interface SponsorProblem {
  field:
    | 'name'
    | 'label'
    | 'language'
    | 'position'
    | 'size'
    | 'place'
    | 'every_min'
    | 'show_s'
    | 'enabled'
  message: string
}

function isValidSponsorPlace(v: unknown): v is SponsorPlace {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const p = v as Record<string, unknown>
  return (
    typeof p.x === 'number' &&
    Number.isFinite(p.x) &&
    p.x >= 0 &&
    p.x <= 1 &&
    typeof p.y === 'number' &&
    Number.isFinite(p.y) &&
    p.y >= 0 &&
    p.y <= 1 &&
    typeof p.w === 'number' &&
    Number.isFinite(p.w) &&
    p.w > 0 &&
    p.w <= SPONSOR_LIMITS.placeWMax &&
    p.x + p.w <= 1.0001
  )
}

const BAD_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u061c\u2028\u2029]/g

export function cleanSponsorName(raw: string): string {
  return raw.replace(BAD_CHARS, '').trim()
}

export function sponsorNameProblem(raw: string): string | null {
  const n = Array.from(cleanSponsorName(raw)).length
  if (n < 1 || n > SPONSOR_LIMITS.nameMax) {
    return `Sponsor name must be 1 to ${SPONSOR_LIMITS.nameMax} characters.`
  }
  return null
}

export function sponsorProblem(input: SponsorInput): SponsorProblem | null {
  const nameErr = sponsorNameProblem(input.name)
  if (nameErr) return { field: 'name', message: nameErr }
  if (!SPONSOR_LABELS.includes(input.label)) {
    return { field: 'label', message: 'Pick Ad, Sponsored, or Paid partnership.' }
  }
  if (!SPONSOR_LANGUAGES.includes(input.language)) {
    return { field: 'language', message: 'Pick one of the supported languages.' }
  }
  if (!SPONSOR_POSITIONS.includes(input.position)) {
    return { field: 'position', message: 'Pick a corner position.' }
  }
  if (!SPONSOR_SIZES.includes(input.size)) {
    return { field: 'size', message: 'Pick Small, Medium, or Large.' }
  }
  if (input.place !== undefined && input.place !== null && !isValidSponsorPlace(input.place)) {
    return { field: 'place', message: 'Keep the sponsor inside the picture.' }
  }
  if (
    input.every_min !== null &&
    (!Number.isInteger(input.every_min) ||
      input.every_min < SPONSOR_LIMITS.everyMinMin ||
      input.every_min > SPONSOR_LIMITS.everyMinMax)
  ) {
    return {
      field: 'every_min',
      message: `Interval must be ${SPONSOR_LIMITS.everyMinMin} to ${SPONSOR_LIMITS.everyMinMax} minutes.`,
    }
  }
  if (
    !Number.isInteger(input.show_s) ||
    input.show_s < SPONSOR_LIMITS.showSMin ||
    input.show_s > SPONSOR_LIMITS.showSMax
  ) {
    return {
      field: 'show_s',
      message: `Duration must be ${SPONSOR_LIMITS.showSMin} to ${SPONSOR_LIMITS.showSMax} seconds.`,
    }
  }
  if (typeof input.enabled !== 'boolean') {
    return { field: 'enabled', message: 'Enabled must be on or off.' }
  }
  return null
}

/** Pre-upload image check matching the engine's 413/415/422 rules. */
export function sponsorImageProblem(file: { type: string; size: number }): string | null {
  if (!(SPONSOR_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Sponsor pictures can be PNG, JPEG or WebP.'
  }
  if (file.size > SPONSOR_LIMITS.imageBytes) {
    return `Sponsor pictures can be up to ${SPONSOR_LIMITS.imageBytes / 1_000_000} MB.`
  }
  if (file.size === 0) return 'That picture couldn’t be read.'
  return null
}

function isSponsor(v: unknown): v is Sponsor {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    SPONSOR_LABELS.includes(s.label as SponsorLabel) &&
    SPONSOR_LANGUAGES.includes(s.language as SponsorLanguage) &&
    SPONSOR_POSITIONS.includes(s.position as SponsorPosition) &&
    SPONSOR_SIZES.includes(s.size as SponsorSize) &&
    (s.place === undefined || s.place === null || isValidSponsorPlace(s.place)) &&
    (s.every_min === null || (typeof s.every_min === 'number' && Number.isInteger(s.every_min))) &&
    typeof s.show_s === 'number' &&
    Number.isInteger(s.show_s) &&
    typeof s.enabled === 'boolean' &&
    typeof s.has_image === 'boolean' &&
    typeof s.image_version === 'number' &&
    Number.isInteger(s.image_version)
  )
}

/** Runtime shape check for `sponsors` live WebSocket frames. */
export function isSponsorsView(v: unknown): v is SponsorsView {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const d = v as Record<string, unknown>
  if (!Array.isArray(d.sponsors) || !d.sponsors.every(isSponsor)) return false
  if (d.showing !== null) {
    if (typeof d.showing !== 'object' || d.showing === null || Array.isArray(d.showing))
      return false
    const sh = d.showing as Record<string, unknown>
    if (
      typeof sh.id !== 'string' ||
      typeof sh.since !== 'number' ||
      !Number.isFinite(sh.since) ||
      typeof sh.until !== 'number' ||
      !Number.isFinite(sh.until)
    ) {
      return false
    }
  }
  if (d.waiting !== null && !SPONSOR_WAITINGS.includes(d.waiting as SponsorWaiting)) return false
  if (d.due !== null) {
    if (typeof d.due !== 'object' || d.due === null || Array.isArray(d.due)) return false
    const due = d.due as Record<string, unknown>
    if (typeof due.id !== 'string' || typeof due.at !== 'number' || !Number.isFinite(due.at)) {
      return false
    }
  }
  return true
}

const enc = (s: string) => encodeURIComponent(s)

export function sponsorsApi(c: FerroClient) {
  return {
    list: () => c.request<SponsorsView>('GET', '/api/v1/sponsors'),
    create: (input: SponsorInput) => c.request<Sponsor>('POST', '/api/v1/sponsors', input),
    update: (id: string, input: SponsorInput) =>
      c.request<Sponsor>('PUT', `/api/v1/sponsors/${enc(id)}`, input),
    remove: (id: string) => c.request<void>('DELETE', `/api/v1/sponsors/${enc(id)}`),
    uploadImage: (id: string, file: Blob) =>
      c.request<Sponsor>('PUT', `/api/v1/sponsors/${enc(id)}/image`, undefined, file),
    getImage: (id: string, version?: number) =>
      c.downloadFile(
        `/api/v1/sponsors/${enc(id)}/image${version !== undefined ? `?v=${version}` : ''}`,
      ),
    showNow: (id: string) =>
      c.request<SponsorsView>('POST', `/api/v1/sponsors/${enc(id)}/show`, {}),
    hide: () => c.request<SponsorsView>('POST', '/api/v1/sponsors/hide', {}),
    reports: () => c.request<SponsorReport[]>('GET', '/api/v1/sponsors/reports'),
    downloadReport: (sessionId: string, sponsorId: string) =>
      c.downloadFile(`/api/v1/sponsors/reports/${enc(sessionId)}/${enc(sponsorId)}`),
  }
}
