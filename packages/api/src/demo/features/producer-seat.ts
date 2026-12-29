// Producer Seat in the demo, like the engine (`crates/engine/src/producer.rs`): one link or one
// person at a time, a link only with Pro, and somebody "opens" the link a few seconds later.

import type { ProducerPrivate, ProducerSeatView } from '../../producer-seat'
import type { ProView } from '../../pro'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type DemoHost, type Routed } from './host'

const LINK_MS = 2 * 3_600_000
const JOINS_AFTER_MS = 6_000
const CUE_AFTER_MS = 9_000

export class DemoProducerSeat implements DemoFeature {
  private seat: ProducerSeatView = {
    link: null,
    person: null,
    private: { scenes: [], sounds: [] },
  }
  private name = ''
  private made = 0

  constructor(
    private readonly pro: () => ProView,
    private readonly host: Pick<DemoHost, 'broadcastLive' | 'later'>,
  ) {}

  private view(): ProducerSeatView {
    if (this.seat.link && this.seat.link.expires_at <= Date.now()) this.seat.link = null
    return clone(this.seat)
  }

  private tell(): void {
    this.host.broadcastLive({ v: 1, type: 'producer_seat', data: this.view() })
  }

  /** The friend opened the link and pressed Join. */
  join(): void {
    // An old link (the computer slept) lets nobody in.
    if (!this.view().link) return
    this.seat.link = null
    this.seat.person = { name: this.name, joined_at: Date.now(), watching: true }
    this.tell()
  }

  cue(cue: string): void {
    if (!this.seat.person) return
    this.host.broadcastLive({ v: 1, type: 'producer_cue', data: { cue, at: Date.now() } })
  }

  private make(body: unknown): { url: string; expires_at: number; name: string } {
    const p = this.pro()
    if (!p.active || !p.features.producer_seat)
      throw new HttpError(
        402,
        'pro_required',
        'This runs on Ferrocast’s servers and is part of Pro.',
        'See Settings › Pro. Everything free in Ferrocast stays free.',
      )
    const b = body === undefined || body === null ? {} : requireObj(body)
    const now = this.view()
    if ((now.link || now.person) && b.replace !== true)
      throw new HttpError(409, 'seat_taken', 'The producer seat is already taken.')
    this.name = (typeof b.name === 'string' ? b.name.trim().slice(0, 40) : '') || 'Producer'
    const mine = ++this.made
    const link = {
      url: `https://ferrocast.clearcraftlabs.com/app/producer.html#pair=DEMQSEAT${String(mine + 21)}`,
      expires_at: Date.now() + LINK_MS,
    }
    this.seat.link = link
    this.seat.person = null
    this.tell()
    this.host.later(() => {
      if (mine !== this.made) return
      this.join()
      this.host.later(() => mine === this.made && this.cue('mic'), CUE_AFTER_MS)
    }, JOINS_AFTER_MS)
    return { ...link, name: this.name }
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (seg[0] !== 'producer' || seg.length !== 2) return NOT_MINE
    if (seg[1] === 'seat') {
      if (method === 'GET') return this.view()
      if (method === 'POST') return this.make(body)
      if (method === 'DELETE') {
        this.made++
        this.seat.link = null
        this.seat.person = null
        this.tell()
        return undefined
      }
    }
    if (seg[1] === 'private' && method === 'PUT') {
      const b = requireObj(body) as Partial<ProducerPrivate>
      this.seat.private = { scenes: [...(b.scenes ?? [])], sounds: [...(b.sounds ?? [])] }
      this.tell()
      return clone(this.seat.private)
    }
    return NOT_MINE
  }
}
