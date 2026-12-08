import { useEffect, useRef, useState } from 'react'
import { Plus, Trash, Warning } from '@phosphor-icons/react'
import { type Condition, type EventKey, type Platform } from '@ferrocast/api'
import { Button, IconButton, Input, Select } from '@ferrocast/ui'
import {
  COMMON_CURRENCIES,
  amountMetricForEvent,
  clauseOptionsForEvent,
  defaultClauseForEvent,
  describeConditionPlain,
  parseCondition,
  serializeClauses,
  simplifyAnyCondition,
  type AlertPlatform,
  type ClauseType,
} from './platform-events'

const ALL_CLAUSE_LABELS: Record<Exclude<ClauseType, 'all' | 'any'>, string> = {
  amount_at_least: 'Amount is at least',
  amount_below: 'Amount is below',
  tier_is: 'Tier is',
  tier_at_least: 'Tier is at least',
  months_at_least: 'Months at least',
  platform_is: 'Platform is',
  is_gifted: 'Is a gift sub',
  has_message: 'Has a message',
  message_contains: 'Message contains',
}

/**
 * The "Plays when" condition of one look as sentence-style clauses: every clause must hold
 * (saved as a match-all rule). A saved match-any rule keeps working as saved, read-only, until
 * "Simplify to match-all rule" is pressed. Used under the look's own simple condition.
 */
export function ConditionBuilder({
  condition,
  eventKey,
  platform,
  onChange,
}: {
  condition: Condition | null
  eventKey: EventKey
  platform: AlertPlatform
  onChange: (next: Condition | null) => void
}) {
  const clauseIdsRef = useRef<string[]>([])
  const clauseKeySeqRef = useRef(0)
  const clauseSelectRefs = useRef(new Map<string, HTMLSelectElement | null>())
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const parsed = parseCondition(condition)
  const metric = amountMetricForEvent(eventKey, platform)
  // The platform is the look's own "Only on" control, so it is never offered as a clause here
  // (a platform clause inside this condition would be dropped when the look is saved).
  const baseClauseOptions = clauseOptionsForEvent(eventKey, platform).filter(
    (o) => o.type !== 'platform_is',
  )

  useEffect(() => {
    if (!pendingFocus) return
    const target = clauseSelectRefs.current.get(pendingFocus)
    if (target && target.isConnected && !target.disabled) target.focus()
    setPendingFocus(null)
  }, [pendingFocus, condition])

  // Persistent per-clause keys so deleting an earlier clause preserves DOM identity & focus.
  let clauseKeys: string[] = []
  if (parsed.kind === 'all') {
    clauseKeys = clauseIdsRef.current.slice(0, parsed.clauses.length)
    while (clauseKeys.length < parsed.clauses.length) {
      clauseKeys.push(`clause-${++clauseKeySeqRef.current}`)
    }
    clauseIdsRef.current = clauseKeys
  }
  const onUpdate = (next: { condition: Condition | null }) => onChange(next.condition)

  const updateClauseAt = (idx: number, nextClause: Condition) => {
    if (parsed.kind !== 'all') return
    const nextClauses = parsed.clauses.map((c, i) => (i === idx ? nextClause : c))
    onUpdate({ condition: serializeClauses(nextClauses) })
  }

  const removeClauseAt = (idx: number) => {
    if (parsed.kind !== 'all' || parsed.clauses.length <= 1) return
    const remainingKeys = clauseKeys.filter((_, i) => i !== idx)
    clauseIdsRef.current = remainingKeys
    const fallbackKey = remainingKeys[Math.min(idx, remainingKeys.length - 1)]
    if (fallbackKey) setPendingFocus(fallbackKey)
    const nextClauses = parsed.clauses.filter((_, i) => i !== idx)
    onUpdate({ condition: serializeClauses(nextClauses) })
  }

  const addClause = () => {
    if (parsed.kind !== 'all' || parsed.clauses.length >= 10) return
    const used = new Set(parsed.clauses.map((c) => c.type))
    const unused = baseClauseOptions.find((o) => !used.has(o.type))?.type
    const fresh = defaultClauseForEvent(eventKey, platform, unused)
    onUpdate({ condition: serializeClauses([...parsed.clauses, fresh]) })
  }

  return (
    <div data-testid="when-builder" className="flex min-w-0 flex-col gap-3">
      {parsed.kind === 'default' && (
        <div className="rounded-[10px] border border-line bg-surface-2 px-3 py-2.5 text-[13px] text-text-2">
          Default look runs whenever higher special looks do not match.
        </div>
      )}

      {parsed.kind === 'any_readonly' && (
        <div
          data-testid="when-any-readonly"
          className="flex flex-col gap-2.5 rounded-[10px] border border-warn/40 bg-warn-soft p-3 text-[13px]"
        >
          <div className="flex items-start gap-2 text-text">
            <Warning size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Saved OR rule (kept working as saved)</p>
              <p className="mt-0.5 text-[12px] text-text-2">
                {parsed.original.type === 'any' ? 'Matches if any part holds:' : 'Matches when:'}{' '}
                {describeConditionPlain(parsed.original, eventKey, platform)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onUpdate({ condition: simplifyAnyCondition(parsed.original) })}
            >
              Simplify to match-all rule
            </Button>
          </div>
        </div>
      )}

      {parsed.kind === 'all' && (
        <div className="flex flex-col gap-2">
          <p className="text-[12px] text-text-3">
            Every clause below must be true (saved as match-all rule).
          </p>
          <ul className="flex flex-col gap-2" aria-label="Condition clauses">
            {parsed.clauses.map((clause, idx) => {
              const options = clauseOptionsForEvent(eventKey, platform).filter(
                (o) => o.type !== 'platform_is',
              )
              const hasType =
                clause.type !== 'all' &&
                clause.type !== 'any' &&
                options.some((o) => o.type === clause.type)
              const mergedOptions =
                !hasType && clause.type !== 'all' && clause.type !== 'any'
                  ? [...options, { type: clause.type, label: ALL_CLAUSE_LABELS[clause.type] }]
                  : options
              const currencies =
                (clause.type === 'amount_at_least' || clause.type === 'amount_below') &&
                clause.currency &&
                !(COMMON_CURRENCIES as readonly string[]).includes(clause.currency.toUpperCase())
                  ? [clause.currency.toUpperCase(), ...COMMON_CURRENCIES]
                  : [...COMMON_CURRENCIES]

              const clauseKey = clauseKeys[idx] ?? `clause-fallback-${idx}`
              return (
                <li
                  key={clauseKey}
                  data-clause-index={idx}
                  className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line bg-surface-2 p-2.5"
                >
                  {idx > 0 && (
                    <span className="rounded bg-surface-1 px-1.5 py-0.5 text-[12px] font-semibold text-text-2">
                      and
                    </span>
                  )}
                  <div className="min-w-[140px] flex-1">
                    <Select
                      ref={(el) => {
                        if (el) clauseSelectRefs.current.set(clauseKey, el)
                        else clauseSelectRefs.current.delete(clauseKey)
                      }}
                      aria-label={`Condition ${idx + 1} rule`}
                      value={clause.type}
                      onChange={(e) => {
                        const nextType = e.target.value as Exclude<ClauseType, 'all' | 'any'>
                        updateClauseAt(idx, defaultClauseForEvent(eventKey, platform, nextType))
                      }}
                    >
                      {mergedOptions.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {(clause.type === 'amount_at_least' || clause.type === 'amount_below') && (
                    <>
                      <div className="w-24">
                        <Input
                          aria-label={`${metric.label} value`}
                          type="number"
                          min={0}
                          step={metric.hasCurrency ? '0.01' : '1'}
                          value={clause.value}
                          onChange={(e) => {
                            const num = Number(e.target.value)
                            updateClauseAt(idx, {
                              ...clause,
                              value: Number.isFinite(num) && num >= 0 ? num : 0,
                            })
                          }}
                        />
                      </div>
                      {!metric.hasCurrency && clause.currency && (
                        <div
                          role="group"
                          aria-label="Currency filter that cannot match"
                          className="flex flex-wrap items-center gap-2 text-[13px] text-text-2"
                        >
                          <span>
                            Limited to {clause.currency.toUpperCase()}, which this event never has,
                            so it never matches.
                          </span>
                          <Button
                            size="sm"
                            onClick={() => updateClauseAt(idx, { ...clause, currency: null })}
                          >
                            Clear currency
                          </Button>
                        </div>
                      )}
                      {metric.hasCurrency && (
                        <div className="w-28">
                          <Select
                            aria-label="Currency"
                            value={(clause.currency ?? '').toUpperCase()}
                            onChange={(e) =>
                              updateClauseAt(idx, {
                                ...clause,
                                currency: e.target.value ? e.target.value : null,
                              })
                            }
                          >
                            <option value="">Any currency</option>
                            {currencies.map((cur) => (
                              <option key={cur} value={cur}>
                                {cur}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}
                    </>
                  )}

                  {(clause.type === 'tier_is' || clause.type === 'tier_at_least') && (
                    <div className="w-28">
                      <Select
                        aria-label={clause.type === 'tier_is' ? 'Exact tier' : 'Minimum tier'}
                        value={String(clause.tier)}
                        onChange={(e) =>
                          updateClauseAt(idx, {
                            ...clause,
                            tier: Number(e.target.value) || 1,
                          })
                        }
                      >
                        <option value="1">Tier 1</option>
                        <option value="2">Tier 2</option>
                        <option value="3">Tier 3</option>
                      </Select>
                    </div>
                  )}

                  {clause.type === 'months_at_least' && (
                    <div className="flex items-center gap-1.5">
                      <div className="w-24">
                        <Input
                          aria-label="Months"
                          type="number"
                          min={0}
                          max={1200}
                          value={clause.months}
                          onChange={(e) =>
                            updateClauseAt(idx, {
                              type: 'months_at_least',
                              months: Math.max(
                                0,
                                Math.min(1200, Math.round(Number(e.target.value) || 0)),
                              ),
                            })
                          }
                        />
                      </div>
                      <span className="text-[12px] text-text-3">months</span>
                    </div>
                  )}

                  {clause.type === 'platform_is' && (
                    <div className="w-28">
                      <Select
                        aria-label="Platform"
                        value={clause.platform}
                        onChange={(e) =>
                          updateClauseAt(idx, {
                            type: 'platform_is',
                            platform: e.target.value as Platform,
                          })
                        }
                      >
                        <option value="twitch">Twitch</option>
                        <option value="youtube">YouTube</option>
                        <option value="kick">Kick</option>
                        <option value="tips">Tips</option>
                      </Select>
                    </div>
                  )}

                  {clause.type === 'message_contains' && (
                    <div className="min-w-[140px] flex-1">
                      <Input
                        aria-label="Message text"
                        value={clause.text}
                        maxLength={100}
                        placeholder="keyword or phrase"
                        onChange={(e) =>
                          updateClauseAt(idx, { type: 'message_contains', text: e.target.value })
                        }
                      />
                    </div>
                  )}

                  {parsed.clauses.length > 1 && (
                    <IconButton
                      size="xs"
                      variant="ghost"
                      label={`Remove condition ${idx + 1}`}
                      className="relative after:absolute after:-inset-2 after:content-[''] max-lg:size-9"
                      onClick={() => removeClauseAt(idx)}
                    >
                      <Trash size={14} />
                    </IconButton>
                  )}
                </li>
              )
            })}
          </ul>

          {parsed.clauses.length < 10 && baseClauseOptions.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Plus size={14} />}
              onClick={addClause}
              className="self-start"
            >
              Add condition
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
