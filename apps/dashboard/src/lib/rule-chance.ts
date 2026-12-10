// Chance used to live on a rule's looks (`weight`). It now lives on the design's looks, which
// are what plays. The old Alerts page kept a design look and its rule look under one id, so the
// rule's chance is copied onto the design look with that id (never over one that has its own).

import type { AlertDesign, AlertRule, DesignVariation } from '@ferrocast/api'
import { isStandardRule } from '../components/alerts/platform-events'

export function migrateRuleChance(
  d: AlertDesign,
  rules: readonly AlertRule[],
): { design: AlertDesign; moved: number } {
  // The old page shared an id only between a starter rule's look and the design's look. A rule made
  // with New rule, and a platform's copy of a starter rule, carry the starter's look ids too, so
  // their chances are not the design's: custom rules are left out, and a copy for one platform
  // only moves onto that platform's own looks.
  const everyone = new Map<string, number>()
  const byPlatform = new Map<string, Map<string, number>>()
  for (const r of rules) {
    if (!isStandardRule(r)) continue
    const only = r.platforms.length === 1 ? r.platforms[0]! : null
    const into = only
      ? (byPlatform.get(only) ?? byPlatform.set(only, new Map()).get(only)!)
      : everyone
    for (const v of r.variations)
      if (v.weight !== undefined && v.weight !== 1 && !into.has(v.id)) into.set(v.id, v.weight)
  }
  if (everyone.size === 0 && byPlatform.size === 0) return { design: d, moved: 0 }
  let moved = 0
  const fixWith =
    (chance: ReadonlyMap<string, number>) =>
    (v: DesignVariation): DesignVariation => {
      const w = chance.get(v.id)
      if (w === undefined || v.weight !== undefined) return v
      moved += 1
      return { ...v, weight: w }
    }
  const fix = fixWith(everyone)
  const events = Object.fromEntries(
    Object.entries(d.content.events).map(([k, l]) => [
      k,
      l && { variations: l.variations.map(fix) },
    ]),
  ) as AlertDesign['content']['events']
  const platform_events = d.content.platform_events
    ? (Object.fromEntries(
        Object.entries(d.content.platform_events).map(([p, byEvent]) => {
          // That platform's own chance wins over the shared rules' one for the same look.
          const own = byPlatform.get(p)
          const fixHere = own ? fixWith(new Map([...everyone, ...own])) : fix
          return [
            p,
            Object.fromEntries(
              Object.entries(byEvent ?? {}).map(([k, l]) => [
                k,
                l && { variations: l.variations.map(fixHere) },
              ]),
            ),
          ]
        }),
      ) as NonNullable<AlertDesign['content']['platform_events']>)
    : undefined
  if (moved === 0) return { design: d, moved: 0 }
  return {
    design: {
      ...d,
      content: { ...d.content, events, ...(platform_events ? { platform_events } : {}) },
    },
    moved,
  }
}
