/** Token helpers for the alert text fields ({name}, {amount}...). */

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
