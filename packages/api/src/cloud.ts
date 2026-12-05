// Cloud mode (1.4, ferrocast docs/CLOUD.md): Ferrocast running from Ferrocast's servers for a
// signed-in account, free, with no PC. The web dashboard talks to `https://<web host>/c` with
// the engine's own paths (`/c/api/v1/*`), the account's cookie and its CSRF token, so its
// screens work unchanged. Only some screens exist in the cloud (alerts, designs, overlays,
// chat to read, the bot, tips, goals, polls and giveaways); the rest need the app on a PC.

import type { FetchLike } from './client'
import type { FerroClient } from './client'
import { ApiError } from './errors'

export type CloudPlatform = 'twitch' | 'kick' | 'youtube'

export interface CloudProblem {
  code: string
  message: string
  hint: string
}

export interface CloudChannel {
  platform: CloudPlatform
  login: string
  name: string | null
  avatar_url: string | null
  connected_at: number
  /** Why the cloud can't use it right now (signed out, Twitch unreachable), with what to do. */
  error: CloudProblem | null
}

export interface CloudUsage {
  bytes: number
  bytes_limit: number
  overlays: number
  rules: number
  designs: number
  /** Missing on servers from before cloud goals. */
  goals?: number
}

export interface CloudLimits {
  bytes: number
  file_bytes: number
  overlays: number
  rules: number
  designs: number
  goals?: number
  history_days: number
  sleep_after_days: number
}

/** YouTube in cloud mode (Pro, CLOUD.md §11): bound to the account's Pro subscription. */
export interface CloudYoutube {
  /** The servers have the YouTube cloud client (false until it's set up). */
  available: boolean
  pro: boolean
  bot_on: boolean
  channel: { id: string; title: string; error: CloudProblem | null; live: boolean } | null
}

/** `GET /c/v1/cloud` (CLOUD.md §9.1). */
export interface CloudSummary {
  enabled: boolean
  /** Not used for 30 days: alerts stopped until the next sign-in or dashboard visit. */
  sleeping: boolean
  enabled_at: number | null
  /** Where overlay URLs live (never the web host). */
  overlay_origin: string
  usage: CloudUsage | null
  limits: CloudLimits
  channels: CloudChannel[]
  /** Which platforms the servers can connect (YouTube in the cloud is Pro). */
  features: Record<CloudPlatform, boolean>
  /** Missing on servers from before YouTube in cloud mode. */
  youtube?: CloudYoutube
}

/** What the Cloud page says about YouTube: set up on the servers, Pro, then the channel. */
export function cloudYoutubeState(
  s: Pick<CloudSummary, 'features' | 'youtube'>,
): 'unavailable' | 'pro_needed' | 'ready' {
  if (!s.features.youtube || !s.youtube?.available) return 'unavailable'
  return s.youtube.pro ? 'ready' : 'pro_needed'
}

/** Screens a cloud mode dashboard shows; anything else opens the Cloud page. */
export const CLOUD_SCREENS = [
  'cloud',
  'chat',
  'alerts',
  'overlays',
  'overlay',
  // The Store screen is also where the designs are; in the cloud it shows the built-in and your
  // own designs (the Store's catalog is the PC's own).
  'store',
  'designer',
  'bot',
  'community',
  'tips',
  'account',
] as const

export const CLOUD_HOME = 'cloud'

export function cloudScreenAllowed(name: string): boolean {
  return (CLOUD_SCREENS as readonly string[]).includes(name)
}

type CloudRoute = readonly [methods: string, path: string]

/**
 * Every route the cloud relay serves under `/c`, as `FerroClient.may` sees a path: the
 * engine's `/api/v1` prefix dropped (so `/status` is `/c/api/v1/status`), while the cloud's
 * own `/v1/...` routes keep theirs. Mirrors the relay's route table
 * (ferrocast `crates/relay/src/cloud/*.rs`, docs/CLOUD.md §9.1): `*` is one segment. Anything
 * else is a 404 `not_in_cloud` there, so the client refuses it here, without a request.
 */
export const CLOUD_ROUTES: readonly CloudRoute[] = [
  ['GET', '/v1/cloud'],
  ['POST', '/v1/cloud/enable'],
  ['GET', '/v1/connect/finish'],
  ['GET', '/status'],
  ['GET', '/live'],
  ['GET,POST', '/overlays'],
  ['GET,PUT,DELETE', '/overlays/*'],
  ['POST', '/overlays/*/regenerate-url'],
  ['GET,POST', '/alert-rules'],
  ['PUT,DELETE', '/alert-rules/*'],
  ['GET,POST', '/designs'],
  ['GET,PUT', '/designs/active-alert'],
  ['GET,PUT,DELETE', '/designs/*'],
  ['POST', '/designs/*/duplicate'],
  ['POST', '/designs/*/use'],
  ['POST', '/test'],
  ['GET', '/queue'],
  ['POST', '/queue/*'],
  ['POST', '/queue/*/remove'],
  ['GET', '/themes'],
  ['GET', '/events'],
  ['GET', '/chat'],
  ['GET', '/accounts'],
  ['POST', '/accounts/*/connect'],
  ['DELETE', '/accounts/*'],
  ['GET,POST', '/media'],
  ['GET,DELETE', '/media/*'],
  ['GET,PUT,DELETE', '/tips'],
  ['GET,POST', '/goals'],
  ['PUT,DELETE', '/goals/*'],
  ['POST', '/goals/*/adjust'],
  ['POST', '/polls'],
  ['GET', '/polls/capabilities'],
  ['GET,DELETE', '/polls/current'],
  ['POST', '/polls/current/end'],
  ['POST', '/giveaways'],
  ['GET,DELETE', '/giveaways/current'],
  ['POST', '/giveaways/current/*'],
  ['GET', '/pro/bot'],
  ['PUT', '/pro/bot/enabled'],
  ['GET,PUT', '/bot/config'],
  ['GET,POST', '/commands'],
  ['POST', '/commands/starter'],
  ['PUT,DELETE', '/commands/*'],
  ['GET,POST', '/timers'],
  ['PUT,DELETE', '/timers/*'],
]

/**
 * Whether the cloud relay serves `method path` (`path` as `FerroClient.may` passes it: no `/api/v1`, no query). The cloud
 * mode client asks this before every call: the Studio stats, `/links`, `/updates`, `/pro` and
 * the rest need the PC, and asking the relay only fills its logs with 404s.
 */
export function cloudAllowed(method: string, path: string): boolean {
  const segs = path.replace(/^\//, '').split('/')
  const m = method.toUpperCase()
  return CLOUD_ROUTES.some(([methods, pattern]) => {
    if (!methods.split(',').includes(m)) return false
    const pat = pattern.replace(/^\//, '').split('/')
    return pat.length === segs.length && pat.every((p, i) => p === '*' || p === segs[i])
  })
}

/** The refusal a call the cloud doesn't serve gets (the relay's own words for it). */
export function cloudNotServed(): ApiError {
  return new ApiError(
    404,
    'not_in_cloud',
    'That needs the Ferrocast app on your PC.',
    'Cloud mode runs alerts, designs, overlays, chat, the bot, tips, goals, polls and giveaways. The rest stays in the app.',
  )
}

/**
 * The cloud's own calls (outside `/api/v1`): the summary and turning it on. `client` is the
 * cloud mode client (base `<web host>/c`), or the demo's.
 */
export function cloudApi(client: FerroClient) {
  return {
    summary: () => client.request<CloudSummary>('GET', '/v1/cloud'),
    enable: () => client.request<CloudSummary>('POST', '/v1/cloud/enable', {}),
  }
}

/**
 * The cloud mode client's fetch: the account's cookie goes with every call (same origin), and
 * writes carry the CSRF token (ACCOUNTS.md §1).
 */
export function cloudFetch(
  csrf: () => string | null,
  inner: FetchLike = (i, init) => fetch(i, init),
): FetchLike {
  return (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = new Headers(init?.headers)
    headers.delete('Authorization')
    const token = csrf()
    if (method !== 'GET' && method !== 'HEAD' && token) headers.set('X-CSRF-Token', token)
    return inner(input, { ...init, headers, credentials: 'include' })
  }
}

/** "120 MB of 200 MB" style figures for the usage meter. */
export function cloudBytes(n: number): string {
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10} MB`.replace('.0 MB', ' MB')
  if (n >= 1_000) return `${Math.round(n / 1_000)} KB`
  return `${n} bytes`
}

/** A channel's line on the Cloud page. */
export function cloudChannelLine(ch: CloudChannel | undefined, platform: CloudPlatform): string {
  const label = platform === 'twitch' ? 'Twitch' : platform === 'kick' ? 'Kick' : 'YouTube'
  if (!ch) return `${label} isn’t connected.`
  if (ch.error) return ch.error.message
  if (platform === 'youtube')
    return `Chat, Super Chats and memberships from ${ch.name ?? ch.login} come in here while you’re live.`
  return `Alerts and chat from ${ch.name ?? ch.login} come in here.`
}

/** The app's cloud sync and "Use cloud overlays" (API.md "Cloud sync", CLOUD.md §1.1). */
export interface CloudSyncView {
  signed_in: boolean
  sync: boolean
  use_cloud_overlays: boolean
  last_sync_at: number | null
  error: CloudProblem | null
  /** What the cloud replaced on this PC, newest first. */
  notes: string[]
  synced: number
  cloud_overlays: number
  running: boolean
}

export function cloudSyncApi(client: FerroClient) {
  return {
    get: () => client.request<CloudSyncView>('GET', '/api/v1/pro/cloud'),
    set: (v: { sync?: boolean; use_cloud_overlays?: boolean }) =>
      client.request<CloudSyncView>('PUT', '/api/v1/pro/cloud', v),
    syncNow: () => client.request<CloudSyncView>('POST', '/api/v1/pro/cloud/sync', {}),
  }
}
