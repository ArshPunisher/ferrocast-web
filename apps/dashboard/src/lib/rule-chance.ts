// Chance used to live on a rule's looks (`weight`). It now lives on the design's looks, which
// are what plays. The old Alerts page kept a design look and its rule look under one id, so the
// rule's chance is copied onto the design look with that id (never over one that has its own).

import type { AlertDesign, AlertRule, DesignVariation } from '@ferrocast/api'

export function migrateRuleChance(
  d: AlertDesign,
  rules: readonly AlertRule[],
): { design: AlertDesign; moved: number } {
  const chance = new Map<string, number>()
  for (const r of rules)
    for (const v of r.variations)
      if (v.weight !== undefined && v.weight !== 1 && !chance.has(v.id)) chance.set(v.id, v.weight)
  if (chance.size === 0) return { design: d, moved: 0 }
  let moved = 0
  const fix = (v: DesignVariation): DesignVariation => {
    const w = chance.get(v.id)
    if (w === undefined || v.weight !== undefined) return v
    moved += 1
    return { ...v, weight: w }
  }
  const events = Object.fromEntries(
    Object.entries(d.content.events).map(([k, l]) => [
      k,
      l && { variations: l.variations.map(fix) },
    ]),
  ) as AlertDesign['content']['events']
  const platform_events = d.content.platform_events
    ? (Object.fromEntries(
        Object.entries(d.content.platform_events).map(([p, byEvent]) => [
          p,
          Object.fromEntries(
            Object.entries(byEvent ?? {}).map(([k, l]) => [
              k,
              l && { variations: l.variations.map(fix) },
            ]),
          ),
        ]),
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
