// TypeScript port of `core::alert` (select, render, validate) for the editor's live preview.
// The engine stays the source of truth; this only answers "what would this look like?".

import { actorOf, majorUnits } from './format'
import { Template, eventVars, withPlurals } from './template'
import { checkAndCanonicalizeCss, checkCss } from './css-check'
import {
  ALLOWED_ASSET_HOSTS,
  KNOWN_VAR_SET,
  MAX_CUSTOM_FIELDS,
  MAX_CUSTOM_HTML,
  MAX_CUSTOM_HTML_BYTES,
  MAX_FIELD_KEY_LEN,
  MAX_FIELD_LABEL_LEN,
  MAX_FIELD_TEXT_LEN,
  MAX_SELECT_OPTIONS,
  canonicalizeAndCheckCustomHtmlWithOptions,
  isValidFieldKey,
  resolveCustomFields,
  utf8ByteLength,
  validateCustomFieldsWithFormatter,
  type FieldValidationMessages,
} from './custom-code'
import { TEXT_LOOPS } from './text-loops'
import {
  ALERT_KINDS,
  type AlertAnim,
  type AlertRule,
  type BuiltinSound,
  type Condition,
  type CustomField,
  type CustomFieldValue,
  type FerroEvent,
  type Platform,
  type PlayableSound,
  type RenderedAlert,
  type Variation,
} from './types'

export const MIN_DURATION_MS = 1000
export const MAX_DURATION_MS = 60_000
export const MAX_IN_MS = 3000
export const MAX_OUT_MS = 3000
export const MAX_TEXT_DELAY_MS = 10_000
export {
  ALLOWED_ASSET_HOSTS,
  MAX_CUSTOM_FIELDS,
  MAX_CUSTOM_HTML,
  MAX_CUSTOM_HTML_BYTES,
  MAX_FIELD_KEY_LEN,
  MAX_FIELD_LABEL_LEN,
  MAX_FIELD_TEXT_LEN,
  MAX_SELECT_OPTIONS,
  isValidFieldKey,
}

/** Most looks one rule may hold (the engine's MAX_VARIATIONS). */
export const MAX_VARIATIONS = 20

export function defaultAlertAnim(): AlertAnim {
  return {
    in: 'fade',
    out: 'fade',
    text: 'none',
    in_ms: 400,
    out_ms: 350,
    text_delay_ms: 150,
  }
}

function tierRank(e: FerroEvent): number | null {
  const k = e.kind
  if (k.type !== 'subscription' && k.type !== 'gift_batch') return null
  switch (k.tier.type) {
    case 'tier2':
      return 2
    case 'tier3':
      return 3
    default:
      return 1
  }
}

export function amountOf(e: FerroEvent, currency: string | null): number | null {
  const k = e.kind
  const moneyOk = (c: string) => currency === null || currency.toUpperCase() === c.toUpperCase()
  switch (k.type) {
    case 'tip':
    case 'paid_message':
      return moneyOk(k.money.currency) ? majorUnits(k.money) : null
    case 'platform_gift':
      return currency === null ? k.value.amount : null
    case 'gift_batch':
      return currency === null ? k.count : null
    case 'raid':
      return currency === null ? k.viewers : null
    case 'subscription':
      return currency === null ? k.months : null
    case 'reward_redemption':
      return currency === null ? k.cost : null
    default:
      return null
  }
}

function messageOf(e: FerroEvent): string | null {
  const k = e.kind
  switch (k.type) {
    case 'subscription':
    case 'platform_gift':
      return k.message?.text ?? null
    case 'paid_message':
      return k.content?.text ?? null
    case 'tip':
      return k.message
    case 'reward_redemption':
      return k.input
    default:
      return null
  }
}

export function matches(c: Condition, e: FerroEvent): boolean {
  switch (c.type) {
    case 'amount_at_least': {
      const a = amountOf(e, c.currency)
      return a !== null && a >= c.value
    }
    case 'amount_below': {
      const a = amountOf(e, c.currency)
      return a !== null && a < c.value
    }
    case 'tier_at_least': {
      const r = tierRank(e)
      return r !== null && r >= c.tier
    }
    case 'tier_is': {
      const r = tierRank(e)
      return r !== null && r === c.tier
    }
    case 'months_at_least':
      return e.kind.type === 'subscription' && e.kind.months >= c.months
    case 'platform_is':
      return e.platform === c.platform
    case 'is_gifted':
      return (
        (e.kind.type === 'subscription' && e.kind.gifted_by !== null) ||
        e.kind.type === 'gift_batch'
      )
    case 'has_message': {
      const m = messageOf(e)
      return m !== null && m.trim() !== ''
    }
    case 'message_contains': {
      const needle = c.text.toLowerCase()
      const m = messageOf(e)
      return needle !== '' && m !== null && m.toLowerCase().includes(needle)
    }
    case 'all':
      return c.of.every((x) => matches(x, e))
    case 'any':
      return c.of.some((x) => matches(x, e))
  }
}

export function mayAlert(e: FerroEvent): boolean {
  if (!['live', 'replay', 'test'].includes(e.origin)) return false
  const k = e.kind
  if (k.type === 'tip') return k.status === 'captured'
  return (ALERT_KINDS as readonly string[]).includes(k.type)
}

/** A repeatable random source in [0, 1) (mulberry32), so weighted picks can be tested. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * One of `tied` by weight. A zero weight is never chosen while another has weight; when all
 * are zero they are equally likely (an alert is never dropped over a weight of 0).
 */
/** Largest weight the editor accepts (core::alert::MAX_WEIGHT). */
export const MAX_WEIGHT = 1000

export function pickWeighted(tied: Variation[], rand: () => number): Variation | null {
  if (tied.length === 0) return null
  if (tied.length === 1) return tied[0] ?? null
  const total = tied.reduce((n, v) => n + Math.max(0, Math.trunc(v.weight ?? 1)), 0)
  if (total === 0) return tied[Math.min(tied.length - 1, Math.floor(rand() * tied.length))] ?? null
  let roll = Math.floor(rand() * total)
  for (const v of tied) {
    const w = Math.max(0, Math.trunc(v.weight ?? 1))
    if (roll < w) return v
    roll -= w
  }
  return tied[tied.length - 1] ?? null
}

/** Among matching conditional looks the highest priority, ties by weight; else the default. */
export function pick(
  rule: AlertRule,
  e: FerroEvent,
  rand: () => number = Math.random,
): Variation | null {
  const matching = rule.variations.filter((v) => v.condition && matches(v.condition, e))
  const top = Math.max(...matching.map((v) => v.priority))
  const chosen = pickWeighted(
    matching.filter((v) => v.priority === top),
    rand,
  )
  return chosen ?? rule.variations.find((v) => v.condition === null) ?? null
}

/** Alert-capable platforms for a single event kind (Facebook is chat-only). */
export function platformsForKind(kind: string): Platform[] {
  switch (kind) {
    case 'follow':
      return ['twitch', 'kick']
    case 'subscription':
      return ['twitch', 'youtube', 'kick']
    case 'gift_batch':
      return ['twitch', 'youtube', 'kick']
    case 'platform_gift':
      return ['twitch', 'youtube', 'kick']
    case 'paid_message':
      return ['youtube']
    case 'tip':
      return ['tips']
    case 'raid':
      return ['twitch', 'kick']
    case 'reward_redemption':
      return ['twitch', 'kick']
    default:
      return []
  }
}

export function platformsForKinds(kinds: readonly string[]): Platform[] {
  const out: Platform[] = []
  for (const p of ['twitch', 'youtube', 'kick', 'tips'] as const) {
    if (kinds.some((k) => platformsForKind(k).includes(p))) out.push(p)
  }
  return out
}

export function appliesTo(rule: AlertRule, e: FerroEvent): boolean {
  return (
    rule.enabled &&
    rule.kinds.includes(e.kind.type) &&
    (rule.platforms.length === 0 || rule.platforms.includes(e.platform))
  )
}

export function select(
  rules: AlertRule[],
  e: FerroEvent,
  rand: () => number = Math.random,
): { rule: AlertRule; variation: Variation } | null {
  if (!mayAlert(e)) return null
  for (const r of rules) {
    if (!appliesTo(r, e)) continue
    const v = pick(r, e, rand)
    if (v) return { rule: r, variation: v }
  }
  return null
}

function alertFieldMessages(varName: string): FieldValidationMessages {
  return {
    tooMany: () => `Variation '${varName}': can have at most ${MAX_CUSTOM_FIELDS} custom fields.`,
    notObject: () => `Variation '${varName}': field definition must be an object.`,
    badKey: (_i, key) =>
      `Variation '${varName}': field key '${String(key)}' must start with lowercase a-z, use a-z/0-9/_ (up to ${MAX_FIELD_KEY_LEN} chars), and not collide with built-in tokens.`,
    duplicateKey: (_i, key) => `Variation '${varName}': duplicate custom field key '${key}'.`,
    badLabel: (_i, key) =>
      `Variation '${varName}': field '${key}' label must be 1 to ${MAX_FIELD_LABEL_LEN} characters.`,
    badNumberBound: (_i, key, bound) =>
      `Variation '${varName}': field '${key}' ${bound} must be finite.`,
    minExceedsMax: (_i, key) => `Variation '${varName}': field '${key}' min cannot exceed max.`,
    badSelectCount: (_i, key) =>
      `Variation '${varName}': field '${key}' select fields need 1 to ${MAX_SELECT_OPTIONS} options.`,
    badSelectOption: (_i, key) =>
      `Variation '${varName}': field '${key}' options must be unique and 1 to ${MAX_FIELD_LABEL_LEN} characters.`,
    badDefaultValue: (_i, key, detail) => `Variation '${varName}': field '${key}': ${detail}`,
    badOverrideValue: (key, detail) => `Variation '${varName}': field '${key}': ${detail}`,
    unknownOverride: (key) => `Variation '${varName}': unknown custom field value '${key}'.`,
  }
}

function validateCustomFields(
  varName: string,
  fields: CustomField[],
  values: Record<string, CustomFieldValue>,
): { keys?: Set<string>; err?: string } {
  return validateCustomFieldsWithFormatter(fields, values, alertFieldMessages(varName))
}

/**
 * Validates and canonicalizes custom HTML for one variation, rewriting `<style>` blocks,
 * `style=""` attributes, and CSS presentation attributes to their canonical output.
 */
export function canonicalizeCustomHtml(
  varName: string,
  html: string,
  customKeys: Iterable<string> = [],
): { html: string; error: null } | { html: null; error: string } {
  const keys = new Set(customKeys)
  return canonicalizeAndCheckCustomHtmlWithOptions(html, {
    allowedVars: [...KNOWN_VAR_SET, ...keys],
    fail: (reason) => `Variation '${varName}': custom HTML ${reason}.`,
    unknownToken: (tok) => `Variation '${varName}': unknown token '{${tok}}'.`,
    styleTagPath: `variation '${varName}' <style>`,
    styleAttrPath: `variation '${varName}' style attribute`,
    bannedSubject: 'custom alerts',
  })
}

/**
 * Reads custom HTML the way a browser splits it into tags, text and <style> blocks, and
 * refuses what could run code, navigate, fetch or break out of a token's context (the engine's
 * `check_custom_html`; the overlay's sandbox page enforces the same on the parsed document).
 */
export function checkCustomHtml(
  varName: string,
  html: string,
  customKeys: Iterable<string> = [],
): string | null {
  return canonicalizeCustomHtml(varName, html, customKeys).error
}

export type NormalizedVariation = Variation & {
  anim: AlertAnim
  custom_enabled: boolean
  html: string
  fields: CustomField[]
  field_values: Record<string, CustomFieldValue>
}

export function normalizeVariation(v: Variation): NormalizedVariation {
  const baseAnim = defaultAlertAnim()
  return {
    ...v,
    weight: v.weight ?? 1,
    css: v.css ?? '',
    anim: v.anim ? { ...baseAnim, ...v.anim } : baseAnim,
    custom_enabled: v.custom_enabled === true,
    html: typeof v.html === 'string' ? v.html : '',
    fields: Array.isArray(v.fields) ? v.fields : [],
    field_values: v.field_values && typeof v.field_values === 'object' ? v.field_values : {},
  }
}

/** Rewrites valid variation CSS and custom HTML to canonical output for storage. */
export function canonicalizeVariation(v: Variation): Variation {
  const css = typeof v.css === 'string' ? v.css : ''
  const checkedCss = checkAndCanonicalizeCss(`variation '${v.name}'.css`, css)
  const nextCss = checkedCss.css ?? css
  let nextHtml = v.html
  if (typeof v.html === 'string') {
    const keys = new Set(Array.isArray(v.fields) ? v.fields.map((f) => f.key) : [])
    const checkedHtml = canonicalizeCustomHtml(v.name, v.html, keys)
    if (checkedHtml.html !== null) nextHtml = checkedHtml.html
  }
  return {
    ...v,
    css: nextCss,
    ...(v.html !== undefined ? { html: nextHtml } : {}),
  }
}

/** Rewrites every variation in an alert rule to canonical CSS/HTML before saving. */
export function canonicalizeRule(r: AlertRule): AlertRule {
  return {
    ...r,
    variations: r.variations.map(canonicalizeVariation),
  }
}

export function render(
  alertId: string,
  rule: AlertRule,
  v: Variation,
  e: FerroEvent,
): RenderedAlert {
  const norm = normalizeVariation(v)
  const baseVars = eventVars(e)
  const resolvedFields = resolveCustomFields(norm.fields, norm.field_values)
  const templateVars: Record<string, string> = { ...baseVars }
  for (const [k, val] of Object.entries(resolvedFields)) {
    if (!Object.prototype.hasOwnProperty.call(templateVars, k)) templateVars[k] = String(val)
  }
  const fill = (src: string) => {
    try {
      return Template.parse(withPlurals(src)).render(templateVars)
    } catch {
      return src
    }
  }
  const checkedCss = checkAndCanonicalizeCss('css', norm.css)
  const safeCss = checkedCss.css ?? ''
  let safeHtml = ''
  if (norm.custom_enabled) {
    const keys = new Set(norm.fields.map((f) => f.key))
    safeHtml = canonicalizeCustomHtml(norm.name, norm.html ?? '', keys).html ?? ''
  }
  const body = fill(norm.body)
  return {
    alert_id: alertId,
    event_id: e.id,
    rule_id: rule.id,
    variation_id: norm.id,
    kind: e.kind.type,
    platform: e.platform,
    title: fill(norm.title),
    body,
    image: norm.image,
    sound: norm.sound,
    volume: Math.min(Math.max(norm.volume, 0), 100),
    duration_ms: Math.min(Math.max(norm.duration_ms, MIN_DURATION_MS), MAX_DURATION_MS),
    layout: norm.layout,
    css: safeCss,
    tts_text: norm.tts && body.trim() !== '' ? body : null,
    tts_audio: null,
    test: e.origin === 'test',
    anim: norm.anim,
    ...(norm.custom_enabled
      ? {
          custom: {
            html: safeHtml,
            css: safeCss,
            fields: resolvedFields,
            vars: baseVars,
          },
        }
      : {}),
  }
}

function validateCustomShape(rawV: Variation): string | null {
  const loose = rawV as unknown as Record<string, unknown>
  if (loose.custom_enabled !== undefined && typeof loose.custom_enabled !== 'boolean')
    return `Variation '${rawV.name}': custom_enabled must be true or false.`
  if (loose.html !== undefined && typeof loose.html !== 'string')
    return `Variation '${rawV.name}': html must be text.`
  if (loose.fields !== undefined && !Array.isArray(loose.fields))
    return `Variation '${rawV.name}': fields must be a list.`
  const fv = loose.field_values
  if (fv !== undefined && (typeof fv !== 'object' || fv === null || Array.isArray(fv)))
    return `Variation '${rawV.name}': field_values must be an object keyed by field.`
  return null
}

function validateCustomCodeBody(v: ReturnType<typeof normalizeVariation>): {
  keys?: Set<string>
  err?: string
} {
  const html = v.html ?? ''
  if (utf8ByteLength(html) > MAX_CUSTOM_HTML_BYTES || Array.from(html).length > MAX_CUSTOM_HTML)
    return { err: `Variation '${v.name}': custom HTML can be up to ${MAX_CUSTOM_HTML} characters.` }
  if (typeof (v.css ?? '') !== 'string') return { err: `Variation '${v.name}': css must be text.` }
  const cssErr = checkCss(`variation '${v.name}'.css`, v.css ?? '')
  if (cssErr) return { err: cssErr }
  const { keys: customKeys, err: schemaErr } = validateCustomFields(
    v.name,
    v.fields ?? [],
    v.field_values ?? {},
  )
  if (schemaErr || !customKeys) return { err: schemaErr ?? 'Invalid custom fields.' }
  const checkedHtml = canonicalizeCustomHtml(v.name, html, customKeys)
  if (checkedHtml.error !== null) return { err: checkedHtml.error }
  if (
    utf8ByteLength(checkedHtml.html) > MAX_CUSTOM_HTML_BYTES ||
    Array.from(checkedHtml.html).length > MAX_CUSTOM_HTML
  ) {
    return { err: `Variation '${v.name}': custom HTML can be up to ${MAX_CUSTOM_HTML} characters.` }
  }
  return { keys: customKeys }
}

/** Validates custom HTML, CSS, and schema fields for one variation before previewing or saving. */
export function validateCustomVariation(rawV: Variation): string | null {
  const shapeErr = validateCustomShape(rawV)
  if (shapeErr) return shapeErr
  return validateCustomCodeBody(normalizeVariation(rawV)).err ?? null
}

/** The editor's save check (core::AlertRule::validate). Returns the message or null. */
export function validateRule(r: AlertRule): string | null {
  if (r.kinds.length === 0) return 'The rule needs at least one event type.'
  const bad = r.kinds.find((k) => !(ALERT_KINDS as readonly string[]).includes(k))
  if (bad) return `'${bad}' isn't an event type that can show an alert.`
  if (r.variations.length > MAX_VARIATIONS) return `A rule can have up to ${MAX_VARIATIONS} looks.`
  if (!r.variations.some((v) => v.condition === null))
    return 'The rule needs a default look (a variation without a condition).'
  for (const rawV of r.variations) {
    const shapeErr = validateCustomShape(rawV)
    if (shapeErr) return shapeErr
    const v = normalizeVariation(rawV)
    for (const [label, n] of [
      ['volume', v.volume],
      ['duration', v.duration_ms],
      ['entrance timing', v.anim?.in_ms],
      ['exit timing', v.anim?.out_ms],
      ['text delay', v.anim?.text_delay_ms],
    ] as const)
      if (!Number.isInteger(n)) return `Variation '${v.name}': ${label} must be a whole number.`
    if (v.volume < 0 || v.volume > 100) return `Variation '${v.name}': volume must be 0 to 100.`
    if (v.duration_ms < MIN_DURATION_MS || v.duration_ms > MAX_DURATION_MS)
      return `Variation '${v.name}': duration must be 1 to 60 seconds.`
    if (!Number.isInteger(v.weight) || v.weight < 0 || v.weight > MAX_WEIGHT)
      return `Variation '${v.name}': weight must be 0 to 1000.`
    const anim = v.anim!
    if (!Number.isFinite(anim.in_ms) || anim.in_ms < 0 || anim.in_ms > MAX_IN_MS)
      return `Variation '${v.name}': entrance timing must be 0 to ${MAX_IN_MS} ms.`
    if (!Number.isFinite(anim.out_ms) || anim.out_ms < 0 || anim.out_ms > MAX_OUT_MS)
      return `Variation '${v.name}': exit timing must be 0 to ${MAX_OUT_MS} ms.`
    if (
      !Number.isFinite(anim.text_delay_ms) ||
      anim.text_delay_ms < 0 ||
      anim.text_delay_ms > MAX_TEXT_DELAY_MS
    )
      return `Variation '${v.name}': text delay must be 0 to ${MAX_TEXT_DELAY_MS} ms.`
    if (anim.text_loop !== undefined && !TEXT_LOOPS.includes(anim.text_loop))
      return `Variation '${v.name}': text_loop "${String(anim.text_loop).slice(0, 40)}" isn't one of ${TEXT_LOOPS.join(', ')}.`
    if (anim.in_ms + anim.out_ms >= v.duration_ms)
      return `Variation '${v.name}': entrance plus exit must be shorter than total alert duration.`
    if (anim.text_delay_ms >= v.duration_ms)
      return `Variation '${v.name}': text effect delay must start before the alert ends.`
    const { keys: customKeys, err: codeErr } = validateCustomCodeBody(v)
    if (codeErr || !customKeys) return codeErr ?? 'Invalid custom code.'
    for (const src of [v.title, v.body]) {
      try {
        const parsed = Template.parse(src)
        for (const tok of parsed.variables()) {
          if (!KNOWN_VAR_SET.has(tok) && !customKeys.has(tok)) {
            return `Variation '${v.name}': unknown token '{${tok}}'.`
          }
        }
      } catch (e) {
        return `Variation '${v.name}': ${e instanceof Error ? e.message : String(e)}`
      }
    }
  }
  return null
}

export function newVariation(id: string, title: string): Variation {
  return {
    id,
    name: 'Default',
    condition: null,
    priority: 0,
    weight: 1,
    title,
    body: '{message}',
    image: null,
    sound: null,
    volume: 70,
    duration_ms: 7000,
    tts: false,
    layout: 'stack',
    css: '',
    anim: defaultAlertAnim(),
    custom_enabled: false,
    html: '',
    fields: [],
    field_values: {},
  }
}

/**
 * A rule's sound can be a built-in sound instead of a library file: `builtin:<id>`
 * (core::alert::BUILTIN_SOUND_PREFIX). The overlay plays the built-in file.
 */
export const BUILTIN_SOUND_PREFIX = 'builtin:'
/** The built-in sound a rule's `sound` names, or null for a library file or none. */
export function ruleBuiltinSound(sound: string | null | undefined): BuiltinSound | null {
  if (!sound?.startsWith(BUILTIN_SOUND_PREFIX)) return null
  const id = sound.slice(BUILTIN_SOUND_PREFIX.length)
  return /^[a-z_]{1,32}$/.test(id) ? (id as BuiltinSound) : null
}
/**
 * What each alert kind starts with on a new install (the sound board's pre-matched sounds,
 * core::alert::default_sound). Saved rules never change.
 */
export const DEFAULT_KIND_SOUND: Record<string, PlayableSound> = {
  follow: 'glint',
  subscription: 'cascade',
  gift_batch: 'bloom',
  platform_gift: 'tally',
  paid_message: 'tally',
  tip: 'tally',
  raid: 'lift',
  reward_redemption: 'pebble',
}

/** core::alert::default_rules */
export function defaultRules(): AlertRule[] {
  const rule = (id: string, name: string, kind: string, title: string): AlertRule => ({
    id,
    name,
    enabled: true,
    kinds: [kind],
    platforms: [],
    interrupt: false,
    variations: [
      {
        ...newVariation(`${id}-default`, title),
        sound: DEFAULT_KIND_SOUND[kind]
          ? `${BUILTIN_SOUND_PREFIX}${DEFAULT_KIND_SOUND[kind]}`
          : null,
      },
    ],
  })
  return [
    rule('follow', 'Follows', 'follow', '{name} followed!'),
    rule('sub', 'Subscriptions', 'subscription', '{name} subscribed for {months_text}!'),
    rule('gift', 'Gifted subs', 'gift_batch', '{name} gifted {count_text}!'),
    rule('bits', 'Bits and KICKs', 'platform_gift', '{name} sent {value}!'),
    rule('superchat', 'Super Chats', 'paid_message', '{name} sent {amount}!'),
    rule('tip', 'Tips', 'tip', '{name} tipped {amount}!'),
    rule('raid', 'Raids', 'raid', '{name} is raiding with {viewers_text}!'),
    rule('redeem', 'Channel points', 'reward_redemption', '{name} redeemed {reward}'),
  ]
}

export { actorOf }
