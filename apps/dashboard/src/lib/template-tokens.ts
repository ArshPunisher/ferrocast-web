/** Token helpers for the alert text fields ({name}, {amount}...). */

import { KNOWN_VARS, designSample, eventVars, type EventKey } from '@ferrocast/api'

/** Each token in plain words (the palette's tooltips and the screen reader's description). */
export const TOKEN_LABELS: Record<string, string> = {
  name: 'Viewer name',
  user: 'Username',
  platform: 'Platform',
  amount: 'Amount',
  currency: 'Currency',
  message: 'Message',
  months: 'Months',
  months_text: 'Months text',
  tier: 'Tier',
  gifter: 'Gifter',
  count: 'Gift count',
  count_text: 'Gift count text',
  value: 'Bits / KICKs',
  unit: 'Unit',
  viewers: 'Raid viewers',
  viewers_text: 'Viewers text',
  reward: 'Reward name',
  cost: 'Reward cost',
}

export interface TokenChoice {
  key: string
  label: string
  /** The event carries it (its sample has a value); the rest still work but may come out empty. */
  own: boolean
}

/**
 * The palette for an event: the tokens its alert really carries first (the viewer name leading,
 * the platform and username last of those), then every other token, so none is out of reach.
 */
export function tokensForEvent(ev: EventKey): TokenChoice[] {
  const sample = designSample(ev)
  const carried = new Set(sample ? Object.keys(eventVars(sample)) : [])
  const known = KNOWN_VARS as readonly string[]
  const rank = (k: string) => (k === 'name' ? 0 : k === 'user' ? 2 : k === 'platform' ? 3 : 1)
  const own = known.filter((k) => carried.has(k)).sort((a, b) => rank(a) - rank(b))
  const rest = known.filter((k) => !carried.has(k))
  return [...own.map((k) => [k, true] as const), ...rest.map((k) => [k, false] as const)].map(
    ([key, isOwn]) => ({ key, label: TOKEN_LABELS[key] ?? key, own: isOwn }),
  )
}

export interface ParsedToken {
  raw: string
  key: string
  start: number
  end: number
  valid: boolean
}

/** The {tokens} in a text, each marked valid when its key is one of `allowed`. */
export function scanTokens(text: string, allowed: ReadonlySet<string>): ParsedToken[] {
  const out: ParsedToken[] = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue
    if (text[i + 1] === '{') {
      i += 1
      continue
    }
    const end = text.indexOf('}', i + 1)
    if (end === -1) break
    const raw = text.slice(i, end + 1)
    const inner = text.slice(i + 1, end)
    const key = inner.split('|')[0] ?? ''
    if (key.length > 0 && /^[A-Za-z0-9_:]+$/.test(key)) {
      out.push({ raw, key, start: i, end: end + 1, valid: allowed.has(key) })
    }
    i = end
  }
  return out
}

/**
 * `value` with `token` written over the selection, or null when it would not fit in
 * `maxLength` (cutting the end would slice the token or text the writer did not select).
 */
export function insertTokenAt(
  value: string,
  start: number,
  end: number,
  token: string,
  maxLength: number,
): string | null {
  const next = value.slice(0, start) + token + value.slice(end)
  return next.length > maxLength ? null : next
}
