// Pro Creator Page (docs/plan/CREATOR-PAGE.md): extends the public tip page with Live now,
// Next stream, Work with me, and Links. PC-only edits proxied to the relay (`/v1/pro/tips/creator`).

import type { FerroClient } from './client'
import { utf8ByteLength } from './custom-code'

export const CREATOR_LINK_PLATFORMS = [
  'twitch',
  'youtube',
  'kick',
  'instagram',
  'x',
  'tiktok',
  'discord',
  'facebook',
] as const

export type CreatorLinkPlatform = (typeof CREATOR_LINK_PLATFORMS)[number]

export const CREATOR_LINK_PLATFORM_NAMES: Record<CreatorLinkPlatform, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  instagram: 'Instagram',
  x: 'X',
  tiktok: 'TikTok',
  discord: 'Discord',
  facebook: 'Facebook',
}

export const CREATOR_LINK_HOSTS: Record<CreatorLinkPlatform, readonly string[]> = {
  twitch: ['twitch.tv'],
  youtube: ['youtube.com', 'youtu.be'],
  kick: ['kick.com'],
  instagram: ['instagram.com'],
  x: ['x.com', 'twitter.com'],
  tiktok: ['tiktok.com'],
  discord: ['discord.gg', 'discord.com'],
  facebook: ['facebook.com', 'fb.com', 'fb.gg'],
}

export const CREATOR_PAGE_LIMITS = {
  titleMax: 80,
  textMax: 600,
  contactMax: 200,
  linksMax: 6,
  urlMax: 300,
} as const

export const CREATOR_NEXT_GRACE_MS = 2 * 60 * 60 * 1000

export interface CreatorPageLinkItem {
  platform: CreatorLinkPlatform
  url: string
}

export interface CreatorPageNext {
  on: boolean
  at: string | null
  title: string
}

export interface CreatorPageWork {
  on: boolean
  text: string
  contact: string | null
}

export interface CreatorPageLinks {
  on: boolean
  items: CreatorPageLinkItem[]
}

export interface CreatorPage {
  live: boolean
  next: CreatorPageNext
  work: CreatorPageWork
  links: CreatorPageLinks
}

export const EMPTY_CREATOR_PAGE: CreatorPage = {
  live: false,
  next: { on: false, at: null, title: '' },
  work: { on: false, text: '', contact: null },
  links: { on: false, items: [] },
}

export interface CreatorPageProblem {
  field: 'next.title' | 'next.at' | 'work.text' | 'work.contact' | 'links' | 'links.url'
  index?: number
  message: string
}

const LINE_BAD_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u061c\u2028\u2029]/g

const BODY_BAD_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u061c\u2028\u2029]/g

const RFC3339_AT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?([Zz]|[+-]\d{2}:\d{2})$/
const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

function isLeapYear(y: number): boolean {
  return y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
}

function daysInMonth(y: number, m: number): number {
  switch (m) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31
    case 4:
    case 6:
    case 9:
    case 11:
      return 30
    case 2:
      return isLeapYear(y) ? 29 : 28
    default:
      return 0
  }
}

function validCalendarParts(
  y: number,
  m: number,
  d: number,
  hh: number,
  mm: number,
  ss: number,
): boolean {
  return (
    y >= 1970 &&
    y <= 2100 &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= daysInMonth(y, m) &&
    hh >= 0 &&
    hh <= 23 &&
    mm >= 0 &&
    mm <= 59 &&
    ss >= 0 &&
    ss <= 59
  )
}

/** Formats signed UTC offset minutes (`+05:30`, `-04:00`, `+00:00`). */
export function formatCreatorNextOffset(offsetMin: number): string {
  const mins = offsetMin === 0 ? 0 : Math.trunc(offsetMin)
  if (mins === 0) return '+00:00'
  const sign = mins < 0 ? '-' : '+'
  const abs = Math.abs(mins)
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
}

/** Parses an RFC 3339 `next.at` timestamp with UTC offset or `Z`, mirroring the relay. */
export function parseCreatorNextAt(
  raw: string,
): { canonical: string; ms: number; offsetMin: number } | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || s.length > 40 || s.search(LINE_BAD_CHARS) !== -1) return null
  const match = RFC3339_AT_RE.exec(s)
  if (!match) return null

  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const hh = Number(match[4])
  const mm = Number(match[5])
  const ss = Number(match[6])
  if (!validCalendarParts(y, m, d, hh, mm, ss)) return null

  const tz = match[8]!
  let offsetMin = 0
  let suffix: string
  if (tz === 'Z' || tz === 'z') {
    suffix = 'Z'
  } else {
    const sign = tz[0] === '-' ? -1 : 1
    const oh = Number(tz.slice(1, 3))
    const om = Number(tz.slice(4, 6))
    if (oh > 23 || om > 59) return null
    const rawMins = sign * (oh * 60 + om)
    offsetMin = rawMins === 0 ? 0 : rawMins
    if (offsetMin < -720 || offsetMin > 840) return null
    suffix = offsetMin === 0 ? '+00:00' : `${tz[0]}${pad2(oh)}:${pad2(om)}`
  }

  const ms = Date.UTC(y, m - 1, d, hh, mm, ss) - offsetMin * 60_000
  const canonical = `${pad4(y)}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}${suffix}`
  return { canonical, ms, offsetMin }
}

/**
 * Converts a local `YYYY-MM-DDTHH:MM` wall-time string into RFC 3339 text using the UTC offset
 * active on that chosen date (never `Z` unless explicitly preserved on saved values).
 */
export function localDateTimeToCreatorAt(
  raw: string,
  offsetForDate?: (d: Date) => number,
): string | null {
  const s = raw.trim()
  if (!s) return null
  const match = LOCAL_DATETIME_RE.exec(s)
  if (!match) return null

  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const hh = Number(match[4])
  const mm = Number(match[5])
  const ss = Number(match[6] ?? '0')
  if (!validCalendarParts(y, m, d, hh, mm, ss)) return null

  const localDate = new Date(y, m - 1, d, hh, mm, ss, 0)
  if (!offsetForDate) {
    if (
      localDate.getFullYear() !== y ||
      localDate.getMonth() !== m - 1 ||
      localDate.getDate() !== d ||
      localDate.getHours() !== hh ||
      localDate.getMinutes() !== mm ||
      localDate.getSeconds() !== ss
    ) {
      return null
    }
  }
  const rawOffset = offsetForDate ? offsetForDate(localDate) : -localDate.getTimezoneOffset()
  if (!Number.isFinite(rawOffset)) return null
  const offsetMin = rawOffset === 0 ? 0 : Math.trunc(rawOffset)
  if (offsetMin < -720 || offsetMin > 840) return null

  return `${pad4(y)}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}${formatCreatorNextOffset(offsetMin)}`
}

/** Converts an RFC 3339 `next.at` string into a `YYYY-MM-DDTHH:MM` local wall-time string. */
export function creatorNextAtToLocalInput(
  at: string | null,
  offsetForDate?: (d: Date) => number,
): string {
  if (!at) return ''
  const parsed = parseCreatorNextAt(at)
  if (!parsed) return ''
  if (offsetForDate) {
    const offsetMin = offsetForDate(new Date(parsed.ms))
    if (!Number.isFinite(offsetMin)) return ''
    const shifted = new Date(parsed.ms + offsetMin * 60_000)
    return `${pad4(shifted.getUTCFullYear())}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}T${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`
  }
  const d = new Date(parsed.ms)
  return `${pad4(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** True while `next.at` is still within the 2-hour post-start grace window shown on the tip page. */
export function creatorNextStillShows(at: string, nowMs = Date.now()): boolean {
  const parsed = parseCreatorNextAt(at)
  if (!parsed) return false
  return nowMs <= parsed.ms + CREATOR_NEXT_GRACE_MS
}

export function cleanCreatorLine(raw: string): string {
  return raw.replace(LINE_BAD_CHARS, '').trim()
}

export function cleanCreatorBody(raw: string): string {
  return raw.replace(BODY_BAD_CHARS, '').trim()
}

function isPublicDomain(host: string): boolean {
  const h = host.toLowerCase()
  return (
    h !== 'localhost' &&
    !h.endsWith('.localhost') &&
    !h.endsWith('.local') &&
    !h.endsWith('.internal') &&
    !h.endsWith('.localdomain') &&
    !h.endsWith('.lan') &&
    !h.endsWith('.home.arpa') &&
    !h.includes('..') &&
    h.includes('.') &&
    !h.startsWith('.') &&
    !h.endsWith('.')
  )
}

function isDomainHost(hostname: string): boolean {
  if (!hostname || IPV4_RE.test(hostname) || hostname.startsWith('[') || hostname.includes(':')) {
    return false
  }
  return isPublicDomain(hostname)
}

function isValidCreatorEmail(trimmed: string): boolean {
  if (!trimmed.includes('@') || trimmed.includes(':')) return false
  if (trimmed.length < 3 || trimmed.length > 254) return false
  const at = trimmed.indexOf('@')
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  if (domain.includes('@')) return false
  if (local.length < 1 || local.length > 64) return false
  if (!/^[A-Za-z0-9._+-]+$/.test(local)) return false
  if (!/^[A-Za-z0-9.-]+$/.test(domain)) return false
  return isPublicDomain(domain)
}

function httpsUrl(raw: string): URL | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.search(LINE_BAD_CHARS) !== -1 || /\s/.test(trimmed)) return null
  try {
    const u = new URL(trimmed)
    if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.port !== '') {
      return null
    }
    return u
  } catch {
    return null
  }
}

export function creatorPageTitleProblem(raw: string): string | null {
  const n = Array.from(cleanCreatorLine(raw)).length
  if (n > CREATOR_PAGE_LIMITS.titleMax) {
    return `Title can be up to ${CREATOR_PAGE_LIMITS.titleMax} characters.`
  }
  return null
}

export function creatorPageWorkTextProblem(raw: string): string | null {
  const n = Array.from(cleanCreatorBody(raw)).length
  if (n > CREATOR_PAGE_LIMITS.textMax) {
    return `Work text can be up to ${CREATOR_PAGE_LIMITS.textMax} characters.`
  }
  return null
}

/** Validates `contact`: null/empty, an email address, or an https link to a public domain. */
export function creatorPageContactProblem(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  if (trimmed.search(LINE_BAD_CHARS) !== -1 || /\s/.test(trimmed)) {
    return 'Contact must be an email address or an https link.'
  }
  if (utf8ByteLength(trimmed) > CREATOR_PAGE_LIMITS.contactMax) {
    return `Contact can be up to ${CREATOR_PAGE_LIMITS.contactMax} characters.`
  }
  if (trimmed.includes('@') && !trimmed.includes(':')) {
    return isValidCreatorEmail(trimmed) ? null : 'Contact email address is not valid.'
  }
  const u = httpsUrl(trimmed)
  if (!u) return 'Contact must be an email address or an https link.'
  if (!isDomainHost(u.hostname)) {
    return 'Contact link must point to a public domain name.'
  }
  if (utf8ByteLength(u.toString()) > CREATOR_PAGE_LIMITS.contactMax) {
    return `Contact can be up to ${CREATOR_PAGE_LIMITS.contactMax} characters.`
  }
  return null
}

/** Returns a safe direct href (`mailto:` or `https://`) for the contact button, or null. */
export function creatorPageContactHref(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || creatorPageContactProblem(trimmed)) return null
  if (isValidCreatorEmail(trimmed)) return `mailto:${trimmed}`
  return httpsUrl(trimmed)?.toString() ?? null
}

/** Normalised https URL when host matches `platform` and encoded length <= 300, else null. */
export function checkedCreatorLinkUrl(platform: CreatorLinkPlatform, raw: string): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || utf8ByteLength(trimmed) > CREATOR_PAGE_LIMITS.urlMax) return null
  const u = httpsUrl(trimmed)
  if (!u) return null
  const encoded = u.toString()
  if (utf8ByteLength(encoded) > CREATOR_PAGE_LIMITS.urlMax) return null
  const host = u.hostname.toLowerCase()
  const allowed = CREATOR_LINK_HOSTS[platform]
  if (!allowed) return null
  const ok = allowed.some((h) => host === h || host.endsWith(`.${h}`))
  return ok ? encoded : null
}

/** The platform an address belongs to, so nobody has to pick it by hand. */
export function creatorLinkPlatformOf(raw: string): CreatorLinkPlatform | null {
  return CREATOR_LINK_PLATFORMS.find((p) => checkedCreatorLinkUrl(p, raw) !== null) ?? null
}

export function creatorPageLinkUrlProblem(
  platform: CreatorLinkPlatform,
  raw: string,
): string | null {
  if (!CREATOR_LINK_PLATFORMS.includes(platform)) return 'Pick a supported platform.'
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return `Enter an https link on ${CREATOR_LINK_HOSTS[platform][0]}.`
  if (trimmed.search(LINE_BAD_CHARS) !== -1 || /\s/.test(trimmed)) {
    return `Use an https link on ${CREATOR_LINK_HOSTS[platform][0]}.`
  }
  if (utf8ByteLength(trimmed) > CREATOR_PAGE_LIMITS.urlMax) {
    return `Link can be up to ${CREATOR_PAGE_LIMITS.urlMax} characters.`
  }
  const u = httpsUrl(trimmed)
  if (u && utf8ByteLength(u.toString()) > CREATOR_PAGE_LIMITS.urlMax) {
    return `Link can be up to ${CREATOR_PAGE_LIMITS.urlMax} characters.`
  }
  if (!checkedCreatorLinkUrl(platform, trimmed)) {
    return `Use an https link on ${CREATOR_LINK_HOSTS[platform][0]}.`
  }
  return null
}

export function creatorPageProblem(input: CreatorPage): CreatorPageProblem | null {
  if (typeof input.live !== 'boolean') {
    return { field: 'next.title', message: 'Live status must be true or false.' }
  }
  const titleErr = creatorPageTitleProblem(input.next.title)
  if (titleErr) return { field: 'next.title', message: titleErr }
  if (
    input.next.at !== null &&
    (typeof input.next.at !== 'string' || !parseCreatorNextAt(input.next.at))
  ) {
    return { field: 'next.at', message: 'Pick a valid date and time.' }
  }
  const textErr = creatorPageWorkTextProblem(input.work.text)
  if (textErr) return { field: 'work.text', message: textErr }
  const contactErr = creatorPageContactProblem(input.work.contact)
  if (contactErr) return { field: 'work.contact', message: contactErr }
  if (input.links.items.length > CREATOR_PAGE_LIMITS.linksMax) {
    return { field: 'links', message: `Add at most ${CREATOR_PAGE_LIMITS.linksMax} links.` }
  }
  for (let i = 0; i < input.links.items.length; i++) {
    const item = input.links.items[i]!
    const err = creatorPageLinkUrlProblem(item.platform, item.url)
    if (err) return { field: 'links.url', index: i, message: err }
  }
  return null
}

export function normaliseCreatorPage(input: CreatorPage): CreatorPage {
  const contact = (input.work.contact ?? '').trim()
  const rawAt = input.next.at === null ? null : input.next.at.trim()
  const parsedAt = rawAt !== null ? parseCreatorNextAt(rawAt) : null
  return {
    live: Boolean(input.live),
    next: {
      on: Boolean(input.next.on),
      at: rawAt === null ? null : (parsedAt?.canonical ?? cleanCreatorLine(rawAt)),
      title: cleanCreatorLine(input.next.title),
    },
    work: {
      on: Boolean(input.work.on),
      text: cleanCreatorBody(input.work.text),
      contact: contact || null,
    },
    links: {
      on: Boolean(input.links.on),
      items: input.links.items.map((item) => ({
        platform: item.platform,
        url: checkedCreatorLinkUrl(item.platform, item.url) ?? (item.url ?? '').trim(),
      })),
    },
  }
}

/** Formats the next stream timestamp in both the local zone and UTC so every viewer can read it. */
export function formatCreatorNextTime(
  at: string,
  timeZone?: string,
): { local: string; utc: string; sameZone: boolean } | null {
  const parsed = parseCreatorNextAt(at)
  if (!parsed) return null
  const d = new Date(parsed.ms)
  const localFmt = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  })
  const utcFmt = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  })
  const local = localFmt.format(d)
  const utc = utcFmt.format(d)
  return { local, utc, sameZone: local === utc }
}

export function creatorPageApi(c: FerroClient) {
  return {
    get: () => c.request<CreatorPage>('GET', '/api/v1/tips/creator'),
    save: (body: CreatorPage) =>
      c.request<CreatorPage>('PUT', '/api/v1/tips/creator', normaliseCreatorPage(body)),
    turnOff: () => c.request<void>('DELETE', '/api/v1/tips/creator'),
  }
}
