import { checkAndCanonicalizeCss, checkAndCanonicalizeCssAttrValue, isColor } from './css-check'
import { KNOWN_VARS } from './template'
import type { CustomField, CustomFieldValue, WidgetCustom, WidgetKind } from './types'

export const MAX_CUSTOM_HTML = 20_000
export const MAX_CUSTOM_HTML_BYTES = 80_000
export const MAX_CUSTOM_FIELDS = 32
export const MAX_FIELD_KEY_LEN = 40
export const MAX_FIELD_LABEL_LEN = 80
export const MAX_FIELD_TEXT_LEN = 500
export const MAX_SELECT_OPTIONS = 20
export const MAX_WIDGET_CONFIG_BYTES = 64 * 1024
export const MAX_WIDGET_CONTENT_BYTES = 16 * 1024

export const ALLOWED_ASSET_HOSTS = [
  'https://static-cdn.jtvnw.net',
  'https://yt3.ggpht.com',
  'https://files.kick.com',
  'https://cdn.ferrocast.com',
  'https://cdn.discordapp.com',
  'https://fonts.gstatic.com',
] as const

const FONT_ASSET_HOST = 'https://fonts.gstatic.com'

export const KNOWN_VAR_SET = new Set<string>(KNOWN_VARS)

/** Live-state token names available to each scene widget kind in `config.custom.html`. */
export const WIDGET_BUILTIN_VARS: Record<WidgetKind, readonly string[]> = {
  alerts: [],
  chat: [],
  events: [],
  goal: ['title', 'kind', 'current', 'target', 'percent', 'remaining'],
  label: ['label'],
  viewers: ['total', 'twitch', 'youtube', 'kick'],
  poll: ['question', 'total', 'closed', 'status'],
  giveaway: ['prize', 'keyword', 'entries', 'winner', 'open', 'status'],
  end_credits: ['title', 'total'],
  emote_wall: ['total'],
  chat_highlight: ['color'],
  subtitles: ['text'],
  counter: ['label', 'goal', 'percent', 'remaining', 'twitch', 'youtube', 'kick'],
  layer: ['text', 'label', 'time', 'title', 'artist', 'playing'],
}

const BANNED_TAGS = new Set([
  'script',
  'meta',
  'base',
  'form',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'link',
  'applet',
  'noscript',
  'noembed',
  'noframes',
  'xmp',
  'plaintext',
  'textarea',
  'title',
  'template',
  'math',
  'foreignobject',
  'use',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
  'input',
  'button',
  'select',
  'audio',
  'video',
  'source',
  'track',
])

const URL_ATTRS = new Set([
  'href',
  'src',
  'xlink:href',
  'poster',
  'data',
  'background',
  'srcset',
  'cite',
  'longdesc',
  'manifest',
  'icon',
])

const BANNED_ATTRS = new Set(['srcdoc', 'formaction', 'action', 'http-equiv', 'ping'])

const CSS_VALUE_ATTRS = new Set([
  'mask',
  'mask-image',
  'filter',
  'clip-path',
  'fill',
  'stroke',
  'marker',
  'marker-start',
  'marker-mid',
  'marker-end',
  'cursor',
  'shape-outside',
  'offset-path',
  'color',
  'stop-color',
  'flood-color',
  'lighting-color',
])

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const P_CLOSERS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
])

const NAMED_ENTITIES: Record<string, string> = {
  Tab: '\t',
  NewLine: '\n',
  excl: '!',
  quot: '"',
  QUOT: '"',
  num: '#',
  dollar: '$',
  percnt: '%',
  amp: '&',
  AMP: '&',
  apos: "'",
  lpar: '(',
  rpar: ')',
  ast: '*',
  midast: '*',
  plus: '+',
  comma: ',',
  period: '.',
  sol: '/',
  colon: ':',
  semi: ';',
  lt: '<',
  LT: '<',
  equals: '=',
  gt: '>',
  GT: '>',
  quest: '?',
  commat: '@',
  lsqb: '[',
  lbrack: '[',
  bsol: '\\',
  rsqb: ']',
  rbrack: ']',
  Hat: '^',
  lowbar: '_',
  UnderBar: '_',
  grave: '`',
  DiacriticalGrave: '`',
  lcub: '{',
  lbrace: '{',
  verbar: '|',
  vert: '|',
  VerticalLine: '|',
  rcub: '}',
  rbrace: '}',
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  deg: '\u00b0',
  middot: '\u00b7',
  times: '\u00d7',
  divide: '\u00f7',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bull: '\u2022',
  hellip: '\u2026',
  trade: '\u2122',
}

const LEGACY_ATTR_ENTITIES: Record<string, string> = {
  amp: '&',
  AMP: '&',
  lt: '<',
  LT: '<',
  gt: '>',
  GT: '>',
  quot: '"',
  QUOT: '"',
}

const C1_WIN1252: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
}

function decodeHtmlCodePoint(cp: number): string {
  // WHATWG HTML §13.2.5.79: remap 0x80–0x9F per Windows-1252, and replace 0 / surrogates / > U+10FFFF.
  const mapped = C1_WIN1252[cp] ?? cp
  if (
    !Number.isFinite(mapped) ||
    mapped <= 0 ||
    mapped > 0x10ffff ||
    (mapped >= 0xd800 && mapped <= 0xdfff)
  ) {
    return '\ufffd'
  }
  return String.fromCodePoint(mapped)
}

function decodeHtmlEntities(raw: string): { decoded: string; hasUnknownNamedEntity: boolean } {
  if (!raw.includes('&')) return { decoded: raw, hasUnknownNamedEntity: false }
  let hasUnknownNamedEntity = false
  const decoded = raw.replace(
    /&(?:#[xX]([0-9a-fA-F]+);?|#([0-9]+);?|([A-Za-z][A-Za-z0-9]*)(;?))/g,
    (
      full,
      hex: string | undefined,
      dec: string | undefined,
      name: string | undefined,
      semi: string | undefined,
      offset: number,
    ) => {
      if (hex !== undefined) return decodeHtmlCodePoint(parseInt(hex, 16))
      if (dec !== undefined) return decodeHtmlCodePoint(parseInt(dec, 10))
      if (name !== undefined) {
        if (semi === ';') {
          if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name)) {
            return NAMED_ENTITIES[name]!
          }
          hasUnknownNamedEntity = true
          return full
        }
        // HTML5 §13.2.5.73: inside attribute values, legacy entity without ';' is ignored
        // when followed by '=' or an ASCII alphanumeric character.
        const next = raw[offset + full.length]
        if (
          Object.prototype.hasOwnProperty.call(LEGACY_ATTR_ENTITIES, name) &&
          !(next && /[A-Za-z0-9=]/.test(next))
        ) {
          return LEGACY_ATTR_ENTITIES[name]!
        }
      }
      return full
    },
  )
  return { decoded, hasUnknownNamedEntity }
}

function htmlAttrEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

/** Exact local SVG fragment reference `url(#id)` allowed in SVG presentation attributes. */
export function isFragmentUrlOnly(value: string): boolean {
  return /^[ \t\n\f\r]*url\([ \t\n\f\r]*(["']?)#[A-Za-z0-9_:-]+\1[ \t\n\f\r]*\)[ \t\n\f\r]*$/i.test(
    value,
  )
}

function findRawtextStyleEnd(
  lowerStr: string,
  from: number,
): { end: number; afterTag: number } | null {
  let pos = lowerStr.indexOf('</style', from)
  while (pos !== -1) {
    const after = lowerStr[pos + 7]
    if (after === '>' || after === '/' || (after !== undefined && /\s/.test(after))) {
      const closeGt = lowerStr.indexOf('>', pos + 7)
      return { end: pos, afterTag: closeGt === -1 ? lowerStr.length : closeGt + 1 }
    }
    pos = lowerStr.indexOf('</style', pos + 7)
  }
  return null
}

const UTF8 = new TextEncoder()

export function utf8ByteLength(text: string): number {
  return UTF8.encode(text).length
}

/** Valid custom field key: lowercase `a-z` + digits/underscores (<= 40), not reserved, not in `KNOWN_VARS` or `reservedKeys`. */
export function isValidFieldKey(key: string, reservedKeys?: Iterable<string>): boolean {
  if (!key || key.length > MAX_FIELD_KEY_LEN) return false
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return false
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') return false
  if (KNOWN_VAR_SET.has(key)) return false
  if (reservedKeys) {
    const reserved = reservedKeys instanceof Set ? reservedKeys : new Set(reservedKeys)
    if (reserved.has(key)) return false
  }
  return true
}

/** All allowed `{token}` names for a widget kind (known event vars + widget state vars + custom field keys). */
export function allowedWidgetTokens(
  kind: WidgetKind,
  customKeys: Iterable<string> = [],
): Set<string> {
  const out = new Set<string>(KNOWN_VARS)
  for (const k of WIDGET_BUILTIN_VARS[kind] ?? []) out.add(k)
  for (const k of customKeys) out.add(k)
  return out
}

/** Merges declared field defaults with active `field_values` overrides. */
export function resolveCustomFields(
  fields?: readonly CustomField[],
  values?: Record<string, CustomFieldValue> | null,
): Record<string, CustomFieldValue> {
  const out: Record<string, CustomFieldValue> = Object.create(null)
  if (!Array.isArray(fields)) return {}
  const overrides = values && typeof values === 'object' ? values : {}
  for (const f of fields) {
    if (!f || typeof f.key !== 'string') continue
    out[f.key] = Object.prototype.hasOwnProperty.call(overrides, f.key)
      ? (overrides[f.key] as CustomFieldValue)
      : f.default
  }
  return { ...out }
}

function tokenAttrOk(name: string): boolean {
  return (
    ['alt', 'title', 'aria-label', 'aria-description', 'aria-valuetext'].includes(name) ||
    name.startsWith('data-')
  )
}

/** `{token}` names in `text` (`{{` escapes a literal brace). */
export function tokensInText(text: string): string[] {
  const out: string[] = []
  const chars = Array.from(text)
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== '{') continue
    if (chars[i + 1] === '{') {
      i += 1
      continue
    }
    const end = chars.indexOf('}', i + 1)
    if (end === -1) break
    const raw = (
      chars
        .slice(i + 1, end)
        .join('')
        .split('|')[0] ?? ''
    ).trim()
    if (raw && /^[A-Za-z0-9_:]+$/.test(raw)) out.push(raw)
    i = end
  }
  return out
}

function urlAttrOk(value: string): boolean {
  const v = value.trim().toLowerCase()
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f\\]/.test(v)) return false
  if (v.includes('&') && !v.startsWith('https://')) return false
  if (v.startsWith('#')) return true
  if (/^data:image\/(png|jpeg|gif|webp|avif);/.test(v)) return true
  if (v.startsWith('https://')) {
    const host = v.slice(8).split(/[/?#]/)[0] ?? ''
    // Picture hosts only: the font host serves fonts to `<style>`, not images (sandbox `img-src`).
    return ALLOWED_ASSET_HOSTS.some((h) => h !== FONT_ASSET_HOST && h === `https://${host}`)
  }
  return false
}

export interface CustomHtmlCheckOptions {
  allowedVars: Iterable<string>
  fail: (reason: string) => string
  unknownToken: (tok: string) => string
  styleTagPath: string
  styleAttrPath: string
  bannedSubject?: string
}

/**
 * Splits custom HTML into tags, text and top-level `<style>` blocks, rejecting HTML comments,
 * script execution, navigation, unauthorized external URLs, dangerous attributes and undeclared
 * tokens, while canonicalizing `<style>` blocks and `style=""` / CSS presentation attributes.
 */
export function canonicalizeAndCheckCustomHtmlWithOptions(
  html: string,
  opts: CustomHtmlCheckOptions,
): { html: string; error: null } | { html: null; error: string } {
  const fail = (reason: string): { html: null; error: string } => ({
    html: null,
    error: opts.fail(reason),
  })
  if (html.includes('<!--')) return fail("can't contain HTML comments (<!--)")
  if (/<!|<\?/.test(html)) return fail("can't contain <! or <? declarations")

  const allowed = opts.allowedVars instanceof Set ? opts.allowedVars : new Set(opts.allowedVars)
  const subject = opts.bannedSubject ?? 'custom code'
  const tokenErr = (tok: string) => (allowed.has(tok) ? null : opts.unknownToken(tok))
  const chars = html.split('')
  const lower = chars.map((c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c))
  const lowerStr = lower.join('')
  const stack: string[] = []
  let outHtml = ''
  let text = ''
  const flush = (): string | null => {
    if (!text) return null
    for (const tok of tokensInText(text)) {
      const e = tokenErr(tok)
      if (e) return e
    }
    const { decoded } = decodeHtmlEntities(text)
    if (decoded !== text) {
      for (const tok of tokensInText(decoded)) {
        const e = tokenErr(tok)
        if (e) return e
      }
    }
    text = ''
    return null
  }

  let i = 0
  while (i < chars.length) {
    if (chars[i] !== '<') {
      text += chars[i]
      outHtml += chars[i]
      i += 1
      continue
    }
    const next = chars[i + 1] ?? ' '
    const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c)
    if (!(isLetter(next) || (next === '/' && isLetter(chars[i + 2])))) {
      text += '<'
      outHtml += '<'
      i += 1
      continue
    }
    const flushed = flush()
    if (flushed) return { html: null, error: flushed }

    const tagStart = i
    const closing = next === '/'
    i += closing ? 2 : 1
    const start = i
    while (i < chars.length && !/[\s/>]/.test(chars[i]!)) i += 1
    const tag = lower.slice(start, i).join('')
    if (tag.includes('{')) return fail("can't put a {token} in a tag name")
    if (BANNED_TAGS.has(tag)) return fail(`can't use <${tag}>: ${subject} is HTML and CSS only`)

    interface ParsedAttr {
      aname: string
      rawName: string
      value: string
      hasEq: boolean
      wsStart: number
      attrStart: number
      attrEnd: number
    }
    const attrs: ParsedAttr[] = []
    let selfClosing = false
    let prevPos = i
    let tagEnd: number
    for (;;) {
      const wsStart = prevPos
      while (i < chars.length && /\s/.test(chars[i]!)) i += 1
      if (i >= chars.length) return fail('has a tag that never closes')
      if (chars[i] === '/') {
        i += 1
        if (chars[i] === '>') {
          selfClosing = true
          i += 1
          tagEnd = i
          break
        }
        prevPos = wsStart
        continue
      }
      if (chars[i] === '>') {
        i += 1
        tagEnd = i
        break
      }
      const astart = i
      while (i < chars.length && !/[\s=>/]/.test(chars[i]!)) i += 1
      const rawName = html.slice(astart, i)
      const aname = lower.slice(astart, i).join('')
      if (!aname || aname.includes('{'))
        return fail("can't put a {token} where an attribute name goes")
      while (i < chars.length && /\s/.test(chars[i]!)) i += 1
      let value = ''
      let hasEq = false
      if (chars[i] === '=') {
        hasEq = true
        i += 1
        while (i < chars.length && /\s/.test(chars[i]!)) i += 1
        const q = chars[i]
        if (q === '"' || q === "'") {
          i += 1
          const vstart = i
          while (i < chars.length && chars[i] !== q) i += 1
          if (i >= chars.length) return fail('has an attribute that never closes')
          value = chars.slice(vstart, i).join('')
          i += 1
        } else {
          const vstart = i
          while (i < chars.length && !/[\s>]/.test(chars[i]!)) i += 1
          value = chars.slice(vstart, i).join('')
        }
      }
      const attrEnd = i
      attrs.push({ aname, rawName, value, hasEq, wsStart, attrStart: astart, attrEnd })
      prevPos = attrEnd
    }

    if (closing) {
      for (let s = stack.length - 1; s >= 0; s -= 1) {
        if (stack[s] === tag) {
          stack.length = s
          break
        }
      }
      outHtml += html.slice(tagStart, tagEnd)
      continue
    }

    if (tag === 'style' && stack.length > 0) {
      return fail(
        '<style> can only be at the top level of custom HTML (not inside another element)',
      )
    }

    let rebuiltTag = html.slice(tagStart, attrs[0]?.wsStart ?? tagEnd)
    for (let idx = 0; idx < attrs.length; idx += 1) {
      const a = attrs[idx]!
      const { aname, rawName, value, hasEq } = a
      if (aname.startsWith('on') || BANNED_ATTRS.has(aname))
        return fail(`can't use the "${aname}" attribute`)

      const { decoded, hasUnknownNamedEntity } = decodeHtmlEntities(value)
      const hasUrlCall = decoded.toLowerCase().includes('url(')

      if (aname !== 'style' && hasUrlCall && !isFragmentUrlOnly(decoded)) {
        return fail(`"${aname}" can only use url(#id) references`)
      }

      let replacement: string | null = null
      if (URL_ATTRS.has(aname)) {
        if (tokensInText(value).length > 0 || tokensInText(decoded).length > 0)
          return fail(`can't put a {token} in "${aname}"`)
        if (hasUnknownNamedEntity && !decoded.trim().toLowerCase().startsWith('https://'))
          return fail(`"${aname}" contains an unsupported HTML entity`)
        if (!urlAttrOk(decoded))
          return fail(
            `"${aname}" can only be a #anchor, a data:image/ picture or an allowed picture host`,
          )
      } else if (aname === 'style') {
        if (tokensInText(value).length > 0 || tokensInText(decoded).length > 0)
          return fail("can't put a {token} in a style attribute")
        if (hasUnknownNamedEntity)
          return fail('"style" attribute contains an unsupported HTML entity')
        const checked = checkAndCanonicalizeCss(opts.styleAttrPath, decoded)
        if (checked.error !== null) return { html: null, error: checked.error }
        if (hasEq) replacement = `${rawName}="${htmlAttrEscape(checked.css)}"`
      } else if (CSS_VALUE_ATTRS.has(aname)) {
        if (tokensInText(value).length > 0 || tokensInText(decoded).length > 0)
          return fail(`can't put a {token} in "${aname}"`)
        if (hasUnknownNamedEntity)
          return fail(`"${aname}" attribute contains an unsupported HTML entity`)
        if (!isFragmentUrlOnly(decoded)) {
          const checked = checkAndCanonicalizeCssAttrValue(
            `${opts.styleAttrPath} (${aname})`,
            decoded,
          )
          if (checked.error !== null) return { html: null, error: checked.error }
          if (hasEq && checked.value !== decoded) {
            replacement = `${rawName}="${htmlAttrEscape(checked.value)}"`
          }
        }
      } else {
        const toks = new Set([...tokensInText(value), ...tokensInText(decoded)])
        for (const tok of toks) {
          if (!tokenAttrOk(aname))
            return fail(
              `can only put a {token} in text or in alt, title, aria-label and data-* (not "${aname}")`,
            )
          const e = tokenErr(tok)
          if (e) return { html: null, error: e }
        }
      }

      const nextStart = attrs[idx + 1]?.wsStart ?? tagEnd
      if (replacement !== null) {
        rebuiltTag +=
          html.slice(a.wsStart, a.attrStart) + replacement + html.slice(a.attrEnd, nextStart)
      } else {
        rebuiltTag += html.slice(a.wsStart, nextStart)
      }
    }
    outHtml += rebuiltTag

    if (tag === 'style') {
      const endInfo = findRawtextStyleEnd(lowerStr, i)
      const end = endInfo ? endInfo.end : chars.length
      const cssBody = html.slice(i, end)
      if (cssBody.includes('<')) return fail("can't put a < inside <style>")
      const checked = checkAndCanonicalizeCss(opts.styleTagPath, cssBody)
      if (checked.error !== null) return { html: null, error: checked.error }
      if (checked.css.includes('<')) return fail("can't put a < inside <style>")
      outHtml += checked.css
      if (endInfo) {
        outHtml += '</style>'
        i = endInfo.afterTag
      } else {
        i = end
      }
      continue
    }

    const inSvg = tag === 'svg' || stack.includes('svg')
    if (!inSvg && P_CLOSERS.has(tag) && stack[stack.length - 1] === 'p') {
      stack.pop()
    }
    if (!VOID_TAGS.has(tag)) {
      if (inSvg) {
        if (!selfClosing) stack.push(tag)
      } else {
        if (tag === 'li' && stack[stack.length - 1] === 'li') stack.pop()
        stack.push(tag)
      }
    }
  }
  const flushed = flush()
  if (flushed) return { html: null, error: flushed }
  return { html: outHtml, error: null }
}

/**
 * Splits custom HTML into tags, text and `<style>` blocks, rejecting script execution,
 * navigation, unauthorized external URLs, dangerous attributes and undeclared tokens.
 */
export function checkCustomHtmlWithOptions(
  html: string,
  opts: CustomHtmlCheckOptions,
): string | null {
  return canonicalizeAndCheckCustomHtmlWithOptions(html, opts).error
}

export interface FieldValidationMessages {
  tooMany: () => string
  notObject: (index: number) => string
  badKey: (index: number, key: unknown) => string
  duplicateKey: (index: number, key: string) => string
  badLabel: (index: number, key: string) => string
  badNumberBound: (index: number, key: string, bound: 'min' | 'max') => string
  minExceedsMax: (index: number, key: string) => string
  badSelectCount: (index: number, key: string) => string
  badSelectOption: (index: number, key: string) => string
  badDefaultValue: (index: number, key: string, detail: string) => string
  badOverrideValue: (key: string, detail: string) => string
  unknownOverride: (key: string) => string
}

function validateFieldValueDetail(f: CustomField, val: unknown): string | null {
  switch (f.type) {
    case 'text':
      if (typeof val !== 'string') return 'expected text.'
      if (Array.from(val).length > MAX_FIELD_TEXT_LEN)
        return `text can be up to ${MAX_FIELD_TEXT_LEN} characters.`
      return null
    case 'number':
      if (typeof val !== 'number' || !Number.isFinite(val)) return 'expected a finite number.'
      if (f.min != null && val < f.min) return `value must be at least ${f.min}.`
      if (f.max != null && val > f.max) return `value must be at most ${f.max}.`
      return null
    case 'color':
      if (!isColor(val)) return 'use #rrggbb or transparent.'
      return null
    case 'toggle':
      if (typeof val !== 'boolean') return 'expected true or false.'
      return null
    case 'select':
      if (typeof val !== 'string' || !f.options?.includes(val))
        return 'value must be one of its options.'
      return null
    default:
      return `unknown field type '${String((f as { type?: unknown }).type)}'.`
  }
}

export function validateCustomFieldsWithFormatter(
  fields: CustomField[],
  values: Record<string, CustomFieldValue>,
  msg: FieldValidationMessages,
  reservedKeys?: Iterable<string>,
): { keys?: Set<string>; err?: string } {
  if (fields.length > MAX_CUSTOM_FIELDS) return { err: msg.tooMany() }
  const reserved = reservedKeys
    ? reservedKeys instanceof Set
      ? reservedKeys
      : new Set(reservedKeys)
    : undefined
  const keys = new Set<string>()
  const byKey = new Map<string, CustomField>()
  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i]
    if (!f || typeof f !== 'object') return { err: msg.notObject(i) }
    if (typeof f.key !== 'string' || !isValidFieldKey(f.key, reserved)) {
      return { err: msg.badKey(i, f.key) }
    }
    if (keys.has(f.key)) return { err: msg.duplicateKey(i, f.key) }
    keys.add(f.key)
    const labelLen = typeof f.label === 'string' ? Array.from(f.label.trim()).length : 0
    if (labelLen === 0 || labelLen > MAX_FIELD_LABEL_LEN) {
      return { err: msg.badLabel(i, f.key) }
    }
    if (f.type === 'number') {
      if (f.min != null && (typeof f.min !== 'number' || !Number.isFinite(f.min))) {
        return { err: msg.badNumberBound(i, f.key, 'min') }
      }
      if (f.max != null && (typeof f.max !== 'number' || !Number.isFinite(f.max))) {
        return { err: msg.badNumberBound(i, f.key, 'max') }
      }
      if (f.min != null && f.max != null && f.min > f.max) {
        return { err: msg.minExceedsMax(i, f.key) }
      }
    }
    if (f.type === 'select') {
      if (
        !Array.isArray(f.options) ||
        f.options.length === 0 ||
        f.options.length > MAX_SELECT_OPTIONS
      ) {
        return { err: msg.badSelectCount(i, f.key) }
      }
      const optSeen = new Set<string>()
      for (const opt of f.options) {
        const trimmed = typeof opt === 'string' ? opt.trim() : ''
        const n = Array.from(trimmed).length
        if (n === 0 || n > MAX_FIELD_LABEL_LEN || optSeen.has(trimmed)) {
          return { err: msg.badSelectOption(i, f.key) }
        }
        optSeen.add(trimmed)
      }
    }
    const defErr = validateFieldValueDetail(f, f.default)
    if (defErr) return { err: msg.badDefaultValue(i, f.key, defErr) }
    byKey.set(f.key, f)
  }
  for (const [k, val] of Object.entries(values)) {
    const f = byKey.get(k)
    if (!f) return { err: msg.unknownOverride(k) }
    const valErr = validateFieldValueDetail(f, val)
    if (valErr) return { err: msg.badOverrideValue(k, valErr) }
  }
  return { keys }
}

const WIDGET_FIELD_MESSAGES: FieldValidationMessages = {
  tooMany: () => `config.custom.fields: can have at most ${MAX_CUSTOM_FIELDS} custom fields.`,
  notObject: (i) => `config.custom.fields[${i}]: field definition must be an object.`,
  badKey: (i, key) =>
    `config.custom.fields[${i}].key: '${String(key)}' must start with lowercase a-z, use a-z/0-9/_ (up to ${MAX_FIELD_KEY_LEN} chars), and not collide with built-in tokens.`,
  duplicateKey: (i, key) => `config.custom.fields[${i}].key: duplicate custom field key '${key}'.`,
  badLabel: (i, key) =>
    `config.custom.fields[${i}].label: field '${key}' label must be 1 to ${MAX_FIELD_LABEL_LEN} characters.`,
  badNumberBound: (i, key, bound) =>
    `config.custom.fields[${i}].${bound}: field '${key}' ${bound} must be finite.`,
  minExceedsMax: (i, key) =>
    `config.custom.fields[${i}].min: field '${key}' min cannot exceed max.`,
  badSelectCount: (i, key) =>
    `config.custom.fields[${i}].options: field '${key}' select fields need 1 to ${MAX_SELECT_OPTIONS} options.`,
  badSelectOption: (i, key) =>
    `config.custom.fields[${i}].options: field '${key}' options must be unique and 1 to ${MAX_FIELD_LABEL_LEN} characters.`,
  badDefaultValue: (i, key, detail) =>
    `config.custom.fields[${i}].default: field '${key}': ${detail}`,
  badOverrideValue: (key, detail) => `config.custom.field_values.${key}: ${detail}`,
  unknownOverride: (key) => `config.custom.field_values.${key}: unknown custom field '${key}'.`,
}

/** Validates and canonicalizes `config.custom` on a scene widget or layer. */
export function canonicalizeWidgetCustom(
  kind: WidgetKind,
  rawCustom: unknown,
): { custom: WidgetCustom; error: null } | { custom: null; error: string } {
  if (typeof rawCustom !== 'object' || rawCustom === null || Array.isArray(rawCustom)) {
    return { custom: null, error: 'config.custom: must be an object.' }
  }
  const c = rawCustom as Record<string, unknown>
  if (c.enabled !== undefined && typeof c.enabled !== 'boolean') {
    return { custom: null, error: 'config.custom.enabled: must be true or false.' }
  }
  if (c.html !== undefined && typeof c.html !== 'string') {
    return { custom: null, error: 'config.custom.html: must be text.' }
  }
  if (c.css !== undefined && typeof c.css !== 'string') {
    return { custom: null, error: 'config.custom.css: must be text.' }
  }
  if (c.fields !== undefined && !Array.isArray(c.fields)) {
    return { custom: null, error: 'config.custom.fields: must be a list.' }
  }
  if (
    c.field_values !== undefined &&
    (typeof c.field_values !== 'object' || c.field_values === null || Array.isArray(c.field_values))
  ) {
    return { custom: null, error: 'config.custom.field_values: must be an object keyed by field.' }
  }

  const custom = c as WidgetCustom
  const html = custom.html ?? ''
  if (utf8ByteLength(html) > MAX_CUSTOM_HTML_BYTES || Array.from(html).length > MAX_CUSTOM_HTML) {
    return {
      custom: null,
      error: `config.custom.html: custom HTML can be up to ${MAX_CUSTOM_HTML} characters.`,
    }
  }
  const css = custom.css ?? ''
  const checkedCss = checkAndCanonicalizeCss('config.custom.css', css)
  if (checkedCss.error !== null) return { custom: null, error: checkedCss.error }

  const { keys: customKeys, err: fieldsErr } = validateCustomFieldsWithFormatter(
    custom.fields ?? [],
    custom.field_values ?? {},
    WIDGET_FIELD_MESSAGES,
    WIDGET_BUILTIN_VARS[kind],
  )
  if (fieldsErr || !customKeys) {
    return { custom: null, error: fieldsErr ?? 'config.custom.fields: invalid custom fields.' }
  }

  const checkedHtml = canonicalizeAndCheckCustomHtmlWithOptions(html, {
    allowedVars: allowedWidgetTokens(kind, customKeys),
    fail: (reason) => `config.custom.html: ${reason}.`,
    unknownToken: (tok) => `config.custom.html: unknown token '{${tok}}'.`,
    styleTagPath: 'config.custom.html <style>',
    styleAttrPath: 'config.custom.html style attribute',
    bannedSubject: 'custom widget code',
  })
  if (checkedHtml.error !== null) return { custom: null, error: checkedHtml.error }
  if (
    utf8ByteLength(checkedHtml.html) > MAX_CUSTOM_HTML_BYTES ||
    Array.from(checkedHtml.html).length > MAX_CUSTOM_HTML
  ) {
    return {
      custom: null,
      error: `config.custom.html: custom HTML can be up to ${MAX_CUSTOM_HTML} characters.`,
    }
  }

  return {
    custom: {
      ...custom,
      ...(c.html !== undefined ? { html: checkedHtml.html } : {}),
      ...(c.css !== undefined ? { css: checkedCss.css } : {}),
    },
    error: null,
  }
}

/** Validates `config.custom` on a scene widget or layer (even when `enabled` is `false`). */
export function validateWidgetCustom(kind: WidgetKind, rawCustom: unknown): string | null {
  return canonicalizeWidgetCustom(kind, rawCustom).error
}
