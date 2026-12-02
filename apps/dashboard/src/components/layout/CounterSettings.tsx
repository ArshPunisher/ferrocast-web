// The Counter widget's settings: Count (what to add up, with the live numbers and what each
// platform can and can't give), Look and Motion. Plain short words; the limits sit behind a (i).

import { useState, type ReactNode } from 'react'
import { WarningCircle } from '@phosphor-icons/react'
import {
  COUNTER_LOOKS,
  COUNTER_MAX_GOAL,
  COUNTER_MOTIONS,
  COUNTER_PLATFORMS,
  PLATFORM_LABEL,
  counterLook,
  counterMotion,
  counterPreset,
  counterSources,
  defaultCounterLabel,
  describeError,
  formatCount,
  hasTotal,
  readCounter,
  type ChannelTotal,
  type ChannelTotals,
  type ChatPlatform,
  type CounterConfig,
  type CounterLook,
  type CounterMotion,
  type CounterPreset,
  type Theme,
  type TotalMetric,
} from '@ferrocast/api'
import {
  Button,
  Field,
  InfoTip,
  Input,
  PlatformMark,
  Segmented,
  Select,
  Skeleton,
  Switch,
} from '@ferrocast/ui'
import { useChannelTotals } from '../../lib/channel-totals'

type Tab = 'count' | 'look' | 'motion'

const PRESET_OPTIONS: { value: CounterPreset; label: string; title: string }[] = [
  {
    value: 'followers',
    label: 'Followers',
    title: 'Twitch and Kick followers, YouTube subscribers',
  },
  { value: 'paid_subs', label: 'Paid subs', title: 'Twitch and Kick subscribers' },
  { value: 'custom', label: 'Custom', title: 'Pick the platforms and what to count' },
]

const LOOK_OPTIONS: { value: CounterLook; label: string }[] = [
  { value: 'big_number', label: 'Big number' },
  { value: 'compact_pill', label: 'Pill' },
  { value: 'flip', label: 'Flip' },
  { value: 'per_platform', label: 'Platforms' },
]
if (LOOK_OPTIONS.length !== COUNTER_LOOKS.length) throw new Error('counter looks out of step')

const MOTION_OPTIONS: { value: CounterMotion; label: string }[] = [
  { value: 'roll', label: 'Roll' },
  { value: 'pop', label: 'Pop' },
  { value: 'none', label: 'None' },
]
if (MOTION_OPTIONS.length !== COUNTER_MOTIONS.length) throw new Error('counter motions out of step')

/** What each platform can and can't give, in plain short words (behind the row's (i)). */
const LIMITS: Record<ChatPlatform, string> = {
  twitch:
    'Followers are exact. Subs need Affiliate or Partner: without it Twitch gives no subscriber number.',
  youtube:
    'YouTube rounds big numbers (4,253 shows as 4,250) and a channel can hide its count. It has no paid-sub number for apps.',
  kick: 'Kick gives no follower total, so followers are the new follows Ferrocast saw since you connected. Subs come from Kick.',
}

const METRIC_NAME: Record<TotalMetric, string> = { followers: 'followers', paid_subs: 'subs' }

function entryText(t: ChannelTotal): string {
  if (t.status === 'hidden') return 'Hidden'
  if (t.status === 'unavailable') return 'Not available'
  if (t.value === null) return 'Can’t read'
  return formatCount(t.value)
}

/** The platform's number(s) for what this counter adds up, with what to know about each. */
function PlatformValue({
  platform,
  metrics,
  totals,
}: {
  platform: ChatPlatform
  metrics: TotalMetric[]
  totals: ChannelTotals
}) {
  const have = totals[platform]
  if (!have)
    return (
      <span className="text-[14px] text-text-3">
        Not connected{' '}
        <a href="#/settings/accounts" className="font-semibold text-accent-text underline">
          Connect
        </a>
      </span>
    )
  const shown = metrics.filter((m) => have[m])
  if (!shown.length) return <span className="text-[14px] text-text-3">Nothing to count</span>
  return (
    <span className="flex flex-col items-end gap-0.5 text-right">
      {shown.map((m) => {
        const t = have[m]!
        const old = t.status === 'error' && t.value !== null
        return (
          <span
            key={m}
            className="font-mono text-[14px] text-text"
            data-testid={`total-${platform}-${m}`}
          >
            {shown.length > 1 && (
              <span className="mr-1 font-sans text-[12.5px] text-text-3">{METRIC_NAME[m]}</span>
            )}
            {entryText(t)}
            {t.rounded && t.status === 'ok' && (
              <span className="ml-1 font-sans text-[12.5px] text-text-3">rounded</span>
            )}
            {t.since_connected && t.status === 'ok' && (
              <span className="ml-1 font-sans text-[12.5px] text-text-3">since connected</span>
            )}
            {old && <span className="ml-1 font-sans text-[12.5px] text-warn">old</span>}
          </span>
        )
      })}
    </span>
  )
}

/** A label (with its optional (i)) above a segmented choice: those aren't one labelable control. */
function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-h-6 items-center gap-1">
        <span className="text-[14.5px] font-semibold text-text">{label}</span>
        {hint && <InfoTip label={`About ${label}`}>{hint}</InfoTip>}
      </div>
      {children}
    </div>
  )
}

/** One line of "why this number is missing", in amber text with an icon. */
function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-[13.5px] leading-snug text-warn">
      <WarningCircle size={16} weight="bold" aria-hidden className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function problems(platform: ChatPlatform, metrics: TotalMetric[], totals: ChannelTotals): string[] {
  const out: string[] = []
  const name = PLATFORM_LABEL[platform]
  for (const m of metrics) {
    const t = totals[platform]?.[m]
    if (!t) continue
    if (t.status === 'hidden') out.push(`${name} hides this count.`)
    else if (t.status === 'unavailable')
      out.push(
        t.reason === 'needs_affiliate'
          ? `${name} subs need Affiliate or Partner.`
          : `${name} doesn’t give this number.`,
      )
    else if (t.status === 'error')
      out.push(
        t.reason === 'reconnect'
          ? `Reconnect ${name} to read this.`
          : `Couldn’t reach ${name}${t.value === null ? '.' : ': showing the last number.'}`,
      )
  }
  return [...new Set(out)]
}

export function CounterSettings({
  config,
  themes,
  onChange,
}: {
  config: CounterConfig
  themes: Theme[]
  onChange: (next: CounterConfig) => void
}) {
  const [tab, setTab] = useState<Tab>('count')
  const totals = useChannelTotals()
  const preset = counterPreset(config)
  const sources = counterSources(config)
  const included = new Set<ChatPlatform>(sources.map((s) => s.platform))
  const set = (patch: Partial<CounterConfig>) => onChange({ ...config, ...patch })

  /** Switching a platform in or out of a ready-made count makes it a custom one. */
  const togglePlatform = (p: ChatPlatform, on: boolean) => {
    const next = COUNTER_PLATFORMS.filter((x) => (x === p ? on : included.has(x)))
    if (!next.length) return
    const metrics: TotalMetric[] =
      preset === 'custom'
        ? [...new Set(sources.map((s) => s.metric))]
        : preset === 'paid_subs'
          ? ['paid_subs']
          : ['followers']
    set({ preset: 'custom', platforms: next, metrics })
  }
  const customMetrics: TotalMetric[] = [...new Set(sources.map((s) => s.metric))]
  const toggleMetric = (m: TotalMetric, on: boolean) => {
    const next = (['followers', 'paid_subs'] as TotalMetric[]).filter((x) =>
      x === m ? on : customMetrics.includes(x),
    )
    if (!next.length) return
    set({ metrics: next })
  }

  const reading = readCounter(config, totals.data?.totals)
  const label = typeof config.label === 'string' ? config.label : defaultCounterLabel(preset)
  const [goalDraft, setGoalDraft] = useState<string | null>(null)
  const goal = typeof config.goal === 'number' ? config.goal : null

  return (
    <div className="flex flex-col gap-4">
      <Segmented<Tab>
        label="Counter settings"
        even
        value={tab}
        onChange={setTab}
        options={[
          { value: 'count', label: 'Count' },
          { value: 'look', label: 'Look' },
          { value: 'motion', label: 'Motion' },
        ]}
      />

      {tab === 'count' && (
        <div className="flex flex-col gap-3">
          <Labeled label="What to count">
            <Segmented<CounterPreset>
              label="What to count"
              even
              value={preset}
              onChange={(v) =>
                v === 'custom'
                  ? set({
                      preset: 'custom',
                      platforms: [...included],
                      metrics: preset === 'paid_subs' ? ['paid_subs'] : ['followers'],
                    })
                  : set({ preset: v })
              }
              options={PRESET_OPTIONS}
            />
          </Labeled>

          {preset === 'custom' && (
            <div className="flex flex-col gap-2 rounded-[12px] border border-line p-3">
              <Switch
                label="Followers"
                checked={customMetrics.includes('followers')}
                onChange={(v) => toggleMetric('followers', v)}
              />
              <Switch
                label="Paid subs"
                checked={customMetrics.includes('paid_subs')}
                onChange={(v) => toggleMetric('paid_subs', v)}
              />
            </div>
          )}

          <ul className="flex flex-col divide-y divide-line rounded-[12px] border border-line">
            {COUNTER_PLATFORMS.map((p) => {
              const metrics = (
                preset === 'custom'
                  ? customMetrics
                  : preset === 'paid_subs'
                    ? (['paid_subs'] as TotalMetric[])
                    : (['followers'] as TotalMetric[])
              ).filter((m) => hasTotal(p, m))
              const on = included.has(p)
              const issues = totals.data ? problems(p, metrics, totals.data.totals) : []
              return (
                <li
                  key={p}
                  className="flex flex-col gap-1.5 px-3 py-2.5"
                  data-testid={`counter-row-${p}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-1.5 text-[14.5px] font-semibold text-text">
                      <PlatformMark platform={p} size={16} />
                      {PLATFORM_LABEL[p]}
                      <InfoTip label={`About ${PLATFORM_LABEL[p]} numbers`}>{LIMITS[p]}</InfoTip>
                    </span>
                    <span className="flex min-w-0 items-center gap-3">
                      {totals.data ? (
                        metrics.length ? (
                          <PlatformValue
                            platform={p}
                            metrics={metrics}
                            totals={totals.data.totals}
                          />
                        ) : (
                          <span className="text-[14px] text-text-3">Not counted</span>
                        )
                      ) : totals.error != null ? (
                        <span className="text-[14px] text-text-3">—</span>
                      ) : (
                        <Skeleton className="h-5 w-16" />
                      )}
                      <Switch
                        label={`Count ${PLATFORM_LABEL[p]}`}
                        hideLabel
                        checked={on}
                        onChange={(v) => togglePlatform(p, v)}
                        disabled={metrics.length === 0 || (on && included.size === 1)}
                      />
                    </span>
                  </div>
                  {on && issues.map((t) => <Problem key={t}>{t}</Problem>)}
                </li>
              )
            })}
          </ul>

          {totals.error != null && !totals.data && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-[14px] text-danger">
              <span>{describeError(totals.error).message}</span>
              <Button size="sm" variant="ghost" onClick={totals.reload}>
                Try again
              </Button>
            </div>
          )}

          <p className="flex items-baseline justify-between gap-3 text-[14.5px] text-text-2">
            <span>On stream</span>
            <span
              className="font-mono text-[16px] font-semibold text-text"
              data-testid="counter-total"
            >
              {totals.data ? (reading.total === null ? '—' : formatCount(reading.total)) : '…'}
            </span>
          </p>
        </div>
      )}

      {tab === 'look' && (
        <div className="flex flex-col gap-4">
          <Labeled label="Look">
            <Segmented<CounterLook>
              label="Look"
              even
              value={counterLook(config)}
              onChange={(look) => set({ look })}
              options={LOOK_OPTIONS}
            />
          </Labeled>
          <Field label="Label" hint="Shown above the number. Leave it empty for no label.">
            {(p) => (
              <Input
                {...p}
                value={label}
                maxLength={40}
                onChange={(e) => set({ label: e.target.value })}
              />
            )}
          </Field>
          <Switch
            label="Show a goal"
            description="Adds “of 5,000” and a thin bar that fills as you grow."
            checked={goal !== null}
            onChange={(v) =>
              set({
                goal: v ? Math.max(100, Math.ceil(((reading.total ?? 0) + 1) / 100) * 100) : null,
              })
            }
          />
          {goal !== null && (
            <Field label="Goal">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={COUNTER_MAX_GOAL}
                  className="font-mono"
                  value={goalDraft ?? String(goal)}
                  onFocus={() => setGoalDraft(String(goal))}
                  onChange={(e) => {
                    setGoalDraft(e.target.value)
                    const n = Math.round(Number(e.target.value))
                    if (Number.isFinite(n) && n >= 1 && n <= COUNTER_MAX_GOAL && n !== goal)
                      set({ goal: n })
                  }}
                  onBlur={() => setGoalDraft(null)}
                />
              )}
            </Field>
          )}
          <Field label="Theme">
            {(p) => (
              <Select {...p} value={config.theme} onChange={(e) => set({ theme: e.target.value })}>
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}

      {tab === 'motion' && (
        <Labeled
          label="On a new one"
          hint="The digits move only when a number changes. They stay still when your system asks for less motion."
        >
          <Segmented<CounterMotion>
            label="On a new one"
            even
            value={counterMotion(config)}
            onChange={(motion) => set({ motion })}
            options={MOTION_OPTIONS}
          />
        </Labeled>
      )}
    </div>
  )
}
