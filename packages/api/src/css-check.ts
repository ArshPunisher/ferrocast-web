export const MAX_CSS = 20_000

const clip = (s: string) => Array.from(s).slice(0, 40).join('')

export function isColor(s: unknown): boolean {
  if (typeof s !== 'string') return false
  if (s === 'transparent') return true
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)
}

function isIdentPrev(src: string, idx: number): boolean {
  if (idx <= 0) return false
  const code = src.charCodeAt(idx - 1)
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 45 ||
    code >= 128
  )
}

function decodeCodePoint(hex: string): string {
  const cp = parseInt(hex, 16)
  return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
    ? String.fromCodePoint(cp)
    : '\ufffd'
}

function matchUnquotedUrlStart(src: string, idx: number): number | null {
  if (isIdentPrev(src, idx)) return null
  let p = idx
  let ident = ''
  for (let n = 0; n < 3; n++) {
    if (p >= src.length) return null
    const c = src[p] as string
    if (c === '\\') {
      if (p + 1 >= src.length || src[p + 1] === '\n') return null
      p += 1
      let hex = ''
      while (hex.length < 6 && p < src.length && /[0-9a-fA-F]/.test(src[p] as string)) {
        hex += src[p]
        p += 1
      }
      if (!hex) {
        ident += src[p] as string
        p += 1
      } else {
        if (p < src.length && (src[p] === ' ' || src[p] === '\t' || src[p] === '\n')) p += 1
        ident += decodeCodePoint(hex)
      }
    } else {
      ident += c
      p += 1
    }
  }
  if (ident.toLowerCase() !== 'url') return null
  if (p >= src.length || src[p] !== '(') return null
  let q = p + 1
  while (q < src.length && (src[q] === ' ' || src[q] === '\t' || src[q] === '\n')) q += 1
  if (q < src.length && (src[q] === '"' || src[q] === "'")) return null
  return p
}

function readUrlBody(afterOpen: string): string {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < afterOpen.length; i++) {
    const c = afterOpen[i] as string
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      continue
    }
    if (c === ')') return afterOpen.slice(0, i)
  }
  return afterOpen
}

/** core::layer::normalize_css: CRLF/CR/FF->LF, comments removed outside strings & unquoted url(), escapes decoded, lowercase. */
export function normalizeCss(css: string): string {
  const src = css.replace(/\r\n|\r|\f/g, '\n')
  let noComments = ''
  let quote: string | null = null
  let inUrl = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i] as string
    if (quote) {
      noComments += c
      if (c === '\\') noComments += src[++i] ?? ''
      else if (c === quote || c === '\n') quote = null
    } else if (inUrl) {
      noComments += c
      if (c === '\\') noComments += src[++i] ?? ''
      else if (c === ')') inUrl = false
    } else if (c === '"' || c === "'") {
      quote = c
      noComments += c
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      i = end === -1 ? src.length : end + 1
    } else {
      const urlOpen = matchUnquotedUrlStart(src, i)
      if (urlOpen !== null) {
        noComments += src.slice(i, urlOpen + 1)
        i = urlOpen
        inUrl = true
      } else if (c === '\\') {
        noComments += c
        if (i + 1 < src.length && src[i + 1] !== '\n') noComments += src[++i]
      } else {
        noComments += c
      }
    }
  }
  let out = ''
  for (let i = 0; i < noComments.length; i++) {
    const c = noComments[i] as string
    if (c !== '\\') {
      out += c
      continue
    }
    let hex = ''
    while (
      hex.length < 6 &&
      i + 1 < noComments.length &&
      /[0-9a-fA-F]/.test(noComments[i + 1] as string)
    )
      hex += noComments[++i]
    if (!hex) {
      const n = noComments[++i]
      if (n !== undefined && n !== '\n') out += n
      continue
    }
    if (/[ \t\n]/.test(noComments[i + 1] ?? '')) i += 1
    out += decodeCodePoint(hex)
  }
  return out.toLowerCase()
}

export function checkCss(path: string, css: string): string | null {
  if (Array.from(css).length > MAX_CSS)
    return `${path}: custom CSS can be up to ${MAX_CSS} characters.`
  const lower = normalizeCss(css)
  if (lower.includes('@import')) return `${path}: @import isn't allowed; paste the CSS itself.`
  for (const bad of [
    'expression(',
    'javascript:',
    '-moz-binding',
    'behavior:',
    'image-set(',
    'src(',
  ])
    if (lower.includes(bad)) return `${path}: "${bad}" isn't allowed in custom CSS.`
  let rest = lower
  let at = rest.indexOf('url(')
  while (at >= 0) {
    const afterOpen = rest.slice(at + 4)
    const body = readUrlBody(afterOpen)
    if (body.includes('/*')) return `${path}: url() can't contain "/*".`
    const inner = afterOpen.trimStart().replace(/^["']+/, '')
    if (!inner.startsWith('data:image/'))
      return `${path}: url() can only use data:image/… pictures; files from the internet aren't allowed.${clip('')}`
    rest = afterOpen
    at = rest.indexOf('url(')
  }
  return null
}
