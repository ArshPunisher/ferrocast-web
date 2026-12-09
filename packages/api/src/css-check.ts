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

function isHexDigit(c: string): boolean {
  return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}

function isCssIdentChar(c: string | undefined): boolean {
  if (!c) return false
  return /[A-Za-z0-9_-]/.test(c) || c.charCodeAt(0) >= 0x80
}

function decodeCodePoint(hex: string): string {
  const cp = parseInt(hex, 16)
  // CSS Syntax Level 3 §4.3.7: 0, surrogates, and > U+10FFFF map to U+FFFD.
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return '\ufffd'
  }
  return String.fromCodePoint(cp)
}

function stripCssComments(src: string): string {
  if (!src.includes('/*')) return src
  let out = ''
  let quote: '"' | "'" | null = null
  let inUrl = false
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!
    if (quote !== null) {
      out += c
      if (c === '\\') {
        if (i + 1 < src.length) {
          const n = src[i + 1]!
          if (isHexDigit(n)) {
            let j = i + 1
            let count = 0
            while (j < src.length && count < 6 && isHexDigit(src[j]!)) {
              out += src[j]
              j += 1
              count += 1
            }
            if (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\n')) {
              out += src[j]
              j += 1
            }
            i = j - 1
          } else {
            out += n
            i += 1
          }
        }
      } else if (c === quote || c === '\n') {
        quote = null
      }
    } else if (inUrl) {
      out += c
      if (c === '\\') {
        if (i + 1 < src.length) {
          out += src[i + 1]
          i += 1
        }
      } else if (c === ')') {
        inUrl = false
      }
    } else if (c === '\\') {
      out += c
      if (i + 1 < src.length && src[i + 1] !== '\n') {
        out += src[i + 1]
        i += 1
      }
    } else if (c === '"' || c === "'") {
      quote = c
      out += c
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end === -1) {
        // Leave unclosed /* in place so the canonical output fails the no-'/*' check.
        out += '/*'
        i += 1
      } else {
        i = end + 1
      }
    } else if (
      (c === 'u' || c === 'U') &&
      src.slice(i, i + 4).toLowerCase() === 'url(' &&
      !isCssIdentChar(src[i - 1])
    ) {
      let q = i + 4
      while (q < src.length && (src[q] === ' ' || src[q] === '\t' || src[q] === '\n')) q += 1
      if (src[q] !== '"' && src[q] !== "'") inUrl = true
      out += src.slice(i, i + 4)
      i += 3
    } else {
      out += c
    }
  }
  return out
}

function decodeCssEscapes(src: string): string {
  if (!src.includes('\\')) return src
  let out = ''
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!
    if (c !== '\\') {
      out += c
      continue
    }
    if (i + 1 >= src.length) {
      // Preserve a trailing backslash so step (b) rejects it.
      out += '\\'
      continue
    }
    const next = src[i + 1]!
    if (next === '\n') {
      i += 1
      continue
    }
    if (isHexDigit(next)) {
      let hex = ''
      let j = i + 1
      while (j < src.length && hex.length < 6 && isHexDigit(src[j]!)) {
        hex += src[j]
        j += 1
      }
      if (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\n')) {
        j += 1
      }
      out += decodeCodePoint(hex)
      i = j - 1
      continue
    }
    out += next
    i += 1
  }
  return out
}

/**
 * Canonicalizes untrusted CSS by normalizing line endings and NULs, stripping CSS comments,
 * and decoding CSS escapes until stable (up to 3 passes) so validators inspect the exact text
 * the browser renders.
 */
export function canonicalizeCss(css: string): string {
  let cur = css.replace(/\r\n|\r|\f/g, '\n').replace(/\0/g, '\ufffd')
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeCssEscapes(stripCssComments(cur))
    if (next === cur) break
    cur = next
  }
  return cur
}

function checkCanonicalCss(path: string, canon: string, allowDataImageUrl: boolean): string | null {
  if (Array.from(canon).length > MAX_CSS)
    return `${path}: custom CSS can be up to ${MAX_CSS} characters.`
  if (canon.includes('/*') || canon.includes('\\'))
    return `${path}: Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.`
  const lower = canon.toLowerCase()
  if (lower.includes('@import')) return `${path}: @import isn't allowed; paste the CSS itself.`
  for (const bad of BLOCKED_CSS_KEYWORDS) {
    if (lower.includes(bad)) return `${path}: "${bad}" isn't allowed in custom CSS.`
  }
  let rest = lower
  let at = rest.indexOf('url(')
  while (at >= 0) {
    if (!allowDataImageUrl) {
      return `${path}: url() can only use #id references.`
    }
    const afterOpen = rest.slice(at + 4)
    const inner = afterOpen.replace(/^[ \t\n\r\f]+/, '').replace(/^["']+/, '')
    if (!inner.startsWith('data:image/'))
      return `${path}: url() can only use data:image/… pictures; files from the internet aren't allowed.`
    rest = afterOpen
    at = rest.indexOf('url(')
  }
  return null
}

/** Canonicalizes CSS and validates it; callers store/render the returned `css` string on success. */
export function checkAndCanonicalizeCss(
  path: string,
  css: string,
): { css: string; error: null } | { css: null; error: string } {
  if (Array.from(css).length > MAX_CSS) {
    return { css: null, error: `${path}: custom CSS can be up to ${MAX_CSS} characters.` }
  }
  const canon = canonicalizeCss(css)
  const err = checkCanonicalCss(path, canon, true)
  return err ? { css: null, error: err } : { css: canon, error: null }
}

/** Canonicalizes and validates an SVG/CSS presentation attribute value (no `url()` allowed). */
export function checkAndCanonicalizeCssAttrValue(
  path: string,
  value: string,
): { value: string; error: null } | { value: null; error: string } {
  if (Array.from(value).length > MAX_CSS) {
    return { value: null, error: `${path}: custom CSS can be up to ${MAX_CSS} characters.` }
  }
  const canon = canonicalizeCss(value)
  const err = checkCanonicalCss(path, canon, false)
  return err ? { value: null, error: err } : { value: canon, error: null }
}

export function checkCss(path: string, css: string): string | null {
  return checkAndCanonicalizeCss(path, css).error
}
