import { checkCss, isColor } from './css-check'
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
    return ALLOWED_ASSET_HOSTS.some((h) => h === `https://${host}`)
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
 * Splits custom HTML into tags, text and `<style>` blocks, rejecting script execution,
 * navigation, unauthorized external URLs, dangerous attributes and undeclared tokens.
 */
export function checkCustomHtmlWithOptions(
  html: string,
  opts: CustomHtmlCheckOptions,
): string | null {
  const allowed = opts.allowedVars instanceof Set ? opts.allowedVars : new Set(opts.allowedVars)
  const subject = opts.bannedSubject ?? 'custom code'
  const tokenErr = (tok: string) => (allowed.has(tok) ? null : opts.unknownToken(tok))
  const chars = html.split('')
  const lower = chars.map((c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c))
  const lowerStr = lower.join('')
  let text = ''
  const flush = (): string | null => {
    for (const tok of tokensInText(text)) {
      const e = tokenErr(tok)
      if (e) return e
    }
    text = ''
    return null
  }
  let i = 0
  while (i < chars.length) {
    if (chars[i] !== '<') {
      text += chars[i]
      i += 1
      continue
    }
    const here = lower.slice(i, i + 4).join('')
    if (here === '<!--') {
      const end = lowerStr.indexOf('-->', i + 4)
      if (end === -1) return opts.fail('has a comment that never closes')
      i = end + 3
      continue
    }
    if (here.startsWith('<!') || here.startsWith('<?')) {
      const end = lowerStr.indexOf('>', i)
      if (end === -1) return opts.fail('has markup that never closes')
      i = end + 1
      continue
    }
    const next = chars[i + 1] ?? ' '
    const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c)
    if (!(isLetter(next) || (next === '/' && isLetter(chars[i + 2])))) {
      text += '<'
      i += 1
      continue
    }
    const flushed = flush()
    if (flushed) return flushed
    const closing = next === '/'
    i += closing ? 2 : 1
    const start = i
    while (i < chars.length && !/[\s/>]/.test(chars[i]!)) i += 1
    const tag = lower.slice(start, i).join('')
    if (tag.includes('{')) return opts.fail("can't put a {token} in a tag name")
    if (BANNED_TAGS.has(tag))
      return opts.fail(`can't use <${tag}>: ${subject} is HTML and CSS only`)
    const attrs: [string, string][] = []
    for (;;) {
      while (i < chars.length && /[\s/]/.test(chars[i]!)) i += 1
      if (i >= chars.length) return opts.fail('has a tag that never closes')
      if (chars[i] === '>') {
        i += 1
        break
      }
      const astart = i
      while (i < chars.length && !/[\s=>/]/.test(chars[i]!)) i += 1
      const aname = lower.slice(astart, i).join('')
      if (!aname || aname.includes('{'))
        return opts.fail("can't put a {token} where an attribute name goes")
      while (i < chars.length && /\s/.test(chars[i]!)) i += 1
      let value = ''
      if (chars[i] === '=') {
        i += 1
        while (i < chars.length && /\s/.test(chars[i]!)) i += 1
        const q = chars[i]
        if (q === '"' || q === "'") {
          i += 1
          const vstart = i
          while (i < chars.length && chars[i] !== q) i += 1
          if (i >= chars.length) return opts.fail('has an attribute that never closes')
          value = chars.slice(vstart, i).join('')
          i += 1
        } else {
          const vstart = i
          while (i < chars.length && !/[\s>]/.test(chars[i]!)) i += 1
          value = chars.slice(vstart, i).join('')
        }
      }
      attrs.push([aname, value])
    }
    if (closing) continue
    for (const [aname, value] of attrs) {
      if (aname.startsWith('on') || BANNED_ATTRS.has(aname))
        return opts.fail(`can't use the "${aname}" attribute`)
      if (URL_ATTRS.has(aname)) {
        if (tokensInText(value).length > 0) return opts.fail(`can't put a {token} in "${aname}"`)
        if (!urlAttrOk(value))
          return opts.fail(
            `"${aname}" can only be a #anchor, a data:image/ picture or an allowed picture host`,
          )
        continue
      }
      if (aname === 'style') {
        if (tokensInText(value).length > 0)
          return opts.fail("can't put a {token} in a style attribute")
        const cssErr = checkCss(opts.styleAttrPath, `x{${value}}`)
        if (cssErr) return cssErr
        continue
      }
      for (const tok of tokensInText(value)) {
        if (!tokenAttrOk(aname))
          return opts.fail(
            `can only put a {token} in text or in alt, title, aria-label and data-* (not "${aname}")`,
          )
        const e = tokenErr(tok)
        if (e) return e
      }
    }
    if (tag === 'style') {
      const close = lowerStr.indexOf('</style', i)
      const end = close === -1 ? chars.length : close
      const cssBody = chars.slice(i, end).join('')
      if (cssBody.includes('<')) return opts.fail("can't put a < inside <style>")
      const cssErr = checkCss(opts.styleTagPath, cssBody)
      if (cssErr) return cssErr
      i = end
    }
  }
  return flush()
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

/** Validates `config.custom` on a scene widget or layer (even when `enabled` is `false`). */
export function validateWidgetCustom(kind: WidgetKind, rawCustom: unknown): string | null {
  if (typeof rawCustom !== 'object' || rawCustom === null || Array.isArray(rawCustom)) {
    return 'config.custom: must be an object.'
  }
  const c = rawCustom as Record<string, unknown>
  if (c.enabled !== undefined && typeof c.enabled !== 'boolean') {
    return 'config.custom.enabled: must be true or false.'
  }
  if (c.html !== undefined && typeof c.html !== 'string') {
    return 'config.custom.html: must be text.'
  }
  if (c.css !== undefined && typeof c.css !== 'string') {
    return 'config.custom.css: must be text.'
  }
  if (c.fields !== undefined && !Array.isArray(c.fields)) {
    return 'config.custom.fields: must be a list.'
  }
  if (
    c.field_values !== undefined &&
    (typeof c.field_values !== 'object' || c.field_values === null || Array.isArray(c.field_values))
  ) {
    return 'config.custom.field_values: must be an object keyed by field.'
  }

  const custom = c as WidgetCustom
  const html = custom.html ?? ''
  if (utf8ByteLength(html) > MAX_CUSTOM_HTML_BYTES || Array.from(html).length > MAX_CUSTOM_HTML) {
    return `config.custom.html: custom HTML can be up to ${MAX_CUSTOM_HTML} characters.`
  }
  const css = custom.css ?? ''
  const cssErr = checkCss('config.custom.css', css)
  if (cssErr) return cssErr

  const { keys: customKeys, err: fieldsErr } = validateCustomFieldsWithFormatter(
    custom.fields ?? [],
    custom.field_values ?? {},
    WIDGET_FIELD_MESSAGES,
    WIDGET_BUILTIN_VARS[kind],
  )
  if (fieldsErr || !customKeys) return fieldsErr ?? 'config.custom.fields: invalid custom fields.'

  return checkCustomHtmlWithOptions(html, {
    allowedVars: allowedWidgetTokens(kind, customKeys),
    fail: (reason) => `config.custom.html: ${reason}.`,
    unknownToken: (tok) => `config.custom.html: unknown token '{${tok}}'.`,
    styleTagPath: 'config.custom.html <style>',
    styleAttrPath: 'config.custom.html style attribute',
    bannedSubject: 'custom widget code',
  })
}
