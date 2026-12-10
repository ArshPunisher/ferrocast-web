import { useId, useMemo, useRef } from 'react'
import { ShieldCheck, Warning } from '@phosphor-icons/react'
import {
  MAX_CUSTOM_HTML,
  MAX_CSS,
  checkCss,
  checkCustomHtml,
  type CustomField,
  type Variation,
} from '@ferrocast/api'
import { Switch, Textarea, cx } from '@ferrocast/ui'
import { CustomFieldsSection } from '../design/CustomFieldsSection'

const STARTER_HTML = `<div class="custom-card">
  <span class="custom-badge">{badge_label}</span>
  <h2 class="custom-title">{name}</h2>
  <p class="custom-body">{message}</p>
</div>`

const STARTER_CSS = `.custom-card {
  padding: 24px 32px;
  border-radius: 18px;
  background: rgba(16, 18, 22, 0.92);
  border: 2px solid var(--field-accent_color, #ffa424);
  color: #f4f6fa;
  text-align: center;
  font-family: system-ui, sans-serif;
}
.custom-badge {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--field-accent_color, #ffa424);
  color: #101216;
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
}
.custom-title { margin: 10px 0 4px; font-size: 30px; }
.custom-body { margin: 0; opacity: 0.88; font-size: 18px; }`

const STARTER_FIELDS: CustomField[] = [
  { key: 'badge_label', label: 'Badge label', type: 'text', default: 'New alert' },
  { key: 'accent_color', label: 'Accent colour', type: 'color', default: '#ffa424' },
]

export function CustomCodePanel({
  v,
  onChange,
}: {
  v: Variation
  onChange: (next: Variation) => void
}) {
  const htmlId = useId()
  const cssId = useId()
  const htmlErrId = useId()
  const cssErrId = useId()
  const htmlRef = useRef<HTMLTextAreaElement>(null)

  const customEnabled = v.custom_enabled === true
  const html = v.html ?? ''
  const css = v.css ?? ''
  const fields = useMemo(() => v.fields ?? [], [v.fields])
  const values = useMemo(() => v.field_values ?? {}, [v.field_values])

  const cssError = checkCss('css', css)?.replace(/^css: /, '') ?? null
  const htmlTooLong = Array.from(html).length > MAX_CUSTOM_HTML
  // The engine's own rules for custom HTML (code, navigation, fetches, token places).
  const badHtml = useMemo(
    () =>
      customEnabled
        ? (checkCustomHtml(
            '',
            html,
            fields.map((f) => f.key),
          )
            ?.replace(/^Variation '[^']*': /, '')
            .replace(/^variation '[^']*' /, '') ?? null)
        : null,
    [customEnabled, html, fields],
  )

  const toggleEnabled = (on: boolean) => {
    if (on && !html.trim() && fields.length === 0) {
      onChange({
        ...v,
        custom_enabled: true,
        html: STARTER_HTML,
        css: css.trim() ? css : STARTER_CSS,
        fields: STARTER_FIELDS,
        field_values: { badge_label: 'New alert', accent_color: '#ffa424' },
      })
      return
    }
    onChange({ ...v, custom_enabled: on })
  }

  const insertIntoHtml = (tok: string) => {
    const el = htmlRef.current
    const caller = typeof document !== 'undefined' ? document.activeElement : null
    const start = el?.selectionStart ?? html.length
    const end = el?.selectionEnd ?? start
    const snippet = `{${tok}}`
    onChange({ ...v, html: html.slice(0, start) + snippet + html.slice(end) })
    requestAnimationFrame(() => {
      if (!htmlRef.current) return
      const active = document.activeElement
      if (active && active !== caller && active !== document.body && active !== htmlRef.current) {
        return
      }
      htmlRef.current.focus()
      htmlRef.current.setSelectionRange(start + snippet.length, start + snippet.length)
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-control border border-line bg-surface-2/50 p-3.5">
      <Switch
        checked={customEnabled}
        onChange={toggleEnabled}
        label="Use custom HTML & CSS"
        description="HTML and CSS only, drawn in an isolated frame. No scripts, no links out."
      />

      {customEnabled && (
        <div className="flex flex-col gap-4 border-t border-line pt-4">
          <div className="flex items-start gap-2 rounded-control border border-arc/30 bg-arc/10 px-3 py-2 text-[12.5px] font-medium text-text-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-arc" aria-hidden="true" />
            <span>
              HTML and CSS only: scripts, forms, frames and event handlers are removed. Pictures
              load only as small data: images or from the allowed picture hosts. Viewer names and
              messages are always shown as plain text.
            </span>
          </div>

          <CustomFieldsSection
            key={v.id}
            fields={fields}
            values={values}
            onChange={(nextFields, nextValues) =>
              onChange({ ...v, fields: nextFields, field_values: nextValues })
            }
            onInsertToken={insertIntoHtml}
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={htmlId} className="fc-label">
                Custom HTML
              </label>
              <span className="font-mono text-[12px] text-text-3 tabular-nums">
                {Array.from(html).length}/{MAX_CUSTOM_HTML}
              </span>
            </div>
            <Textarea
              id={htmlId}
              ref={htmlRef}
              rows={6}
              spellCheck={false}
              value={html}
              aria-invalid={htmlTooLong || Boolean(badHtml) || undefined}
              aria-describedby={htmlTooLong || badHtml ? htmlErrId : undefined}
              onChange={(e) => onChange({ ...v, html: e.target.value })}
              className={cx('font-mono text-[13px]', (htmlTooLong || badHtml) && 'border-danger')}
              placeholder={STARTER_HTML}
            />
            {htmlTooLong && (
              <p
                id={!badHtml ? htmlErrId : undefined}
                className="text-[12.5px] font-medium text-danger"
                role="alert"
              >
                Custom HTML can be up to {MAX_CUSTOM_HTML} characters.
              </p>
            )}
            {badHtml && (
              <p
                id={htmlErrId}
                className="flex items-start gap-1.5 text-[12.5px] font-medium text-danger"
                role="alert"
              >
                <Warning size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">{badHtml}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={cssId} className="fc-label">
                Custom CSS
              </label>
              <span className="font-mono text-[12px] text-text-3 tabular-nums">
                {Array.from(css).length}/{MAX_CSS}
              </span>
            </div>
            <Textarea
              id={cssId}
              rows={5}
              spellCheck={false}
              value={css}
              aria-invalid={Boolean(cssError) || undefined}
              aria-describedby={cssError ? cssErrId : undefined}
              onChange={(e) => onChange({ ...v, css: e.target.value })}
              className={cx('font-mono text-[13px]', cssError && 'border-danger')}
              placeholder={STARTER_CSS}
            />
            {cssError && (
              <p
                id={cssErrId}
                className="flex items-start gap-1.5 text-[12.5px] font-medium text-danger"
                role="alert"
              >
                <Warning size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">{cssError}</span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
