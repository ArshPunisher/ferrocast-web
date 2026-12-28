// The producer's side of the Producer Seat (ferrocast docs/plan/PRODUCER-SEAT.md): one link, one
// small set of calls, nothing of the dashboard's own API.

export interface ShowScene {
  id: string
  name: string
}

export interface ShowSound extends ShowScene {
  /** 0 to 1. */
  volume: number
  muted: boolean
}

/** `GET /producer/show`, and the `producer` live frame. */
export interface Show {
  live: boolean
  live_since: number | null
  /** The scene on air; null while the streamer has a private one on. */
  on_air: string | null
  scenes: ShowScene[]
  sounds: ShowSound[]
  alerts: { paused: boolean; waiting: number }
  brb: boolean
  oops: { ready: boolean; back_ms: number; why_not_ready?: string } | null
  replay: boolean
  streamer: string
}

export interface ChatLine {
  platform: string
  name: string
  colour?: string | null
  text: string
}

export type Cue = 'mic' | 'camera' | 'loud' | 'wrap' | 'chat'
export type AlertAct = 'pause' | 'resume' | 'skip' | 'again'

/** What a call that didn't work says to the person. */
export class SeatError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

const TOKEN_KEY = 'fc-producer'

/** The seat this browser has; with `code`, only when it came in with that link. */
export function savedSeat(api: string, code?: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as {
      api?: unknown
      token?: unknown
      code?: unknown
    } | null
    if (code !== undefined && v?.code !== code) return null
    return v?.api === api && typeof v.token === 'string' ? v.token : null
  } catch {
    return null
  }
}

export function keepSeat(api: string, token: string, code: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ api, token, code }))
  } catch {
    // Storage blocked: the seat lasts until the page is closed.
  }
}

export function forgetSeat(): void {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore
  }
}

/** The link's code (`#pair=…`), or null when it's missing or cut short. */
export function seatCode(hash: string): string | null {
  return /[#&]pair=([A-Za-z0-9]{4,40})(?:&|$)/.exec(hash)?.[1] ?? null
}

async function call<T>(url: string, init: RequestInit, f: typeof fetch): Promise<T> {
  let res: Response
  try {
    res = await f(url, { ...init, cache: 'no-store' })
  } catch {
    throw new SeatError(0, 'offline', "Can't reach Ferrocast. Check your internet.")
  }
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: unknown; message?: unknown }
  } | null
  if (!res.ok) {
    const e = body?.error
    throw new SeatError(
      res.status,
      typeof e?.code === 'string' ? e.code : 'failed',
      typeof e?.message === 'string' ? e.message : "That didn't work. Try again.",
    )
  }
  return body as T
}

/** Uses the link up: only from the Join button, never by opening the page. */
export async function takeSeat(
  api: string,
  code: string,
  f: typeof fetch = fetch,
): Promise<string> {
  const v = await call<{ token: string }>(
    `${api}/v1/pair`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    },
    f,
  )
  return v.token
}

export interface SeatApi {
  show: () => Promise<Show>
  chat: () => Promise<ChatLine[]>
  scene: (id: string) => Promise<void>
  sound: (id: string, set: { volume?: number; muted?: boolean }) => Promise<void>
  oops: () => Promise<{ cut_ms: number; back_ms: number }>
  brb: (on: boolean) => Promise<void>
  replay: () => Promise<void>
  marker: () => Promise<void>
  alerts: (act: AlertAct) => Promise<void>
  cue: (cue: Cue) => Promise<void>
  watch: (offer: RTCSessionDescriptionInit) => Promise<RTCSessionDescriptionInit>
  stopWatching: () => Promise<void>
  /** Gives the seat back; it can't be taken again with the same link. */
  leave: () => Promise<void>
  liveUrl: () => Promise<string>
}

export function seatApi(api: string, token: string, f: typeof fetch = fetch): SeatApi {
  const go = <T>(method: string, path: string, body?: unknown) =>
    call<T>(
      `${api}${path}`,
      {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      f,
    )
  const at = (path: string) => `/api/v1/producer${path}`
  return {
    show: () => go('GET', at('/show')),
    chat: () => go('GET', at('/chat')),
    scene: (id) => go('POST', at('/scene'), { id }),
    sound: (id, set) => go('PUT', at(`/sounds/${encodeURIComponent(id)}`), set),
    oops: () => go('POST', at('/oops')),
    brb: (on) => go('POST', at('/brb'), { on }),
    replay: () => go('POST', at('/replay')),
    marker: () => go('POST', at('/marker')),
    alerts: (act) => go('POST', at(`/alerts/${act}`)),
    cue: (cue) => go('POST', at('/cue'), { cue }),
    // Both descriptions travel as JSON text: the PC hands them to its WebRTC side as they are.
    watch: async (offer) => {
      const { answer } = await go<{ answer: string }>('POST', at('/watch'), {
        offer: JSON.stringify(offer),
      })
      return JSON.parse(answer) as RTCSessionDescriptionInit
    },
    stopWatching: () => go('DELETE', at('/watch')),
    leave: () => go('POST', '/v1/forget'),
    liveUrl: async () => {
      const { ticket } = await go<{ ticket: string }>('POST', '/v1/ticket', { for: 'live' })
      return `${api.replace(/^http/, 'ws')}/api/v1/live?${new URLSearchParams({ ticket })}`
    },
  }
}
