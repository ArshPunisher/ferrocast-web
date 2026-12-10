export const MAX_CSS = 20_000

const BLOCKED_CSS_KEYWORDS = [
  'expression(',
  'javascript:',
  '-moz-binding',
  'behavior:',
  'image-set(',
  'src(',
  'image(',
] as const

export function isColor(s: unknown): boolean {
  if (typeof s !== 'string') return false
  if (s === 'transparent') return true
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)
}

function isHexDigit(c: string | undefined): boolean {
  return c !== undefined && /^[0-9a-fA-F]$/.test(c)
}

// The checks below walk code points (not UTF-16 units) and mirror the engine's `layer.rs` and the
// sandbox bootstrap, so all three canonicalize and refuse exactly the same CSS.

function isCssNonAsciiIdent(c: string): boolean {
  const n = c.codePointAt(0) ?? 0
  return (
    n === 0xb7 ||
    (n >= 0xc0 && n <= 0xd6) ||
    (n >= 0xd8 && n <= 0xf6) ||
    (n >= 0xf8 && n <= 0x37d) ||
    (n >= 0x37f && n <= 0x1fff) ||
    n === 0x200c ||
    n === 0x200d ||
    n === 0x203f ||
    n === 0x2040 ||
    (n >= 0x2070 && n <= 0x218f) ||
    (n >= 0x2c00 && n <= 0x2fef) ||
    (n >= 0x3001 && n <= 0xd7ff) ||
    (n >= 0xf900 && n <= 0xfdcf) ||
    (n >= 0xfdf0 && n <= 0xfffd) ||
    n >= 0x10000
  )
}

function isCssIdentChar(c: string | undefined): boolean {
  return c !== undefined && (/^[A-Za-z0-9_-]$/.test(c) || isCssNonAsciiIdent(c))
}

function isCssDigit(c: string | undefined): boolean {
  return c !== undefined && c >= '0' && c <= '9'
}

/** True when the text ends a number (`1`, `1.5`, `-2`), not an identifier ending in a digit (`a1`). */
function cssEndsWithNumber(out: string[]): boolean {
  let i = out.length - 1
  let digits = 0
  while (i >= 0 && (isCssDigit(out[i]) || out[i] === '.')) {
    if (isCssDigit(out[i])) digits += 1
    i -= 1
  }
  if (digits === 0) return false
  const prev = out[i]
  if (prev === undefined) return true
  if (prev === '-') return !(isCssIdentChar(out[i - 1]) || out[i - 1] === '\\')
  return !(isCssIdentChar(prev) || prev === '#' || prev === '@' || prev === '\\')
}

/**
 * Whether removing a comment would glue the text before it to the text after it into different
 * tokens (CSS Syntax 3, "serialization needs a comment"): identifier, number or hash followed by
 * an identifier, number, `-`, `(` or `%`, and the like. Anywhere else the comment just vanishes,
 * so `a<comment>:hover` and `div<comment>.card` stay the selectors they were.
 */
function commentNeedsSpace(out: string[], next: string | undefined): boolean {
  const last = out[out.length - 1]
  if (last === undefined || next === undefined) return false
  const nextIdentStart = /^[A-Za-z_\\]$/.test(next) || isCssNonAsciiIdent(next)
  const identLikeEnd = isCssIdentChar(last)
  if (identLikeEnd && (nextIdentStart || isCssDigit(next) || next === '-')) return true
  if (identLikeEnd && next === '(' && !cssEndsWithNumber(out)) return true
  if (cssEndsWithNumber(out) && (next === '%' || next === '.')) return true
  if ((last === '#' || last === '@') && (nextIdentStart || isCssDigit(next) || next === '-'))
    return true
  if ((last === '.' || last === '+') && isCssDigit(next)) return true
  return (
    (last === '/' && next === '*') ||
    (next === '>' && out[out.length - 2] === '-' && last === '-') ||
    (last === '!' && next === '-' && out[out.length - 2] === '<')
  )
}

function isCssSpace(c: string | undefined): boolean {
  return c === ' ' || c === '\t' || c === '\n'
}

function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => c.toLowerCase())
}

function decodeCodePoint(hex: string): string {
  const cp = parseInt(hex, 16)
  // CSS Syntax Level 3 §4.3.7: 0, surrogates, and > U+10FFFF map to U+FFFD.
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return '�'
  }
  return String.fromCodePoint(cp)
}

function startsValidCssEscape(chars: string[], i: number): boolean {
  return chars[i] === '\\' && chars[i + 1] !== undefined && chars[i + 1] !== '\n'
}

/** Reads one escape at `i` (copying it raw to `rawOut`); returns the decoded character or null. */
function readCssEscapeRaw(chars: string[], pos: { i: number }, rawOut: string[]): string | null {
  if (!startsValidCssEscape(chars, pos.i)) return null
  rawOut.push('\\')
  pos.i += 1
  let hex = ''
  while (hex.length < 6 && isHexDigit(chars[pos.i])) {
    rawOut.push(chars[pos.i]!)
    hex += chars[pos.i]
    pos.i += 1
  }
  if (hex === '') {
    const ch = chars[pos.i]!
    rawOut.push(ch)
    pos.i += 1
    return ch
  }
  if (isCssSpace(chars[pos.i])) {
    rawOut.push(chars[pos.i]!)
    pos.i += 1
  }
  return decodeCodePoint(hex)
}

function consumeCssIdent(chars: string[], pos: { i: number }, rawOut: string[]): string {
  let decoded = ''
  while (pos.i < chars.length) {
    const ch = readCssEscapeRaw(chars, pos, rawOut)
    if (ch !== null) {
      decoded += asciiLower(ch)
    } else if (isCssIdentChar(chars[pos.i])) {
      rawOut.push(chars[pos.i]!)
      decoded += asciiLower(chars[pos.i]!)
      pos.i += 1
    } else {
      break
    }
  }
  return decoded
}

/** Removes comments. A comment becomes a space only where it separates two tokens that would
 *  otherwise merge (`a/**\/b`); `join` drops it entirely so `u/**\/rl(` reads as `url(`. */
function stripCssComments(preprocessed: string, join: boolean): string {
  if (!preprocessed.includes('/*')) return preprocessed
  const chars = Array.from(preprocessed)
  const out: string[] = []
  const pos = { i: 0 }
  let quote: string | null = null
  while (pos.i < chars.length) {
    const i = pos.i
    const c = chars[i]!
    if (quote !== null) {
      out.push(c)
      pos.i += 1
      if (c === '\\') {
        if (pos.i < chars.length) {
          if (isHexDigit(chars[pos.i])) {
            let hexLen = 0
            while (hexLen < 6 && isHexDigit(chars[pos.i])) {
              out.push(chars[pos.i]!)
              pos.i += 1
              hexLen += 1
            }
            if (isCssSpace(chars[pos.i])) {
              out.push(chars[pos.i]!)
              pos.i += 1
            }
          } else {
            out.push(chars[pos.i]!)
            pos.i += 1
          }
        }
      } else if (c === quote || c === '\n') {
        quote = null
      }
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      out.push(c)
      pos.i += 1
    } else if (c === '/' && chars[i + 1] === '*') {
      let j = i + 2
      let closed = false
      while (j + 1 < chars.length) {
        if (chars[j] === '*' && chars[j + 1] === '/') {
          j += 2
          closed = true
          break
        }
        j += 1
      }
      if (closed) {
        if (!join && commentNeedsSpace(out, chars[j])) out.push(' ')
        pos.i = j
      } else {
        // Keep unclosed `/*` so the canonical output fails the no-'/*' check.
        out.push('/', '*')
        pos.i += 2
      }
    } else if (c === '<' && chars[i + 1] === '!' && chars[i + 2] === '-' && chars[i + 3] === '-') {
      out.push('<', '!', '-', '-')
      pos.i += 4
    } else if (c === '#' || c === '@' || isCssDigit(c)) {
      if (isCssDigit(c)) {
        while (isCssDigit(chars[pos.i])) {
          out.push(chars[pos.i]!)
          pos.i += 1
        }
        if (chars[pos.i] === '.' && isCssDigit(chars[pos.i + 1])) {
          out.push('.')
          pos.i += 1
          while (isCssDigit(chars[pos.i])) {
            out.push(chars[pos.i]!)
            pos.i += 1
          }
        }
      } else {
        out.push(c)
        pos.i += 1
      }
      consumeCssIdent(chars, pos, out)
    } else if (isCssIdentChar(c) || startsValidCssEscape(chars, i)) {
      const ident = consumeCssIdent(chars, pos, out)
      if (ident === 'url' && chars[pos.i] === '(') {
        out.push('(')
        pos.i += 1
        let j = pos.i
        while (isCssSpace(chars[j])) j += 1
        if (chars[j] !== '"' && chars[j] !== "'") {
          while (pos.i < chars.length) {
            const u = chars[pos.i]!
            out.push(u)
            pos.i += 1
            if (u === '\\') {
              if (pos.i < chars.length && chars[pos.i] !== '\n') {
                out.push(chars[pos.i]!)
                pos.i += 1
              }
            } else if (u === ')') {
              break
            }
          }
        }
      }
    } else {
      out.push(c)
      pos.i += 1
    }
  }
  return out.join('')
}

/** A string escape that re-serializes a character which would break a CSS string token. */
function cssStringEscape(c: string): string | null {
  switch (c) {
    case '\n':
    case '\r':
    case '\f':
      return '\\A '
    case '"':
      return '\\22 '
    case "'":
      return '\\27 '
    case '\\':
      return '\\5C '
    default:
      return null
  }
}

/**
 * Decodes CSS escapes. With `keepStringEscapes`, an escape inside a string token that decodes to a
 * newline, quote or backslash is written back as `\A `, `\22 `, `\27 ` or `\5C ` (a raw newline or
 * quote would make the string invalid, and the browser would drop the rule after it).
 */
function decodeCssEscapes(src: string, keepStringEscapes: boolean): string {
  if (!src.includes('\\')) return src
  const chars = Array.from(src)
  let out = ''
  let quote: string | null = null
  let i = 0
  while (i < chars.length) {
    const c = chars[i]!
    if (c !== '\\') {
      if (quote !== null) {
        if (c === quote || c === '\n') quote = null
      } else if (c === '"' || c === "'") {
        quote = c
      }
      out += c
      i += 1
      continue
    }
    if (i + 1 >= chars.length) {
      // Preserve a trailing backslash so step (b) rejects it.
      out += '\\'
      i += 1
      continue
    }
    if (chars[i + 1] === '\n') {
      i += 2
      continue
    }
    let decoded: string
    if (isHexDigit(chars[i + 1])) {
      i += 1
      let hex = ''
      while (hex.length < 6 && isHexDigit(chars[i])) {
        hex += chars[i]
        i += 1
      }
      if (isCssSpace(chars[i])) i += 1
      decoded = decodeCodePoint(hex)
    } else {
      decoded = chars[i + 1]!
      i += 2
    }
    const esc = keepStringEscapes && quote !== null ? cssStringEscape(decoded) : null
    out += esc ?? decoded
  }
  return out
}

interface CssView {
  /** Escapes in strings that decode to a newline, quote or backslash stay escaped (stored form). */
  keepStringEscapes: boolean
  /** A comment becomes nothing (not a space), so `u/**\/rl(` reads as `url(`. */
  joinComments: boolean
}

const CSS_OUTPUT: CssView = { keepStringEscapes: true, joinComments: false }
const CSS_DECODED: CssView = { keepStringEscapes: false, joinComments: false }
const CSS_JOINED: CssView = { keepStringEscapes: false, joinComments: true }

function preprocessCss(text: string): string {
  return text.replace(/\r\n|\r|\f/g, '\n').replace(/\0/g, '�')
}

function cssPass(text: string, view: CssView): string {
  return decodeCssEscapes(
    stripCssComments(preprocessCss(text), view.joinComments),
    view.keepStringEscapes,
  )
}

function canonicalizeView(css: string, view: CssView): string {
  let cur = css
  for (let pass = 0; pass < 3; pass += 1) {
    const next = cssPass(cur, view)
    if (next === cur) return next
    cur = next
  }
  // A decoded `\D ` or `\C ` can still be a raw CR/FF here; normalize once more so it is stable.
  return preprocessCss(cur)
}

/**
 * Canonicalizes untrusted CSS by normalizing line endings and NULs, stripping CSS comments,
 * and decoding CSS escapes until stable (up to 3 passes) so validators inspect the exact text
 * the browser renders. Escapes inside strings that decode to a newline, quote or backslash are
 * written back as `\A `, `\22 `, `\27 ` and `\5C `.
 */
export function canonicalizeCss(css: string): string {
  return canonicalizeView(css, CSS_OUTPUT)
}

/** True when every backslash is one of the four string escapes, inside a string token. */
function onlyStringEscapesRemain(canon: string): boolean {
  const chars = Array.from(canon)
  let quote: string | null = null
  let i = 0
  while (i < chars.length) {
    const c = chars[i]!
    if (c === '\\') {
      const rest = chars.slice(i + 1, i + 4).join('')
      const esc = ['A ', '22 ', '27 ', '5C '].find((e) => rest.startsWith(e))
      if (esc === undefined || quote === null) return false
      i += 1 + esc.length
      continue
    }
    if (quote !== null) {
      if (c === quote || c === '\n') quote = null
    } else if (c === '"' || c === "'") {
      quote = c
    }
    i += 1
  }
  return true
}

/** The canonical text with its four string escapes turned back into the characters they stand for. */
function undoStringEscapes(canon: string): string {
  const map: Record<string, string> = { 'A ': '\n', '22 ': '"', '27 ': "'", '5C ': '\\' }
  return canon.replace(/\\(A |22 |27 |5C )/g, (_m, e: string) => map[e]!)
}

function isCssControlChar(c: string): boolean {
  const n = c.charCodeAt(0)
  return n <= 0x1f || n === 0x7f
}

function isCssSpaceChar(c: string | undefined): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f'
}

/**
 * Checks every `url(` in the stored CSS the way a browser tokenizes it. A quoted `url("…")` must
 * hold a string that starts with `data:image/`. An unquoted one ends at `)` and must start with
 * `data:image/` too, and may not hold a quote, `(`, a backslash, a control character or inner
 * whitespace (the browser calls that a bad url). `url(` inside a string is plain text.
 */
function storedUrlsOk(canon: string): boolean {
  const chars = Array.from(canon)
  let i = 0
  while (i < chars.length) {
    const c = chars[i]!
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < chars.length && chars[j] !== c && chars[j] !== '\n') j += chars[j] === '\\' ? 2 : 1
      i = chars[j] === c ? j + 1 : j
    } else if (
      chars
        .slice(i, i + 4)
        .join('')
        .toLowerCase() === 'url('
    ) {
      i += 4
      while (isCssSpaceChar(chars[i])) i += 1
      let value = ''
      const q = chars[i]
      if (q === '"' || q === "'") {
        i += 1
        while (i < chars.length && chars[i] !== q && chars[i] !== '\n') {
          value += chars[i]
          i += 1
        }
        if (chars[i] !== q) return false
        value = undoStringEscapes(value)
        i += 1
        while (isCssSpaceChar(chars[i])) i += 1
        if (chars[i] !== ')') return false
      } else {
        for (;;) {
          const ch = chars[i]
          if (ch === undefined) return false
          if (ch === ')') break
          if (isCssSpaceChar(ch)) {
            while (isCssSpaceChar(chars[i])) i += 1
            if (chars[i] !== ')') return false
            break
          }
          if (ch === '"' || ch === "'" || ch === '(' || ch === '\\' || isCssControlChar(ch))
            return false
          value += ch
          i += 1
        }
      }
      if (!asciiLower(value).startsWith('data:image/')) return false
      i += 1
    } else {
      i += 1
    }
  }
  return true
}

/** True when every `url(` opens a `data:image/` picture (at most one opening quote is skipped). */
function onlyDataImageUrls(lower: string): boolean {
  let rest = lower
  let at = rest.indexOf('url(')
  while (at >= 0) {
    const afterOpen = rest.slice(at + 4)
    let inner = afterOpen.replace(/^[ \t\n\r\f]+/, '')
    if (inner.startsWith('"') || inner.startsWith("'")) inner = inner.slice(1)
    if (!inner.startsWith('data:image/')) return false
    rest = afterOpen
    at = rest.indexOf('url(')
  }
  return true
}

/** Blocklist on a fully decoded view of the CSS. */
function blocklistError(path: string, decoded: string, allowDataImageUrl: boolean): string | null {
  const lower = asciiLower(decoded)
  if (lower.includes('@import')) return `${path}: @import isn't allowed; paste the CSS itself.`
  for (const bad of BLOCKED_CSS_KEYWORDS) {
    if (lower.includes(bad)) return `${path}: "${bad}" isn't allowed in custom CSS.`
  }
  if (lower.includes('url(')) {
    if (!allowDataImageUrl) return `${path}: url() can only use #id references.`
    if (!onlyDataImageUrls(lower))
      return `${path}: url() can only use data:image/… pictures; files from the internet aren't allowed.`
  }
  return null
}

const NO_MARKERS = (path: string): string =>
  `${path}: Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.`

/**
 * `isDocument` is true for a stylesheet or `style` attribute (string escapes are kept, data:image/
 * pictures allowed) and false for an SVG presentation attribute value (fully decoded, no `url()`).
 */
function checkCanonicalCss(path: string, css: string, isDocument: boolean): string | null {
  const canon = canonicalizeView(css, isDocument ? CSS_OUTPUT : CSS_DECODED)
  if (canon.includes('/*')) return NO_MARKERS(path)
  if (isDocument ? !onlyStringEscapesRemain(canon) : canon.includes('\\')) return NO_MARKERS(path)
  // Escaping a quote can make the canonical text longer than the input.
  if (Array.from(canon).length > MAX_CSS)
    return `${path}: custom CSS can be up to ${MAX_CSS} characters.`
  // The stored form must be a fixed point, or saving and rendering it again would change it.
  if (cssPass(canon, isDocument ? CSS_OUTPUT : CSS_DECODED) !== canon)
    return `${path}: Custom CSS has escapes nested too deeply. Remove them and try again.`
  const decoded = isDocument ? canonicalizeView(css, CSS_DECODED) : canon
  if (decoded.includes('/*') || decoded.includes('\\')) return NO_MARKERS(path)
  // The stored text itself is checked too: the over-decoded view can read an escaped quote as
  // closing a string and then see a comment where the browser sees live CSS.
  return (
    blocklistError(path, undoStringEscapes(canon), isDocument) ??
    blocklistError(path, decoded, isDocument) ??
    blocklistError(path, canonicalizeView(css, CSS_JOINED), isDocument) ??
    // Last, because the checks above give the more specific message for `@import` and the like.
    (isDocument && !storedUrlsOk(canon)
      ? `${path}: url() can only use data:image/… pictures; files from the internet aren't allowed.`
      : null)
  )
}

/** Canonicalizes CSS and validates it; callers store/render the returned `css` string on success. */
export function checkAndCanonicalizeCss(
  path: string,
  css: string,
): { css: string; error: null } | { css: null; error: string } {
  if (Array.from(css).length > MAX_CSS) {
    return { css: null, error: `${path}: custom CSS can be up to ${MAX_CSS} characters.` }
  }
  const err = checkCanonicalCss(path, css, true)
  return err ? { css: null, error: err } : { css: canonicalizeCss(css), error: null }
}

/** Canonicalizes and validates an SVG/CSS presentation attribute value (no `url()` allowed). */
export function checkAndCanonicalizeCssAttrValue(
  path: string,
  value: string,
): { value: string; error: null } | { value: null; error: string } {
  if (Array.from(value).length > MAX_CSS) {
    return { value: null, error: `${path}: custom CSS can be up to ${MAX_CSS} characters.` }
  }
  const err = checkCanonicalCss(path, value, false)
  return err
    ? { value: null, error: err }
    : { value: canonicalizeView(value, CSS_DECODED), error: null }
}

export function checkCss(path: string, css: string): string | null {
  return checkAndCanonicalizeCss(path, css).error
}
