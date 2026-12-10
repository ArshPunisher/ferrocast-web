import {
  EVENT_LABEL,
  EVENT_SAMPLE,
  EVENT_TEXT,
  MAX_VARIATIONS,
  PLATFORMS,
  SUGGESTED_SOUND,
  baseLook,
  looksFor,
  platformsForKinds,
  resolveSound,
  sample,
  stripBrand,
  validateLook,
  validateRule,
  type AlertDesign,
  type AlertLook,
  type AlertRule,
  type Condition,
  type Connectors,
  type Design,
  type DesignSchema,
  type DesignVariation,
  type EventKey,
  type FerroEvent,
  type Media,
  type MotionParticles,
  type Platform,
  type TipSettings,
  type Variation,
} from '@ferrocast/api'
import { EVENT_SOURCES } from '../../lib/event-platforms'

/** Platforms that can raise alerts and have their own configuration rail in AlertsStage (S4). */
export type AlertPlatform = 'twitch' | 'youtube' | 'kick' | 'tips'

export const ALERT_PLATFORMS: readonly AlertPlatform[] = ['twitch', 'youtube', 'kick', 'tips']

export const ALERT_PLATFORM_LABEL: Record<AlertPlatform, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  tips: 'Tips',
}

/** Shown in the YouTube (i) popover so creators understand why new subscribers are absent. */
export const YOUTUBE_SUBSCRIBER_INFO =
  'YouTube does not send live new-subscriber events to stream tools. Alerts run when viewers become channel members, gift memberships, or send Super Chat, Super Stickers, or Jewels.'

export interface PlatformEventSpec {
  key: EventKey
  ruleKind: string
  label: string
}

/**
 * Per-platform event catalog (NEON-400 S4).
 * - Twitch: Follow, Sub & Resub, Gifted subs, Bits, Raid, Channel points.
 * - YouTube: Member, Gifted members, Super Chat & Stickers, Jewels (NO new-subscriber event).
 * - Kick: Follow, Sub, Gifted subs, KICKs (Kick sends no raid events, so there is no Raid row).
 * - Tips: Tip.
 * - Facebook is excluded completely (chat only).
 */
export const PLATFORM_EVENTS: Record<AlertPlatform, readonly PlatformEventSpec[]> = {
  twitch: [
    { key: 'follow', ruleKind: 'follow', label: 'Follow' },
    { key: 'sub', ruleKind: 'subscription', label: 'Sub & Resub' },
    { key: 'gift', ruleKind: 'gift_batch', label: 'Gifted subs' },
    { key: 'bits', ruleKind: 'platform_gift', label: 'Bits' },
    { key: 'raid', ruleKind: 'raid', label: 'Raid' },
    { key: 'redeem', ruleKind: 'reward_redemption', label: 'Channel points' },
  ],
  youtube: [
    { key: 'member', ruleKind: 'subscription', label: 'Member' },
    { key: 'gift', ruleKind: 'gift_batch', label: 'Gifted members' },
    { key: 'superchat', ruleKind: 'paid_message', label: 'Super Chat & Stickers' },
    { key: 'jewels', ruleKind: 'platform_gift', label: 'Jewels' },
  ],
  kick: [
    { key: 'follow', ruleKind: 'follow', label: 'Follow' },
    { key: 'sub', ruleKind: 'subscription', label: 'Sub' },
    { key: 'gift', ruleKind: 'gift_batch', label: 'Gifted subs' },
    { key: 'bits', ruleKind: 'platform_gift', label: 'KICKs' },
  ],
  tips: [{ key: 'tip', ruleKind: 'tip', label: 'Tip' }],
}

/** True when the streamer has saved a tip page or connected a payment provider. */
export function isTipsConfigured(tips: TipSettings | null | undefined): boolean {
  if (!tips) return false
  return Boolean(tips.page_url || tips.razorpay || tips.kofi || tips.stripe)
}

/**
 * Connected alert-capable platforms in rail order.
 * Excludes disconnected accounts, chat-only Facebook, OBS, Relay, and unconfigured Tips.
 */
export function connectedAlertPlatforms(
  connectors: Connectors | null | undefined,
  tips: TipSettings | null | undefined,
): AlertPlatform[] {
  const out: AlertPlatform[] = []
  for (const p of ['twitch', 'youtube', 'kick'] as const) {
    if (connectors?.[p]?.state === 'connected') out.push(p)
  }
  if (isTipsConfigured(tips)) out.push('tips')
  return out
}

/** One platform of the rail and whether its account (or tip page) is set up right now. */
export interface AlertPlatformEntry {
  platform: AlertPlatform
  connected: boolean
}

/**
 * The platforms the rail lists, in rail order: the connected ones, and any other that has alert
 * rules saved for it by name (a rule for every platform names none), marked not connected so the
 * rules stay editable. Facebook (chat only) is never listed.
 */
export function alertPlatformEntries(
  connectors: Connectors | null | undefined,
  tips: TipSettings | null | undefined,
  rules: readonly AlertRule[],
): AlertPlatformEntry[] {
  const live = new Set(connectedAlertPlatforms(connectors, tips))
  const out: AlertPlatformEntry[] = []
  for (const platform of ALERT_PLATFORMS) {
    const kinds = new Set(PLATFORM_EVENTS[platform].map((s) => s.ruleKind))
    const named = rules.some(
      (r) => r.platforms.includes(platform) && r.kinds.some((k) => kinds.has(k)),
    )
    if (live.has(platform) || named) out.push({ platform, connected: live.has(platform) })
  }
  return out
}

export const PLATFORM_STORAGE_KEY = 'fc-alerts-platform'

/** The platform last picked in the rail, if the browser kept one that is still a platform here. */
export function readSavedPlatform(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): AlertPlatform | null {
  try {
    const v = storage?.getItem(PLATFORM_STORAGE_KEY)
    return (ALERT_PLATFORMS as readonly (string | null | undefined)[]).includes(v)
      ? (v as AlertPlatform)
      : null
  } catch {
    return null
  }
}

/** Remembers the picked platform; a blocked or full store only means it is forgotten next time. */
export function savePlatform(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  platform: AlertPlatform,
): void {
  try {
    storage?.setItem(PLATFORM_STORAGE_KEY, platform)
  } catch {
    // Not remembered; the page still works.
  }
}

/** A rule made for one event on one platform is named by what it is: "Follow (Kick)". */
export function newRuleName(spec: PlatformEventSpec, platform: AlertPlatform): string {
  return `${spec.label} (${ALERT_PLATFORM_LABEL[platform]})`
}

// The ids the event switches make: a starter rule's (`tip`), a platform's copy of it (`tip_kick`,
// and a copy of a copy), and the same with the time-and-count tail a taken id gets
// (`tip_kick-lq3x-1`). Anything else that merely starts with a starter's name (`tip_big`,
// `follow-vip`) is somebody's own rule.
const STANDARD_RULE = new RegExp(
  `^(follow|sub|gift|bits|superchat|tip|raid|redeem)(_(${PLATFORMS.join('|')}))*(-[a-z0-9]+-\\d+)?$`,
)

/** A rule the event switches manage (see above); every other rule is a custom rule. */
export function isStandardRule(r: Pick<AlertRule, 'id'>): boolean {
  return !isNewRule(r) && STANDARD_RULE.test(r.id)
}

/** A rule made with New rule in the editor (its id starts with `custom-`). */
export const isNewRule = (r: Pick<AlertRule, 'id'>): boolean => r.id.startsWith('custom')

/** True when `rule` answers `ruleKind` on `platform` (an empty platform list answers them all). */
function answers(rule: AlertRule, platform: AlertPlatform, ruleKind: string): boolean {
  return (
    rule.kinds.includes(ruleKind) &&
    (rule.platforms.length === 0 || rule.platforms.includes(platform))
  )
}

/**
 * The rule the engine fires for `(platform, ruleKind)`: the FIRST enabled rule, in list order,
 * that answers it (crates/core/src/alert.rs `select_with`). How narrow a rule is does not matter,
 * only where it stands in the list. Nothing is picked when every rule that answers it is off.
 */
export function enginePlatformRule(
  rules: readonly AlertRule[],
  platform: AlertPlatform,
  ruleKind: string,
): AlertRule | null {
  return rules.find((r) => r.enabled && answers(r, platform, ruleKind)) ?? null
}

/**
 * The rule the editor shows and writes for `(platform, ruleKind)`: the one the engine fires.
 * When every rule that answers it is off, the first of those (the one that would fire if it were
 * turned on), so the person can turn it back on instead of getting a second rule.
 */
export function resolvePlatformRule(
  rules: readonly AlertRule[],
  platform: AlertPlatform,
  ruleKind: string,
): AlertRule | null {
  // A rule made with New rule has its own switch and editor: the event's switch and looks never
  // write it, even when the starter rule is off and that rule is what answers.
  const own = rules.filter((r) => !isNewRule(r))
  return (
    enginePlatformRule(own, platform, ruleKind) ??
    own.find((r) => answers(r, platform, ruleKind)) ??
    null
  )
}

const ALERT_CAPABLE_SET = new Set<Platform>(ALERT_PLATFORMS)

/**
 * True when mutating `rule` for `platform` would touch another platform and therefore
 * must use clone-on-write (`POST /api/v1/alert-rules/{id}/clone-platform`).
 */
export function needsPlatformClone(rule: AlertRule, platform: AlertPlatform): boolean {
  if (rule.platforms.length === 0) {
    const supported = platformsForKinds(rule.kinds).filter((p) => ALERT_CAPABLE_SET.has(p))
    return supported.length > 1
  }
  return rule.platforms.some((p) => p !== platform)
}

/**
 * How a change for one event on one platform is written to `rule` without touching another
 * platform or another kind of event the rule also answers:
 * - `clone`: the rule also covers other platforms: clone-on-write splits this platform off;
 * - `split`: the rule is for this platform only but answers other kinds too: clone-on-write
 *   splits this kind off and the old rule keeps the rest;
 * - `in_place`: the rule is exactly this event on this platform, so it is saved as it is.
 * Both `clone` and `split` go through `POST /alert-rules/{id}/clone-platform` with the rule's
 * `kinds` set to just this event's kind, so the engine also keeps the other kinds working on this
 * platform (a sibling rule) and adds the new ids to overlays and designs.
 */
export function eventRuleWriteMode(
  rule: AlertRule,
  platform: AlertPlatform,
  ruleKind: string,
): 'clone' | 'split' | 'in_place' {
  if (needsPlatformClone(rule, platform)) return 'clone'
  return rule.kinds.some((k) => k !== ruleKind) ? 'split' : 'in_place'
}

/**
 * What a Save tells the person before it splits `rule` for this event: one short line and the
 * details for an (i). `null` when the rule is only this event on this platform and is saved as is.
 */
export function splitNote(
  rule: AlertRule,
  platform: AlertPlatform,
  spec: PlatformEventSpec,
): { line: string; detail: string } | null {
  const mode = eventRuleWriteMode(rule, platform, spec.ruleKind)
  if (mode === 'in_place') return null
  const label = ALERT_PLATFORM_LABEL[platform]
  const name = newRuleName(spec, platform)
  if (mode === 'clone') {
    const covered =
      rule.platforms.length === 0
        ? platformsForKinds(rule.kinds).filter((p) => ALERT_CAPABLE_SET.has(p))
        : rule.platforms
    const others = covered
      .filter((p) => p !== platform)
      .map((p) => ALERT_PLATFORM_LABEL[p as AlertPlatform])
    return {
      line: `${label} gets its own copy of this rule`,
      detail: `This rule is shared with ${others.join(', ')}. Saving makes "${name}" for ${label} with your changes. ${others.join(', ')} keep the rule as it is.`,
    }
  }
  return {
    line: `${spec.label} gets its own rule`,
    detail: `"${rule.name}" also answers other events. Saving makes "${name}" with your changes and leaves the other events on the old rule.`,
  }
}

/**
 * The rules after `POST /alert-rules/{id}/clone-platform`: the parent as it is now, and the new
 * rule (and the sibling, when the engine made one) right after it. When the whole rule was edited
 * in place, `created` is the parent itself.
 */
export function rulesAfterClone(
  current: readonly AlertRule[],
  res: { parent: AlertRule; created: AlertRule; sibling?: AlertRule | null },
): AlertRule[] {
  const fresh = [res.created, ...(res.sibling ? [res.sibling] : [])].filter(
    (r) => r.id !== res.parent.id,
  )
  const out: AlertRule[] = []
  for (const x of current) {
    if (x.id === res.parent.id) {
      out.push(res.parent, ...fresh)
    } else if (!fresh.some((f) => f.id === x.id)) {
      out.push(x)
    }
  }
  return out.some((x) => x.id === res.parent.id) ? out : [...out, res.parent, ...fresh]
}

/** Orders variations so conditional looks sit above the default fallback (`condition === null`). */
export function sortVariationsForDisplay(
  variations: readonly DesignVariation[],
): DesignVariation[] {
  const conds = variations
    .filter((v) => v.condition !== null)
    .sort((a, b) => b.priority - a.priority)
  const defaults = variations.filter((v) => v.condition === null)
  return [...conds, ...defaults]
}

/**
 * Applies the 4.0.0 descending drag priority contract: `priority = (n - idx) * 10` for
 * every conditional look in visual order, while keeping default (`condition === null`) last
 * with priority `0`.
 */
export function applyDragOrderPriorities(
  variations: readonly DesignVariation[],
): DesignVariation[] {
  const conds = variations.filter((v) => v.condition !== null)
  const defaults = variations.filter((v) => v.condition === null)
  const ordered = [...conds, ...defaults]
  const n = ordered.length
  return ordered.map((v, idx) => ({
    ...v,
    priority: v.condition === null ? 0 : (n - idx) * 10,
  }))
}

/** Moves one conditional variation before/after another and recomputes descending priorities. */
export function reorderVariationsById(
  variations: readonly DesignVariation[],
  fromId: string,
  toId: string,
): DesignVariation[] {
  const conds = variations.filter((v) => v.condition !== null)
  const defaults = variations.filter((v) => v.condition === null)
  const fromIdx = conds.findIndex((v) => v.id === fromId)
  const toIdx = conds.findIndex((v) => v.id === toId)
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
    return applyDragOrderPriorities([...conds, ...defaults])
  }
  const next = [...conds]
  const [moved] = next.splice(fromIdx, 1)
  if (moved) next.splice(toIdx, 0, moved)
  return applyDragOrderPriorities([...next, ...defaults])
}

/**
 * The layout words an alert rule can have: the ones the overlay draws (`stack`, `side`, `banner`,
 * apps/overlays/src/widgets/alerts.ts). `stacked` and `overlay` were once written by this editor
 * but no overlay knows them (it would draw `stack`), so they are read as `stack`.
 */
export type RuleLayout = 'stack' | 'side' | 'banner'

/** A rule's layout word as one of the three valid ones (`undefined`: not a word of the rule's, e.g. `design`). */
export function normalizeRuleLayout(layout: string): RuleLayout | undefined {
  if (layout === 'stack' || layout === 'stacked' || layout === 'overlay') return 'stack'
  if (layout === 'side') return 'side'
  if (layout === 'banner') return 'banner'
  return undefined
}

/** What a rule's layout word is in a look (`undefined`: not one of the rule's words). */
function lookLayoutFromRule(layout: string): AlertLook['layout'] | undefined {
  if (layout === 'overlay') return 'over'
  const word = normalizeRuleLayout(layout)
  if (word === 'stack') return 'above'
  if (word === 'side' || word === 'banner') return 'left'
  return undefined
}

/** True when the rule's layout word still describes `look` (`banner` covers every side-by-side one). */
function ruleLayoutMeans(ruleLayout: string, look: AlertLook['layout']): boolean {
  switch (normalizeRuleLayout(ruleLayout)) {
    case 'stack':
      return look === 'above' || look === 'over'
    case 'side':
      return look === 'left' || look === 'right'
    case 'banner':
      return look !== 'above' && look !== 'over'
    default:
      return false
  }
}

/** Clamps animation entrance/exit/text-delay timings to remain strictly shorter than `durationMs`. */
export function clampAnimToDuration(
  anim: AlertLook['anim'],
  durationMs: number,
): AlertLook['anim'] {
  const d = Math.max(1000, Math.min(60_000, Math.round(durationMs)))
  let nextIn = anim.in_ms
  let nextOut = anim.out_ms
  if (nextIn + nextOut >= d) {
    const budget = Math.max(0, d - 300)
    const ratio = nextIn / Math.max(1, nextIn + nextOut)
    nextIn = Math.floor((budget * ratio) / 50) * 50
    nextOut = Math.max(0, budget - nextIn)
  }
  const nextTextDelay = Math.min(anim.text_delay_ms, Math.max(0, d - 300))
  if (nextIn === anim.in_ms && nextOut === anim.out_ms && nextTextDelay === anim.text_delay_ms) {
    return anim
  }
  return { ...anim, in_ms: nextIn, out_ms: nextOut, text_delay_ms: nextTextDelay }
}

/** Maps a DesignVariation back onto a rule `Variation`, preserving custom HTML/field overrides. */
export function variationFromDesignLook(dv: DesignVariation, existing?: Variation): Variation {
  const soundRef =
    dv.look.sound.ref ??
    (dv.look.sound.builtin !== 'none' ? `builtin:${dv.look.sound.builtin}` : null)
  const clampedAnim = clampAnimToDuration(dv.look.anim, dv.look.duration_ms)
  return {
    ...(existing ?? {}),
    id: dv.id,
    name: dv.name,
    condition: dv.condition ? structuredClone(dv.condition) : null,
    priority: dv.priority,
    weight: existing?.weight ?? 1,
    title: dv.look.title,
    body: dv.look.body,
    image:
      dv.look.media.kind === 'image' || dv.look.media.kind === 'video' ? dv.look.media.ref : null,
    sound: soundRef,
    volume: dv.look.sound.volume,
    duration_ms: dv.look.duration_ms,
    tts: dv.look.tts.enabled,
    // A rule's three layouts stand for the look's six: a layout that still means what the rule
    // had (`banner` is `left`, `right`, `text` or `custom`) is left as it was.
    layout:
      (existing && ruleLayoutMeans(existing.layout, dv.look.layout)
        ? normalizeRuleLayout(existing.layout)
        : undefined) ??
      (dv.look.layout === 'above' || dv.look.layout === 'over' ? 'stack' : 'banner'),
    css: dv.look.css,
    ...(existing?.anim
      ? {
          anim: clampAnimToDuration(
            {
              ...existing.anim,
              in: clampedAnim.in,
              out: clampedAnim.out,
              text: clampedAnim.text,
              in_ms: clampedAnim.in_ms,
              out_ms: clampedAnim.out_ms,
              text_delay_ms: clampedAnim.text_delay_ms,
            },
            dv.look.duration_ms,
          ),
        }
      : {}),
  }
}

/** Maps editor `DesignVariation[]` onto `rule.variations`, keeping existing per-variation fields. */
export function syncRuleVariations(
  rule: AlertRule,
  variations: readonly DesignVariation[],
): Variation[] {
  const byId = new Map(rule.variations.map((v) => [v.id, v]))
  return variations.map((dv) => variationFromDesignLook(dv, byId.get(dv.id)))
}

/** Validates every look's name/visual settings AND rule-level engine constraints (tokens, timings). */
export function validatePlatformVariations(
  variations: readonly DesignVariation[],
  candidateRule: AlertRule,
): string | null {
  for (const v of variations) {
    const nameLen = Array.from(v.name.trim()).length
    if (nameLen === 0 || nameLen > 40) {
      return `Look '${v.name || 'Default'}': give the look a name of 1 to 40 characters.`
    }
    const lookErr = validateLook(`Look '${v.name || 'Default'}'`, v.look)
    if (lookErr) return lookErr
  }
  return validateRule(candidateRule)
}

/** Merges an overlay/rule `Variation` onto a template `AlertLook` when no platform design exists yet. */
export function lookFromRuleVariation(
  v: Variation,
  template: AlertLook,
  key: EventKey,
  mediaList: readonly Media[] = [],
): AlertLook {
  const next: AlertLook = structuredClone(template)
  // An empty title is the creator's choice (no title line): it is kept, not filled in.
  next.title = v.title ?? EVENT_TEXT[key].title
  next.body = v.body ?? EVENT_TEXT[key].body
  next.duration_ms = Math.max(1000, Math.min(60_000, v.duration_ms || template.duration_ms))
  next.tts = { ...next.tts, enabled: v.tts }
  if (v.anim) {
    next.anim = {
      ...next.anim,
      in: v.anim.in,
      out: v.anim.out,
      text: v.anim.text,
      in_ms: v.anim.in_ms,
      out_ms: v.anim.out_ms,
      text_delay_ms: v.anim.text_delay_ms,
    }
  }
  // What the rule has that the template doesn't: its picture, layout and own CSS (else saving the
  // look would write the template's back over them).
  if (v.image) {
    const libraryKind = mediaList.find((m) => m.id === v.image)?.kind
    const keepVideo =
      libraryKind === 'video' || (template.media.kind === 'video' && template.media.ref === v.image)
    next.media = { kind: keepVideo ? 'video' : 'image', ref: v.image }
  } else if (next.media.kind === 'image' || next.media.kind === 'video')
    next.media = { kind: 'none', ref: null }
  // The template's own layout stays when it still means what the rule's word says (Over for stack).
  const layout = lookLayoutFromRule(v.layout)
  if (layout && !ruleLayoutMeans(v.layout, next.layout)) next.layout = layout
  next.css = v.css
  if (v.sound?.startsWith('builtin:')) {
    const raw = v.sound.slice('builtin:'.length)
    next.sound = {
      ref: null,
      builtin: raw === 'none' ? 'none' : resolveSound(raw as AlertLook['sound']['builtin']),
      volume: v.volume ?? next.sound.volume,
    }
  } else if (v.sound) {
    next.sound = { ref: v.sound, builtin: 'none', volume: v.volume ?? next.sound.volume }
  } else {
    // `sound: null` is a rule that plays no sound: not the template's suggested one.
    next.sound = { ref: null, builtin: 'none', volume: v.volume ?? next.sound.volume }
  }
  return next
}

/** The looks a design has for exactly `key` (not the plainer one it falls back to), else none. */
function ownLooks(design: AlertDesign | null, platform: AlertPlatform, key: EventKey) {
  if (!design) return []
  return (
    design.content.platform_events?.[platform]?.[key]?.variations ??
    design.content.events[key]?.variations ??
    []
  )
}

/** Conditioned looks stored on `resub` that also govern Twitch/Kick subscriptions (`months >= 2`). */
function resubConditionedLooks(
  design: AlertDesign | null,
  platform: AlertPlatform,
  key: EventKey,
): DesignVariation[] {
  if (!design || (platform !== 'twitch' && platform !== 'kick') || key !== 'sub') return []
  const platMap = design.content.platform_events?.[platform]
  const source =
    platMap?.resub?.variations ??
    (!platMap?.sub ? design.content.events.resub?.variations : undefined) ??
    []
  return source.filter((v) => v.condition !== null)
}

/**
 * Returns the editable looks for `(platform, key)`. What the rule has is the truth (it is what the
 * engine fires, with its conditions and priorities), plus any conditioned looks on the active
 * design itself (so built-in/Designer conditioned looks remain editable and are never dropped):
 * 1. When the rule has looks, those are shown together with unrepresented conditioned design looks.
 *    A look the design also has (same id) keeps its design-only styling (frame, animation, ...)
 *    under the rule's own title, body, sound, picture, length and CSS.
 * 2. When the rule has none, the design's own looks for this event are the starting point.
 * 3. Failing that, a default look: a design's look for the plainer event the engine falls back to
 *    (Sub for Gifted subs) only lends its styling, never its words.
 */
export function looksForPlatformEvent(
  design: AlertDesign | null,
  platform: AlertPlatform,
  key: EventKey,
  rule?: AlertRule | null,
  fallbackTemplate: AlertLook = baseLook(),
  mediaList: readonly Media[] = [],
): DesignVariation[] {
  // What is shown here is edited and saved as the streamer's own design. A built-in
  // character stays: a streamer's copy may keep it (design format 4).
  return looksForPlatformEventOf(design, platform, key, rule, fallbackTemplate, mediaList)
}

function looksForPlatformEventOf(
  design: AlertDesign | null,
  platform: AlertPlatform,
  key: EventKey,
  rule?: AlertRule | null,
  fallbackTemplate: AlertLook = baseLook(),
  mediaList: readonly Media[] = [],
): DesignVariation[] {
  const own = ownLooks(design, platform, key)
  const resubExtras = resubConditionedLooks(design, platform, key)
  const plain: AlertLook = {
    ...fallbackTemplate,
    title: EVENT_TEXT[key].title,
    body: EVENT_TEXT[key].body,
    sound: { ...fallbackTemplate.sound, builtin: SUGGESTED_SOUND[key] },
  }
  const ownDefault = own.find((v) => v.condition === null)?.look ?? own[0]?.look
  let template = ownDefault
  if (!template) {
    // The plainer event's look (Sub's for Gifted subs): its styling, not its words.
    const lent = design ? looksFor(design, key, platform) : []
    const styled = lent.find((v) => v.condition === null)?.look ?? lent[0]?.look
    template = styled
      ? { ...styled, title: plain.title, body: plain.body, sound: plain.sound }
      : plain
  }

  if (rule && rule.variations.length > 0) {
    const byId = new Map<string, AlertLook>()
    for (const v of resubExtras) byId.set(v.id, v.look)
    for (const v of own) byId.set(v.id, v.look)
    const mapped: DesignVariation[] = rule.variations.map((v) => ({
      id: v.id,
      name: v.name,
      condition: v.condition ? structuredClone(v.condition) : null,
      priority: v.priority,
      look: lookFromRuleVariation(v, byId.get(v.id) ?? template, key, mediaList),
    }))
    const seenIds = new Set(mapped.map((v) => v.id))
    for (const extra of [...own, ...resubExtras]) {
      if (mapped.length >= MAX_VARIATIONS) break
      if (extra.condition === null || seenIds.has(extra.id)) continue
      seenIds.add(extra.id)
      mapped.push(structuredClone(extra))
    }
    return sortVariationsForDisplay(mapped)
  }

  if (own.length > 0) {
    const merged: DesignVariation[] = structuredClone([...own])
    const seenIds = new Set(merged.map((v) => v.id))
    for (const extra of resubExtras) {
      if (merged.length >= MAX_VARIATIONS) break
      if (seenIds.has(extra.id)) continue
      seenIds.add(extra.id)
      merged.push(structuredClone(extra))
    }
    return sortVariationsForDisplay(merged)
  }

  // No rule and no look of its own: the default look, plus the conditioned looks the design keeps
  // on Resub (they govern 2+ month subs, and saving Sub & Resub replaces that entry).
  const fallbackLooks: DesignVariation[] = [
    {
      id: `${platform}-${key}-default`,
      name: EVENT_LABEL[key],
      condition: null,
      priority: 0,
      look: structuredClone(template),
    },
  ]
  for (const extra of resubExtras) {
    if (fallbackLooks.length >= MAX_VARIATIONS) break
    fallbackLooks.push(structuredClone(extra))
  }
  return sortVariationsForDisplay(fallbackLooks)
}

/**
 * Produces a writable user `AlertDesign` clone with `platform_events[platform][key]` updated
 * and trailing descending drag priorities normalized. When saving Twitch or Kick `sub`
 * ("Sub & Resub"), any separate `platform_events[platform].resub` entry is cleared so 2+ month
 * resubs reliably fire the saved `sub` looks instead of an invisible `resub` override, unless it
 * holds conditioned looks the editor never showed (they would be deleted unseen).
 */
export function withPlatformEventVariations(
  baseDesign: AlertDesign,
  platform: AlertPlatform,
  key: EventKey,
  variations: readonly DesignVariation[],
  requiredSchemaFn: (d: Design) => DesignSchema,
  rule?: AlertRule | null,
): AlertDesign {
  // Conditioned Resub looks the editor never showed (a full Sub rule left no room for them) are
  // not in `variations`; clearing the override would delete them unseen, so it stays.
  const shownIds = new Set(looksForPlatformEvent(baseDesign, platform, key, rule).map((v) => v.id))
  const unseenResub = resubConditionedLooks(baseDesign, platform, key).some(
    (v) => !shownIds.has(v.id),
  )
  const clean: AlertDesign = baseDesign.built_in
    ? {
        ...stripBrand(structuredClone(baseDesign)),
        id: 'new',
        built_in: false,
        branded: false,
        origin: { type: 'duplicate', from: baseDesign.name },
      }
    : structuredClone(baseDesign)

  const normalized = applyDragOrderPriorities(structuredClone([...variations]))
  const prevPlatEvents = clean.content.platform_events ?? {}
  const prevForPlat = { ...(prevPlatEvents[platform] ?? {}) }
  prevForPlat[key] = { variations: normalized }
  if ((platform === 'twitch' || platform === 'kick') && key === 'sub' && !unseenResub) {
    delete prevForPlat.resub
  }
  const next: AlertDesign = {
    ...clean,
    content: {
      ...clean.content,
      platform_events: {
        ...prevPlatEvents,
        [platform]: prevForPlat,
      },
    },
  }
  return {
    ...next,
    schema: requiredSchemaFn(next),
  }
}

/** Builds a realistic sample event for a platform/event pair for editor preview or test-amount checks. */
export function sampleForPlatformEvent(
  platform: AlertPlatform,
  key: EventKey,
  amountOverride?: number | null,
): FerroEvent | null {
  const spec = EVENT_SAMPLE[key]
  const ev =
    sample(spec.kind, platform === 'tips' ? 'tips' : platform) ??
    sample(spec.kind, spec.platform ?? 'twitch')
  if (!ev) return null
  const cloned = structuredClone(ev)
  if (spec.months !== undefined && cloned.kind.type === 'subscription') {
    cloned.kind.months = spec.months
  }
  if (amountOverride !== undefined && amountOverride !== null && amountOverride > 0) {
    const whole = Math.max(1, Math.round(amountOverride))
    if (cloned.kind.type === 'tip' || cloned.kind.type === 'paid_message') {
      const exp = cloned.kind.money.currency === 'JPY' ? 0 : 2
      cloned.kind.money = {
        ...cloned.kind.money,
        minor: Math.max(1, Math.round(amountOverride * 10 ** exp)),
      }
    } else if (cloned.kind.type === 'platform_gift') {
      cloned.kind.value = { ...cloned.kind.value, amount: whole }
    } else if (cloned.kind.type === 'gift_batch') {
      cloned.kind.count = whole
    } else if (cloned.kind.type === 'raid') {
      cloned.kind.viewers = whole
    } else if (cloned.kind.type === 'subscription') {
      cloned.kind.months = Math.min(whole, 1200)
    }
  }
  return cloned
}

// ---------------------------------------------------------------------- WhenBuilder Conditions (S5)

export const COMMON_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'BRL'] as const

export type ParsedCondition =
  | { kind: 'default' }
  | { kind: 'all'; clauses: Condition[] }
  | { kind: 'any_readonly'; original: Condition }

function containsAnyBranch(c: Condition): boolean {
  if (c.type === 'any') return true
  if (c.type === 'all') return c.of.some(containsAnyBranch)
  return false
}

function flattenAllClauses(c: Condition): Condition[] {
  if (c.type === 'all') return c.of.flatMap(flattenAllClauses)
  return [structuredClone(c)]
}

/** Parses any engine `Condition | null` without dropping `Condition::Any` or nested clauses. */
export function parseCondition(c: Condition | null): ParsedCondition {
  if (c === null) return { kind: 'default' }
  if (containsAnyBranch(c)) return { kind: 'any_readonly', original: structuredClone(c) }
  if (c.type === 'all') {
    const flat = flattenAllClauses(c)
    return {
      kind: 'all',
      clauses: flat.length > 0 ? flat : [{ type: 'has_message' }],
    }
  }
  return { kind: 'all', clauses: [structuredClone(c)] }
}

/** Serializes edited clauses cleanly as `Condition::All`. */
export function serializeClauses(clauses: readonly Condition[]): Condition {
  const clean = clauses.slice(0, 10).map((c) => structuredClone(c))
  return {
    type: 'all',
    of: clean.length > 0 ? clean : [{ type: 'has_message' }],
  }
}

function extractLeaves(c: Condition): Condition[] {
  if (c.type === 'all' || c.type === 'any') return c.of.flatMap(extractLeaves)
  return [structuredClone(c)]
}

/** Explicit user action converting a read-only `Condition::Any` into an editable `Condition::All`. */
export function simplifyAnyCondition(c: Condition): Condition {
  const leaves = extractLeaves(c).slice(0, 10)
  return {
    type: 'all',
    of: leaves.length > 0 ? leaves : [{ type: 'has_message' }],
  }
}

export type ClauseType = Condition['type']

export interface ClauseTypeOption {
  type: Exclude<ClauseType, 'all' | 'any'>
  label: string
}

/** Event-aware metric/attribute wording (`Gift count`, `Viewers`, `Bits` / `KICKs` / `Jewels`, etc.). */
export function amountMetricForEvent(
  key: EventKey,
  platform?: AlertPlatform,
): { label: string; hasCurrency: boolean; defaultValue: number; unitSuffix?: string } {
  switch (key) {
    case 'gift':
      return { label: 'Gift count', hasCurrency: false, defaultValue: 5 }
    case 'raid':
      return { label: 'Viewers', hasCurrency: false, defaultValue: 10 }
    case 'bits':
      return platform === 'kick'
        ? { label: 'KICKs', hasCurrency: false, defaultValue: 500 }
        : { label: 'Bits', hasCurrency: false, defaultValue: 500 }
    case 'jewels':
      return { label: 'Jewels', hasCurrency: false, defaultValue: 500 }
    case 'redeem':
      return { label: 'Cost', hasCurrency: false, defaultValue: 1000, unitSuffix: 'pts' }
    case 'superchat':
    case 'tip':
    default:
      return { label: 'Amount', hasCurrency: true, defaultValue: 20 }
  }
}

/**
 * What an event's alert actually carries, as the engine fills it (`matches` in packages/api: the
 * kinds a look key can receive, with the sub look also serving resub, member and gift, bits also
 * kicks and jewels, tip also Super Chat). A rule on something the event never has can never match,
 * so the look would never play.
 */
export interface EventCarries {
  /** An amount: money, a count, viewers, points (a sub's amount is its months). */
  amount: boolean
  months: boolean
  tier: boolean
  gifted: boolean
  message: boolean
}
const NONE: EventCarries = {
  amount: false,
  months: false,
  tier: false,
  gifted: false,
  message: false,
}
const CARRIES: Record<EventKey, EventCarries> = {
  // A follow is only "who" and "where": nothing to compare but the platform.
  follow: NONE,
  sub: { amount: true, months: true, tier: true, gifted: true, message: true },
  resub: { amount: true, months: true, tier: true, gifted: true, message: true },
  // YouTube memberships have no tiers.
  member: { amount: true, months: true, tier: false, gifted: true, message: true },
  // A gift batch has a count and a tier, but no message and no months.
  gift: { ...NONE, amount: true, tier: true, gifted: true },
  bits: { ...NONE, amount: true, message: true },
  kicks: { ...NONE, amount: true, message: true },
  jewels: { ...NONE, amount: true, message: true },
  tip: { ...NONE, amount: true, message: true },
  superchat: { ...NONE, amount: true, message: true },
  raid: { ...NONE, amount: true },
  redeem: { ...NONE, amount: true, message: true },
}
export function eventCarries(key: EventKey): EventCarries {
  return CARRIES[key] ?? NONE
}

/** "follows", "raids", "super chats", "bits": the event's alerts in plain words. */
export function eventPlural(key: EventKey): string {
  const w = (EVENT_LABEL[key] ?? key).toLowerCase()
  return w.endsWith('s') ? w : `${w}s`
}

/**
 * Why a rule can never match this event's alerts ("follows have no message"), or null when it can.
 * A saved design may hold such a rule, so it still loads; the editor says it never plays.
 */
export function impossibleReason(c: Condition | null, key: EventKey): string | null {
  if (c === null) return null
  const has = eventCarries(key)
  const who = eventPlural(key)
  switch (c.type) {
    case 'amount_at_least':
    case 'amount_below':
      return has.amount ? null : `${who} have no amount`
    case 'months_at_least':
      return has.months ? null : `${who} have no months`
    case 'tier_at_least':
    case 'tier_is':
      // Tier 1 is what an alert with no tier counts as.
      return has.tier || (c.type === 'tier_at_least' && c.tier <= 1) ? null : `${who} have no tier`
    case 'is_gifted':
      return has.gifted ? null : `${who} are never gifts`
    case 'has_message':
    case 'message_contains':
      return has.message ? null : `${who} have no message`
    case 'platform_is': {
      const from = EVENT_SOURCES[key] as readonly string[]
      return from.includes(c.platform)
        ? null
        : `${who} do not come from ${ALERT_PLATFORM_LABEL[c.platform as AlertPlatform] ?? c.platform}`
    }
    case 'all':
      for (const x of c.of) {
        const r = impossibleReason(x, key)
        if (r) return r
      }
      return null
    case 'any': {
      // One branch that can match is enough.
      const reasons = c.of.map((x) => impossibleReason(x, key))
      return reasons.length > 0 && reasons.every((r) => r !== null) ? (reasons[0] ?? null) : null
    }
  }
}

/** Returns sentence-builder clause options suited to `(key, platform)`: only what the event carries. */
export function clauseOptionsForEvent(key: EventKey, platform?: AlertPlatform): ClauseTypeOption[] {
  const metric = amountMetricForEvent(key, platform)
  const has = eventCarries(key)
  const out: ClauseTypeOption[] = []
  if (has.tier) {
    out.push(
      { type: 'tier_is', label: 'Tier is' },
      { type: 'tier_at_least', label: 'Tier is at least' },
    )
  }
  if (has.months) out.push({ type: 'months_at_least', label: 'Months at least' })
  if (has.gifted && key !== 'gift') out.push({ type: 'is_gifted', label: 'Is a gift sub' })
  // A sub's amount is its months, which has its own clause above.
  if (has.amount && !has.months) {
    out.push(
      { type: 'amount_at_least', label: `${metric.label} is at least` },
      { type: 'amount_below', label: `${metric.label} is below` },
    )
  }
  if (has.message) {
    out.push(
      { type: 'has_message', label: 'Has a message' },
      { type: 'message_contains', label: 'Message contains' },
    )
  }
  // The platform is a look's own "Only on" control; it is the one thing a follow can be told by.
  if (key === 'follow') out.push({ type: 'platform_is', label: 'Platform is' })
  return out
}

export function defaultClauseForEvent(
  key: EventKey,
  platform?: AlertPlatform,
  clauseType?: Exclude<ClauseType, 'all' | 'any'>,
): Condition {
  const metric = amountMetricForEvent(key, platform)
  const offered = clauseOptionsForEvent(key, platform)
  const chosen =
    clauseType ??
    (offered.find((o) => o.type !== 'platform_is') ?? offered[0])?.type ??
    'platform_is'
  switch (chosen) {
    case 'amount_at_least':
      return {
        type: 'amount_at_least',
        value: metric.defaultValue,
        currency: null,
      }
    case 'amount_below':
      return {
        type: 'amount_below',
        value: metric.defaultValue,
        currency: null,
      }
    case 'tier_is':
      return { type: 'tier_is', tier: 2 }
    case 'tier_at_least':
      return { type: 'tier_at_least', tier: 2 }
    case 'months_at_least':
      return { type: 'months_at_least', months: 6 }
    case 'platform_is':
      return {
        type: 'platform_is',
        platform: platform === 'tips' ? 'twitch' : (platform ?? 'twitch'),
      }
    case 'is_gifted':
      return { type: 'is_gifted' }
    case 'has_message':
      return { type: 'has_message' }
    case 'message_contains':
      return { type: 'message_contains', text: '' }
  }
}

/** Human-readable description of any `Condition` using event-aware labels. */
export function describeConditionPlain(
  c: Condition | null,
  key: EventKey,
  platform?: AlertPlatform,
): string {
  if (!c) return 'Default look (whenever no special look matches)'
  const metric = amountMetricForEvent(key, platform)
  switch (c.type) {
    case 'amount_at_least':
      return `${metric.label} >= ${c.value}${c.currency ? ` ${c.currency}` : ''}`
    case 'amount_below':
      return `${metric.label} < ${c.value}${c.currency ? ` ${c.currency}` : ''}`
    case 'tier_is':
      return `Tier is Tier ${c.tier}`
    case 'tier_at_least':
      return `Tier ${c.tier} or higher`
    case 'months_at_least':
      return `${c.months}+ months`
    case 'platform_is':
      return `Platform is ${ALERT_PLATFORM_LABEL[c.platform as AlertPlatform] ?? c.platform}`
    case 'is_gifted':
      return 'Is a gift sub'
    case 'has_message':
      return 'Includes a message'
    case 'message_contains':
      return c.text ? `Message includes "${c.text}"` : 'Message matches text'
    case 'all':
    case 'any': {
      // A group inside the other kind of group is wrapped, so "all of (A or B), and C" can't
      // read as "A or B and C" (which makes A look like enough).
      const word = c.type === 'all' ? ' and ' : ' or '
      return c.of
        .map((x) => {
          const text = describeConditionPlain(x, key, platform)
          return (x.type === 'all' || x.type === 'any') && x.type !== c.type ? `(${text})` : text
        })
        .join(word)
    }
  }
}

export const CONDITION_EXTRA_PARTICLES: readonly MotionParticles[] = [
  'auto',
  'none',
  'confetti',
  'sparks',
  'petals',
  'coins',
  'embers',
  'stars',
]

/**
 * The rule a new look starts with: one the event can carry, and a round number above what it
 * usually brings, so the look plays for the bigger ones. A follow carries nothing to compare, so a
 * follow look is told by platform instead (see `defaultLookPlatform`).
 */
export function defaultLookCondition(key: EventKey): Condition | null {
  switch (key) {
    case 'follow':
      return null
    case 'sub':
      return { type: 'tier_at_least', tier: 2 }
    case 'resub':
    case 'member':
      return { type: 'months_at_least', months: 6 }
    case 'gift':
      return { type: 'amount_at_least', value: 5, currency: null }
    case 'raid':
      return { type: 'amount_at_least', value: 10, currency: null }
    case 'redeem':
      return { type: 'amount_at_least', value: 1000, currency: null }
    case 'bits':
    case 'kicks':
    case 'jewels':
    case 'tip':
    case 'superchat':
      return { type: 'amount_at_least', value: 500, currency: null }
  }
}

/**
 * Where a new look for an event that has no rule to start with (a follow) plays: the first platform
 * the event comes from that has no look of its own yet, else the first.
 */
export function defaultLookPlatform(
  key: EventKey,
  taken: readonly (Platform | null)[],
): 'twitch' | 'youtube' | 'kick' | null {
  const from = EVENT_SOURCES[key].filter(
    (s): s is 'twitch' | 'youtube' | 'kick' => s === 'twitch' || s === 'youtube' || s === 'kick',
  )
  return from.find((p) => !taken.includes(p)) ?? from[0] ?? null
}

/** What an amount is called in a sentence about this event. */
function amountWords(key: EventKey, n: number, below: boolean, platform?: AlertPlatform): string {
  const v = n.toLocaleString('en-IN')
  const more = below ? `less than ${v}` : `${v} or more`
  switch (key) {
    case 'tip':
      return `the tip is ${more}`
    case 'superchat':
      return `the Super Chat is ${more}`
    case 'bits':
      // Kick's gift currency shares the look key with Twitch's Bits.
      return `it has ${more} ${platform === 'kick' ? 'KICKs' : 'bits'}`
    case 'kicks':
      return `it has ${more} KICKs`
    case 'jewels':
      return `it has ${more} Jewels`
    case 'gift':
      return `it gifts ${more} subs`
    case 'raid':
      return `the raid has ${more} viewers`
    case 'redeem':
      return `the reward costs ${more} points`
    default:
      return `the amount is ${more}`
  }
}

/** A rule in words after "Plays when": "the tip is 500 or more", "it has a message". */
export function ruleInWords(c: Condition | null, key: EventKey, platform?: AlertPlatform): string {
  if (c === null) return 'no other look matches'
  switch (c.type) {
    case 'amount_at_least':
      return `${amountWords(key, c.value, false, platform)}${c.currency ? ` ${c.currency}` : ''}`
    case 'amount_below':
      return `${amountWords(key, c.value, true, platform)}${c.currency ? ` ${c.currency}` : ''}`
    case 'months_at_least':
      return `it is ${c.months} or more months in`
    case 'tier_at_least':
      return c.tier <= 1 ? 'it is any tier' : `the tier is ${c.tier} or higher`
    case 'tier_is':
      return `the tier is ${c.tier}`
    case 'is_gifted':
      return 'it is a gift'
    case 'has_message':
      return 'it has a message'
    case 'message_contains':
      return c.text ? `the message contains "${c.text}"` : 'the message contains the words you set'
    case 'platform_is':
      return `it comes from ${ALERT_PLATFORM_LABEL[c.platform as AlertPlatform] ?? c.platform}`
    case 'all':
      return c.of.map((x) => ruleInWords(x, key, platform)).join(', and ')
    case 'any':
      return c.of.map((x) => ruleInWords(x, key, platform)).join(', or ')
  }
}
