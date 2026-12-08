// Per-widget Style tab panel: Theme style, Font, Text size, ALL CAPS, Colour popovers,
// Corner roundness, Reset, Apply to all unlocked widgets, and Save as my theme.

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, Plus, X } from '@phosphor-icons/react'
import {
  describeError,
  isColor,
  isFontFamily,
  validateDesign,
  type Widget,
  type WidgetDesign,
  type WidgetStyle,
} from '@ferrocast/api'
import {
  WIDGET_STYLE_FONT_SIZE_MAX,
  WIDGET_STYLE_FONT_SIZE_MIN,
  WIDGET_STYLE_PALETTE,
  WIDGET_STYLE_RADIUS_MAX,
  WIDGET_STYLE_RADIUS_MIN,
  WIDGET_THEME_STYLE_OPTIONS,
  applyUserWidgetDesign,
  applyWidgetStylePatch,
  applyWidgetThemeStyleOption,
  buildWidgetThemeDesign,
  formatWidgetStyleColor,
  inspectWidgetStyle,
  isMainSceneStyledKind,
  parseWidgetStyleColor,
  resetWidgetStyleToTheme,
  resolveWidgetStyleValues,
  type WidgetStyleColorKey,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs'
import { fontStack } from '@ferrocast/overlays'
import {
  Badge,
  Button,
  Dialog,
  Field,
  IconButton,
  Input,
  PopoverSurface,
  Select,
  Switch,
  cx,
  toast,
} from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { FontPicker } from '../design/FontPicker'
import { BoundedNumberInput } from './BoundedNumberInput'

const QUICK_FONTS = [
  'Hanken Grotesk',
  'Space Grotesk',
  'Poppins',
  'Bebas Neue',
  'JetBrains Mono',
] as const

interface ColorFieldSpec {
  readonly key: WidgetStyleColorKey
  readonly label: string
  readonly spanFull?: boolean
}

const COLOR_SPECS: readonly ColorFieldSpec[] = [
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
  { key: 'accent', label: 'Accent (bar)' },
  { key: 'background', label: 'Background' },
  { key: 'track', label: 'Track', spanFull: true },
]

const CHECKERBOARD_BG = [
  'linear-gradient(45deg, rgb(128 128 128 / 0.18) 25%, transparent 25%)',
  'linear-gradient(-45deg, rgb(128 128 128 / 0.18) 25%, transparent 25%)',
  'linear-gradient(45deg, transparent 75%, rgb(128 128 128 / 0.18) 75%)',
  'linear-gradient(-45deg, transparent 75%, rgb(128 128 128 / 0.18) 75%)',
].join(', ')

function relativeLuminance(hex6: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex6.trim())
  if (!m) return 0
  const raw = m[1]!
  const channels = [0, 2, 4].map((idx) => {
    const c = parseInt(raw.slice(idx, idx + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function isQuickFont(font: string): boolean {
  return (QUICK_FONTS as readonly string[]).includes(font)
}

function StyleSliderRow({
  id,
  label,
  rangeLabel,
  value,
  min,
  max,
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
  disabled?: boolean | undefined
  compact?: boolean | undefined
  onSliderChange: (next: number, merge: boolean) => void
  onNumberCommit: (next: number) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-text-2">
          {label}
        </label>
        <span className="font-mono text-[11.5px] text-text-3 tabular-nums">{rangeLabel}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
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
          style={{ width: '4rem' }}
          className={cx('shrink-0 text-center font-mono tabular-nums', compact && 'min-h-10')}
        />
      </div>
    </div>
  )
}

function ColorSwatchTile({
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
        <span className="block truncate text-[12.5px] font-semibold leading-tight text-text">
          {spec.label}
        </span>
        <span className="block truncate font-mono text-[10.5px] tracking-tight text-text-3 tabular-nums">
          {readout}
        </span>
      </span>
    </button>
  )
}

export interface WidgetStylePanelProps {
  w: Widget
  disabled?: boolean | undefined
  compact?: boolean | undefined
  userThemes?: readonly WidgetDesign[] | undefined
  onChange: (w: Widget, opts?: { merge?: boolean }) => void
  onApplyToAll?: (() => void) | undefined
  onThemeSaved?: ((d: WidgetDesign) => void) | undefined
}

export function WidgetStylePanel({
  w,
  disabled = false,
  compact = false,
  userThemes,
  onChange,
  onApplyToAll,
  onThemeSaved,
}: WidgetStylePanelProps) {
  const client = useLive((s) => s.conn?.client ?? null)
  const canSaveTheme = typeof client?.createDesign === 'function'
  const [localThemes, setLocalThemes] = useState<WidgetDesign[]>([])
  const themesList = userThemes ?? localThemes

  useEffect(() => {
    if (userThemes !== undefined) return
    setLocalThemes([])
    if (typeof client?.designs !== 'function') return
    let active = true
    void client
      .designs('widget')
      .then((list) => {
        if (!active) return
        const fetched = list.filter((d): d is WidgetDesign => d.kind === 'widget' && !d.built_in)
        setLocalThemes((prev) => {
          const fetchedIds = new Set(fetched.map((d) => d.id))
          const pendingSaved = prev.filter((d) => !fetchedIds.has(d.id))
          return [...pendingSaved, ...fetched]
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [client, userThemes])

  const baseId = useId()
  const [fontTrayOpen, setFontTrayOpen] = useState(false)
  const [customFontDraft, setCustomFontDraft] = useState('')
  const [customFontError, setCustomFontError] = useState<string | null>(null)

  const [openColorKey, setOpenColorKey] = useState<WidgetStyleColorKey | null>(null)
  const [hexDraft, setHexDraft] = useState('')
  const [hexError, setHexError] = useState<string | null>(null)
  const swatchRefs = useRef<Partial<Record<WidgetStyleColorKey, HTMLButtonElement | null>>>({})

  const [saveOpen, setSaveOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setOpenColorKey(null)
    setHexError(null)
    setCustomFontError(null)
  }, [w.id])

  useEffect(() => {
    if (!disabled) return
    setOpenColorKey(null)
    setFontTrayOpen(false)
    setSaveOpen(false)
  }, [disabled])

  const resolved = useMemo(() => resolveWidgetStyleValues(w), [w])
  const inspection = useMemo(() => inspectWidgetStyle(w, themesList), [w, themesList])

  useEffect(() => {
    if (!openColorKey) return
    setHexDraft(resolved[openColorKey])
    setHexError(null)
  }, [openColorKey, resolved])

  if (!isMainSceneStyledKind(w.kind)) return null

  const updateStyle = (
    patch: Partial<Record<keyof WidgetStyle, WidgetStyle[keyof WidgetStyle] | undefined>>,
    opts?: { merge?: boolean },
  ) => {
    if (disabled) return
    onChange(applyWidgetStylePatch(w, patch), opts)
  }

  const handleThemeSelect = (value: string) => {
    if (disabled || value === 'custom') return
    if (value.startsWith('design:')) {
      const id = value.slice('design:'.length)
      const design = themesList.find((d) => d.id === id)
      if (design) onChange(applyUserWidgetDesign(w, design))
      return
    }
    onChange(applyWidgetThemeStyleOption(w, value as WidgetThemeStyleOption['id'] | ''))
  }

  const applyColorHexOpacity = (key: WidgetStyleColorKey, hex6: string, opacity: number, merge: boolean) => {
    const formatted = formatWidgetStyleColor(hex6, opacity)
    if (!formatted) return
    updateStyle({ [key]: formatted }, merge ? { merge: true } : undefined)
  }

  const commitHexDraft = (key: WidgetStyleColorKey, raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) {
      setHexDraft(resolved[key])
      setHexError(null)
      return
    }
    const normalizedCandidate =
      trimmed.toLowerCase() === 'transparent'
        ? 'transparent'
        : trimmed.startsWith('#')
          ? trimmed.toLowerCase()
          : `#${trimmed.toLowerCase()}`
    if (!isColor(normalizedCandidate)) {
      setHexError('Use #rgb, #rrggbb, #rrggbbaa, or transparent.')
      return
    }
    setHexError(null)
    updateStyle({ [key]: normalizedCandidate })
  }

  const commitCustomFont = () => {
    const trimmed = customFontDraft.trim()
    if (!trimmed) return
    if (!isFontFamily(trimmed)) {
      setCustomFontError('Use letters, digits, spaces, and hyphens (up to 60 characters).')
      return
    }
    setCustomFontError(null)
    updateStyle({ font: trimmed })
    setCustomFontDraft('')
  }

  const handleSaveTheme = async () => {
    if (!client?.createDesign || saving) return
    const trimmed = saveName.trim()
    if (!trimmed) {
      setSaveError('Give your theme a name.')
      return
    }
    const candidate = buildWidgetThemeDesign(trimmed, w)
    const err = validateDesign(candidate)
    if (err) {
      setSaveError(err)
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const created = (await client.createDesign(candidate)) as WidgetDesign
      if (userThemes === undefined) {
        setLocalThemes((prev) => [created, ...prev.filter((d) => d.id !== created.id)])
      }
      onThemeSaved?.(created)
      onChange(applyUserWidgetDesign(w, created))
      toast({ tone: 'ok', message: `Saved "${created.name}".` })
      setSaveOpen(false)
      setSaveName('')
    } catch (e) {
      const d = describeError(e)
      setSaveError(d.hint ? `${d.message} ${d.hint}` : d.message)
    } finally {
      setSaving(false)
    }
  }

  const activeColorSpec = openColorKey ? COLOR_SPECS.find((c) => c.key === openColorKey) ?? null : null
  const activeColorValue = openColorKey ? resolved[openColorKey] : '#ffffff'
  const activeParsed = parseWidgetStyleColor(activeColorValue)
  const customFontActive = !isQuickFont(resolved.font)

  return (
    <div className="flex flex-col gap-4">
      <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${baseId}-theme-style`} className="text-sm font-medium text-text">
              Theme style
            </label>
            {inspection.customized && (
              <Badge tone="accent" className="py-0 text-[11px]">
                Custom
              </Badge>
            )}
          </div>
          <Select
            id={`${baseId}-theme-style`}
            value={inspection.selection}
            onChange={(e) => handleThemeSelect(e.target.value)}
            className={compact ? 'min-h-10' : undefined}
          >
            {inspection.customized && (
              <option value="custom" disabled>
                Custom
              </option>
            )}
            <option value="">Default</option>
            {WIDGET_THEME_STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
            {themesList.length > 0 && (
              <optgroup label="My themes">
                {themesList.map((d) => (
                  <option key={d.id} value={`design:${d.id}`}>
                    {d.name}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </div>

        <div className="flex flex-col gap-1.5" role="group" aria-label="Font">
          <span className="text-[13px] font-medium text-text-2">Font</span>
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_FONTS.map((family) => {
              const active = resolved.font === family
              return (
                <button
                  key={family}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateStyle({ font: family })}
                  style={{ fontFamily: fontStack(family) }}
                  className={cx(
                    'fc-press flex min-h-10 min-w-0 items-center truncate rounded-control border px-2.5 py-1.5 text-left text-[12.5px] font-semibold transition-colors',
                    'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                    active
                      ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                      : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
                  )}
                >
                  <span className="truncate">{family}</span>
                </button>
              )
            })}
            <button
              type="button"
              aria-expanded={fontTrayOpen}
              title={customFontActive ? `Your font: ${resolved.font}` : 'Choose another font'}
              onClick={() => setFontTrayOpen((v) => !v)}
              className={cx(
                'fc-press flex min-h-10 min-w-0 flex-col justify-center rounded-control border px-2.5 py-1 text-left transition-colors',
                'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                customFontActive || fontTrayOpen
                  ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                  : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
              )}
            >
              {customFontActive ? (
                <>
                  <span className="text-[10px] leading-tight font-medium text-text-3">
                    + Your font
                  </span>
                  <span className="block w-full truncate text-[12px] leading-tight font-semibold text-text">
                    {resolved.font}
                  </span>
                </>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1 text-[12.5px] font-semibold">
                  <Plus size={13} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">Your font</span>
                </span>
              )}
            </button>
          </div>
          {fontTrayOpen && (
            <div className="mt-1 flex flex-col gap-3 rounded-control border border-line bg-inset p-2.5">
              <FontPicker
                value={resolved.font}
                sample="Abc 123"
                shownElsewhere={QUICK_FONTS}
                onPick={(family) => updateStyle({ font: family })}
              />
              <Field label="Custom font name" error={customFontError}>
                {(p) => (
                  <div className="flex gap-1.5">
                    <Input
                      {...p}
                      value={customFontDraft}
                      placeholder={resolved.font}
                      maxLength={60}
                      onChange={(e) => {
                        setCustomFontDraft(e.target.value)
                        setCustomFontError(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitCustomFont()
                        }
                      }}
                      className={compact ? 'min-h-10' : undefined}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={commitCustomFont}
                      className={compact ? 'min-h-10 shrink-0' : 'shrink-0'}
                    >
                      Use
                    </Button>
                  </div>
                )}
              </Field>
            </div>
          )}
        </div>

        <StyleSliderRow
          id={`${baseId}-font-size`}
          label="Text size"
          rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
          value={resolved.font_size}
          min={WIDGET_STYLE_FONT_SIZE_MIN}
          max={WIDGET_STYLE_FONT_SIZE_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => updateStyle({ font_size: next }, { merge })}
          onNumberCommit={(next) => updateStyle({ font_size: next })}
        />

        <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-inset px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-text">ALL CAPS</div>
            <div className="text-[12px] text-text-3">
              {w.kind === 'goal'
                ? 'Uppercase goal title and numbers'
                : 'Uppercase widget titles and headings'}
            </div>
          </div>
          <Switch
            label="ALL CAPS"
            hideLabel
            checked={resolved.uppercase}
            disabled={disabled}
            onChange={(uppercase) => updateStyle({ uppercase })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-text-2">Colours</span>
          <div className="grid grid-cols-2 gap-2">
            {COLOR_SPECS.map((spec) => (
              <ColorSwatchTile
                key={spec.key}
                spec={spec}
                value={resolved[spec.key]}
                active={openColorKey === spec.key}
                disabled={disabled}
                compact={compact}
                buttonRef={(el) => {
                  swatchRefs.current[spec.key] = el
                }}
                onClick={() =>
                  setOpenColorKey((prev) => (prev === spec.key ? null : spec.key))
                }
              />
            ))}
          </div>
        </div>

        <StyleSliderRow
          id={`${baseId}-radius`}
          label="Corner roundness"
          rangeLabel={`${WIDGET_STYLE_RADIUS_MIN} - ${WIDGET_STYLE_RADIUS_MAX} px`}
          value={resolved.radius}
          min={WIDGET_STYLE_RADIUS_MIN}
          max={WIDGET_STYLE_RADIUS_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => updateStyle({ radius: next }, { merge })}
          onNumberCommit={(next) => updateStyle({ radius: next })}
        />
      </fieldset>

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className={cx('grid gap-2', onApplyToAll ? 'grid-cols-2' : 'grid-cols-1')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || (!inspection.customized && inspection.selection === '')}
            onClick={() => onChange(resetWidgetStyleToTheme(w))}
            className={cx('min-w-0 px-2 text-[12px] whitespace-normal leading-tight', compact && 'min-h-10')}
          >
            Reset to theme
          </Button>
          {onApplyToAll && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={onApplyToAll}
              className={cx('min-w-0 px-2 text-[12px] whitespace-normal leading-tight', compact && 'min-h-10')}
            >
              Apply to all widgets
            </Button>
          )}
        </div>
        {canSaveTheme && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={disabled}
            onClick={() => {
              setSaveError(null)
              setSaveName('')
              setSaveOpen(true)
            }}
            className={cx('w-full', compact && 'min-h-10')}
          >
            Save as my theme
          </Button>
        )}
      </div>

      {activeColorSpec && (
        <PopoverSurface
          open={true}
          onClose={() => setOpenColorKey(null)}
          anchorEl={swatchRefs.current[activeColorSpec.key] ?? null}
          placement="bottom"
          align="end"
          gap={8}
          focusOnOpen="first"
          role="dialog"
          aria-label={`${activeColorSpec.label} colour`}
          className="flex w-[min(17.5rem,calc(100vw-24px))] flex-col gap-3 rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-text">
              {activeColorSpec.label} colour
            </span>
            <IconButton
              size="sm"
              label="Close colour picker"
              onClick={() => setOpenColorKey(null)}
              className="min-h-8 min-w-8"
            >
              <X size={14} />
            </IconButton>
          </div>

          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Colour palette">
            {WIDGET_STYLE_PALETTE.map((hex) => {
              const selected = !activeParsed.isTransparent && activeParsed.hex === hex
              const checkColor = relativeLuminance(hex) > 0.36 ? '#0f172a' : '#ffffff'
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Select colour ${hex}`}
                  aria-pressed={selected}
                  onClick={() => {
                    const nextOpacity = activeParsed.opacity === 0 ? 100 : activeParsed.opacity
                    applyColorHexOpacity(activeColorSpec.key, hex, nextOpacity, false)
                  }}
                  style={{ backgroundColor: hex }}
                  className={cx(
                    'fc-press flex h-8 w-full items-center justify-center rounded-[7px] border transition-transform',
                    'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    selected
                      ? 'scale-[1.03] border-accent ring-2 ring-accent/50'
                      : 'border-line-strong hover:scale-[1.03]',
                  )}
                >
                  {selected && (
                    <Check size={14} weight="bold" style={{ color: checkColor }} aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={`${activeColorSpec.label} native colour picker`}
              value={activeParsed.hex}
              onChange={(e) => {
                const nextOpacity = activeParsed.opacity === 0 ? 100 : activeParsed.opacity
                applyColorHexOpacity(activeColorSpec.key, e.target.value, nextOpacity, true)
              }}
              className="h-9 w-10 shrink-0 cursor-pointer rounded-[7px] border border-line bg-inset p-0.5"
            />
            <Input
              aria-label={`${activeColorSpec.label} hex colour`}
              value={hexDraft}
              aria-invalid={hexError ? true : undefined}
              onChange={(e) => {
                const val = e.target.value
                setHexDraft(val)
                const norm =
                  val.trim().toLowerCase() === 'transparent'
                    ? 'transparent'
                    : val.trim().startsWith('#')
                      ? val.trim().toLowerCase()
                      : `#${val.trim().toLowerCase()}`
                if (isColor(norm)) {
                  setHexError(null)
                  updateStyle({ [activeColorSpec.key]: norm }, { merge: true })
                }
              }}
              onBlur={() => commitHexDraft(activeColorSpec.key, hexDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitHexDraft(activeColorSpec.key, hexDraft)
                }
              }}
              className="h-9 min-w-0 flex-1 font-mono text-[13px]"
            />
          </div>
          {hexError && (
            <p role="alert" className="m-0 text-[12px] text-danger">
              {hexError}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-[12px]">
              <label htmlFor={`${baseId}-color-opacity`} className="font-medium text-text-2">
                Opacity
              </label>
              <span className="font-mono text-text-3 tabular-nums">{activeParsed.opacity}%</span>
            </div>
            <input
              id={`${baseId}-color-opacity`}
              type="range"
              min={0}
              max={100}
              value={activeParsed.opacity}
              onChange={(e) =>
                applyColorHexOpacity(
                  activeColorSpec.key,
                  activeParsed.hex,
                  Number(e.target.value),
                  true,
                )
              }
              className={compact ? 'min-h-10 w-full' : 'h-7 w-full'}
            />
          </div>
        </PopoverSurface>
      )}

      <Dialog
        open={saveOpen}
        onClose={() => {
          if (!saving) setSaveOpen(false)
        }}
        size="sm"
        title="Save as my theme"
        description="Save these colours, font, and corner radius to reuse on any widget."
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => setSaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={`${baseId}-save-theme-form`}
              variant="primary"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save theme'}
            </Button>
          </>
        }
      >
        <form
          id={`${baseId}-save-theme-form`}
          onSubmit={(e) => {
            e.preventDefault()
            void handleSaveTheme()
          }}
        >
          <Field label="Theme name" error={saveError}>
            {(p) => (
              <Input
                {...p}
                data-autofocus
                value={saveName}
                maxLength={60}
                placeholder="e.g. Sunset glass"
                disabled={saving}
                onChange={(e) => {
                  setSaveName(e.target.value)
                  setSaveError(null)
                }}
              />
            )}
          </Field>
        </form>
      </Dialog>
    </div>
  )
}
