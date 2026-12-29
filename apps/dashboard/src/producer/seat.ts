// The seat while it's taken: the show as the PC last told it, the person's own change on top until
// the PC answers, and the one live connection that keeps both up to date.

import { ReconnectingSocket, type SocketFactory } from '@ferrocast/api/socket'
import { SeatError, type AlertAct, type ChatLine, type Cue, type SeatApi, type Show } from './api'

export interface SeatState {
  /** Null until the first answer. */
  show: Show | null
  /** The live connection is up. */
  online: boolean
  /** The seat is over: removed, replaced, the stream ended, or its 8 hours are up. */
  ended: boolean
  chat: ShownLine[]
  /** What just happened or didn't, for a few seconds. */
  note: { text: string; bad: boolean; n: number } | null
  /** When viewers are back after an Oops (page clock, ms); 0 when nothing is held back. */
  backAt: number
}

/** A chat line with its own number, so a new one doesn't redraw the others. */
export type ShownLine = ChatLine & { n: number }

const CHAT_MAX = 200
/** A fader sends at most this often; its last place is always sent. */
export const FADER_EVERY_MS = 125
const NOTE_MS = 4000
/** Close codes that end the seat (the relay's `proxy.rs`). */
const GONE = new Set([4401, 4402])

type Fader = { want: number; timer: ReturnType<typeof setTimeout> | null; busy: boolean }

export class Seat {
  state: SeatState = { show: null, online: false, ended: false, chat: [], note: null, backAt: 0 }
  private readonly heard = new Set<() => void>()
  private readonly meters = new Set<(levels: Record<string, number>) => void>()
  private readonly faders = new Map<string, Fader>()
  /** What this person changed and the PC hasn't confirmed: shown instead of the last answer. */
  private readonly mine: {
    scene: string | null
    sounds: Map<string, { volume?: number; muted?: boolean }>
  } = { scene: null, sounds: new Map() }
  private told: Show | null = null
  private socket: ReconnectingSocket | null = null
  private noteTimer: ReturnType<typeof setTimeout> | null = null
  private notes = 0
  private lines = 0

  constructor(
    readonly api: SeatApi,
    private readonly factory: SocketFactory,
    private readonly now: () => number = () => performance.now(),
  ) {}

  subscribe = (fn: () => void): (() => void) => {
    this.heard.add(fn)
    return () => void this.heard.delete(fn)
  }
  snapshot = (): SeatState => this.state
  /** Sound levels, eight times a second: drawn without a render. */
  onLevels(fn: (levels: Record<string, number>) => void): () => void {
    this.meters.add(fn)
    return () => void this.meters.delete(fn)
  }

  start(): void {
    this.socket = new ReconnectingSocket({
      url: () => this.api.liveUrl().catch((e: unknown) => Promise.reject(this.maybeOver(e))),
      factory: this.factory,
      onMessage: (raw) => this.frame(raw),
      onState: (s) => {
        this.set({ online: s === 'open' })
        // Everything is asked again after a gap: what happened meanwhile wasn't sent.
        if (s === 'open') void this.refresh()
      },
      onClose: (code) => {
        if (!GONE.has(code)) return undefined
        this.over()
        return 'stop'
      },
    })
    this.socket.start()
    void this.refresh()
  }

  stop(): void {
    this.socket?.stop()
    this.socket = null
    if (this.noteTimer) clearTimeout(this.noteTimer)
    for (const f of this.faders.values()) if (f.timer) clearTimeout(f.timer)
    this.faders.clear()
  }

  private async refresh(): Promise<void> {
    const [show, chat] = await Promise.allSettled([this.api.show(), this.api.chat()])
    if (show.status === 'fulfilled') this.tell(show.value)
    else this.maybeOver(show.reason)
    if (chat.status === 'fulfilled') this.set({ chat: chat.value.slice(-CHAT_MAX).map(this.shown) })
  }

  private frame(raw: unknown): void {
    let f: { type?: unknown; data?: unknown } | null
    try {
      f = JSON.parse(String(raw)) as typeof f
    } catch {
      return
    }
    if (!f || typeof f.data !== 'object' || f.data === null) return
    if (f.type === 'producer') this.tell(f.data as Show)
    else if (f.type === 'producer_chat')
      this.set({ chat: [...this.state.chat, this.shown(f.data as ChatLine)].slice(-CHAT_MAX) })
    else if (f.type === 'producer_levels')
      for (const fn of this.meters) fn(f.data as Record<string, number>)
  }

  private shown = (l: ChatLine): ShownLine => ({ ...l, n: ++this.lines })

  /** The PC's word. */
  private tell(show: Show): void {
    if (this.state.ended) return
    this.told = show
    if (show.on_air === this.mine.scene) this.mine.scene = null
    const back = show.oops?.back_ms ?? 0
    this.set({ show: this.seen(), backAt: back > 0 ? this.now() + back : 0 })
  }

  /** Something this person changed and the PC took. It says nothing about the Oops countdown. */
  private took(part: Partial<Show>): void {
    if (this.state.ended || !this.told) return
    this.told = { ...this.told, ...part }
    this.set({ show: this.seen() })
  }

  /** The last answer with this person's unconfirmed changes on top. */
  private seen(): Show | null {
    const t = this.told
    if (!t) return null
    return {
      ...t,
      on_air: this.mine.scene ?? t.on_air,
      sounds: t.sounds.map((s) => ({ ...s, ...this.mine.sounds.get(s.id) })),
    }
  }

  private set(part: Partial<SeatState>): void {
    this.state = { ...this.state, ...part }
    for (const fn of this.heard) fn()
  }

  private over(): void {
    this.stop()
    this.set({ ended: true, online: false })
  }

  private maybeOver(e: unknown): unknown {
    if (e instanceof SeatError && (e.status === 401 || e.status === 402)) this.over()
    return e
  }

  private say(text: string, bad = false): void {
    if (this.noteTimer) clearTimeout(this.noteTimer)
    this.set({ note: { text, bad, n: ++this.notes } })
    this.noteTimer = setTimeout(() => this.set({ note: null }), NOTE_MS)
  }

  private async run(act: () => Promise<unknown>, done?: string): Promise<boolean> {
    try {
      await act()
      if (done) this.say(done)
      return true
    } catch (e) {
      this.maybeOver(e)
      if (!this.state.ended) this.say(e instanceof Error ? e.message : "That didn't work.", true)
      return false
    }
  }

  async scene(id: string): Promise<void> {
    if (this.state.show?.on_air === id) return
    this.mine.scene = id
    this.set({ show: this.seen() })
    const ok = await this.run(() => this.api.scene(id))
    if (ok && this.told) this.told = { ...this.told, on_air: id }
    // A second press while the first was on its way owns the picture now.
    if (this.mine.scene === id) {
      this.mine.scene = null
      this.set({ show: this.seen() })
    }
  }

  private change(id: string, set: { volume?: number; muted?: boolean }): void {
    this.mine.sounds.set(id, { ...this.mine.sounds.get(id), ...set })
    this.set({ show: this.seen() })
  }

  private settle(id: string, key: 'volume' | 'muted', kept: number | boolean | null): void {
    const { [key]: _gone, ...rest } = this.mine.sounds.get(id) ?? {}
    if (Object.keys(rest).length) this.mine.sounds.set(id, rest)
    else this.mine.sounds.delete(id)
    if (kept !== null && this.told)
      this.told = {
        ...this.told,
        sounds: this.told.sounds.map((s) => (s.id === id ? { ...s, [key]: kept } : s)),
      }
    this.set({ show: this.seen() })
  }

  async mute(id: string, muted: boolean): Promise<void> {
    this.change(id, { muted })
    const ok = await this.run(() => this.api.sound(id, { muted }))
    if (this.mine.sounds.get(id)?.muted === muted) this.settle(id, 'muted', ok ? muted : null)
  }

  /** A fader being dragged: it moves at once here, and goes out at most eight times a second. */
  volume(id: string, volume: number): void {
    const v = Math.min(1, Math.max(0, volume))
    this.change(id, { volume: v })
    const f = this.faders.get(id) ?? { want: v, timer: null, busy: false }
    f.want = v
    this.faders.set(id, f)
    if (!f.timer && !f.busy) void this.push(id, f)
  }

  private async push(id: string, f: Fader): Promise<void> {
    const sent = f.want
    f.busy = true
    f.timer = setTimeout(() => {
      f.timer = null
      if (!f.busy) this.next(id, f, sent, true)
    }, FADER_EVERY_MS)
    const ok = await this.run(() => this.api.sound(id, { volume: sent }))
    f.busy = false
    if (!ok) {
      // Refused (the streamer has this one): back to what the PC says, nothing more to send.
      if (f.timer) clearTimeout(f.timer)
      this.faders.delete(id)
      this.settle(id, 'volume', null)
    } else if (!f.timer) this.next(id, f, sent, true)
  }

  private next(id: string, f: Fader, sent: number, ok: boolean): void {
    if (this.faders.get(id) !== f) return
    if (f.want !== sent) void this.push(id, f)
    else {
      this.faders.delete(id)
      this.settle(id, 'volume', ok ? sent : null)
    }
  }

  async oops(): Promise<void> {
    await this.run(async () => {
      const { cut_ms, back_ms } = await this.api.oops()
      this.set({ backAt: this.now() + back_ms })
      this.say(`Took back ${Math.round(cut_ms / 1000)} seconds`)
    })
  }

  async brb(on: boolean): Promise<void> {
    if (await this.run(() => this.api.brb(on))) this.took({ brb: on })
  }
  replay = () => this.run(() => this.api.replay(), 'Replay saved')
  marker = () => this.run(() => this.api.marker(), 'Moment marked')
  async alerts(act: AlertAct): Promise<void> {
    const ok = await this.run(() => this.api.alerts(act))
    if (ok && this.told && (act === 'pause' || act === 'resume'))
      this.took({ alerts: { ...this.told.alerts, paused: act === 'pause' } })
  }
  cue = (cue: Cue, label: string) => this.run(() => this.api.cue(cue), `Sent: ${label}`)
}
