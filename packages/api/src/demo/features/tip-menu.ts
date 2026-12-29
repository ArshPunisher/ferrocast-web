// Pro Paid Menu and Viewer Request inbox in the demo engine, matching the relay
// (`crates/relay/src/tips/menu.rs`) and store (`crates/store/src/repo/requests.rs`):
// 402 `pro_required` without Pro on `/tips/menu`, code allocation (`M1`.., new code when
// kind changes, never reused), 20-item / text / 3-decimal currency validation, and
// keyset-paginated viewer requests that remain usable even when Pro is inactive.

import {
  TIP_MENU_LIMITS,
  isThreeLetterCurrency,
  normaliseTipMenuCurrency,
  tipMenuItemProblem,
  type TipMenuItem,
  type TipMenuItemInput,
  type TipMenuPages,
  type TipMenuView,
  type TipRequest,
  type TipRequestsPage,
} from '../../tip-menu'
import { cleanTipText } from '../../tips'
import type { LiveFrame, TipSettings } from '../../types'
import { HttpError } from '../http-error'
import { NOT_MINE, clone, requireObj, type DemoFeature, type Routed } from './host'

function compareRequests(a: TipRequest, b: TipRequest): number {
  const rankA = a.state === 'open' ? 0 : 1
  const rankB = b.state === 'open' ? 0 : 1
  if (rankA !== rankB) return rankA - rankB
  if (a.created_at !== b.created_at) return b.created_at - a.created_at
  if (a.provider !== b.provider) return a.provider < b.provider ? -1 : 1
  if (a.payment_id !== b.payment_id) return a.payment_id < b.payment_id ? -1 : 1
  return 0
}

function encodeCursor(r: TipRequest): string {
  const rank = r.state === 'open' ? 0 : 1
  return `${rank}:${r.created_at}:${encodeURIComponent(r.provider)}:${encodeURIComponent(r.payment_id)}`
}

interface ParsedCursor {
  rank: number
  created_at: number
  provider: string
  payment_id: string
}

function decodeCursor(raw: string): ParsedCursor {
  const parts = raw.split(':')
  if (parts.length !== 4) throw new HttpError(400, 'invalid', 'Invalid requests cursor.')
  const rank = Number(parts[0])
  const created_at = Number(parts[1])
  if (!Number.isInteger(rank) || (rank !== 0 && rank !== 1) || !Number.isFinite(created_at)) {
    throw new HttpError(400, 'invalid', 'Invalid requests cursor.')
  }
  try {
    return {
      rank,
      created_at,
      provider: decodeURIComponent(parts[2] ?? ''),
      payment_id: decodeURIComponent(parts[3] ?? ''),
    }
  } catch {
    throw new HttpError(400, 'invalid', 'Invalid requests cursor.')
  }
}

function afterCursor(r: TipRequest, cur: ParsedCursor): boolean {
  const rank = r.state === 'open' ? 0 : 1
  if (rank !== cur.rank) return rank > cur.rank
  if (r.created_at !== cur.created_at) return r.created_at < cur.created_at
  if (r.provider !== cur.provider) return r.provider > cur.provider
  return r.payment_id > cur.payment_id
}

function seedItems(): TipMenuItem[] {
  return [
    {
      code: 'M1',
      kind: 'ask',
      title: 'Pick the next game',
      amount: 15_000,
      currency: 'INR',
      ask: 'Game and mode',
      on: true,
      sound: null,
    },
    {
      code: 'M2',
      kind: 'ask',
      title: 'Review my clip',
      amount: 25_000,
      currency: 'INR',
      ask: 'Link to your clip',
      on: true,
      sound: null,
    },
    {
      code: 'M3',
      kind: 'sound',
      title: 'Airhorn chime',
      amount: 5_000,
      currency: 'INR',
      ask: null,
      on: true,
      sound: 'm-chime',
    },
  ]
}

function seedRequests(now: number): TipRequest[] {
  return [
    {
      provider: 'razorpay',
      payment_id: 'pay_demo_menu_1',
      code: 'M1',
      kind: 'ask',
      title: 'Pick the next game',
      price: 15_000,
      currency: 'INR',
      paid: 15_000,
      viewer: 'Asha',
      message: 'Duo queue in Valorant?\nTag: Asha#7412 (Mumbai server)',
      state: 'open',
      refund_state: 'none',
      refunded: 0,
      created_at: now - 4 * 60_000,
      done_at: null,
    },
    {
      provider: 'razorpay',
      payment_id: 'pay_demo_menu_2',
      code: 'M2',
      kind: 'ask',
      title: 'Review my clip',
      price: 25_000,
      currency: 'INR',
      paid: 25_000,
      viewer: 'Vikram',
      message:
        'Here is the round 14 clutch on Ascent B site with 12 HP after both smokes faded early.\n' +
        'Around 01:42 my crosshair drifts low before peeking mid, and I held onto my flash instead of calling a fast retake.\n' +
        'Can you check whether backing off into market for the 2v2 post-plant was the right play here?',
      state: 'open',
      refund_state: 'none',
      refunded: 0,
      created_at: now - 18 * 60_000,
      done_at: null,
    },
    {
      provider: 'razorpay',
      payment_id: 'pay_demo_menu_3',
      code: 'M1',
      kind: 'ask',
      title: 'Pick the next game',
      price: 15_000,
      currency: 'INR',
      paid: 15_000,
      viewer: 'Daniel',
      message: 'Rocket League 2v2 tonight?',
      state: 'open',
      refund_state: 'refunded',
      refunded: 15_000,
      created_at: now - 42 * 60_000,
      done_at: null,
    },
    {
      provider: 'razorpay',
      payment_id: 'pay_demo_menu_4',
      code: 'M3',
      kind: 'sound',
      title: 'Airhorn chime',
      price: 5_000,
      currency: 'INR',
      paid: 5_000,
      viewer: 'Meghna',
      message: 'Hype drop!',
      state: 'done',
      refund_state: 'none',
      refunded: 0,
      created_at: now - 95 * 60_000,
      done_at: now - 95 * 60_000,
    },
  ]
}

export class DemoTipMenu implements DemoFeature {
  private pages: TipMenuPages = { razorpay: 'INR', stripe: null }
  private items: TipMenuItem[] = seedItems()
  private updatedAt: number | null = Date.now() - 3_600_000
  private lastCode = 3
  private requestRows: TipRequest[] = seedRequests(Date.now())

  constructor(
    private readonly proOpen: () => boolean,
    private readonly tips: () => TipSettings,
    private readonly hasSound: (id: string) => boolean,
    private readonly broadcastLive: (frame: LiveFrame) => void,
  ) {}

  isOpen(): boolean {
    return this.proOpen()
  }

  enabledItems(): TipMenuItem[] {
    return this.items.filter((i) => i.on).map((i) => clone(i))
  }

  openCount(): number {
    return this.requestRows.filter((r) => r.state === 'open').length
  }

  /** Appends a new request row (from a simulated live tip or test) and broadcasts `tip_requests`. */
  recordRequest(input: {
    provider: string
    payment_id: string
    code?: string
    kind?: TipMenuItem['kind'] | ''
    title?: string
    price: number
    currency: string
    paid?: number
    viewer: string
    message: string
    created_at?: number
    refund_state?: TipRequest['refund_state']
    refunded?: number
    state?: TipRequest['state']
  }): TipRequest {
    const existing = this.requestRows.find(
      (r) => r.provider === input.provider && r.payment_id === input.payment_id,
    )
    if (existing) return clone(existing)
    const now = input.created_at ?? Date.now()
    const kind = input.kind ?? ''
    const state = input.state ?? (kind === 'sound' ? 'done' : 'open')
    const row: TipRequest = {
      provider: input.provider,
      payment_id: input.payment_id,
      code: input.code ?? '',
      kind,
      title: input.title ?? '',
      price: input.price,
      currency: normaliseTipMenuCurrency(input.currency),
      paid: input.paid ?? input.price,
      viewer: input.viewer,
      message: input.message,
      state,
      refund_state: input.refund_state ?? 'none',
      refunded: input.refunded ?? 0,
      created_at: now,
      done_at: state === 'done' ? now : null,
    }
    this.requestRows.push(row)
    this.broadcastLive({
      v: 1,
      type: 'tip_requests',
      data: { open_count: this.openCount() },
    })
    return clone(row)
  }

  route(method: string, seg: string[], body: unknown, url?: URL): Routed {
    if (seg[0] !== 'tips') return NOT_MINE

    if (seg[1] === 'menu' && seg.length === 2) {
      if (method === 'GET') {
        this.requirePro()
        return clone(this.view())
      }
      if (method === 'PUT') {
        this.requirePro()
        return clone(this.save(body))
      }
      return NOT_MINE
    }

    if (seg[1] === 'requests' && seg.length === 2 && method === 'GET') {
      return clone(this.listRequests(url))
    }

    if (
      seg[1] === 'requests' &&
      seg.length === 5 &&
      method === 'POST' &&
      (seg[4] === 'done' || seg[4] === 'open')
    ) {
      const provider = seg[2] ?? ''
      const paymentId = seg[3] ?? ''
      return clone(this.setRequestState(provider, paymentId, seg[4]))
    }

    return NOT_MINE
  }

  private requirePro(): void {
    if (!this.proOpen()) {
      throw new HttpError(
        402,
        'pro_required',
        'Paid menu needs Ferrocast Pro.',
        'Turn on Pro to set up menu items.',
      )
    }
  }

  private view(): TipMenuView {
    return {
      pages: clone(this.pages),
      updated_at: this.updatedAt,
      items: clone(this.items),
    }
  }

  private save(body: unknown): TipMenuView {
    if (!this.tips().page_url) {
      throw new HttpError(
        422,
        'no_tip_page',
        'Create your tip page first.',
        'Menu requests live on your tip page.',
      )
    }
    const obj = requireObj(body) as Record<string, unknown>
    if (typeof obj.pages !== 'object' || obj.pages === null || Array.isArray(obj.pages)) {
      throw new HttpError(400, 'invalid', 'pages must be an object.')
    }
    const rawPages = obj.pages as Record<string, unknown>
    const parsePageCurrency = (val: unknown, label: string): string | null => {
      if (val == null || val === '') return null
      if (typeof val !== 'string') {
        throw new HttpError(400, 'invalid', `${label} currency must be a 3-letter code.`)
      }
      const c = normaliseTipMenuCurrency(val)
      if (!isThreeLetterCurrency(c)) {
        throw new HttpError(400, 'invalid', `${label} currency must be a 3-letter code.`)
      }
      return c
    }
    const pages: TipMenuPages = {
      razorpay: parsePageCurrency(rawPages.razorpay, 'Razorpay'),
      stripe: parsePageCurrency(rawPages.stripe, 'Stripe'),
    }

    if (!Array.isArray(obj.items)) {
      throw new HttpError(400, 'invalid', 'items must be an array.')
    }
    if (obj.items.length > TIP_MENU_LIMITS.itemsMax) {
      throw new HttpError(
        400,
        'invalid',
        `A menu can hold up to ${TIP_MENU_LIMITS.itemsMax} items.`,
      )
    }

    const prevByCode = new Map(this.items.map((item) => [item.code, item]))
    const seenCodes = new Set<string>()
    let nextCodeNum = this.lastCode
    const nextItems: TipMenuItem[] = []

    for (const raw of obj.items) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new HttpError(400, 'invalid', 'Each menu item must be an object.')
      }
      const entry = raw as Record<string, unknown>
      const kind = entry.kind
      if (kind !== 'ask' && kind !== 'sound') {
        throw new HttpError(400, 'invalid', 'Each item kind must be "ask" or "sound".')
      }
      if (kind === 'ask' && entry.sound != null && entry.sound !== '') {
        throw new HttpError(400, 'invalid', 'sound is only used for "sound" items.')
      }
      if (kind === 'sound' && typeof entry.ask === 'string' && cleanTipText(entry.ask) !== '') {
        throw new HttpError(400, 'invalid', 'ask is only used for "ask" items.')
      }

      const rawTitle = typeof entry.title === 'string' ? entry.title : ''
      const title = cleanTipText(rawTitle)
      const currency =
        typeof entry.currency === 'string' ? normaliseTipMenuCurrency(entry.currency) : ''
      const amount = typeof entry.amount === 'number' ? entry.amount : Number.NaN
      const ask =
        kind === 'ask' ? cleanTipText(typeof entry.ask === 'string' ? entry.ask : '') : null
      const sound = kind === 'sound' && typeof entry.sound === 'string' ? entry.sound.trim() : null

      const candidate: TipMenuItemInput = {
        kind,
        title,
        amount,
        currency,
        ask: kind === 'ask' ? ask : null,
        on: entry.on === undefined ? true : Boolean(entry.on),
        sound: kind === 'sound' ? sound : null,
      }
      const problem = tipMenuItemProblem(candidate)
      if (problem) {
        throw new HttpError(400, 'invalid', problem.message)
      }
      if (kind === 'sound' && (!sound || !this.hasSound(sound))) {
        throw new HttpError(400, 'invalid', 'Sound items must point to an uploaded sound.')
      }

      let code: string
      const rawCode = typeof entry.code === 'string' ? entry.code.trim() : ''
      if (rawCode) {
        const existing = prevByCode.get(rawCode)
        if (!existing) {
          throw new HttpError(400, 'invalid', `Unknown menu item code "${rawCode}".`)
        }
        if (seenCodes.has(rawCode)) {
          throw new HttpError(400, 'invalid', `Duplicate menu item code "${rawCode}".`)
        }
        seenCodes.add(rawCode)
        if (existing.kind === kind) {
          code = existing.code
        } else {
          nextCodeNum += 1
          code = `M${nextCodeNum}`
        }
      } else {
        nextCodeNum += 1
        code = `M${nextCodeNum}`
      }

      nextItems.push({
        code,
        kind,
        title,
        amount,
        currency,
        ask: kind === 'ask' ? ask : null,
        on: Boolean(candidate.on),
        sound: kind === 'sound' ? sound : null,
      })
    }

    this.lastCode = nextCodeNum
    this.pages = pages
    this.items = nextItems
    this.updatedAt = Date.now()
    return this.view()
  }

  private listRequests(url?: URL): TipRequestsPage {
    const rawLimit = url?.searchParams.get('limit')
    let limit = 50
    if (rawLimit !== null && rawLimit !== undefined && rawLimit !== '') {
      const parsed = Number(rawLimit)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
        throw new HttpError(400, 'invalid', 'limit must be between 1 and 200.')
      }
      limit = parsed
    }

    const rawCursor = url?.searchParams.get('cursor')
    const cursor = rawCursor ? decodeCursor(rawCursor) : null

    const sorted = [...this.requestRows].sort(compareRequests)
    const filtered = cursor ? sorted.filter((r) => afterCursor(r, cursor)) : sorted
    const slice = filtered.slice(0, limit)
    const next_cursor =
      filtered.length > limit && slice.length > 0 ? encodeCursor(slice[slice.length - 1]!) : null

    return {
      requests: slice,
      next_cursor,
      open_count: this.openCount(),
    }
  }

  private setRequestState(
    provider: string,
    paymentId: string,
    nextState: 'done' | 'open',
  ): TipRequest {
    const row = this.requestRows.find((r) => r.provider === provider && r.payment_id === paymentId)
    if (!row) {
      throw new HttpError(404, 'not_found', 'Tip request not found.')
    }
    if (row.state !== nextState) {
      row.state = nextState
      row.done_at = nextState === 'done' ? Date.now() : null
      this.broadcastLive({
        v: 1,
        type: 'tip_requests',
        data: { open_count: this.openCount() },
      })
    }
    return row
  }

  /** Helper used by demo live tips to optionally turn an incoming tip into a menu request. */
  maybeRecordLiveTip(input: {
    provider: string
    payment_id: string
    viewer: string
    amount: number
    currency: string
  }): TipRequest | null {
    const item = this.items.find(
      (i) => i.on && i.amount === input.amount && i.currency === input.currency,
    )
    if (!item) return null
    const message =
      item.kind === 'ask'
        ? item.ask
          ? `${item.ask}: Ready when you are!`
          : 'Playing next!'
        : 'Dropped a menu sound!'
    return this.recordRequest({
      provider: input.provider,
      payment_id: input.payment_id,
      code: item.code,
      kind: item.kind,
      title: item.title,
      price: item.amount,
      currency: item.currency,
      paid: input.amount,
      viewer: input.viewer,
      message,
    })
  }
}
