// A custom rule's looks are the rule's own variations. The editor works on design looks, so the
// rule is shown as a small design of one event and written back onto the rule on Save, keeping
// every rule field the editor does not show (custom HTML, fields, layout words).

import {
  baseLook,
  newAlertDesign,
  type AlertDesign,
  type AlertRule,
  type EventKey,
  type Media,
  type Platform,
} from '@ferrocast/api'
import {
  looksForPlatformEvent,
  syncRuleVariations,
  type AlertPlatform,
} from '../components/alerts/platform-events'

const ALERT_PLATFORMS = ['twitch', 'youtube', 'kick', 'tips'] as const
const platformOf = (rule: AlertRule): AlertPlatform =>
  rule.platforms.find((p): p is AlertPlatform =>
    (ALERT_PLATFORMS as readonly Platform[]).includes(p),
  ) ?? (rule.kinds[0] === 'tip' ? 'tips' : 'twitch')

/** The rule as a design with one event whose looks are the rule's variations (id `rule:<id>`). */
export function ruleToDesign(
  rule: AlertRule,
  event: EventKey,
  media: readonly Media[],
): AlertDesign {
  const looks = looksForPlatformEvent(null, platformOf(rule), event, rule, baseLook(), media).map(
    (v) => {
      const w = rule.variations.find((x) => x.id === v.id)?.weight
      return w !== undefined && w !== 1 ? { ...v, weight: w } : v
    },
  )
  const d = newAlertDesign(rule.name) as AlertDesign
  return { ...d, id: `rule:${rule.id}`, content: { events: { [event]: { variations: looks } } } }
}

/** The rule with the editor's looks written onto its variations, and its rule-level settings. */
export function designToRule(
  rule: AlertRule,
  design: AlertDesign,
  event: EventKey,
  meta: { interrupt: boolean; platforms: Platform[] },
): AlertRule {
  const looks = design.content.events[event]?.variations ?? []
  const chance = new Map(looks.map((l) => [l.id, l.weight ?? 1]))
  // The rule keeps the order it had; looks made in the editor follow.
  const order = new Map(rule.variations.map((v, i) => [v.id, i]))
  const sorted = [...looks].sort(
    (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
  )
  const variations = syncRuleVariations(rule, sorted).map((v) => ({
    ...v,
    weight: chance.get(v.id) ?? 1,
  }))
  return { ...rule, variations, interrupt: meta.interrupt, platforms: meta.platforms }
}
