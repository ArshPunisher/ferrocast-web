// The event list's on/off switches: they write the alert rules (`enabled`, per platform) exactly
// as the old Alerts page did. A switch under All platforms sets every platform the event comes
// from; the engine and the rules API are untouched.

import { useCallback, useRef, useState } from 'react'
import {
  defaultRules,
  type AlertDesign,
  type AlertRule,
  type EventKey,
  type Platform,
  type Variation,
} from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { newCustomRule } from '../../lib/custom-rules'
import { designToRule } from '../../lib/rule-design'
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
  isNewRule,
  newRuleName,
  resolvePlatformRule,
  rulesAfterClone,
  splitNote,
  validatePlatformVariations,
} from '../alerts/platform-events'

export function useEventSwitches(
  filter: PlatformFilter,
  enabled = true,
  /** Told whenever this list of rules changes through here (the page keeps its own copy). */
  onRules?: (rules: AlertRule[]) => void,
) {
  const client = useClient()
  const resyncs = useLive((s) => s.resyncs)
  const res = useResource((c) => c.alertRules(), [resyncs], { enabled })
  const { busy, run } = useAction()
  const queue = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const rules: AlertRule[] = res.data ?? []
  // Every change to the list goes to the page's own copy too.
  const publish = (next: AlertRule[]) => {
    res.set(next)
    onRules?.(next)
  }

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

  /**
   * Sets one platform's rule for the event; makes the rule when there is none. Returns what the
   * person is told when the platform got its own copy of a rule it shared (else null).
   */
  const setOne = async (
    t: RuleTarget,
    next: boolean,
  ): Promise<{ line: string; detail: string } | null> => {
    const current = await client.alertRules()
    const rule = resolvePlatformRule(current, t.platform, t.spec.ruleKind)
    if (!rule) {
      if (!next) return null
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
      publish([...current, created])
      return null
    }
    const note = splitNote(rule, t.platform, t.spec)
    let after = current
    try {
      after = await writeRule(current, rule, t, { enabled: next })
      // Off means nothing fires: another enabled rule further down the list that also answers
      // this event here would still raise it, so it is turned off for this platform too.
      for (let guard = 0; !next && guard < current.length + 4; guard += 1) {
        const still = enginePlatformRule(
          after.filter((r) => !isNewRule(r)),
          t.platform,
          t.spec.ruleKind,
        )
        if (!still) break
        after = await writeRule(after, still, t, { enabled: false })
      }
    } catch (e) {
      // Some writes may have gone through: show what the engine has now, and keep the error.
      const settled = await client.alertRules().catch(() => null)
      publish(settled ?? after)
      throw e
    }
    publish(after)
    return note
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
            publish(await writeRule(current, rule, t, { interrupt: next }))
          }
        }),
      { once: true, success: `Interrupt turned ${next ? 'on' : 'off'}.` },
    )

  // ---- Custom rules: any rule that is not one of the event switches' own ----
  const createCustom = (kind: string, name: string) =>
    run(
      'custom:new',
      () =>
        serialize(async () => {
          const current = await client.alertRules()
          const made = await client.createAlertRule(
            newCustomRule(
              kind,
              name,
              current.map((r) => r.id),
            ),
          )
          publish([...current, made])
          return made
        }),
      { once: true, success: (r) => `${r.name} added.` },
    )
  /** Writes some rule-level fields of a custom rule onto its newest copy (its looks stay). */
  const patchCustom = (id: string, patch: Partial<AlertRule>, success?: string) =>
    run(
      `custom:${id}`,
      () =>
        serialize(async () => {
          const current = await client.alertRules()
          const rule = current.find((r) => r.id === id)
          if (!rule) throw new Error('That rule is gone. Reload the page.')
          const saved = await client.saveAlertRule({ ...rule, ...patch })
          publish(current.map((r) => (r.id === id ? saved : r)))
          return saved
        }),
      { once: true, ...(success ? { success } : {}) },
    )
  /**
   * Writes some fields of one look of a rule (its custom code) onto the rule's newest copy. With a
   * `target` (an event's own platform filter) a rule shared with other platforms or events is
   * copied for that platform first, so the others are not changed (as the event switches do).
   */
  const saveRuleLook = (
    ruleId: string,
    lookId: string,
    patch: Partial<Variation>,
    target?: RuleTarget,
  ) =>
    run(
      `code:${ruleId}`,
      () =>
        serialize(async () => {
          const current = await client.alertRules()
          const rule = current.find((r) => r.id === ruleId)
          if (!rule) throw new Error('That rule is gone. Reload the page.')
          if (!rule.variations.some((v) => v.id === lookId))
            throw new Error('That look is gone. Reload the page.')
          const variations = rule.variations.map((v) => (v.id === lookId ? { ...v, ...patch } : v))
          if (target) {
            const after = await writeRule(current, rule, target, { variations })
            publish(after)
            return after.find((r) => r.id === ruleId) ?? rule
          }
          const saved = await client.saveAlertRule({ ...rule, variations })
          publish(current.map((r) => (r.id === ruleId ? saved : r)))
          return saved
        }),
      { once: true, success: 'Custom code saved. New alerts use it right away.' },
    )
  const removeCustom = (id: string) =>
    run(
      `custom:${id}`,
      () =>
        serialize(async () => {
          await client.deleteAlertRule(id)
          publish((await client.alertRules()).filter((r) => r.id !== id))
          return true as const
        }),
      { once: true, success: 'Rule deleted.' },
    )
  /** Saves the looks the editor shows onto the rule's newest copy; null when it can't be saved yet. */
  const saveCustomLooks = (
    id: string,
    draft: AlertDesign,
    event: EventKey,
  ): Promise<AlertRule | null | undefined> =>
    run(
      'save',
      () =>
        serialize(async () => {
          const current = await client.alertRules()
          const rule = current.find((r) => r.id === id)
          if (!rule) throw new Error('That rule is gone. Reload the page.')
          const next = designToRule(rule, draft, event, {
            interrupt: rule.interrupt,
            platforms: rule.platforms as Platform[],
          })
          const problem = validatePlatformVariations(
            draft.content.events[event]?.variations ?? [],
            next,
          )
          if (problem) {
            toast({ tone: 'error', message: 'This rule can’t be saved yet.', hint: problem })
            return null
          }
          const saved = await client.saveAlertRule(next)
          publish(current.map((r) => (r.id === id ? saved : r)))
          return saved
        }),
      { once: true, success: (r) => (r ? 'Rule saved. New alerts use it right away.' : null) },
    )

  /** Starter rules that failed to come back last time: offered again until they do. */
  const [restoreLeft, setRestoreLeft] = useState(0)
  const restoreDefaults = () =>
    run(
      'restore',
      () =>
        serialize(async () => {
          const current = await client.alertRules()
          // Only what is missing, so a retry after a partial failure does not clash with the
          // rules that did get made.
          const have = new Set(current.map((r) => r.id))
          const todo = defaultRules().filter((r) => !have.has(r.id))
          const results = await Promise.allSettled(todo.map((r) => client.createAlertRule(r)))
          const made = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
          publish([...current, ...made])
          const failed = results.length - made.length
          setRestoreLeft(failed)
          const first = results.find((r) => r.status === 'rejected')
          if (failed > 0 && first?.status === 'rejected') throw first.reason
        }),
      { once: true, success: 'Starter alert rules restored.' },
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
    const said = `${named} alerts turned ${next ? 'on' : 'off'}${where}.`
    return run(
      `switch:${event}`,
      () =>
        serialize(async () => {
          const notes: { line: string; detail: string }[] = []
          for (const t of targets) {
            const note = await setOne(t, next)
            if (note) notes.push(note)
          }
          return notes
        }),
      {
        once: true,
        // A platform that got its own copy of a shared rule says so, with the why under (i).
        success: (notes) => {
          if (notes.length === 0) return said
          toast({
            tone: 'ok',
            message: `${said} ${notes.map((n) => `${n.line}.`).join(' ')}`,
            hint: notes.map((n) => n.detail).join(' '),
          })
          return null
        },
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
    createCustom,
    patchCustom,
    removeCustom,
    saveRuleLook,
    saveCustomLooks,
    interruptOf,
    setInterrupt,
    restoreDefaults,
    restoreLeft,
    busyAction: busy,
    busy: busyEvent,
  }
}

export type EventSwitchesHandle = ReturnType<typeof useEventSwitches>
