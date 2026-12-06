// The flat colour the alert preview can sit on (Streamlabs has one: it proves an alert reads on
// any colour). Remembered per person on this PC, never sent anywhere.

export const DEFAULT_BACKDROP = '#181818'
const KEY = 'fc.previewColour'

/** `#rgb` / `#rrggbb` (hash optional, any case) as `#rrggbb`, or null when it is neither. */
export function parseHex(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!m) return null
  const h = m[1]!.toLowerCase()
  return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`
}

export function readBackdropColour(fallback: string = DEFAULT_BACKDROP): string {
  try {
    return parseHex(localStorage.getItem(KEY) ?? '') ?? fallback
  } catch {
    return fallback
  }
}

export function saveBackdropColour(hex: string): void {
  const v = parseHex(hex)
  if (!v) return
  try {
    localStorage.setItem(KEY, v)
  } catch {
    // ignore: the colour just isn't remembered
  }
}
