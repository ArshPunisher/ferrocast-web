// The on/off switch beside each alert event. It is the rule's own `enabled` (the rules API the
// Alerts page always used), per platform: under one platform it is that platform's switch, under
// All platforms it is every platform the event comes from, with a mixed state when they differ.

import type { AlertRule, EventKey } from '@ferrocast/api'
import {
  ALERT_PLATFORM_LABEL,
  PLATFORM_EVENTS,
  resolvePlatformRule,
  type AlertPlatform,
  type PlatformEventSpec,
} from '../components/alerts/platform-events'
import { EVENT_SOURCES, type PlatformFilter } from './event-platforms'

/** The rule kind that answers each event (Sub and Resub share one; so do Bits, KICKs, Jewels). */
const RULE_KIND: Record<EventKey, string> = {
  follow: 'follow',
  sub: 'subscription',
  resub: 'subscription',
  gift: 'gift_batch',
  member: 'subscription',
  bits: 'platform_gift',
  kicks: 'platform_gift',
  jewels: 'platform_gift',
  tip: 'tip',
  superchat: 'paid_message',
  raid: 'raid',
  redeem: 'reward_redemption',
}

export interface RuleTarget {
  platform: AlertPlatform
  spec: PlatformEventSpec
}

const isAlertPlatform = (p: string): p is AlertPlatform =>
  p === 'twitch' || p === 'youtube' || p === 'kick' || p === 'tips'

/**
 * One target per platform the event comes from (Facebook sends no alerts: it has none). The rule
 * is named as the old Alerts page named it ("Sub & Resub", "KICKs"), so a rule split off for one
 * platform keeps the name people already know.
 */
export function ruleTargets(event: EventKey): RuleTarget[] {
  return EVENT_SOURCES[event].filter(isAlertPlatform).map((platform) => {
    const ruleKind = RULE_KIND[event]
    const named =
      PLATFORM_EVENTS[platform].find((s) => s.key === event) ??
      PLATFORM_EVENTS[platform].find((s) => s.ruleKind === ruleKind)
    return { platform, spec: { key: named?.key ?? event, ruleKind, label: named?.label ?? event } }
  })
}

/** Twitch answers Sub and Resub with one rule, so they are one switch. */
const SHARED_ON_TWITCH: Partial<Record<EventKey, string>> = {
  sub: 'Switches Resub on Twitch too',
  resub: 'Switches with Sub on Twitch',
}

export interface SwitchState {
  /** `none`: this platform cannot fire the event, so there is nothing to switch. */
  state: 'on' | 'off' | 'mixed' | 'none'
  on: AlertPlatform[]
  off: AlertPlatform[]
  /** Under All platforms when they differ: where it is on. */
  hint: string | null
  /** Another alert that moves with this switch (they are one rule), or null. */
  note: string | null
}

const names = (ps: AlertPlatform[]) => {
  const l = ps.map((p) => ALERT_PLATFORM_LABEL[p])
  return l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`
}

export function switchState(
  rules: readonly AlertRule[],
  event: EventKey,
  filter: PlatformFilter,
): SwitchState {
  const all = ruleTargets(event)
  const shown = filter === 'all' ? all : all.filter((t) => t.platform === filter)
  if (shown.length === 0) return { state: 'none', on: [], off: [], hint: null, note: null }
  const on: AlertPlatform[] = []
  const off: AlertPlatform[] = []
  for (const t of shown) {
    // No rule at all means no alert: it shows off, and turning it on makes the rule.
    const r = resolvePlatformRule(rules, t.platform, t.spec.ruleKind)
    ;(r?.enabled ? on : off).push(t.platform)
  }
  const shared = SHARED_ON_TWITCH[event]
  const note = shared && shown.some((t) => t.platform === 'twitch') ? shared : null
  if (off.length === 0) return { state: 'on', on, off, hint: null, note }
  if (on.length === 0) return { state: 'off', on, off, hint: null, note }
  return {
    state: 'mixed',
    on,
    off,
    note,
    hint: `On for ${names(on)}${on.length === 1 ? ' only' : ''}`,
  }
}

/** The event a rule answers (for a link to `#/alerts/<rule>`): its first kind on its platforms. */
export function eventForRule(rule: Pick<AlertRule, 'kinds' | 'platforms'>): EventKey | null {
  const kind = rule.kinds[0]
  if (!kind) return null
  const keys = (Object.keys(RULE_KIND) as EventKey[]).filter((k) => RULE_KIND[k] === kind)
  const wanted = rule.platforms
  return (
    keys.find(
      (k) => wanted.length === 0 || EVENT_SOURCES[k].some((p) => wanted.some((w) => w === p)),
    ) ??
    keys[0] ??
    null
  )
}

/** Whether alerts of this event interrupt the one on screen (the rule's `interrupt`). */
export function interruptState(
  rules: readonly AlertRule[],
  event: EventKey,
  filter: PlatformFilter,
): 'on' | 'off' | 'mixed' | 'none' {
  const shown = ruleTargets(event).filter((t) => filter === 'all' || t.platform === filter)
  const found = shown.flatMap((t) => {
    const r = resolvePlatformRule(rules, t.platform, t.spec.ruleKind)
    return r ? [r.interrupt] : []
  })
  if (found.length === 0) return 'none'
  if (found.every(Boolean)) return 'on'
  return found.some(Boolean) ? 'mixed' : 'off'
}
