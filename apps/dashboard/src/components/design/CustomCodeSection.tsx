// Custom code (HTML, CSS and a field schema) for the alerts of one event. It lives on the alert
// rule's look and is written through the rules API, as it always was: when it is on, it replaces
// the design for that event. Shown in the editor's Advanced tab for every event and custom rule.

import { useMemo, useState } from 'react'
import {
  renderAlert,
  sample,
  validateCustomVariation,
  validateRule,
  type AlertRule,
  type Platform,
  type Variation,
} from '@ferrocast/api'
import { Button, Select } from '@ferrocast/ui'
import { AlertStage } from '../AlertStage'
import { CustomCodePanel } from '../alerts/CustomCodePanel'

const CODE_FIELDS = ['custom_enabled', 'html', 'css', 'fields', 'field_values'] as const

const codeOf = (v: Variation) => JSON.stringify(CODE_FIELDS.map((k) => v[k] ?? null))

export function CustomCodeSection({
  rule,
  platform,
  busy,
  onSave,
}: {
  /** The rule that answers this event (none until its switch has been turned on once). */
  rule: AlertRule | null
  /** The platform its preview sample comes from. */
  platform: Platform
  busy: boolean
  onSave: (ruleId: string, variationId: string, patch: Partial<Variation>) => Promise<unknown>
}) {
  const [vid, setVid] = useState<string | null>(null)
  if (!rule)
    return (
      <p className="m-0 text-[14.5px] text-text-3">
        Custom code is written on this event&apos;s alert rule. Turn the event&apos;s switch on
        first, so it has one.
      </p>
    )
  const looks = rule.variations
  const shown = looks.find((x) => x.id === vid) ?? looks[0]
  if (!shown)
    return <p className="m-0 text-[14.5px] text-text-3">This rule has no looks to add code to.</p>
  return (
    <Inner
      // The panel starts again from the saved copy after a save, and for another look or rule.
      key={`${rule.id}:${shown.id}:${codeOf(shown)}`}
      rule={rule}
      saved={shown}
      platform={platform}
      busy={busy}
      onSave={onSave}
      picker={
        looks.length > 1 ? (
          <label className="flex flex-col gap-1.5 text-[14.5px] font-semibold text-text">
            Rule look
            <Select value={shown.id} onChange={(e) => setVid(e.target.value)}>
              {looks.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name || 'Untitled look'}
                </option>
              ))}
            </Select>
          </label>
        ) : null
      }
    />
  )
}

function Inner({
  rule,
  saved,
  platform,
  busy,
  onSave,
  picker,
}: {
  rule: AlertRule
  saved: Variation
  platform: Platform
  busy: boolean
  onSave: (ruleId: string, variationId: string, patch: Partial<Variation>) => Promise<unknown>
  picker: React.ReactNode
}) {
  const [draft, setDraft] = useState<Variation>(saved)
  const dirty = codeOf(draft) !== codeOf(saved)
  const problem = useMemo(() => {
    if (draft.custom_enabled) {
      const own = validateCustomVariation(draft)
      if (own) return own.replace(/^Variation '[^']*': /, '')
    }
    return validateRule({
      ...rule,
      variations: rule.variations.map((x) => (x.id === draft.id ? draft : x)),
    })
  }, [draft, rule])
  const event = useMemo(
    () => sample(rule.kinds[0] ?? 'follow', platform, 0) ?? sample('follow', platform, 0),
    [rule.kinds, platform],
  )
  const preview = useMemo(
    () =>
      draft.custom_enabled && !problem && event
        ? { ...renderAlert('custom-preview', rule, draft, event), sound: null, image: null }
        : null,
    [draft, problem, event, rule],
  )
  return (
    <div className="flex flex-col gap-3" data-testid="custom-code-section">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[15px] font-semibold text-text">Custom code</h3>
        <p className="m-0 text-[14px] text-text-3">
          Custom code replaces the design for this event. It is saved on the alert rule, apart from
          the design.
        </p>
      </div>
      {picker}
      <CustomCodePanel v={draft} onChange={setDraft} />
      <div className="relative">
        <AlertStage
          alert={preview}
          theme="molten"
          label="Custom code preview"
          controls={false}
          emptyMessage={
            problem ? `Preview paused: ${problem}` : 'Turn custom code on to preview it here.'
          }
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={!dirty || busy} onClick={() => setDraft(saved)}>
          Discard code changes
        </Button>
        <Button
          size="sm"
          variant="primary"
          busy={busy}
          disabled={!dirty || problem !== null}
          onClick={() =>
            void onSave(
              rule.id,
              saved.id,
              Object.fromEntries(CODE_FIELDS.map((k) => [k, draft[k]])),
            )
          }
        >
          Save custom code
        </Button>
      </div>
    </div>
  )
}
