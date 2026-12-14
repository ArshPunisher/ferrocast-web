// Custom code (HTML, CSS and a field schema) for the alerts of one event. It lives on the alert
// rule's look and is written through the rules API, as it always was: when it is on, it replaces
// the design for that event. Shown in the editor's Advanced tab for every event and custom rule.

import { useId, useMemo, useState, type ReactNode } from 'react'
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
  drafts,
  onDraft,
  designCss,
}: {
  /** The rule that answers this event (none until its switch has been turned on once). */
  rule: AlertRule | null
  /** The platform its preview sample comes from. */
  platform: Platform
  busy: boolean
  onSave: (ruleId: string, variationId: string, patch: Partial<Variation>) => Promise<unknown>
  /**
   * Code being written and not saved yet, by `rule:look`. It lives with the editor, not here, so
   * switching tab or event does not throw it away and leaving the page can ask first.
   */
  drafts: ReadonlyMap<string, Variation>
  onDraft: (key: string, draft: Variation | null) => void
  /** The normal design's Custom CSS section, shown only while custom code is off. */
  designCss?: ReactNode | undefined
}) {
  const [vid, setVid] = useState<string | null>(null)
  const noteTitleId = useId()
  if (!rule)
    return (
      <div className="fc-look-cards">
        {designCss}
        <section aria-labelledby={noteTitleId} className="fc-look-card">
          <h3 id={noteTitleId} className="fc-look-card-title">
            Custom code
          </h3>
          <p className="m-0 text-[14.5px] text-text-3">
            Custom code is written on this event&apos;s alert rule. Turn the event&apos;s switch on
            first, so it has one.
          </p>
        </section>
      </div>
    )
  const looks = rule.variations
  const shown = looks.find((x) => x.id === vid) ?? looks[0]
  if (!shown)
    return (
      <div className="fc-look-cards">
        {designCss}
        <section aria-labelledby={noteTitleId} className="fc-look-card">
          <h3 id={noteTitleId} className="fc-look-card-title">
            Custom code
          </h3>
          <p className="m-0 text-[14.5px] text-text-3">This rule has no looks to add code to.</p>
        </section>
      </div>
    )
  return (
    <Inner
      // Another look or rule is another panel.
      key={`${rule.id}:${shown.id}`}
      draftKey={`${rule.id}:${shown.id}`}
      draft={drafts.get(`${rule.id}:${shown.id}`) ?? null}
      onDraft={onDraft}
      rule={rule}
      saved={shown}
      platform={platform}
      busy={busy}
      onSave={onSave}
      designCss={designCss}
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
  draftKey,
  draft: kept,
  onDraft,
  platform,
  busy,
  onSave,
  designCss,
  picker,
}: {
  rule: AlertRule
  saved: Variation
  draftKey: string
  draft: Variation | null
  onDraft: (key: string, draft: Variation | null) => void
  platform: Platform
  busy: boolean
  onSave: (ruleId: string, variationId: string, patch: Partial<Variation>) => Promise<unknown>
  designCss?: ReactNode | undefined
  picker: React.ReactNode
}) {
  const draft = kept ?? saved
  // Back to the saved code is not a change worth keeping or asking about.
  const setDraft = (v: Variation) => onDraft(draftKey, codeOf(v) === codeOf(saved) ? null : v)
  const dirty = codeOf(draft) !== codeOf(saved)
  const stripVariationPrefix = (msg: string) =>
    msg
      .replace(/^Variation '[^']*': /, '')
      .replace(/^variation '[^']*'\.css: /, '')
      .replace(/^variation '[^']*' /, '')

  const problem = useMemo(() => {
    if (draft.custom_enabled) {
      const own = validateCustomVariation(draft)
      if (own) return stripVariationPrefix(own)
    }
    const err = validateRule({
      ...rule,
      variations: rule.variations.map((x) => (x.id === draft.id ? draft : x)),
    })
    return err ? stripVariationPrefix(err) : null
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
  const codeTitleId = useId()
  const customOn = draft.custom_enabled === true
  return (
    <div className="fc-look-cards">
      {!customOn && designCss}
      <section
        aria-labelledby={codeTitleId}
        className="fc-look-card"
        data-testid="custom-code-section"
      >
        <div className="flex flex-col gap-1">
          <h3 id={codeTitleId} className="fc-look-card-title">
            Custom code
          </h3>
          <p className="m-0 text-[13.5px] text-text-3">
            Custom code replaces the design for this event. It is saved on the alert rule, apart
            from the design.
          </p>
        </div>
        {picker}
        <CustomCodePanel v={draft} onChange={setDraft} />
        {customOn && (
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
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={!dirty || busy}
            onClick={() => onDraft(draftKey, null)}
          >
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
              ).then((done) => {
                // Saved: the draft is the saved code now. A refused save keeps it for another try.
                if (done) onDraft(draftKey, null)
              })
            }
          >
            Save custom code
          </Button>
        </div>
      </section>
    </div>
  )
}
