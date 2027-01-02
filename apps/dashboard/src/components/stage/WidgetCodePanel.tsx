import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Desktop, ShieldCheck, SlidersHorizontal, Warning } from '@phosphor-icons/react'
import {
  KNOWN_VARS,
  KNOWN_VAR_SET,
  MAX_CSS,
  MAX_CUSTOM_HTML,
  MAX_CUSTOM_HTML_BYTES,
  MAX_WIDGET_CONFIG_BYTES,
  WIDGET_BUILTIN_VARS,
  WIDGET_TOKEN_SPECS,
  checkCss,
  utf8ByteLength,
  validateWidgetCustom,
  type CustomField,
  type Widget,
  type WidgetCustom,
  type WidgetKind,
} from '@ferrocast/api'
import { Switch, Textarea, cx } from '@ferrocast/ui'
import { CustomFieldsSection } from '../design/CustomFieldsSection'

function formatWidgetCodeError(msg: string): string {
  return msg
    .replace(/^config\.custom\.css: Custom CSS /, 'Custom CSS ')
    .replace(/^config\.custom\.css: /, 'CSS: ')
    .replace(/^config\.custom\.html /, 'HTML ')
    .replace(/^config\.custom\.html: /, 'HTML: ')
    .replace(/^config\.custom\./, '')
}

type CodeSubTab = 'html' | 'css' | 'fields'
const SUB_TABS: readonly CodeSubTab[] = ['html', 'css', 'fields']

const STARTER_CSS = `.fc-widget-card {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  padding: 14px 18px;
  border-radius: 12px;
  background: rgba(16, 18, 22, 0.92);
  border: 2px solid var(--field-accent, #ffa424);
  color: #eef0f4;
  font-family: system-ui, sans-serif;
}
.fc-widget-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--field-accent, #ffa424);
}
.fc-widget-value {
  font-size: 22px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}`

const STARTER_FIELDS: CustomField[] = [
  { key: 'accent', label: 'Accent colour', type: 'color', default: '#ffa424' },
]

function starterHtmlFor(kind: WidgetKind): string {
  switch (kind) {
    case 'goal':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{title}</span>\n  <strong class="fc-widget-value">{current} / {target} ({percent}%)</strong>\n</div>`
    case 'label':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">Latest</span>\n  <strong class="fc-widget-value">{label}</strong>\n</div>`
    case 'counter':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{label}</span>\n  <strong class="fc-widget-value">{count}</strong>\n</div>`
    case 'viewers':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">Live viewers</span>\n  <strong class="fc-widget-value">{total}</strong>\n</div>`
    case 'poll':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{status}</span>\n  <strong class="fc-widget-value">{question} ({total})</strong>\n</div>`
    case 'giveaway':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{status}</span>\n  <strong class="fc-widget-value">{prize} · {entries} entries</strong>\n</div>`
    case 'end_credits':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{title}</span>\n  <strong class="fc-widget-value">{total} supporters</strong>\n</div>`
    case 'emote_wall':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">Emote wall</span>\n  <strong class="fc-widget-value">{total} emotes</strong>\n</div>`
    case 'chat_highlight':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{name}</span>\n  <strong class="fc-widget-value">{message}</strong>\n</div>`
    case 'subtitles':
      return `<div class="fc-widget-card">\n  <strong class="fc-widget-value">{text}</strong>\n</div>`
    case 'alerts':
    case 'events':
    case 'chat':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{name}</span>\n  <strong class="fc-widget-value">{message}</strong>\n</div>`
    case 'layer':
      return `<div class="fc-widget-card">\n  <span class="fc-widget-title">{label}</span>\n  <strong class="fc-widget-value">{text} {time}</strong>\n</div>`
  }
}

const EMPTY_DERIVED_KEYS: ReadonlySet<string> = new Set()

function parsePreviewNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback
  const trimmed = raw.trim()
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
    const direct = Number(trimmed)
    return Number.isFinite(direct) ? direct : fallback
  }
  const cleaned = trimmed.replace(/[^0-9.-]/g, '')
  const n = Number.parseFloat(cleaned)
  return Number.isFinite(n) ? n : fallback
}

function shallowEqualRecord(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || a[k] !== b[k]) return false
  }
  return true
}

function derivePreviewOverrides(
  kind: WidgetKind,
  specs: readonly { key: string; sample: string }[],
  overrides: Record<string, string>,
  liveVars: Record<string, string>,
  manualDerived: ReadonlySet<string>,
): Record<string, string> {
  const effective: Record<string, string> = {}
  for (const spec of specs) {
    const overridden = Object.prototype.hasOwnProperty.call(overrides, spec.key)
      ? overrides[spec.key]
      : undefined
    const live = liveVars[spec.key]
    effective[spec.key] = overridden ?? (live && live !== '' ? live : spec.sample)
  }

  const next = { ...overrides }
  if (
    kind === 'goal' &&
    (Object.prototype.hasOwnProperty.call(overrides, 'current') ||
      Object.prototype.hasOwnProperty.call(overrides, 'target'))
  ) {
    const cur = Math.max(0, parsePreviewNumber(effective.current, 0))
    const tgt = Math.max(1, parsePreviewNumber(effective.target, 1))
    if (!manualDerived.has('percent')) {
      next.percent = String(Math.round(Math.min(1, cur / tgt) * 100))
    }
    if (!manualDerived.has('remaining')) {
      next.remaining = String(Math.max(0, Math.round(tgt - cur)))
    }
  } else if (
    kind === 'counter' &&
    (Object.prototype.hasOwnProperty.call(overrides, 'count') ||
      Object.prototype.hasOwnProperty.call(overrides, 'goal'))
  ) {
    const cur = Math.max(0, parsePreviewNumber(effective.count, 0))
    const tgt = Math.max(0, parsePreviewNumber(effective.goal, 0))
    if (!manualDerived.has('percent')) {
      next.percent = tgt > 0 ? String(Math.round(Math.min(1, cur / tgt) * 100)) : '0'
    }
    if (!manualDerived.has('remaining')) {
      next.remaining = tgt > 0 ? String(Math.max(0, Math.round(tgt - cur))) : '0'
    }
  } else if (
    kind === 'viewers' &&
    (Object.prototype.hasOwnProperty.call(overrides, 'twitch') ||
      Object.prototype.hasOwnProperty.call(overrides, 'youtube') ||
      Object.prototype.hasOwnProperty.call(overrides, 'kick'))
  ) {
    if (!manualDerived.has('total')) {
      const tw = Math.max(0, Math.trunc(parsePreviewNumber(effective.twitch, 0)))
      const yt = Math.max(0, Math.trunc(parsePreviewNumber(effective.youtube, 0)))
      const kk = Math.max(0, Math.trunc(parsePreviewNumber(effective.kick, 0)))
      next.total = String(tw + yt + kk)
    }
  }
  return next
}

export interface WidgetCodePanelProps {
  widget: Widget
  readOnly: boolean
  isRemote: boolean
  saving?: boolean
  compact?: boolean
  liveVars: Record<string, string>
  testVars: Record<string, string> | null
  onChangeCustom: (next: WidgetCustom | undefined, opts?: { merge?: boolean }) => void
  onChangeTestVars: (next: Record<string, string> | null) => void
}

/**
 * Custom HTML / CSS / Fields editor and live token tester shown inside the Scene Inspector's
 * third (`Code`) tab. Mirrors engine R25 validation cleanly and renders read-only on phone/remote.
 */
export function WidgetCodePanel({
  widget,
  readOnly,
  isRemote,
  saving = false,
  compact = false,
  liveVars,
  testVars,
  onChangeCustom,
  onChangeTestVars,
}: WidgetCodePanelProps) {
  const [subTab, setSubTab] = useState<CodeSubTab>('html')
  const [showEventVars, setShowEventVars] = useState(false)
  const htmlId = useId()
  const cssId = useId()
  const tabPrefix = useId()
  const errorId = useId()
  const panelId = `${tabPrefix}-panel`
  const htmlRef = useRef<HTMLTextAreaElement>(null)
  const pendingCursorRef = useRef<number | null>(null)

  useEffect(() => {
    if (subTab !== 'html' || pendingCursorRef.current === null || !htmlRef.current) return
    const pos = pendingCursorRef.current
    pendingCursorRef.current = null
    htmlRef.current.focus()
    htmlRef.current.setSelectionRange(pos, pos)
  }, [subTab])

  const locked = readOnly || isRemote
  const custom: WidgetCustom = useMemo(() => {
    const raw = (widget.config as { custom?: WidgetCustom | null } | undefined)?.custom
    return raw && typeof raw === 'object' ? raw : {}
  }, [widget.config])

  const enabled = custom.enabled === true
  const html = typeof custom.html === 'string' ? custom.html : ''
  const css = typeof custom.css === 'string' ? custom.css : ''
  const fields = useMemo(() => (Array.isArray(custom.fields) ? custom.fields : []), [custom.fields])
  const fieldValues = useMemo(
    () =>
      custom.field_values && typeof custom.field_values === 'object' ? custom.field_values : {},
    [custom.field_values],
  )

  const hasSavedContent = enabled || html.length > 0 || css.length > 0 || fields.length > 0

  const validationError = useMemo(() => {
    if (!hasSavedContent) return null
    const cfgBytes = utf8ByteLength(JSON.stringify(widget.config ?? {}))
    if (cfgBytes > MAX_WIDGET_CONFIG_BYTES) {
      return 'Widget settings exceed 64 KB. Trim custom HTML, CSS, or fields.'
    }
    return validateWidgetCustom(widget.kind, custom)
  }, [hasSavedContent, widget.config, widget.kind, custom])

  const htmlCharCount = Array.from(html).length
  const htmlBytes = utf8ByteLength(html)
  const htmlTooLong = htmlCharCount > MAX_CUSTOM_HTML || htmlBytes > MAX_CUSTOM_HTML_BYTES
  const cssError = checkCss('config.custom.css', css)
  const htmlSpecificError =
    validationError && validationError.startsWith('config.custom.html') ? validationError : null
  const fieldsSpecificError =
    validationError &&
    (validationError.startsWith('config.custom.fields') ||
      validationError.startsWith('config.custom.field_values'))
      ? validationError
      : null

  const patchCustom = (patch: Partial<WidgetCustom>, opts?: { merge?: boolean }) => {
    if (locked) return
    onChangeCustom(
      {
        enabled,
        html,
        css,
        fields,
        field_values: fieldValues,
        ...patch,
      },
      opts,
    )
  }

  const toggleEnabled = (on: boolean) => {
    if (locked) return
    if (on && !html.trim() && !css.trim() && fields.length === 0) {
      onChangeCustom(
        {
          enabled: true,
          html: starterHtmlFor(widget.kind),
          css: STARTER_CSS,
          fields: STARTER_FIELDS,
          field_values: { accent: '#ffa424' },
        },
        { merge: false },
      )
      return
    }
    patchCustom({ enabled: on }, { merge: false })
  }

  const insertIntoHtml = (tok: string) => {
    if (locked) return
    const el = htmlRef.current
    const caller = typeof document !== 'undefined' ? document.activeElement : null
    const start = el?.selectionStart ?? html.length
    const end = el?.selectionEnd ?? start
    const snippet = `{${tok}}`
    const nextCursor = start + snippet.length
    patchCustom({ html: html.slice(0, start) + snippet + html.slice(end) }, { merge: false })
    if (!htmlRef.current) {
      pendingCursorRef.current = nextCursor
      return
    }
    requestAnimationFrame(() => {
      if (!htmlRef.current) return
      const active = document.activeElement
      if (active && active !== caller && active !== document.body && active !== htmlRef.current) {
        return
      }
      htmlRef.current.focus()
      htmlRef.current.setSelectionRange(nextCursor, nextCursor)
    })
  }

  const specs = WIDGET_TOKEN_SPECS[widget.kind]
  const specKeys = useMemo(() => new Set(specs.map((s) => s.key)), [specs])
  const widgetOnlyVars = useMemo(() => {
    const out: string[] = []
    for (const s of specs) out.push(s.key)
    for (const b of WIDGET_BUILTIN_VARS[widget.kind]) {
      if (!out.includes(b)) out.push(b)
    }
    return out
  }, [specs, widget.kind])
  const widgetOnlyVarSet = useMemo(() => new Set(widgetOnlyVars), [widgetOnlyVars])
  const extraKnownVars = useMemo(() => KNOWN_VARS.filter((k) => !specKeys.has(k)), [specKeys])
  const visibleFields = useMemo(
    () => fields.filter((f) => !widgetOnlyVarSet.has(f.key) && !KNOWN_VAR_SET.has(f.key)),
    [fields, widgetOnlyVarSet],
  )

  const [manualState, setManualState] = useState<{ widgetId: string; keys: ReadonlySet<string> }>({
    widgetId: widget.id,
    keys: EMPTY_DERIVED_KEYS,
  })
  const manualDerived = useMemo(
    () =>
      testVars !== null && manualState.widgetId === widget.id
        ? manualState.keys
        : EMPTY_DERIVED_KEYS,
    [testVars, manualState, widget.id],
  )

  const syncedTestVars = useMemo(() => {
    if (!testVars) return null
    return derivePreviewOverrides(widget.kind, specs, testVars, liveVars, manualDerived)
  }, [widget.kind, specs, testVars, liveVars, manualDerived])

  const effectiveTestVars = useMemo(() => {
    const out: Record<string, string> = {}
    for (const spec of specs) {
      const overridden = syncedTestVars?.[spec.key]
      const live = liveVars[spec.key]
      out[spec.key] = overridden ?? (live && live !== '' ? live : spec.sample)
    }
    return out
  }, [specs, syncedTestVars, liveVars])

  const lastAutoSyncRef = useRef<{
    testVars: Record<string, string>
    next: Record<string, string>
  } | null>(null)
  useEffect(() => {
    if (!testVars || !syncedTestVars) return
    if (shallowEqualRecord(testVars, syncedTestVars)) return
    if (
      lastAutoSyncRef.current?.testVars === testVars &&
      shallowEqualRecord(lastAutoSyncRef.current.next, syncedTestVars)
    ) {
      return
    }
    lastAutoSyncRef.current = { testVars, next: syncedTestVars }
    onChangeTestVars(syncedTestVars)
  }, [testVars, syncedTestVars, onChangeTestVars])

  const updateTestValue = (key: string, value: string) => {
    const nextManual = new Set(manualDerived)
    if (key === 'percent' || key === 'remaining' || key === 'total') {
      nextManual.add(key)
    } else if (key === 'current' || key === 'target' || key === 'count' || key === 'goal') {
      nextManual.delete('percent')
      nextManual.delete('remaining')
    } else if (key === 'twitch' || key === 'youtube' || key === 'kick') {
      nextManual.delete('total')
    }
    setManualState({ widgetId: widget.id, keys: nextManual })
    const base: Record<string, string> = { ...(syncedTestVars ?? {}), [key]: value }
    onChangeTestVars(derivePreviewOverrides(widget.kind, specs, base, liveVars, nextManual))
  }

  const handleSubTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, cur: CodeSubTab) => {
    const i = SUB_TABS.indexOf(cur)
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (i + 1) % SUB_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (i - 1 + SUB_TABS.length) % SUB_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = SUB_TABS.length - 1
    if (nextIdx === null) return
    e.preventDefault()
    const target = SUB_TABS[nextIdx]!
    setSubTab(target)
    document.getElementById(`${tabPrefix}-${target}`)?.focus()
  }

  const showEditorBody = enabled || hasSavedContent

  return (
    <div className="flex flex-col gap-3">
      {isRemote && (
        <div
          className="flex items-start gap-2 rounded-control border border-arc/30 bg-arc/10 px-2.5 py-2 text-[12px] font-medium text-text"
          role="status"
        >
          <Desktop size={15} className="mt-0.5 shrink-0 text-arc" aria-hidden="true" />
          <span>Edit custom code on your PC</span>
        </div>
      )}

      <div className="rounded-control border border-line bg-surface-2/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <Switch
              checked={enabled}
              disabled={locked}
              onChange={toggleEnabled}
              label="Use custom code"
              description="Render this widget with your own HTML and CSS."
            />
          </div>
          {saving && (
            <span
              role="status"
              className="shrink-0 rounded-full border border-line bg-surface-1 px-2 py-0.5 text-[11px] font-medium text-text-2"
            >
              Saving…
            </span>
          )}
        </div>

        <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px] font-medium text-text-3">
          <ShieldCheck size={14} className="shrink-0 text-arc" aria-hidden="true" />
          <span>No scripts · HTML and CSS only in an isolated frame.</span>
        </p>
      </div>

      {!enabled && (
        <div
          data-code-empty-state="true"
          className="rounded-control border border-dashed border-line bg-surface-2/30 px-3 py-3 text-[12.5px] text-text-3"
        >
          {isRemote
            ? 'Custom code is turned off for this widget.'
            : 'Turn on Use custom code to write custom HTML, CSS, and variables for this widget.'}
        </div>
      )}

      {validationError && (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 rounded-control border border-danger/45 bg-danger/10 px-2.5 py-2 text-[12px] font-medium text-danger"
        >
          <Warning size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words">
            {formatWidgetCodeError(validationError)}
          </span>
        </p>
      )}

      {showEditorBody && (
        <>
          <div
            role="tablist"
            aria-label="Custom code sections"
            className="grid grid-cols-3 gap-1 rounded-control border border-line bg-surface-2 p-1"
          >
            {SUB_TABS.map((t) => {
              const selected = subTab === t
              const label =
                t === 'html'
                  ? 'HTML'
                  : t === 'css'
                    ? 'CSS'
                    : fields.length > 0
                      ? `Fields (${fields.length})`
                      : 'Fields'
              const hasErr =
                (t === 'html' && (htmlTooLong || Boolean(htmlSpecificError))) ||
                (t === 'css' && Boolean(cssError)) ||
                (t === 'fields' && Boolean(fieldsSpecificError))
              return (
                <button
                  key={t}
                  id={`${tabPrefix}-${t}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={panelId}
                  tabIndex={selected ? 0 : -1}
                  data-code-subtab={t}
                  onClick={() => setSubTab(t)}
                  onKeyDown={(e) => handleSubTabKeyDown(e, t)}
                  className={cx(
                    'inline-flex items-center justify-center gap-1.5 rounded-[7px] px-2 text-[12px] font-semibold transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    compact ? 'min-h-[40px]' : 'min-h-[32px] py-1',
                    selected ? 'bg-surface-1 text-text shadow-xs' : 'text-text-3 hover:text-text-2',
                  )}
                >
                  <span className="truncate">{label}</span>
                  {hasErr && (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger"
                      aria-hidden="true"
                    />
                  )}
                </button>
              )
            })}
          </div>

          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={`${tabPrefix}-${subTab}`}
            className="flex flex-col gap-3"
          >
            {subTab === 'html' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-wide text-text-3">
                      Variables
                    </span>
                    <button
                      type="button"
                      aria-expanded={showEventVars}
                      onClick={() => setShowEventVars((v) => !v)}
                      className={cx(
                        'text-[11.5px] font-medium text-arc hover:underline focus-visible:outline-none focus-visible:underline',
                        compact && 'inline-flex min-h-[40px] items-center px-1',
                      )}
                    >
                      {showEventVars ? 'Hide event tokens' : 'Event tokens'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5" data-variable-chips="true">
                    {widgetOnlyVars.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        disabled={locked}
                        aria-label={`Insert {${tok}}`}
                        onClick={() => insertIntoHtml(tok)}
                        className={cx(
                          'max-w-full truncate rounded-full border border-line bg-surface-1 px-2 font-mono text-[11.5px] font-medium text-text hover:border-arc hover:text-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
                          compact ? 'inline-flex min-h-[40px] items-center py-1.5' : 'py-0.5',
                        )}
                      >
                        {`{${tok}}`}
                      </button>
                    ))}
                    {visibleFields.map((f, idx) => (
                      <button
                        key={`field:${idx}:${f.key}`}
                        type="button"
                        disabled={locked}
                        aria-label={`Insert {${f.key}}`}
                        onClick={() => insertIntoHtml(f.key)}
                        className={cx(
                          'max-w-full truncate rounded-full border border-accent-line bg-accent-soft px-2 font-mono text-[11.5px] font-semibold text-text hover:border-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
                          compact ? 'inline-flex min-h-[40px] items-center py-1.5' : 'py-0.5',
                        )}
                      >
                        {`{${f.key}}`}
                      </button>
                    ))}
                    {showEventVars &&
                      extraKnownVars.map((tok) => (
                        <button
                          key={`known:${tok}`}
                          type="button"
                          disabled={locked}
                          aria-label={`Insert {${tok}}`}
                          onClick={() => insertIntoHtml(tok)}
                          className={cx(
                            'max-w-full truncate rounded-full border border-line/70 bg-surface-2 px-2 font-mono text-[11px] text-text-2 hover:border-arc hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
                            compact ? 'inline-flex min-h-[40px] items-center py-1.5' : 'py-0.5',
                          )}
                        >
                          {`{${tok}}`}
                        </button>
                      ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={htmlId} className="fc-label">
                      HTML
                    </label>
                    <span className="font-mono text-[11.5px] text-text-3 tabular-nums">
                      {htmlCharCount}/{MAX_CUSTOM_HTML}
                    </span>
                  </div>
                  <Textarea
                    id={htmlId}
                    ref={htmlRef}
                    rows={7}
                    spellCheck={false}
                    readOnly={locked}
                    disabled={locked}
                    value={html}
                    aria-invalid={htmlTooLong || Boolean(htmlSpecificError) || undefined}
                    aria-describedby={
                      (htmlTooLong || htmlSpecificError) && validationError ? errorId : undefined
                    }
                    onChange={(e) => patchCustom({ html: e.target.value }, { merge: true })}
                    className={cx(
                      'font-mono text-[12.5px] leading-relaxed',
                      (htmlTooLong || htmlSpecificError) && 'border-danger',
                    )}
                    placeholder={starterHtmlFor(widget.kind)}
                  />
                </div>
              </>
            )}

            {subTab === 'css' && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={cssId} className="fc-label">
                    CSS
                  </label>
                  <span className="font-mono text-[11.5px] text-text-3 tabular-nums">
                    {Array.from(css).length}/{MAX_CSS}
                  </span>
                </div>
                {fields.length > 0 && (
                  <p className="min-w-0 break-words text-[11.5px] text-text-3">
                    Field variables:{' '}
                    <span className="break-all font-mono text-text-2">
                      {fields.map((f) => `--field-${f.key}`).join(', ')}
                    </span>
                  </p>
                )}
                <Textarea
                  id={cssId}
                  rows={8}
                  spellCheck={false}
                  readOnly={locked}
                  disabled={locked}
                  value={css}
                  aria-invalid={Boolean(cssError) || undefined}
                  aria-describedby={cssError && validationError ? errorId : undefined}
                  onChange={(e) => patchCustom({ css: e.target.value }, { merge: true })}
                  className={cx(
                    'font-mono text-[12.5px] leading-relaxed',
                    cssError && 'border-danger',
                  )}
                  placeholder={STARTER_CSS}
                />
              </div>
            )}

            {subTab === 'fields' && (
              <CustomFieldsSection
                compact
                touchTargets={compact}
                disabled={locked}
                fields={fields}
                values={fieldValues}
                reservedKeys={WIDGET_BUILTIN_VARS[widget.kind]}
                onChange={(nextFields, nextValues, opts) =>
                  patchCustom({ fields: nextFields, field_values: nextValues }, opts)
                }
                onInsertToken={
                  locked
                    ? undefined
                    : (key) => {
                        insertIntoHtml(key)
                        setSubTab('html')
                      }
                }
              />
            )}
          </div>

          {!isRemote && enabled && (
            <div className="flex flex-col gap-2.5 rounded-control border border-line bg-surface-2/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal size={14} className="text-text-2" aria-hidden="true" />
                  <h4 className="text-[12.5px] font-bold text-text">Test preview values</h4>
                </div>
                {testVars && (
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setManualState({ widgetId: widget.id, keys: EMPTY_DERIVED_KEYS })
                      onChangeTestVars(null)
                    }}
                    className={cx(
                      'text-[11.5px] font-semibold text-arc hover:underline focus-visible:outline-none focus-visible:underline',
                      compact && 'inline-flex min-h-[40px] items-center px-1',
                    )}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {specs.map((spec) => {
                  const val = effectiveTestVars[spec.key] ?? spec.sample
                  const inputId = `${tabPrefix}-test-${spec.key}`
                  if (spec.kind === 'number') {
                    const numVal = parsePreviewNumber(val, 0)
                    const min = spec.min ?? 0
                    const max = Math.max(spec.max ?? 1000, numVal)
                    return (
                      <div key={spec.key} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={inputId}
                            className="text-[11.5px] font-medium text-text-2"
                          >
                            {spec.label}{' '}
                            <code className="font-mono text-[10.5px] text-text-3">
                              {`{${spec.key}}`}
                            </code>
                          </label>
                          <input
                            type="number"
                            aria-label={`${spec.label} value`}
                            value={Number.isFinite(numVal) ? numVal : 0}
                            disabled={locked}
                            onChange={(e) => updateTestValue(spec.key, e.target.value)}
                            className={cx(
                              'w-20 rounded border border-line bg-surface-1 px-1.5 text-right font-mono text-text tabular-nums focus-visible:border-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                              compact ? 'h-10 text-[13px]' : 'h-7 text-[11.5px]',
                            )}
                          />
                        </div>
                        <input
                          id={inputId}
                          type="range"
                          min={min}
                          max={max}
                          step={spec.step ?? 1}
                          disabled={locked}
                          value={Math.min(
                            max,
                            Math.max(min, Number.isFinite(numVal) ? numVal : min),
                          )}
                          onChange={(e) => updateTestValue(spec.key, e.target.value)}
                          className="w-full accent-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                        />
                      </div>
                    )
                  }
                  if (spec.kind === 'toggle') {
                    return (
                      <label
                        key={spec.key}
                        htmlFor={inputId}
                        className={cx(
                          'flex items-center justify-between gap-2 text-[12px] text-text-2',
                          compact && 'min-h-[40px]',
                        )}
                      >
                        <span>
                          {spec.label}{' '}
                          <code className="font-mono text-[10.5px] text-text-3">
                            {`{${spec.key}}`}
                          </code>
                        </span>
                        <input
                          id={inputId}
                          type="checkbox"
                          disabled={locked}
                          checked={val === 'true'}
                          onChange={(e) =>
                            updateTestValue(spec.key, e.target.checked ? 'true' : 'false')
                          }
                          className="h-4 w-4 accent-arc"
                        />
                      </label>
                    )
                  }
                  return (
                    <div key={spec.key} className="flex flex-col gap-1">
                      <label htmlFor={inputId} className="text-[11.5px] font-medium text-text-2">
                        {spec.label}{' '}
                        <code className="font-mono text-[10.5px] text-text-3">{`{${spec.key}}`}</code>
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        disabled={locked}
                        value={val}
                        onChange={(e) => updateTestValue(spec.key, e.target.value)}
                        className={cx(
                          'w-full rounded-control border border-line bg-surface-1 px-2.5 text-text focus-visible:border-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                          compact ? 'h-10 text-[13px]' : 'h-8 text-[12px]',
                        )}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
