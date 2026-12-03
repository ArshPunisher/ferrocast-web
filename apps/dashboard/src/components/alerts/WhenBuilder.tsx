import { useEffect, useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, DotsSixVertical, Plus, Trash, Warning } from '@phosphor-icons/react'
import {
  MAX_DURATION_MS,
  PARTICLES,
  PARTICLE_INFO,
  motionOf,
  type Condition,
  type DesignVariation,
  type EventKey,
  type MotionParticles,
  type Platform,
} from '@ferrocast/api'
import { Button, Field, IconButton, Input, Select, Switch, cx } from '@ferrocast/ui'
import {
  COMMON_CURRENCIES,
  amountMetricForEvent,
  clampAnimToDuration,
  clauseOptionsForEvent,
  defaultClauseForEvent,
  describeConditionPlain,
  parseCondition,
  reorderVariationsById,
  serializeClauses,
  simplifyAnyCondition,
  type AlertPlatform,
  type ClauseType,
} from './platform-events'

export interface WhenBuilderProps {
  /** All variations for the active platform + event (sorted with conditionals above default). */
  variations: readonly DesignVariation[]
  /** Currently selected variation. */
  selectedId: string
  eventKey: EventKey
  platform: AlertPlatform
  onSelect: (id: string) => void
  onUpdate: (next: DesignVariation) => void
  onReorder: (nextOrdered: DesignVariation[]) => void
  onAddLook: () => void
  onDelete: (id: string) => void
  maxVariations?: number
}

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
 * Sentence-style "When" rule builder + drag-to-reorder priority stack (S5).
 * Reads/writes multi-clause rules as `Condition::All`, preserves saved `Condition::Any`
 * read-only with a "Simplify" action, and outputs descending `(n - idx) * 10` priorities.
 */
export function WhenBuilder({
  variations,
  selectedId,
  eventKey,
  platform,
  onSelect,
  onUpdate,
  onReorder,
  onAddLook,
  onDelete,
  maxVariations = 10,
}: WhenBuilderProps) {
  const orderHeadingId = useId()
  const condHeadingId = useId()
  const extraHeadingId = useId()
  const nameId = useId()
  const durationId = useId()

  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [liveStatus, setLiveStatus] = useState('')

  const orderUpRefs = useRef(new Map<string, HTMLButtonElement | null>())
  const orderDownRefs = useRef(new Map<string, HTMLButtonElement | null>())
  const orderSelectRefs = useRef(new Map<string, HTMLButtonElement | null>())
  const clauseSelectRefs = useRef(new Map<string, HTMLSelectElement | null>())
  const clauseIdsByVarRef = useRef(new Map<string, string[]>())
  const clauseKeySeqRef = useRef(0)
  const [pendingFocus, setPendingFocus] = useState<
    | { kind: 'order-up'; id: string }
    | { kind: 'order-down'; id: string }
    | { kind: 'order-select'; id: string }
    | { kind: 'clause-select'; key: string }
    | null
  >(null)

  useEffect(() => {
    if (!pendingFocus) return
    const target =
      pendingFocus.kind === 'order-up'
        ? orderUpRefs.current.get(pendingFocus.id)
        : pendingFocus.kind === 'order-down'
          ? orderDownRefs.current.get(pendingFocus.id)
          : pendingFocus.kind === 'order-select'
            ? orderSelectRefs.current.get(pendingFocus.id)
            : clauseSelectRefs.current.get(pendingFocus.key)
    if (target && target.isConnected && !('disabled' in target && target.disabled)) {
      target.focus()
    }
    setPendingFocus(null)
  }, [pendingFocus, variations])

  const selected = variations.find((v) => v.id === selectedId) ?? variations[0]
  const conditionals = variations.filter((v) => v.condition !== null)
  const defaultVar = variations.find((v) => v.condition === null) ?? null
  const canAddMore = variations.length < maxVariations

  if (!selected) return null

  const parsed = parseCondition(selected.condition)
  const metric = amountMetricForEvent(eventKey, platform)
  const baseClauseOptions = clauseOptionsForEvent(eventKey, platform)
  const motion = motionOf(selected.look)

  // Persistent per-clause keys so deleting an earlier clause preserves DOM identity & focus.
  let clauseKeys: string[] = []
  if (parsed.kind === 'all') {
    const existing = clauseIdsByVarRef.current.get(selected.id) ?? []
    clauseKeys = existing.slice(0, parsed.clauses.length)
    while (clauseKeys.length < parsed.clauses.length) {
      clauseKeys.push(`clause-${++clauseKeySeqRef.current}`)
    }
    clauseIdsByVarRef.current.set(selected.id, clauseKeys)
  }

  const moveConditional = (fromId: string, toId: string, verb: string) => {
    const next = reorderVariationsById(variations, fromId, toId)
    onReorder(next)
    setLiveStatus(verb)
  }

  const updateClauseAt = (idx: number, nextClause: Condition) => {
    if (parsed.kind !== 'all') return
    const nextClauses = parsed.clauses.map((c, i) => (i === idx ? nextClause : c))
    onUpdate({ ...selected, condition: serializeClauses(nextClauses) })
  }

  const removeClauseAt = (idx: number) => {
    if (parsed.kind !== 'all' || parsed.clauses.length <= 1) return
    const remainingKeys = clauseKeys.filter((_, i) => i !== idx)
    clauseIdsByVarRef.current.set(selected.id, remainingKeys)
    const fallbackKey = remainingKeys[Math.min(idx, remainingKeys.length - 1)]
    if (fallbackKey) setPendingFocus({ kind: 'clause-select', key: fallbackKey })
    const nextClauses = parsed.clauses.filter((_, i) => i !== idx)
    onUpdate({ ...selected, condition: serializeClauses(nextClauses) })
  }

  const addClause = () => {
    if (parsed.kind !== 'all' || parsed.clauses.length >= 10) return
    const used = new Set(parsed.clauses.map((c) => c.type))
    const unused = baseClauseOptions.find((o) => !used.has(o.type))?.type
    const fresh = defaultClauseForEvent(eventKey, platform, unused)
    onUpdate({ ...selected, condition: serializeClauses([...parsed.clauses, fresh]) })
  }

  // The saved length is shown as it is; the timing guard applies once the person changes it.
  const savedSec = Math.max(1, Math.round(selected.look.duration_ms / 1000))
  const guardSec = Math.max(
    1,
    Math.ceil((selected.look.anim.in_ms + selected.look.anim.out_ms + 300) / 1000),
    Math.ceil((selected.look.anim.text_delay_ms + 300) / 1000),
  )
  const minSec = Math.min(guardSec, savedSec)
  const durationSec = savedSec

  return (
    <div data-testid="when-builder" className="flex min-w-0 flex-col gap-5">
      {/* 1. Look match order (drag or keyboard Up/Down) */}
      <section aria-labelledby={orderHeadingId} className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={orderHeadingId} className="text-[13px] font-semibold text-text-2">
            Match order (first match wins)
          </h3>
          {canAddMore && (
            <Button size="xs" variant="secondary" icon={<Plus size={13} />} onClick={onAddLook}>
              + Look
            </Button>
          )}
        </div>

        <ul aria-label="Look priority order" className="flex flex-col gap-1.5">
          {conditionals.map((v, idx) => {
            const active = v.id === selected.id
            const canMoveUp = idx > 0
            const canMoveDown = idx < conditionals.length - 1
            return (
              <li
                key={v.id}
                data-when-order-id={v.id}
                draggable={conditionals.length > 1}
                onDragStart={(e) => {
                  setDragId(v.id)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', v.id)
                }}
                onDragOver={(e) => {
                  if (!dragId || dragId === v.id) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dropTargetId !== v.id) setDropTargetId(v.id)
                }}
                onDragLeave={() => {
                  if (dropTargetId === v.id) setDropTargetId(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const fromId = dragId || e.dataTransfer.getData('text/plain')
                  setDragId(null)
                  setDropTargetId(null)
                  if (fromId && fromId !== v.id) {
                    moveConditional(fromId, v.id, `${v.name} order updated.`)
                  }
                }}
                onDragEnd={() => {
                  setDragId(null)
                  setDropTargetId(null)
                }}
                className={cx(
                  'flex min-w-0 items-center gap-1.5 rounded-[10px] border px-2 py-1.5 transition-colors',
                  active
                    ? 'border-accent-line bg-accent-soft'
                    : 'border-line bg-surface-2 hover:border-line-strong',
                  dropTargetId === v.id && 'ring-2 ring-accent',
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid size-6 shrink-0 cursor-grab place-items-center text-text-3"
                >
                  <DotsSixVertical size={15} />
                </span>
                <button
                  ref={(el) => {
                    if (el) orderSelectRefs.current.set(v.id, el)
                    else orderSelectRefs.current.delete(v.id)
                  }}
                  type="button"
                  onClick={() => onSelect(v.id)}
                  className="flex min-w-0 flex-1 flex-col rounded-[8px] text-left focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-text">
                    <span className="font-mono text-[12px] text-text-3 tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="truncate">{v.name || 'Special look'}</span>
                  </span>
                  <span className="truncate text-[12px] text-text-3">
                    {describeConditionPlain(v.condition, eventKey, platform)}
                  </span>
                </button>
                <span
                  className="hidden shrink-0 font-mono text-[12px] text-text-3 tabular-nums sm:inline"
                  title="Saved match priority"
                >
                  p{v.priority}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <IconButton
                    ref={(el) => {
                      if (el) orderUpRefs.current.set(v.id, el)
                      else orderUpRefs.current.delete(v.id)
                    }}
                    size="xs"
                    variant="ghost"
                    label={`Move ${v.name || 'look'} up`}
                    disabled={!canMoveUp}
                    className="relative after:absolute after:-inset-1.5 after:content-[''] max-lg:size-9"
                    onClick={() => {
                      const prev = conditionals[idx - 1]
                      if (!prev) return
                      // Hand focus to Down when moving onto the top boundary disables Up.
                      setPendingFocus({
                        kind: idx - 1 === 0 ? 'order-down' : 'order-up',
                        id: v.id,
                      })
                      moveConditional(v.id, prev.id, `Moved ${v.name} up.`)
                    }}
                  >
                    <ArrowUp size={13} />
                  </IconButton>
                  <IconButton
                    ref={(el) => {
                      if (el) orderDownRefs.current.set(v.id, el)
                      else orderDownRefs.current.delete(v.id)
                    }}
                    size="xs"
                    variant="ghost"
                    label={`Move ${v.name || 'look'} down`}
                    disabled={!canMoveDown}
                    className="relative after:absolute after:-inset-1.5 after:content-[''] max-lg:size-9"
                    onClick={() => {
                      const next = conditionals[idx + 1]
                      if (!next) return
                      // Hand focus to Up when moving onto the bottom boundary disables Down.
                      setPendingFocus({
                        kind: idx + 1 === conditionals.length - 1 ? 'order-up' : 'order-down',
                        id: v.id,
                      })
                      moveConditional(v.id, next.id, `Moved ${v.name} down.`)
                    }}
                  >
                    <ArrowDown size={13} />
                  </IconButton>
                </div>
              </li>
            )
          })}

          {defaultVar && (
            <li
              data-when-order-id={defaultVar.id}
              className={cx(
                'flex min-w-0 items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2',
                defaultVar.id === selected.id
                  ? 'border-accent-line bg-accent-soft'
                  : 'border-dashed border-line bg-surface-1',
              )}
            >
              <button
                ref={(el) => {
                  if (el) orderSelectRefs.current.set(defaultVar.id, el)
                  else orderSelectRefs.current.delete(defaultVar.id)
                }}
                type="button"
                onClick={() => onSelect(defaultVar.id)}
                className="flex min-w-0 flex-1 flex-col rounded-[8px] text-left focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              >
                <span className="truncate text-[13px] font-semibold text-text">
                  {defaultVar.name || 'Default'}
                </span>
                <span className="truncate text-[12px] text-text-3">
                  Fallback when none of the special looks match
                </span>
              </button>
              <span className="shrink-0 font-mono text-[12px] text-text-3">Fallback</span>
            </li>
          )}
        </ul>

        <span className="sr-only" aria-live="polite">
          {liveStatus}
        </span>
      </section>

      {/* 2. Selected look's name + condition editor */}
      <section
        aria-labelledby={condHeadingId}
        className="flex min-w-0 flex-col gap-3 border-t border-line pt-4"
      >
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={nameId} className="mb-1 block text-[13px] font-semibold text-text-2">
              Look name
            </label>
            <Input
              id={nameId}
              value={selected.name}
              maxLength={40}
              onChange={(e) => onUpdate({ ...selected, name: e.target.value })}
            />
          </div>
          {selected.condition !== null && (
            <IconButton
              size="md"
              variant="danger-ghost"
              label={`Remove ${selected.name || 'special'} look`}
              className="relative after:absolute after:-inset-1 after:content-[''] max-lg:size-11"
              onClick={() => {
                const condIdx = conditionals.findIndex((c) => c.id === selected.id)
                const fallbackId =
                  conditionals[condIdx + 1]?.id ??
                  conditionals[condIdx - 1]?.id ??
                  defaultVar?.id ??
                  variations.find((v) => v.id !== selected.id)?.id
                if (fallbackId) setPendingFocus({ kind: 'order-select', id: fallbackId })
                onDelete(selected.id)
              }}
            >
              <Trash size={16} />
            </IconButton>
          )}
        </div>

        <h3 id={condHeadingId} className="text-[13px] font-semibold text-text-2">
          Use this look when
        </h3>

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
                onClick={() =>
                  onUpdate({
                    ...selected,
                    condition: simplifyAnyCondition(parsed.original),
                  })
                }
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
                const options = clauseOptionsForEvent(eventKey, platform)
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
                              Limited to {clause.currency.toUpperCase()}, which this event never
                              has, so it never matches.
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

            {parsed.clauses.length < 10 && (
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
      </section>

      {/* 3. Extra for this look (particles, duration, TTS) */}
      <section
        aria-labelledby={extraHeadingId}
        className="flex min-w-0 flex-col gap-3 border-t border-line pt-4"
      >
        <h3 id={extraHeadingId} className="text-[13px] font-semibold text-text-2">
          Extra for this look
        </h3>

        <Field label="Particles">
          {(p) => (
            <Select
              {...p}
              value={motion.particles}
              onChange={(e) =>
                onUpdate({
                  ...selected,
                  look: {
                    ...selected.look,
                    motion: {
                      ...motion,
                      particles: e.target.value as MotionParticles,
                    },
                  },
                })
              }
            >
              {PARTICLES.map((pt) => (
                <option key={pt} value={pt}>
                  {PARTICLE_INFO[pt].name}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor={durationId} className="text-[13px] font-medium text-text-2">
              On-screen duration
            </label>
            <span className="font-mono text-[13px] text-text-3 tabular-nums">{durationSec} s</span>
          </div>
          <input
            id={durationId}
            type="range"
            min={minSec}
            max={MAX_DURATION_MS / 1000}
            step={1}
            value={durationSec}
            onChange={(e) => {
              const durationMs = Math.max(minSec * 1000, Number(e.target.value) * 1000)
              onUpdate({
                ...selected,
                look: {
                  ...selected.look,
                  duration_ms: durationMs,
                  anim: clampAnimToDuration(selected.look.anim, durationMs),
                },
              })
            }}
            className="h-7 w-full"
          />
        </div>

        <Switch
          checked={selected.look.tts.enabled}
          label="Read message aloud (TTS)"
          onChange={(enabled) =>
            onUpdate({
              ...selected,
              look: {
                ...selected.look,
                tts: { ...selected.look.tts, enabled },
              },
            })
          }
        />
      </section>
    </div>
  )
}
