// Shared primitive controls, labels, and colour/font helpers for WidgetStylePanel.

import { useEffect, useState, type ReactNode } from 'react'
import { CaretDown, CaretRight } from '@phosphor-icons/react'
import { isFontFamily, type WidgetAnim, type WidgetShadow } from '@ferrocast/api'
import { parseWidgetStyleColor, type WidgetStyleColorKey } from '@ferrocast/designs/widget-themes'
import { BUNDLED_FONTS, FONT_GROUPS } from '@ferrocast/overlays'
import { Button, Field, Input, Select, cx } from '@ferrocast/ui'
import { BoundedNumberInput } from './BoundedNumberInput'

export const QUICK_FONTS = [
  'Hanken Grotesk',
  'Space Grotesk',
  'Bricolage Grotesque',
  'Bebas Neue',
  'JetBrains Mono',
] as const

export const ANIM_LABEL: Readonly<Record<WidgetAnim, string>> = {
  none: 'None',
  fade: 'Fade',
  slide_up: 'Slide up',
  slide_down: 'Slide down',
  slide_left: 'Slide left',
  slide_right: 'Slide right',
  pop: 'Pop',
  zoom: 'Zoom',
}

export const SHADOW_LABEL: Readonly<Record<WidgetShadow, string>> = {
  none: 'None',
  soft: 'Soft',
  strong: 'Strong',
}

export type StyleSectionId = 'text' | 'colours' | 'box' | 'bar' | 'motion'

export interface ColorFieldSpec {
  readonly key: WidgetStyleColorKey
  readonly label: string
  readonly spanFull?: boolean
}

export const EXTRA_COLOR_SPECS: readonly ColorFieldSpec[] = [
  { key: 'title_color', label: 'Title' },
  { key: 'value_color', label: 'Numbers' },
  { key: 'border', label: 'Border' },
  { key: 'shadow_color', label: 'Shadow' },
  { key: 'outline', label: 'Outline' },
]

export const LIVE_HEX_RE = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/

export const CHECKERBOARD_BG = [
  'linear-gradient(45deg, rgb(128 128 128 / 0.18) 25%, transparent 25%)',
  'linear-gradient(-45deg, rgb(128 128 128 / 0.18) 25%, transparent 25%)',
  'linear-gradient(45deg, transparent 75%, rgb(128 128 128 / 0.18) 75%)',
  'linear-gradient(-45deg, transparent 75%, rgb(128 128 128 / 0.18) 75%)',
].join(', ')

export function relativeLuminance(hex6: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex6.trim())
  if (!m) return 0
  const raw = m[1]!
  const channels = [0, 2, 4].map((idx) => {
    const c = parseInt(raw.slice(idx, idx + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

const CUSTOM_FONT_OPT = '__custom__'
const KNOWN_PICKER_FONTS: ReadonlySet<string> = new Set([
  ...BUNDLED_FONTS,
  ...FONT_GROUPS.flatMap((g) => g.fonts),
])

export function isQuickFont(font: string): boolean {
  return (QUICK_FONTS as readonly string[]).includes(font)
}

export function CustomFontField({
  label,
  ariaLabel,
  placeholder,
  compact,
  onCommit,
}: {
  label: string
  ariaLabel?: string | undefined
  placeholder: string
  compact?: boolean | undefined
  onCommit: (family: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const trimmed = draft.trim()
    if (!trimmed) return
    if (!isFontFamily(trimmed)) {
      setError('Use letters, digits, spaces, and hyphens (up to 60 characters).')
      return
    }
    setError(null)
    onCommit(trimmed)
    setDraft('')
  }

  return (
    <Field label={label} error={error}>
      {(p) => (
        <div className="flex gap-1.5">
          <Input
            {...p}
            aria-label={ariaLabel}
            value={draft}
            placeholder={placeholder}
            maxLength={60}
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                submit()
              }
            }}
            className={compact ? 'min-h-10' : undefined}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={submit}
            className={compact ? 'min-h-10 shrink-0' : 'shrink-0'}
          >
            Use
          </Button>
        </div>
      )}
    </Field>
  )
}

export function StyleSection({
  id,
  title,
  open,
  compact,
  onToggle,
  children,
}: {
  id: string
  title: string
  open: boolean
  compact?: boolean | undefined
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className="rounded-control border border-line bg-inset/45">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={cx(
          'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] font-semibold text-text transition-colors hover:bg-surface-2/60',
          'rounded-control focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
          compact && 'min-h-10',
        )}
      >
        <span>{title}</span>
        {open ? (
          <CaretDown size={14} className="shrink-0 text-text-2" aria-hidden="true" />
        ) : (
          <CaretRight size={14} className="shrink-0 text-text-2" aria-hidden="true" />
        )}
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {children}
        </div>
      )}
    </section>
  )
}

export function StyleSliderRow({
  id,
  label,
  rangeLabel,
  value,
  min,
  max,
  step = 1,
  disabled,
  compact,
  onSliderChange,
  onNumberCommit,
}: {
  id: string
  label: string
  rangeLabel: string
  value: number
  min: number
  max: number
  step?: number | undefined
  disabled?: boolean | undefined
  compact?: boolean | undefined
  onSliderChange: (next: number, merge: boolean) => void
  onNumberCommit: (next: number) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[12.5px] font-medium text-text-2">
          {label}
        </label>
        <span className="font-mono text-[11px] text-text-3 tabular-nums">{rangeLabel}</span>
      </div>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onSliderChange(Number(e.target.value), true)}
          className={cx('min-w-0 flex-1', compact ? 'min-h-10' : 'h-7')}
        />
        <BoundedNumberInput
          aria-label={`${label} value`}
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onCommit={onNumberCommit}
          style={{ width: '4.5rem' }}
          className={cx(
            'shrink-0 px-1.5 text-center font-mono tabular-nums',
            compact && 'min-h-10',
          )}
        />
      </div>
    </div>
  )
}

export function ColorSwatchTile({
  spec,
  value,
  active,
  disabled,
  compact,
  buttonRef,
  onClick,
}: {
  spec: ColorFieldSpec
  value: string
  active: boolean
  disabled?: boolean | undefined
  compact?: boolean | undefined
  buttonRef: (el: HTMLButtonElement | null) => void
  onClick: () => void
}) {
  const parsed = parseWidgetStyleColor(value)
  const readout = parsed.isTransparent ? 'transparent · 0%' : `${parsed.hex} · ${parsed.opacity}%`

  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={active}
      onClick={onClick}
      className={cx(
        'fc-press flex min-w-0 items-center gap-2 rounded-control border px-2 py-1.5 text-left transition-colors',
        'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        compact && 'min-h-11',
        spec.spanFull && 'col-span-2',
        active
          ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)]'
          : 'border-line bg-inset hover:border-line-strong',
      )}
    >
      <span
        aria-hidden="true"
        className="relative size-6 shrink-0 overflow-hidden rounded-[6px] border border-line-strong"
        style={{
          backgroundImage: CHECKERBOARD_BG,
          backgroundSize: '8px 8px',
          backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
        }}
      >
        <span className="absolute inset-0 block" style={{ backgroundColor: value }} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] leading-tight font-semibold text-text">
          {spec.label}
        </span>
        <span className="block truncate font-mono text-[10.5px] tracking-tight text-text-3 tabular-nums">
          {readout}
        </span>
      </span>
    </button>
  )
}

export function FontRoleSelect({
  id,
  label,
  defaultLabel,
  overrideValue,
  placeholder,
  compact,
  onChange,
}: {
  id: string
  label: string
  defaultLabel: string
  overrideValue: string | undefined
  placeholder: string
  compact?: boolean | undefined
  onChange: (next: string | undefined) => void
}) {
  const [customOpen, setCustomOpen] = useState(false)
  const hasCustom = Boolean(overrideValue && !KNOWN_PICKER_FONTS.has(overrideValue))

  useEffect(() => {
    setCustomOpen(false)
  }, [overrideValue])

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[12px] font-medium text-text-2">
          {label}
        </label>
        <Select
          id={id}
          value={customOpen ? CUSTOM_FONT_OPT : (overrideValue ?? '')}
          onChange={(e) => {
            const val = e.target.value
            if (val === CUSTOM_FONT_OPT) {
              setCustomOpen(true)
              return
            }
            setCustomOpen(false)
            onChange(val || undefined)
          }}
          className={compact ? 'min-h-10' : 'h-8 text-[13px]'}
        >
          <option value="">{defaultLabel}</option>
          <optgroup label="Bundled">
            {BUNDLED_FONTS.map((family) => (
              <option key={family} value={family}>
                {family}
              </option>
            ))}
          </optgroup>
          {FONT_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.fonts.map((family) => (
                <option key={family} value={family}>
                  {family}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="Custom">
            {hasCustom && overrideValue && <option value={overrideValue}>{overrideValue}</option>}
            <option value={CUSTOM_FONT_OPT}>Custom font…</option>
          </optgroup>
        </Select>
      </div>
      {customOpen && (
        <div className="rounded-control border border-line bg-surface-1 p-2">
          <CustomFontField
            label="Custom font name"
            ariaLabel={`${label} custom font name`}
            placeholder={placeholder}
            compact={compact}
            onCommit={(family) => {
              setCustomOpen(false)
              onChange(family)
            }}
          />
        </div>
      )}
    </div>
  )
}
