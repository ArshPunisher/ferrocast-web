import { ApiError, errorFromResponse, isAbortError, offlineError } from './errors'
import type {
  NewOverlayExtra,
  CrashReportsSetting,
  Account,
  AlertRule,
  ClonePlatformRuleRequest,
  ClonedPlatformRule,
  Backup,
  Design,
  DesignImportReport,
  DesignKind,
  TestAlertRequest,
  UseDesignRequest,
  UseDesignResult,
  PairLink,
  RestoreResult,
  BanEntry,
  BanResult,
  ChatHighlight,
  AccountPlatform,
  ChatPlatform,
  Command,
  ConnectFlow,
  CreatorLinks,
  Credits,
  DiscordSettings,
  DiscordSettingsInput,
  FerroEvent,
  Filters,
  GiveawaySpec,
  GiveawayView,
  Goal,
  ConflictChoice,
  ImportPreview,
  ImportReport,
  PackImportReport,
  LeaderboardEntry,
  LinksResponse,
  LabelsMap,
  LoyaltyConfig,
  Media,
  ObsDetect,
  ObsState,
  Overlay,
  OverlayPreset,
  PanicConfig,
  PanicResult,
  Platform,
  PointsBalance,
  PollsCapabilities,
  PollSpec,
  PollView,
  Queue,
  Recap,
  SendResult,
  SessionStats,
  ChannelTotalsResponse,
  StarterResult,
  Settings,
  Status,
  SupportReport,
  Theme,
  Timer,
  TipSettings,
  TipSettingsInput,
  TtsPending,
  TtsSettings,
  TtsVoice,
  UpdateInfo,
  WelcomeConfig,
  ViewerCard,
  WhyResult,
  WrittenSupportReport,
} from './types'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface ClientOptions {
  /** `http://127.0.0.1:47820`, no trailing slash. */
  base: string
  token: string | null
  fetch?: FetchLike
  /** How many times to wait out a 503 "still starting" before giving up. */
  startupRetries?: number
  /** Injected for tests so retries don't really sleep. */
  sleep?: (ms: number) => Promise<void>
  /**
   * A phone through Ferrocast's servers (Dashboard anywhere): which calls its role may make
   * (`remoteAllowed`). Others are refused here, without a request, so the relay's audit log
   * never fills with calls the dashboard knew would be refused.
   */
  allow?: (method: string, path: string) => boolean
  /**
   * A phone while its PC is off (M10): the error a call gets without leaving this page when
   * the relay can't answer it itself (`null`: send it). Checked after `allow`.
   */
  guard?: (method: string, path: string) => ApiError | null
  /** The error a call `allow` refuses gets (default: the phone's "only works on the PC"). */
  refusal?: () => ApiError
  /**
   * A phone: short-lived tickets for URLs (`POST /r/v1/ticket`), so the 30-day device token
   * never sits in a URL. Without it the session token goes in the query (the PC's own pages).
   */
  ticket?: (kind: 'live' | 'media') => Promise<{ ticket: string; expires_in: number }>
}

/** The 403 a refused call gets without leaving this page (same words as the relay's). */
function notAllowedHere(): ApiError {
  return new ApiError(
    403,
    'not_allowed_for_role',
    'That only works on the streaming PC.',
    'Accounts, secrets, Pro, export and import stay on the PC itself.',
  )
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function makeAbortError(reason?: unknown): Error {
  if (reason instanceof Error && reason.name === 'AbortError') return reason
  const err = new Error('The operation was aborted.')
  err.name = 'AbortError'
  return err
}

function waitWithSignal(
  sleep: (ms: number) => Promise<void>,
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) return sleep(ms)
  if (signal.aborted) return Promise.reject(makeAbortError(signal.reason))
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      reject(makeAbortError(signal.reason))
    }
    signal.addEventListener('abort', onAbort, { once: true })
    sleep(ms).then(
      () => {
        signal.removeEventListener('abort', onAbort)
        if (!settled) {
          settled = true
          resolve()
        }
      },
      (err) => {
        signal.removeEventListener('abort', onAbort)
        if (!settled) {
          settled = true
          reject(err)
        }
      },
    )
  })
}

/**
 * Typed client for every route in API.md §4. Each method resolves with the parsed body or
 * rejects with an ApiError carrying readable copy. 503 (engine starting) is retried a few
 * times by itself; 429 is surfaced so the UI can show "wait a moment".
 */
export class FerroClient {
  private readonly base: string
  private token: string | null
  private readonly doFetch: FetchLike
  private readonly startupRetries: number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly allow: ClientOptions['allow']
  private readonly guard: ClientOptions['guard']
  private readonly refusal: () => ApiError
  private readonly ticket: ClientOptions['ticket']
  private mediaTicket: { ticket: string; until: number } | null = null
  private mediaAuthGen = 0
  private readonly mediaAuthListeners = new Set<() => void>()

  constructor(opts: ClientOptions) {
    this.base = opts.base.replace(/\/+$/, '')
    this.token = opts.token
    this.doFetch = opts.fetch ?? ((i, init) => fetch(i, init))
    this.startupRetries = opts.startupRetries ?? 5
    this.sleep = opts.sleep ?? defaultSleep
    this.allow = opts.allow
    this.guard = opts.guard
    this.refusal = opts.refusal ?? notAllowedHere
    this.ticket = opts.ticket
  }

  /** Whether this dashboard may call `method path` (always, except on a phone). */
  may(method: string, path: string): boolean {
    if (!this.allow) return true
    const rel = path.replace(/^\/api\/v1/, '').split('?')[0] ?? ''
    return this.allow(method.toUpperCase(), rel)
  }

  private check(method: string, path: string): void {
    if (!this.may(method, path)) throw this.refusal()
    if (this.guard) {
      const rel = path.replace(/^\/api\/v1/, '').split('?')[0] ?? ''
      const refused = this.guard(method.toUpperCase(), rel)
      if (refused) throw refused
    }
  }

  get baseUrl(): string {
    return this.base
  }

  get sessionToken(): string | null {
    return this.token
  }

  /** Subscribes to changes in the session token or phone media ticket used by `mediaUrl`. */
  subscribeMediaAuth(listener: () => void): () => void {
    this.mediaAuthListeners.add(listener)
    return () => {
      this.mediaAuthListeners.delete(listener)
    }
  }

  /** Monotonic version incremented whenever `setToken` or `refreshMediaTicket` updates media URL auth. */
  get mediaAuthVersion(): number {
    return this.mediaAuthGen
  }

  private notifyMediaAuth(): void {
    this.mediaAuthGen += 1
    for (const listener of this.mediaAuthListeners) listener()
  }

  setToken(token: string | null): void {
    if (this.token === token) return
    this.token = token
    this.notifyMediaAuth()
  }

  /** WebSocket URL for the live socket (API.md §5), with the session in the query. */
  liveUrl(sinceSeq?: number): string {
    const ws = this.base.replace(/^http/, 'ws')
    const q = new URLSearchParams({ session: this.token ?? '' })
    if (sinceSeq !== undefined) q.set('since', String(sinceSeq))
    return `${ws}/api/v1/live?${q.toString()}`
  }

  /**
   * The live socket's URL to open now: on a phone with a fresh single-use ticket (API.md
   * §9.5), never the device token; elsewhere `liveUrl`.
   */
  async liveSocketUrl(sinceSeq?: number): Promise<string> {
    if (!this.ticket) return this.liveUrl(sinceSeq)
    const { ticket } = await this.ticket('live')
    const q = new URLSearchParams({ ticket })
    if (sinceSeq !== undefined) q.set('since', String(sinceSeq))
    return `${this.base.replace(/^http/, 'ws')}/api/v1/live?${q.toString()}`
  }

  /**
   * On a phone: gets a media ticket (5 minutes, `GET /media/{id}` only) for `mediaUrl`, unless
   * the one it has lasts another minute. Call it before showing previews, and now and then.
   */
  async refreshMediaTicket(now = Date.now()): Promise<void> {
    if (!this.ticket || (this.mediaTicket && this.mediaTicket.until - now > 60_000)) return
    const t = await this.ticket('media')
    const prev = this.mediaTicket?.ticket ?? null
    this.mediaTicket = { ticket: t.ticket, until: now + t.expires_in * 1000 }
    if (prev !== t.ticket) this.notifyMediaAuth()
  }

  /**
   * URL for a media preview in `<img>`/`<audio>`/`<video>` (API.md §6 notes): the session in
   * the query, or on a phone its media ticket (`refreshMediaTicket`), never the device token.
   */
  mediaUrl(id: string): string {
    const q = this.ticket
      ? new URLSearchParams(this.mediaTicket ? { ticket: this.mediaTicket.ticket } : {})
      : new URLSearchParams({ session: this.token ?? '' })
    const query = q.toString()
    return `${this.base}/api/v1/media/${encodeURIComponent(id)}${query ? `?${query}` : ''}`
  }

  /**
   * URL for playing a clip in a `<video>` (`GET /clips/{id}/file`, with `Range`): the session in
   * the query. Clips are PC only: a phone is never given one.
   */
  clipFileUrl(id: string): string {
    if (this.ticket) return ''
    return `${this.base}/api/v1/clips/${encodeURIComponent(id)}/file?${new URLSearchParams({ session: this.token ?? '' }).toString()}`
  }

  /**
   * URL for a reel's files (its small copies, the user's own media, an installed pack's files) in
   * a `<video>`, `<img>`, `<audio>` or font face. `path` is under `/reels`, its parts already
   * encoded. PC only, like clips.
   */
  reelsFileUrl(path: string): string {
    if (this.ticket) return ''
    return `${this.base}/api/v1/reels${path}?${new URLSearchParams({ session: this.token ?? '' }).toString()}`
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    raw?: BodyInit,
    opts?: { signal?: AbortSignal },
  ): Promise<T> {
    this.check(method, path)
    if (opts?.signal?.aborted) throw makeAbortError(opts.signal.reason)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    let payload: BodyInit | undefined = raw
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        const init: RequestInit = { method, headers }
        if (payload !== undefined) init.body = payload
        if (opts?.signal) init.signal = opts.signal
        res = await this.doFetch(`${this.base}${path}`, init)
      } catch (e) {
        if (opts?.signal?.aborted) throw makeAbortError(opts.signal.reason)
        if (isAbortError(e)) throw e
        throw offlineError()
      }
      if (res.ok) {
        if (res.status === 204) return undefined as T
        const text = await res.text()
        if (text === '') return undefined as T
        try {
          return JSON.parse(text) as T
        } catch {
          throw new ApiError(
            res.status,
            'bad_response',
            'Ferrocast sent a reply we could not read.',
            'Update the app and the dashboard to the same version.',
          )
        }
      }
      const err = await errorFromResponse(res)
      // Only a read is waited out, and only while the app is starting (no error code of its
      // own): a save can have side effects (an email sent) and a named 503 (`mail_unavailable`,
      // `pc_offline`) won't fix itself in a few seconds.
      const starting = err.code === 'starting' || err.code === 'http_503'
      const read = method === 'GET' || method === 'HEAD'
      if (err.status === 503 && read && starting && attempt < this.startupRetries) {
        await waitWithSignal(this.sleep, Math.max(err.retryAfter ?? 1, 1) * 1000, opts?.signal)
        continue
      }
      throw err
    }
  }

  private get<T>(path: string) {
    return this.request<T>('GET', path)
  }
  private post<T>(path: string, body?: unknown) {
    return this.request<T>('POST', path, body ?? {})
  }
  private put<T>(path: string, body: unknown) {
    return this.request<T>('PUT', path, body)
  }
  private del(path: string) {
    return this.request<void>('DELETE', path)
  }

  // Status and session
  status = () => this.get<Status>('/api/v1/status')
  pair = (code: string) => this.post<{ token: string }>('/api/v1/session/pair', { code })
  pairCode = () => this.post<PairLink>('/api/v1/session/pair-code')

  // Accounts
  accounts = () => this.get<Account[]>('/api/v1/accounts')
  connect = (p: AccountPlatform) => this.post<ConnectFlow>(`/api/v1/accounts/${p}/connect`)
  disconnect = (p: AccountPlatform) => this.del(`/api/v1/accounts/${p}`)
  links = () => this.get<LinksResponse>('/api/v1/links')
  saveLinks = (l: Partial<CreatorLinks>) => this.put<LinksResponse>('/api/v1/links', l)
  labels = (tzOffsetMin = Math.max(-720, Math.min(840, -new Date().getTimezoneOffset()))) =>
    this.get<LabelsMap>(`/api/v1/labels?tz_offset_min=${Math.trunc(tzOffsetMin)}`)

  // Overlays
  overlays = () => this.get<Overlay[]>('/api/v1/overlays')
  /** `size` (both sides, 320×180 to 7680×4320) and `copyFromId` are optional: without them the
   * overlay is 1920×1080 as before. A copy is scaled to `size` (its own size without one). */
  createOverlay = (name: string, preset?: OverlayPreset, extra?: NewOverlayExtra) =>
    this.post<Overlay>('/api/v1/overlays', {
      name,
      ...(preset ? { preset } : {}),
      ...(extra?.width !== undefined && extra?.height !== undefined
        ? { width: extra.width, height: extra.height }
        : {}),
      ...(extra?.copyFromId ? { copy_from_id: extra.copyFromId } : {}),
    })
  overlay = (id: string) => this.get<Overlay>(`/api/v1/overlays/${enc(id)}`)
  saveOverlay = (o: Overlay) => this.put<Overlay>(`/api/v1/overlays/${enc(o.id)}`, o)
  deleteOverlay = (id: string) => this.del(`/api/v1/overlays/${enc(id)}`)
  regenerateUrl = (id: string) => this.post<Overlay>(`/api/v1/overlays/${enc(id)}/regenerate-url`)
  addToObs = (id: string) =>
    this.post<{ scene: string; source: string }>(`/api/v1/overlays/${enc(id)}/add-to-obs`)
  /** The overlay takes its design's layout again and follows it. */
  followDesign = (id: string) => this.post<Overlay>(`/api/v1/overlays/${enc(id)}/follow-design`)
  themes = () => this.get<Theme[]>('/api/v1/themes')

  // Alerts
  alertRules = () => this.get<AlertRule[]>('/api/v1/alert-rules')
  saveAlertRule = (r: AlertRule) => this.put<AlertRule>(`/api/v1/alert-rules/${enc(r.id)}`, r)
  createAlertRule = (r: AlertRule) => this.post<AlertRule>('/api/v1/alert-rules', r)
  deleteAlertRule = (id: string) => this.del(`/api/v1/alert-rules/${enc(id)}`)
  cloneRulePlatform = (id: string, req: ClonePlatformRuleRequest) =>
    this.post<ClonedPlatformRule>(`/api/v1/alert-rules/${enc(id)}/clone-platform`, req)
  test = (kind: string, platform?: Platform) =>
    this.post<{ ok?: boolean; event_id?: string }>(
      '/api/v1/test',
      platform ? { kind, platform } : { kind },
    )
  /** A test alert with an amount and, from the designer, the design to show it with. */
  testAlert = (req: TestAlertRequest) =>
    this.post<{ ok?: boolean; event_id?: string }>('/api/v1/test', req)

  // Designs (API.md §4 Designs)
  designs = (kind?: DesignKind) =>
    this.get<Design[]>(`/api/v1/designs${kind ? `?kind=${enc(kind)}` : ''}`)
  design = (id: string) => this.get<Design>(`/api/v1/designs/${enc(id)}`)
  /** Saves a new design of your own (never built-in or branded). */
  createDesign = (d: Design) => this.post<Design>('/api/v1/designs', d)
  /**
   * Saves an edit. `base` is the `updated_at` the editor loaded (the design's own by default):
   * if the stored design changed since, the engine answers 409 `design_changed` and writes
   * nothing (`isDesignChanged`). Pass `null` to save without the check.
   */
  saveDesign = (d: Design, base: number | null = d.updated_at) =>
    this.put<Design>(
      `/api/v1/designs/${enc(d.id)}${base != null ? `?base_updated_at=${encodeURIComponent(String(base))}` : ''}`,
      d,
    )
  deleteDesign = (id: string) => this.del(`/api/v1/designs/${enc(id)}`)
  /** Your own copy, without the Ferrocast mark. */
  duplicateDesign = (id: string, name?: string) =>
    this.post<Design>(`/api/v1/designs/${enc(id)}/duplicate`, name ? { name } : {})
  useDesign = (id: string, req: UseDesignRequest = {}) =>
    this.post<UseDesignResult>(`/api/v1/designs/${enc(id)}/use`, req)
  activeAlertDesign = () => this.get<{ design_id: string | null }>('/api/v1/designs/active-alert')
  setActiveAlertDesign = (id: string | null) =>
    this.put<{ design_id: string | null }>('/api/v1/designs/active-alert', { design_id: id })
  /** The design as a `.ferrodesign` file to save or share. */
  exportDesign = async (id: string): Promise<Blob> => {
    this.check('POST', `/api/v1/designs/${enc(id)}/export`)
    const headers: Record<string, string> = {}
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    let res: Response
    try {
      res = await this.doFetch(`${this.base}/api/v1/designs/${enc(id)}/export`, {
        method: 'POST',
        headers,
      })
    } catch {
      throw offlineError()
    }
    if (!res.ok) throw await errorFromResponse(res)
    return res.blob()
  }
  /** Imports a `.ferrodesign`: always new designs of your own. */
  importDesign = (file: Blob, name: string) => {
    const form = new FormData()
    form.append('file', file, name)
    return this.request<DesignImportReport>('POST', '/api/v1/designs/import', undefined, form)
  }
  queue = () => this.get<Queue>('/api/v1/queue')
  queuePause = () => this.post<Queue>('/api/v1/queue/pause')
  queueResume = () => this.post<Queue>('/api/v1/queue/resume')
  queueSkip = () => this.post<Queue>('/api/v1/queue/skip')
  queueMute = () => this.post<Queue>('/api/v1/queue/mute')
  queueUnmute = () => this.post<Queue>('/api/v1/queue/unmute')
  queueClear = () => this.post<Queue>('/api/v1/queue/clear')
  queueRemove = (alertId: string) => this.post<Queue>(`/api/v1/queue/${enc(alertId)}/remove`)
  replay = (eventId: string) =>
    this.post<{ event_id: string }>(`/api/v1/events/${enc(eventId)}/replay`)
  events = (opts: { before?: number; limit?: number; kinds?: string[] } = {}) => {
    const q = new URLSearchParams()
    if (opts.before !== undefined) q.set('before', String(opts.before))
    q.set('limit', String(opts.limit ?? 50))
    if (opts.kinds?.length) q.set('kinds', opts.kinds.join(','))
    return this.get<{ events: FerroEvent[]; next_before: number | null }>(
      `/api/v1/events?${q.toString()}`,
    )
  }
  why = (eventId: string) => this.get<WhyResult>(`/api/v1/events/${enc(eventId)}/why`)

  // Goals
  goals = () => this.get<Goal[]>('/api/v1/goals')
  createGoal = (g: Omit<Goal, 'id' | 'current'>) => this.post<Goal>('/api/v1/goals', g)
  saveGoal = (g: Goal) => this.put<Goal>(`/api/v1/goals/${enc(g.id)}`, g)
  deleteGoal = (id: string) => this.del(`/api/v1/goals/${enc(id)}`)
  adjustGoal = (id: string, delta: number) =>
    this.post<Goal>(`/api/v1/goals/${enc(id)}/adjust`, { delta })

  // Chat and moderation
  chat = (limit = 200) => this.get<FerroEvent[]>(`/api/v1/chat?limit=${limit}`)
  send = (
    text: string,
    platforms: Platform[] | 'all',
    replyTo?: { platform: Platform; message_id: string },
  ) =>
    this.post<SendResult>(
      '/api/v1/chat/send',
      replyTo ? { text, platforms, reply_to: replyTo } : { text, platforms },
    )
  deleteMessage = (platform: Platform, messageId: string) =>
    this.post<void>('/api/v1/mod/delete', { platform, message_id: messageId })
  timeout = (platform: Platform, userId: string, seconds: number, reason?: string) =>
    this.post<void>(
      '/api/v1/mod/timeout',
      reason
        ? { platform, user_id: userId, seconds, reason }
        : { platform, user_id: userId, seconds },
    )
  ban = (
    user: { platform: Platform; user_id: string; login: string },
    everywhere: boolean,
    reason?: string,
  ) =>
    this.post<BanResult>(
      '/api/v1/mod/ban',
      reason ? { user, reason, everywhere } : { user, everywhere },
    )
  unban = (platform: Platform, userId: string) =>
    this.post<void>('/api/v1/mod/unban', { platform, user_id: userId })
  bans = () => this.get<BanEntry[]>('/api/v1/mod/bans')
  panic = (on: boolean) => this.post<PanicResult>('/api/v1/mod/panic', { on })
  panicConfig = () => this.get<PanicConfig>('/api/v1/mod/panic/config')
  savePanicConfig = (c: PanicConfig) => this.put<PanicConfig>('/api/v1/mod/panic/config', c)
  filters = () => this.get<Filters>('/api/v1/mod/filters')
  saveFilters = (f: Filters) => this.put<Filters>('/api/v1/mod/filters', f)
  viewer = (platform: Platform, userId: string) =>
    this.get<ViewerCard>(`/api/v1/viewers/${platform}/${enc(userId)}`)
  note = (platform: Platform, userId: string) =>
    this.get<{ text: string }>(`/api/v1/viewers/${platform}/${enc(userId)}/note`)
  saveNote = (platform: Platform, userId: string, text: string) =>
    this.put<{ text: string }>(`/api/v1/viewers/${platform}/${enc(userId)}/note`, { text })

  // Bot
  commands = () => this.get<Command[]>('/api/v1/commands')
  createCommand = (c: Omit<Command, 'id'>) => this.post<Command>('/api/v1/commands', c)
  saveCommand = (c: Command) => this.put<Command>(`/api/v1/commands/${enc(c.id)}`, c)
  deleteCommand = (id: string) => this.del(`/api/v1/commands/${enc(id)}`)
  /** Adds !socials, !lurk, !uptime and !so, skipping names already in use. */
  addStarterCommands = () => this.post<StarterResult>('/api/v1/commands/starter')
  timers = () => this.get<Timer[]>('/api/v1/timers')
  createTimer = (t: Omit<Timer, 'id'>) => this.post<Timer>('/api/v1/timers', t)
  saveTimer = (t: Timer) => this.put<Timer>(`/api/v1/timers/${enc(t.id)}`, t)
  deleteTimer = (id: string) => this.del(`/api/v1/timers/${enc(id)}`)

  // Loyalty points
  loyalty = () => this.get<LoyaltyConfig>('/api/v1/loyalty')
  /** Saves only the fields given. */
  saveLoyalty = (c: Partial<LoyaltyConfig>) => this.put<LoyaltyConfig>('/api/v1/loyalty', c)
  leaderboard = (limit = 20) =>
    this.get<LeaderboardEntry[]>(`/api/v1/loyalty/leaderboard?limit=${limit}`)
  points = (platform: Platform, userId: string) =>
    this.get<PointsBalance>(`/api/v1/loyalty/viewers/${platform}/${enc(userId)}`)
  /** `delta` is a whole number, not 0; negative takes points away (never below 0). */
  adjustPoints = (platform: Platform, userId: string, delta: number) =>
    this.post<PointsBalance>(`/api/v1/loyalty/viewers/${platform}/${enc(userId)}/adjust`, {
      delta,
    })

  // First-time chatters
  welcome = () => this.get<WelcomeConfig>('/api/v1/welcome')
  /** Saves only the fields given. */
  saveWelcome = (c: Partial<WelcomeConfig>) => this.put<WelcomeConfig>('/api/v1/welcome', c)

  // Polls
  poll = () => this.get<PollView | null>('/api/v1/polls/current')
  pollCapabilities = () => this.get<PollsCapabilities>('/api/v1/polls/capabilities')
  startPoll = (p: PollSpec) => this.post<PollView>('/api/v1/polls', p)
  /** Ends it now and posts the result in chat. */
  endPoll = () => this.post<PollView>('/api/v1/polls/current/end')
  /** Removes it without posting anything. */
  clearPoll = () => this.del('/api/v1/polls/current')

  // Giveaways
  giveaway = () => this.get<GiveawayView | null>('/api/v1/giveaways/current')
  startGiveaway = (g: GiveawaySpec) => this.post<GiveawayView>('/api/v1/giveaways', g)
  closeGiveaway = () => this.post<GiveawayView>('/api/v1/giveaways/current/close')
  drawGiveaway = () => this.post<GiveawayView>('/api/v1/giveaways/current/draw')
  redrawGiveaway = () => this.post<GiveawayView>('/api/v1/giveaways/current/redraw')
  endGiveaway = () => this.post<GiveawayView>('/api/v1/giveaways/current/end')
  /** Cancels it and refunds every entry fee. */
  cancelGiveaway = () => this.request<{ refunded: number }>('DELETE', '/api/v1/giveaways/current')

  // Interactive widget data: End Credits and Chat Highlight
  credits = () => this.get<Credits>('/api/v1/credits')
  chatHighlight = () => this.get<ChatHighlight | null>('/api/v1/chat/highlight')
  pinChatHighlight = (event_id: string, duration_s: number | null = null) =>
    this.post<ChatHighlight>('/api/v1/chat/highlight', { event_id, duration_s })
  clearChatHighlight = () => this.del('/api/v1/chat/highlight')

  // TTS
  tts = () => this.get<TtsSettings>('/api/v1/tts')
  saveTts = (t: TtsSettings) => this.put<TtsSettings>('/api/v1/tts', t)
  ttsVoices = () => this.get<TtsVoice[]>('/api/v1/tts/voices')
  ttsPending = () => this.get<TtsPending[]>('/api/v1/tts/pending')
  ttsApprove = (id: string) => this.post<void>(`/api/v1/tts/${enc(id)}/approve`)
  ttsReject = (id: string) => this.post<void>(`/api/v1/tts/${enc(id)}/reject`)

  // Tips
  tips = () => this.get<TipSettings>('/api/v1/tips')
  /** Saves the tip page; blank secrets keep the saved ones. Resolves with the normalised page. */
  saveTips = (t: TipSettingsInput) => this.put<TipSettings>('/api/v1/tips', t)
  /** Takes the tip page down (204). The name stays reserved for this install for 30 days. */
  deleteTips = () => this.del('/api/v1/tips')

  // Media
  media = () => this.get<Media[]>('/api/v1/media')
  upload = (file: Blob, name: string) => {
    const form = new FormData()
    form.append('file', file, name)
    return this.request<Media>('POST', '/api/v1/media', undefined, form)
  }
  deleteMedia = (id: string) => this.del(`/api/v1/media/${enc(id)}`)

  // Discord go-live posts
  discord = () => this.get<DiscordSettings>('/api/v1/discord')
  saveDiscord = (d: DiscordSettingsInput) => this.put<DiscordSettings>('/api/v1/discord', d)
  /** Posts a test message to the webhook (never pings anyone). */
  testDiscord = () => this.post<void>('/api/v1/discord/test')

  // OBS
  obs = () => this.get<ObsState>('/api/v1/obs')
  /** `password` absent keeps the saved one, `null` clears it. */
  saveObs = (c: { host: string; port: number; password?: string | null }) =>
    this.put<ObsState>('/api/v1/obs', c)
  /** Looks for OBS's own WebSocket settings on this computer. */
  obsDetect = () => this.get<ObsDetect>('/api/v1/obs/detect')
  /** "Use these": go back to following OBS’s own settings, then connect. */
  obsUseDetected = () => this.post<ObsState>('/api/v1/obs/detect')

  // Settings and data
  settings = () => this.get<Settings>('/api/v1/settings')
  /**
   * Saves settings. Never sends `crash_reports`: the consent to send crash reports changes only
   * through `saveCrashReports`, so a form that loaded an old value can't put it back (the engine
   * ignores it in a save with other fields anyway).
   */
  saveSettings = (s: Settings) =>
    this.put<Settings>(
      '/api/v1/settings',
      Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'crash_reports')),
    )
  /** The person's choice about crash reports, and nothing else in the request. */
  saveCrashReports = (crash_reports: CrashReportsSetting) =>
    this.put<Settings>('/api/v1/settings', { crash_reports })
  completeSetup = () => this.post<void>('/api/v1/setup/complete')
  exportPack = async (): Promise<Blob> => {
    this.check('POST', '/api/v1/export')
    const headers: Record<string, string> = {}
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    let res: Response
    try {
      res = await this.doFetch(`${this.base}/api/v1/export`, { method: 'POST', headers })
    } catch {
      throw offlineError()
    }
    if (!res.ok) throw await errorFromResponse(res)
    return res.blob()
  }
  diagnosticsPreview = () => this.get<SupportReport>('/api/v1/diagnostics/preview')
  createSupportReport = (folder?: string | null) =>
    this.post<WrittenSupportReport>('/api/v1/diagnostics/report', { folder: folder ?? null })
  downloadSupportReportFile = async (): Promise<{ blob: Blob; filename: string }> => {
    this.check('POST', '/api/v1/diagnostics/report.zip')
    const headers: Record<string, string> = {}
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    let res: Response
    try {
      res = await this.doFetch(`${this.base}/api/v1/diagnostics/report.zip`, {
        method: 'POST',
        headers,
      })
    } catch {
      throw offlineError()
    }
    if (!res.ok) throw await errorFromResponse(res)
    const filename =
      parseContentDispositionFilename(res.headers.get('content-disposition')) ??
      `ferrocast-support-${formatSupportTimestamp()}.zip`
    return { blob: await res.blob(), filename }
  }
  downloadSupportReportZip = async (): Promise<Blob> => {
    const file = await this.downloadSupportReportFile()
    return file.blob
  }
  /** A GET that answers a file (Studio's marker export), as a Blob. */
  downloadFile = async (path: string): Promise<Blob> => {
    this.check('GET', path)
    const headers: Record<string, string> = {}
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    let res: Response
    try {
      res = await this.doFetch(`${this.base}${path}`, { method: 'GET', headers })
    } catch {
      throw offlineError()
    }
    if (!res.ok) throw await errorFromResponse(res)
    return res.blob()
  }
  /** Imports a `.ferropack` exported from Ferrocast (a backup is taken first). */
  importPack = (file: Blob, name: string) => {
    const form = new FormData()
    form.append('file', file, name)
    return this.request<PackImportReport>('POST', '/api/v1/import', undefined, form)
  }
  /** Reads a StreamElements channel with its JWT. Nothing is written; the token isn't kept. */
  previewStreamElements = (token: string) =>
    this.post<ImportPreview>('/api/v1/import/streamelements/preview', { token })
  /** Reads Streamlabs exports (CSV or .xlsx). `platform` says whose viewers the points are. */
  previewStreamlabs = (files: {
    platform?: ChatPlatform
    points?: { file: Blob; name: string }
    tips?: { file: Blob; name: string }
  }) => {
    const form = new FormData()
    if (files.platform) form.append('platform', files.platform)
    if (files.points) form.append('points', files.points.file, files.points.name)
    if (files.tips) form.append('tips', files.tips.file, files.tips.name)
    return this.request<ImportPreview>('POST', '/api/v1/import/streamlabs/preview', undefined, form)
  }
  /** Imports what a preview showed (backup first, one transaction). */
  applyImport = (previewId: string, onConflict: ConflictChoice) =>
    this.post<ImportReport>('/api/v1/import/apply', {
      preview_id: previewId,
      on_conflict: onConflict,
    })
  /** Chat the filter held for a mod, oldest first. */
  held = () => this.get<FerroEvent[]>('/api/v1/mod/held')
  /** Approves a held message: chat overlays show it. 404 `held_not_found` if another mod got there first. */
  releaseHeld = (eventId: string) => this.post<void>(`/api/v1/mod/held/${enc(eventId)}/release`)
  /** Removes a held message: it's deleted on its platform. */
  dropHeld = (eventId: string) => this.post<void>(`/api/v1/mod/held/${enc(eventId)}/drop`)
  backups = () => this.get<Backup[]>('/api/v1/backups')
  /** Takes a backup now; answers the new list. */
  backupNow = () => this.post<Backup[]>('/api/v1/backups')
  restoreBackup = (id: string) => this.post<RestoreResult>(`/api/v1/backups/${enc(id)}/restore`)
  sessionStats = () => this.get<SessionStats>('/api/v1/stats/session')
  /** Follower and paid-subscriber totals of the connected channels (the Counter widget). */
  channelTotals = () => this.get<ChannelTotalsResponse>('/api/v1/channel-totals')
  /** This stream so far, or the last one; `since` picks another start. */
  recap = (since?: number) =>
    this.get<Recap>(since === undefined ? '/api/v1/recap' : `/api/v1/recap?since=${since}`)
  updates = () => this.get<UpdateInfo>('/api/v1/updates')
  /** "Check for updates": answers once the desktop app has read the feed. 409 `no_updater` headless. */
  checkUpdates = () => this.post<UpdateInfo>('/api/v1/updates/check')
  /** The desktop app downloads, checks and installs it (progress in `update` frames). 409 while live. */
  installUpdate = () => this.post<{ installing: string }>('/api/v1/updates/install')
  /** "Restart to finish" after an install. 409 `not_ready`, 409 `live`. */
  restartForUpdate = () => this.post<{ restarting: string }>('/api/v1/updates/restart')
  /** Local scoped API keys & redacted usage audit (PC-only). */
  apiKeys = () => this.get<import('./api-keys').ApiKeysView>('/api/v1/api-keys')
  /** Creates a local API key and returns its secret token once. */
  createApiKey = (body: import('./api-keys').ApiKeyCreate) =>
    this.post<import('./api-keys').ApiKeyCreated>('/api/v1/api-keys', body)
  /** Revokes a local API key immediately. */
  revokeApiKey = (id: string) => this.del(`/api/v1/api-keys/${enc(id)}`)
}

export function formatSupportTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
}

export function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null
  const extMatch = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')?([^;\s]+)/i)
  const plainMatch = header.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i)
  let raw = extMatch?.[1] ?? plainMatch?.[1] ?? plainMatch?.[2]
  if (!raw) return null
  if (extMatch?.[1]) {
    try {
      raw = decodeURIComponent(raw)
    } catch {
      // keep raw
    }
  }
  const base = raw.replace(/[/\\]/g, '/').split('/').pop()?.trim() ?? ''
  if (!base || base === '.' || base === '..') return null
  return base
}

function enc(s: string): string {
  return encodeURIComponent(s)
}
