// The event list's on/off switches: they write the alert rules (`enabled`, per platform) exactly
// as the old Alerts page did. A switch under All platforms sets every platform the event comes
// from; the engine and the rules API are untouched.

import { useCallback, useRef } from 'react'
import { defaultRules, type AlertRule, type EventKey } from '@ferrocast/api'
import { useAction, useClient, useResource } from '../../lib/hooks'
import { useLive } from '../../lib/store'
import {
  interruptState,
  ruleTargets,
  switchState,
  type RuleTarget,
  type SwitchState,
} from '../../lib/event-switch'
import type { PlatformFilter } from '../../lib/event-platforms'
import {
  ALERT_PLATFORM_LABEL,
  enginePlatformRule,
  eventRuleWriteMode,
  newRuleName,
  resolvePlatformRule,
  rulesAfterClone,
} from '../alerts/platform-events'

export function useEventSwitches(filter: PlatformFilter, enabled = true) {
  const client = useClient()
  const resyncs = useLive((s) => s.resyncs)
  const res = useResource((c) => c.alertRules(), [resyncs], { enabled })
  const { busy, run } = useAction()
  const queue = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const rules: AlertRule[] = res.data ?? []

  // One rule write at a time, each from the newest list: writing a whole rule from an older copy
  // would overwrite another screen's change to it.
  const serialize = useCallback(<T>(fn: () => Promise<T>): Promise<T> => {
    const task = queue.current.then(fn, fn)
    queue.current = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }, [])

  const uniqueId = (prefix: string, taken: readonly string[]) => {
    const used = new Set(taken)
    let id = `${prefix}-${Date.now().toString(36)}-${++seq.current}`
    while (used.has(id)) id = `${prefix}-${Date.now().toString(36)}-${++seq.current}`
    return id
  }

  const writeRule = async (
    current: AlertRule[],
    rule: AlertRule,
    t: RuleTarget,
    patch: Partial<AlertRule>,
  ): Promise<AlertRule[]> => {
    if (eventRuleWriteMode(rule, t.platform, t.spec.ruleKind) === 'in_place') {
      const saved = await client.saveAlertRule({ ...rule, ...patch })
      return current.map((x) => (x.id === saved.id ? saved : x))
    }
    const out = await client.cloneRulePlatform(rule.id, {
      platform: t.platform,
      rule: {
        ...structuredClone(rule),
        ...patch,
        id: `${rule.id}_${t.platform}`,
        name: newRuleName(t.spec, t.platform),
        kinds: [t.spec.ruleKind],
        platforms: [t.platform],
      },
    })
    return rulesAfterClone(current, out)
  }

  /** Sets one platform's rule for the event; makes the rule when there is none. */
  const setOne = async (t: RuleTarget, next: boolean) => {
    const current = await client.alertRules()
    const rule = resolvePlatformRule(current, t.platform, t.spec.ruleKind)
    if (!rule) {
      if (!next) return
      const starter =
        defaultRules().find((d) => d.kinds.includes(t.spec.ruleKind)) ?? defaultRules()[0]!
      const created = await client.createAlertRule({
        ...structuredClone(starter),
        id: uniqueId(
          `${starter.id}_${t.platform}`,
          current.map((r) => r.id),
        ),
        name: newRuleName(t.spec, t.platform),
        platforms: [t.platform],
        enabled: true,
      })
      res.set((prev) => [...(prev ?? []), created])
      return
    }
    let after = current
    try {
      after = await writeRule(current, rule, t, { enabled: next })
      // Off means nothing fires: another enabled rule further down the list that also answers
      // this event here would still raise it, so it is turned off for this platform too.
      for (let guard = 0; !next && guard < current.length + 4; guard += 1) {
        const still = enginePlatformRule(after, t.platform, t.spec.ruleKind)
        if (!still) break
        after = await writeRule(after, still, t, { enabled: false })
      }
    } catch (e) {
      // Some writes may have gone through: show what the engine has now, and keep the error.
      const settled = await client.alertRules().catch(() => null)
      res.set(settled ?? after)
      throw e
    }
    res.set(after)
  }

  /** Interrupt: the alert on screen is cut short by this one (written on the rules). */
  const interruptOf = (event: EventKey) => interruptState(rules, event, filter)
  const setInterrupt = (event: EventKey, next: boolean) =>
    run(
      `interrupt:${event}`,
      () =>
        serialize(async () => {
          for (const t of ruleTargets(event).filter(
            (x) => filter === 'all' || x.platform === filter,
          )) {
            const current = await client.alertRules()
            const rule = resolvePlatformRule(current, t.platform, t.spec.ruleKind)
            if (!rule || rule.interrupt === next) continue
            res.set(await writeRule(current, rule, t, { interrupt: next }))
          }
        }),
      { once: true, success: `Interrupt turned ${next ? 'on' : 'off'}.` },
    )

  const stateOf = (event: EventKey): SwitchState => switchState(rules, event, filter)

  const toggle = (event: EventKey, next: boolean) => {
    const targets = ruleTargets(event).filter((t) => filter === 'all' || t.platform === filter)
    const first = targets[0]
    // Named as the rule is ("Sub & Resub"), so a switch that moves two alerts says which.
    const label = first?.spec.label ?? event
    const named =
      filter === 'all' || !first ? label : `${ALERT_PLATFORM_LABEL[first.platform]} ${label}`
    const where =
      filter === 'all'
        ? targets.length > 1
          ? ` for ${targets.map((t) => ALERT_PLATFORM_LABEL[t.platform]).join(', ')}`
          : first
            ? ` for ${ALERT_PLATFORM_LABEL[first.platform]}`
            : ''
        : ''
    return run(
      `switch:${event}`,
      () =>
        serialize(async () => {
          for (const t of targets) await setOne(t, next)
        }),
      {
        once: true,
        success: `${named} alerts turned ${next ? 'on' : 'off'}${where}.`,
      },
    )
  }

  const busyEvent = busy?.startsWith('switch:') ? busy.slice('switch:'.length) : null
  return {
    rules,
    loaded: res.data !== null && res.data !== undefined,
    error: res.error,
    reload: res.reload,
    stateOf,
    toggle,
    interruptOf,
    setInterrupt,
    busyAction: busy,
    busy: busyEvent,
  }
}
