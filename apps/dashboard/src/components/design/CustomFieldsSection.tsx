import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Plus, Trash } from '@phosphor-icons/react'
import {
  KNOWN_VARS,
  MAX_CUSTOM_FIELDS,
  isValidFieldKey,
  type CustomField,
  type CustomFieldKind,
  type CustomFieldValue,
} from '@ferrocast/api'
import { Button, Field, Input, Select, cx } from '@ferrocast/ui'

export const CUSTOM_FIELD_KIND_OPTIONS: { value: CustomFieldKind; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'color', label: 'Colour' },
  { value: 'toggle', label: 'Toggle' },
  { value: 'select', label: 'Dropdown' },
]

export function replaceCustomFieldKind(prev: CustomField, kind: CustomFieldKind): CustomField {
  switch (kind) {
    case 'text':
      return { key: prev.key, label: prev.label, type: 'text', default: 'Label' }
    case 'number':
      return { key: prev.key, label: prev.label, type: 'number', default: 12, min: 0, max: 100 }
    case 'color':
      return { key: prev.key, label: prev.label, type: 'color', default: '#ffa424' }
    case 'toggle':
      return { key: prev.key, label: prev.label, type: 'toggle', default: true }
    case 'select':
      return {
        key: prev.key,
        label: prev.label,
        type: 'select',
        default: 'Option A',
        options: ['Option A', 'Option B'],
      }
  }
}

export interface CustomFieldsSectionProps {
  fields: CustomField[]
  values: Record<string, CustomFieldValue>
  reservedKeys?: readonly string[]
  disabled?: boolean
  compact?: boolean
  touchTargets?: boolean
  onChange: (
    nextFields: CustomField[],
    nextValues: Record<string, CustomFieldValue>,
    opts?: { merge?: boolean },
  ) => void
  onInsertToken?: ((key: string) => void) | undefined
}

/** Schema editor for custom template fields shared across alerts and scene widgets. */
export function CustomFieldsSection({
  fields,
  values,
  reservedKeys,
  disabled = false,
  compact = false,
  touchTargets = false,
  onChange,
  onInsertToken,
}: CustomFieldsSectionProps) {
  const idPrefix = useId()
  const [selectDrafts, setSelectDrafts] = useState<Record<string, string>>({})
  const [keyDrafts, setKeyDrafts] = useState<Record<number, string>>({})
  const reservedSet = useMemo(() => new Set(reservedKeys ?? []), [reservedKeys])
  const fieldsSig = useMemo(() => JSON.stringify(fields), [fields])
  const emittedFieldsSigRef = useRef(fieldsSig)

  useEffect(() => {
    if (fieldsSig !== emittedFieldsSigRef.current) {
      emittedFieldsSigRef.current = fieldsSig
      setSelectDrafts({})
      setKeyDrafts({})
    }
  }, [fieldsSig])

  const emitChange = (
    nextFields: CustomField[],
    nextValues: Record<string, CustomFieldValue>,
    opts?: { merge?: boolean },
  ) => {
    emittedFieldsSigRef.current = JSON.stringify(nextFields)
    onChange(nextFields, nextValues, opts)
  }

  const addField = () => {
    if (disabled || fields.length >= MAX_CUSTOM_FIELDS) return
    let idx = fields.length + 1
    let key = `custom_${idx}`
    const existing = new Set(fields.map((f) => f.key))
    while (
      existing.has(key) ||
      (KNOWN_VARS as readonly string[]).includes(key) ||
      reservedSet.has(key)
    ) {
      idx += 1
      key = `custom_${idx}`
    }
    const nextField: CustomField = {
      key,
      label: `Custom ${idx}`,
      type: 'text',
      default: 'Value',
    }
    emitChange([...fields, nextField], { ...values, [key]: nextField.default }, { merge: false })
  }

  const updateField = (idx: number, patch: Partial<CustomField>, opts?: { merge?: boolean }) => {
    if (disabled) return
    const prev = fields[idx]
    if (!prev) return
    const updated: CustomField = { ...prev, ...patch }
    const nextFields = fields.map((f, i) => (i === idx ? updated : f))
    const nextValues = { ...values }
    const nextKey = patch.key
    if (nextKey !== undefined && fields.some((f, i) => i !== idx && f.key === nextKey)) {
      setKeyDrafts((d) => ({ ...d, [idx]: nextKey }))
      return
    }
    if (nextKey !== undefined) {
      setKeyDrafts((d) => {
        if (Object.keys(d).length === 0) return d
        return {}
      })
    }
    if (nextKey !== undefined && nextKey !== prev.key) {
      const oldVal = nextValues[prev.key]
      delete nextValues[prev.key]
      if (oldVal !== undefined) nextValues[nextKey] = oldVal
      setSelectDrafts((d) => {
        if (!(prev.key in d)) return d
        const copy = { ...d }
        copy[nextKey] = copy[prev.key]!
        delete copy[prev.key]
        return copy
      })
    }
    if (patch.type !== undefined && patch.type !== prev.type) {
      nextValues[updated.key] = updated.default
    }
    emitChange(nextFields, nextValues, opts)
  }

  const removeField = (idx: number) => {
    if (disabled) return
    const prev = fields[idx]
    if (!prev) return
    const nextValues = { ...values }
    delete nextValues[prev.key]
    setKeyDrafts({})
    setSelectDrafts((d) => {
      if (!(prev.key in d)) return d
      const copy = { ...d }
      delete copy[prev.key]
      return copy
    })
    emitChange(
      fields.filter((_, i) => i !== idx),
      nextValues,
      { merge: false },
    )
  }

  const setFieldValue = (key: string, val: CustomFieldValue, opts?: { merge?: boolean }) => {
    if (disabled) return
    emitChange(fields, { ...values, [key]: val }, opts)
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-bold text-text">Field schema</h3>
          <p className="text-[12px] text-text-3">
            Use <code className="font-mono">{'{key}'}</code> in HTML or{' '}
            <code className="font-mono">--field-key</code> in CSS.
          </p>
        </div>
        <Button
          size="sm"
          icon={<Plus size={14} />}
          disabled={disabled || fields.length >= MAX_CUSTOM_FIELDS}
          onClick={addField}
        >
          Add field
        </Button>
      </div>

      {fields.length === 0 ? (
        <p className="rounded-control border border-dashed border-line px-3 py-2.5 text-[12.5px] text-text-3">
          No schema fields yet. Add fields for clean colour, number, toggle, or text tokens.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {fields.map((f, idx) => {
            const keyValid = isValidFieldKey(f.key, reservedSet)
            const currentVal = Object.prototype.hasOwnProperty.call(values, f.key)
              ? (values[f.key] as CustomFieldValue)
              : f.default
            const fkId = `${idPrefix}-fk-${idx}`
            const flId = `${idPrefix}-fl-${idx}`
            const foId = `${idPrefix}-fo-${idx}`
            const fvId = `${idPrefix}-fv-${idx}`

            return (
              <div
                key={idx}
                data-schema-field={f.key}
                className={cx(
                  '@container flex flex-col gap-2 rounded-control border border-line bg-surface-1',
                  compact ? 'p-2.5' : 'gap-2.5 p-3',
                )}
              >
                <div
                  className={cx(
                    'grid grid-cols-1 gap-2',
                    compact
                      ? '@sm:grid-cols-2'
                      : '@lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(11.5rem,1.25fr)]',
                  )}
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor={fkId} className="text-[12px] font-semibold text-text-2">
                      Key
                    </label>
                    <Input
                      id={fkId}
                      value={keyDrafts[idx] ?? f.key}
                      disabled={disabled}
                      aria-invalid={!keyValid || keyDrafts[idx] !== undefined || undefined}
                      onChange={(e) => updateField(idx, { key: e.target.value }, { merge: true })}
                      onBlur={() =>
                        setKeyDrafts((d) => {
                          if (!(idx in d)) return d
                          const copy = { ...d }
                          delete copy[idx]
                          return copy
                        })
                      }
                      className="font-mono text-[12.5px]"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <label htmlFor={flId} className="text-[12px] font-semibold text-text-2">
                      Label
                    </label>
                    <Input
                      id={flId}
                      value={f.label}
                      maxLength={80}
                      disabled={disabled}
                      onChange={(e) => updateField(idx, { label: e.target.value }, { merge: true })}
                    />
                  </div>
                  <div
                    className={cx('flex min-w-0 items-end gap-1.5', compact && '@sm:col-span-2')}
                  >
                    <Field label="Type" className="min-w-0 flex-1">
                      {(p) => (
                        <Select
                          {...p}
                          value={f.type}
                          disabled={disabled}
                          onChange={(e) => {
                            const k = e.target.value as CustomFieldKind
                            const nextFields = fields.map((item, j) =>
                              j === idx ? replaceCustomFieldKind(item, k) : item,
                            )
                            const nextValues = {
                              ...values,
                              [f.key]: nextFields[idx]!.default,
                            }
                            setSelectDrafts((d) => {
                              if (!(f.key in d)) return d
                              const copy = { ...d }
                              delete copy[f.key]
                              return copy
                            })
                            emitChange(nextFields, nextValues, { merge: false })
                          }}
                        >
                          {CUSTOM_FIELD_KIND_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Remove field ${f.label || f.key}`}
                      onClick={() => removeField(idx)}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line text-icon hover:border-danger/60 hover:text-danger focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45"
                    >
                      <Trash size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {keyDrafts[idx] !== undefined && (
                  <p className="break-words text-[12px] font-medium text-danger" role="alert">
                    Another field already uses the key “{keyDrafts[idx]}”. Pick a different one;
                    this field keeps “{f.key}” until you do.
                  </p>
                )}
                {!keyValid && (
                  <p className="break-words text-[12px] font-medium text-danger" role="alert">
                    Keys use lowercase letters, numbers, and underscores, and cannot match built-in
                    tokens.
                  </p>
                )}

                {f.type === 'select' && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor={foId} className="text-[12px] font-semibold text-text-2">
                      Options (comma separated)
                    </label>
                    <Input
                      id={foId}
                      disabled={disabled}
                      value={selectDrafts[f.key] ?? (f.options ?? []).join(', ')}
                      onChange={(e) => {
                        const raw = e.target.value
                        setSelectDrafts((d) => ({ ...d, [f.key]: raw }))
                        const parsed = Array.from(
                          new Set(
                            raw
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          ),
                        )
                        if (parsed.length > 0) {
                          const nextDefault = parsed.includes(String(f.default))
                            ? f.default
                            : parsed[0]!
                          const nextFields = fields.map((item, j) =>
                            j === idx ? { ...item, options: parsed, default: nextDefault } : item,
                          )
                          const nextValues = { ...values }
                          if (!parsed.includes(String(currentVal))) {
                            nextValues[f.key] = parsed[0]!
                          }
                          emitChange(nextFields, nextValues, { merge: true })
                        }
                      }}
                      onBlur={() =>
                        setSelectDrafts((d) => {
                          if (!(f.key in d)) return d
                          const copy = { ...d }
                          delete copy[f.key]
                          return copy
                        })
                      }
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
                  <div className="flex min-w-0 basis-full flex-wrap items-center gap-2 sm:flex-1 sm:basis-auto">
                    {f.type === 'toggle' ? (
                      <label
                        htmlFor={fvId}
                        className={cx(
                          'inline-flex items-center gap-2 text-[12px] font-semibold text-text-2',
                          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                          touchTargets && 'min-h-[40px] pr-2',
                        )}
                      >
                        <span>Value</span>
                        <input
                          id={fvId}
                          type="checkbox"
                          disabled={disabled}
                          checked={Boolean(currentVal)}
                          onChange={(e) => setFieldValue(f.key, e.target.checked, { merge: false })}
                          className="h-4 w-4 accent-accent"
                        />
                      </label>
                    ) : (
                      <>
                        <label htmlFor={fvId} className="text-[12px] font-semibold text-text-2">
                          Value
                        </label>
                        {f.type === 'color' ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              disabled={disabled}
                              aria-label={`${f.label || f.key} colour picker`}
                              value={
                                /^#[0-9a-fA-F]{6}$/.test(String(currentVal))
                                  ? String(currentVal)
                                  : '#ffa424'
                              }
                              onChange={(e) =>
                                setFieldValue(f.key, e.target.value, { merge: true })
                              }
                              className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent p-0.5 disabled:opacity-45"
                            />
                            <Input
                              id={fvId}
                              disabled={disabled}
                              value={String(currentVal)}
                              onChange={(e) =>
                                setFieldValue(f.key, e.target.value, { merge: true })
                              }
                              className="w-28 font-mono text-[12.5px]"
                            />
                          </div>
                        ) : f.type === 'select' ? (
                          <Select
                            id={fvId}
                            disabled={disabled}
                            value={String(currentVal)}
                            onChange={(e) => setFieldValue(f.key, e.target.value, { merge: false })}
                          >
                            {(f.options ?? []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </Select>
                        ) : f.type === 'number' ? (
                          <Input
                            id={fvId}
                            type="number"
                            disabled={disabled}
                            value={Number(currentVal)}
                            min={f.min ?? undefined}
                            max={f.max ?? undefined}
                            onChange={(e) => {
                              const n = Number(e.target.value)
                              if (Number.isFinite(n)) setFieldValue(f.key, n, { merge: true })
                            }}
                            className="w-28 font-mono text-[13px] tabular-nums"
                          />
                        ) : (
                          <Input
                            id={fvId}
                            disabled={disabled}
                            value={String(currentVal)}
                            onChange={(e) => setFieldValue(f.key, e.target.value, { merge: true })}
                            className="min-w-0 flex-1"
                          />
                        )}
                      </>
                    )}
                  </div>
                  {onInsertToken && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onInsertToken(f.key)}
                      className={cx(
                        'max-w-full truncate rounded-full border border-accent-line bg-accent-soft px-2.5 font-mono text-[11.5px] font-semibold text-text hover:border-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
                        touchTargets ? 'inline-flex min-h-[40px] items-center py-1.5' : 'py-0.5',
                      )}
                    >
                      Insert {`{${f.key}}`}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
