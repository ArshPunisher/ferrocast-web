// Custom alert rules: any alert rule that is not one the event switches manage (the starter rules
// and the per-platform rules made from them). They have their own group at the bottom of the
// editor's event list, where they can be added, renamed and deleted.

import { PLATFORMS, defaultRules, type AlertRule, type EventKey } from '@ferrocast/api'
import { resolvePlatformRule } from '../components/alerts/platform-events'
import { ruleTargets } from './event-switch'

// The ids the event switches make: a starter rule's (`tip`), a platform's copy of it (`tip_kick`,
// and a copy of a copy), and the same with the time-and-count tail a taken id gets
// (`tip_kick-lq3x-1`). Anything else that merely starts with a starter's name (`tip_big`,
// `follow-vip`) is somebody's own rule.
const PLATFORM_WORDS = PLATFORMS.join('|')
const STANDARD = new RegExp(
  `^(follow|sub|gift|bits|superchat|tip|raid|redeem)(_(${PLATFORM_WORDS}))*(-[a-z0-9]+-\\d+)?$`,
)

export function isStandardRule(r: Pick<AlertRule, 'id'>): boolean {
  return !r.id.startsWith('custom') && STANDARD.test(r.id)
}

export function customRules(rules: readonly AlertRule[]): AlertRule[] {
  return rules.filter((r) => !isStandardRule(r))
}

/** The kinds of alert a custom rule can be for, named by the events that share each. */
const KIND_LABEL: Record<string, string> = {
  follow: 'Follow',
  subscription: 'Sub, Resub, Member',
  gift_batch: 'Gifted subs',
  platform_gift: 'Bits, KICKs, Jewels',
  paid_message: 'Super Chat',
  tip: 'Tip',
  raid: 'Raid',
  reward_redemption: 'Channel points',
}

export function kindChoices(): Array<{ kind: string; label: string }> {
  return Object.entries(KIND_LABEL).map(([kind, label]) => ({ kind, label }))
}

/** A rule of `kind` with its own look to start from; it plays on every platform the kind has. */
export function newCustomRule(kind: string, name: string, takenIds: readonly string[]): AlertRule {
  const starter = defaultRules().find((r) => r.kinds.includes(kind)) ?? defaultRules()[0]!
  const taken = new Set(takenIds)
  let id = `custom-${Date.now().toString(36)}`
  let n = 0
  while (taken.has(id)) id = `custom-${Date.now().toString(36)}-${++n}`
  return {
    ...structuredClone(starter),
    id,
    name: name.trim().slice(0, 40),
    kinds: [kind],
    platforms: [],
    enabled: true,
    interrupt: false,
  }
}

/** The id of the rule that answers an event (for `#/alerts/<rule>`); the starter rule's if none yet. */
export function standardRuleFor(rules: readonly AlertRule[], event: EventKey): string | undefined {
  const t = ruleTargets(event)[0]
  if (!t) return undefined
  return (
    resolvePlatformRule(rules, t.platform, t.spec.ruleKind)?.id ??
    defaultRules().find((r) => r.kinds.includes(t.spec.ruleKind))?.id
  )
}
