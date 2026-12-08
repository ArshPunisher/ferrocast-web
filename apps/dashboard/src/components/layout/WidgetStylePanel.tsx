// Per-widget Style tab panel: Theme style, collapsible Text/Colours/Box/Bar/Motion sections,
// sparse override updates, colour popovers, and sticky Reset / Apply to all / Save footer.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  Check,
  Play,
  Plus,
  X,
} from '@phosphor-icons/react'
import {
  describeError,
  isColor,
  isFontFamily,
  validateDesign,
  type Widget,
  type WidgetAnim,
  type WidgetDesign,
  type WidgetShadow,
  type WidgetStyle,
} from '@ferrocast/api'
import {
  WIDGET_ANIMS,
  WIDGET_SHADOWS,
  WIDGET_STYLE_ANIM_MS_MAX,
  WIDGET_STYLE_ANIM_MS_MIN,
  WIDGET_STYLE_BAR_HEIGHT_MAX,
  WIDGET_STYLE_BAR_HEIGHT_MIN,
  WIDGET_STYLE_BORDER_WIDTH_MAX,
  WIDGET_STYLE_BORDER_WIDTH_MIN,
  WIDGET_STYLE_FONT_SIZE_MAX,
  WIDGET_STYLE_FONT_SIZE_MIN,
  WIDGET_STYLE_OUTLINE_WIDTH_MAX,
  WIDGET_STYLE_OUTLINE_WIDTH_MIN,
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
  resolveWidgetStyle,
  resolveWidgetStyleValues,
  widgetStyleSupportsGoalBar,
  widgetStyleSupportsTitleValue,
  widgetStyleSupportsUppercase,
  widgetStyleUsesAccent,
  widgetStyleUsesMuted,
  type MainSceneStyledKind,
  type WidgetStyleColorKey,
  type WidgetThemeStyleOption,
} from '@ferrocast/designs'
import { BUNDLED_FONTS, FONT_GROUPS, fontStack } from '@ferrocast/overlays'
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
  'Bricolage Grotesque',
  'Bebas Neue',
  'JetBrains Mono',
] as const

const ANIM_LABEL: Readonly<Record<WidgetAnim, string>> = {
  none: 'None',
  fade: 'Fade',
  slide_up: 'Slide up',
  slide_down: 'Slide down',
  slide_left: 'Slide left',
  slide_right: 'Slide right',
  pop: 'Pop',
  zoom: 'Zoom',
}

const SHADOW_LABEL: Readonly<Record<WidgetShadow, string>> = {
  none: 'None',
  soft: 'Soft',
  strong: 'Strong',
}

type StyleSectionId = 'text' | 'colours' | 'box' | 'bar' | 'motion'

interface ColorFieldSpec {
  readonly key: WidgetStyleColorKey
  readonly label: string
  readonly spanFull?: boolean
}

const EXTRA_COLOR_SPECS: readonly ColorFieldSpec[] = [
  { key: 'title_color', label: 'Title' },
  { key: 'value_color', label: 'Numbers' },
  { key: 'border', label: 'Border' },
  { key: 'shadow_color', label: 'Shadow' },
  { key: 'outline', label: 'Outline' },
]

const LIVE_HEX_RE = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/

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

const CUSTOM_FONT_OPT = '__custom__'
const KNOWN_PICKER_FONTS: ReadonlySet<string> = new Set([
  ...BUNDLED_FONTS,
  ...FONT_GROUPS.flatMap((g) => g.fonts),
])

function isQuickFont(font: string): boolean {
  return (QUICK_FONTS as readonly string[]).includes(font)
}

function CustomFontField({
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

function StyleSection({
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

function StyleSliderRow({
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
        <span className="block truncate text-[12px] font-semibold leading-tight text-text">
          {spec.label}
        </span>
        <span className="block truncate font-mono text-[10.5px] tracking-tight text-text-3 tabular-nums">
          {readout}
        </span>
      </span>
    </button>
  )
}

function FontRoleSelect({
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

export interface WidgetStylePanelProps {
  w: Widget
  disabled?: boolean | undefined
  compact?: boolean | undefined
  userThemes?: readonly WidgetDesign[] | undefined
  onChange: (w: Widget, opts?: { merge?: boolean }) => void
  onApplyToAll?: (() => void) | undefined
  onThemeSaved?: ((d: WidgetDesign) => void) | undefined
  onPreviewMotion?: (() => void) | undefined
}

export function WidgetStylePanel({
  w,
  disabled = false,
  compact = false,
  userThemes,
  onChange,
  onApplyToAll,
  onThemeSaved,
  onPreviewMotion,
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
  const [openSections, setOpenSections] = useState<Record<StyleSectionId, boolean>>({
    text: true,
    colours: true,
    box: false,
    bar: false,
    motion: false,
  })
  const toggleSection = (section: StyleSectionId) =>
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }))

  const [fontTrayOpen, setFontTrayOpen] = useState(false)

  const [openColorKey, setOpenColorKey] = useState<WidgetStyleColorKey | null>(null)
  const [hexDraft, setHexDraft] = useState('')
  const [hexError, setHexError] = useState<string | null>(null)
  const hexFocusedRef = useRef(false)
  const prevColorKeyRef = useRef<WidgetStyleColorKey | null>(null)
  const swatchRefs = useRef<Partial<Record<WidgetStyleColorKey, HTMLButtonElement | null>>>({})

  const [saveOpen, setSaveOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setOpenColorKey(null)
    setHexError(null)
    hexFocusedRef.current = false
  }, [w.id])

  useEffect(() => {
    if (!disabled) return
    setOpenColorKey(null)
    setFontTrayOpen(false)
    setSaveOpen(false)
    hexFocusedRef.current = false
  }, [disabled])

  const resolved = useMemo(() => resolveWidgetStyleValues(w), [w])
  const inspection = useMemo(() => inspectWidgetStyle(w, themesList), [w, themesList])

  useEffect(() => {
    const keyChanged = openColorKey !== prevColorKeyRef.current
    prevColorKeyRef.current = openColorKey
    if (!openColorKey) {
      hexFocusedRef.current = false
      return
    }
    if (keyChanged) hexFocusedRef.current = false
    if (!hexFocusedRef.current || keyChanged) {
      setHexDraft(resolved[openColorKey])
      setHexError(null)
    }
  }, [openColorKey, resolved])

  const styledWidget = isMainSceneStyledKind(w.kind)
    ? (w as Extract<Widget, { kind: MainSceneStyledKind }>)
    : null
  const styleCfg = styledWidget?.config.style
  const currentVariant = styleCfg?.variant
  const titleDefaultFont = useMemo(() => {
    if (!styledWidget) return 'Bricolage Grotesque'
    const baseStyle = styleCfg ? { ...styleCfg } : undefined
    if (baseStyle) delete baseStyle.title_font
    return resolveWidgetStyle(styledWidget.kind, styledWidget.config.theme, baseStyle).title_font
  }, [styledWidget, styleCfg])
  const valueDefaultFont = useMemo(() => {
    if (!styledWidget) return 'Hanken Grotesk'
    const baseStyle = styleCfg ? { ...styleCfg } : undefined
    if (baseStyle) delete baseStyle.value_font
    return resolveWidgetStyle(styledWidget.kind, styledWidget.config.theme, baseStyle).value_font
  }, [styledWidget, styleCfg])

  const baseColorSpecs = useMemo<readonly ColorFieldSpec[]>(() => {
    if (!styledWidget) return []
    const specs: ColorFieldSpec[] = [{ key: 'text', label: 'Text' }]
    if (widgetStyleUsesMuted(styledWidget.kind, currentVariant)) {
      specs.push({ key: 'muted', label: 'Muted text' })
    }
    if (widgetStyleUsesAccent(styledWidget.kind, currentVariant)) {
      specs.push({
        key: 'accent',
        label: styledWidget.kind === 'goal' ? 'Accent (bar)' : 'Accent',
      })
    }
    specs.push({ key: 'background', label: 'Background' })
    if (widgetStyleSupportsGoalBar(styledWidget.kind)) {
      specs.push({ key: 'track', label: 'Track', spanFull: true })
    }
    return specs
  }, [styledWidget, currentVariant])

  if (!styledWidget) return null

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

  const applyColorHexOpacity = (
    key: WidgetStyleColorKey,
    hex6: string,
    opacity: number,
    merge: boolean,
  ) => {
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
    setHexDraft(normalizedCandidate)
  }

  const closeColorPicker = (restoreFocus: boolean) => {
    const target = openColorKey ? swatchRefs.current[openColorKey] : null
    setOpenColorKey(null)
    if (restoreFocus && target?.isConnected) {
      target.focus({ preventScroll: true })
    }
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

  const allColorSpecs: readonly ColorFieldSpec[] = [...baseColorSpecs, ...EXTRA_COLOR_SPECS]
  const activeColorSpec = openColorKey
    ? (allColorSpecs.find((c) => c.key === openColorKey) ?? null)
    : null
  const activeColorValue = openColorKey ? resolved[openColorKey] : '#ffffff'
  const activeParsed = parseWidgetStyleColor(activeColorValue)
  const customFontActive = !isQuickFont(resolved.font)
  const supportsGoalBar = widgetStyleSupportsGoalBar(w.kind)
  const supportsTitleValue = widgetStyleSupportsTitleValue(w.kind)
  const supportsUppercase = widgetStyleSupportsUppercase(w.kind)
  const footerBtnHeight = compact ? 'h-10' : 'h-8'

  return (
    <div className="flex flex-col gap-3">
      <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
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

        <StyleSection
          id={`${baseId}-sec-text`}
          title="Text"
          open={openSections.text}
          compact={compact}
          onToggle={() => toggleSection('text')}
        >
          <div className="flex flex-col gap-1.5" role="group" aria-label="Font">
            <span className="text-[12.5px] font-medium text-text-2">Font</span>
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
                      'fc-press flex min-h-9 min-w-0 items-center truncate rounded-control border px-2 py-1 text-left text-[12px] font-semibold transition-colors',
                      'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                      compact && 'min-h-10',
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
                  'fc-press flex min-h-9 min-w-0 flex-col justify-center rounded-control border px-2 py-1 text-left transition-colors',
                  'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                  compact && 'min-h-10',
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
                    <span className="block w-full truncate text-[11.5px] leading-tight font-semibold text-text">
                      {resolved.font}
                    </span>
                  </>
                ) : (
                  <span className="inline-flex min-w-0 items-center gap-1 text-[12px] font-semibold">
                    <Plus size={13} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">Your font</span>
                  </span>
                )}
              </button>
            </div>
            {fontTrayOpen && (
              <div className="mt-1 flex flex-col gap-3 rounded-control border border-line bg-surface-1 p-2.5">
                <FontPicker
                  value={resolved.font}
                  sample="Abc 123"
                  shownElsewhere={QUICK_FONTS}
                  onPick={(family) => updateStyle({ font: family })}
                />
                <CustomFontField
                  key={w.id}
                  label="Custom font name"
                  placeholder={resolved.font}
                  compact={compact}
                  onCommit={(family) => updateStyle({ font: family })}
                />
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
            onNumberCommit={(next) => updateStyle({ font_size: next }, { merge: true })}
          />

          {supportsUppercase && (
            <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-1/60 px-2.5 py-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-text">ALL CAPS</div>
                <div className="text-[11.5px] text-text-3">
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
          )}

          {supportsTitleValue && (
            <>
              <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
                <span className="text-[12px] font-semibold text-text">Title</span>
                <FontRoleSelect
                  key={`${w.id}-title`}
                  id={`${baseId}-title-font`}
                  label="Title font"
                  defaultLabel={`Match widget font (${titleDefaultFont})`}
                  overrideValue={styleCfg?.title_font}
                  placeholder={titleDefaultFont}
                  compact={compact}
                  onChange={(title_font) => updateStyle({ title_font })}
                />
                <ColorSwatchTile
                  spec={{ key: 'title_color', label: 'Title' }}
                  value={resolved.title_color}
                  active={openColorKey === 'title_color'}
                  disabled={disabled}
                  compact={compact}
                  buttonRef={(el) => {
                    swatchRefs.current.title_color = el
                  }}
                  onClick={() =>
                    setOpenColorKey((prev) => (prev === 'title_color' ? null : 'title_color'))
                  }
                />
                <StyleSliderRow
                  id={`${baseId}-title-size`}
                  label="Title size"
                  rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
                  value={resolved.title_size}
                  min={WIDGET_STYLE_FONT_SIZE_MIN}
                  max={WIDGET_STYLE_FONT_SIZE_MAX}
                  disabled={disabled}
                  compact={compact}
                  onSliderChange={(next, merge) => updateStyle({ title_size: next }, { merge })}
                  onNumberCommit={(next) => updateStyle({ title_size: next }, { merge: true })}
                />
              </div>

              <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
                <span className="text-[12px] font-semibold text-text">Numbers</span>
                <FontRoleSelect
                  key={`${w.id}-value`}
                  id={`${baseId}-value-font`}
                  label="Numbers font"
                  defaultLabel={`Default (${valueDefaultFont})`}
                  overrideValue={styleCfg?.value_font}
                  placeholder={valueDefaultFont}
                  compact={compact}
                  onChange={(value_font) => updateStyle({ value_font })}
                />
                <ColorSwatchTile
                  spec={{ key: 'value_color', label: 'Numbers' }}
                  value={resolved.value_color}
                  active={openColorKey === 'value_color'}
                  disabled={disabled}
                  compact={compact}
                  buttonRef={(el) => {
                    swatchRefs.current.value_color = el
                  }}
                  onClick={() =>
                    setOpenColorKey((prev) => (prev === 'value_color' ? null : 'value_color'))
                  }
                />
                <StyleSliderRow
                  id={`${baseId}-value-size`}
                  label="Numbers size"
                  rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
                  value={resolved.value_size}
                  min={WIDGET_STYLE_FONT_SIZE_MIN}
                  max={WIDGET_STYLE_FONT_SIZE_MAX}
                  disabled={disabled}
                  compact={compact}
                  onSliderChange={(next, merge) => updateStyle({ value_size: next }, { merge })}
                  onNumberCommit={(next) => updateStyle({ value_size: next }, { merge: true })}
                />
              </div>
            </>
          )}
        </StyleSection>

        <StyleSection
          id={`${baseId}-sec-colours`}
          title="Colours"
          open={openSections.colours}
          compact={compact}
          onToggle={() => toggleSection('colours')}
        >
          <div className="grid grid-cols-2 gap-2">
            {baseColorSpecs.map((spec) => (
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
                onClick={() => setOpenColorKey((prev) => (prev === spec.key ? null : spec.key))}
              />
            ))}
          </div>
        </StyleSection>

        <StyleSection
          id={`${baseId}-sec-box`}
          title="Box"
          open={openSections.box}
          compact={compact}
          onToggle={() => toggleSection('box')}
        >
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
            onNumberCommit={(next) => updateStyle({ radius: next }, { merge: true })}
          />

          <StyleSliderRow
            id={`${baseId}-border-width`}
            label="Border width"
            rangeLabel={`${WIDGET_STYLE_BORDER_WIDTH_MIN} - ${WIDGET_STYLE_BORDER_WIDTH_MAX} px`}
            value={resolved.border_width}
            min={WIDGET_STYLE_BORDER_WIDTH_MIN}
            max={WIDGET_STYLE_BORDER_WIDTH_MAX}
            disabled={disabled}
            compact={compact}
            onSliderChange={(next, merge) => updateStyle({ border_width: next }, { merge })}
            onNumberCommit={(next) => updateStyle({ border_width: next }, { merge: true })}
          />

          <ColorSwatchTile
            spec={{ key: 'border', label: 'Border' }}
            value={resolved.border}
            active={openColorKey === 'border'}
            disabled={disabled}
            compact={compact}
            buttonRef={(el) => {
              swatchRefs.current.border = el
            }}
            onClick={() => setOpenColorKey((prev) => (prev === 'border' ? null : 'border'))}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-text-2">Shadow</span>
            <div role="group" aria-label="Shadow" className="grid grid-cols-3 gap-1.5">
              {WIDGET_SHADOWS.map((sh) => {
                const active = resolved.shadow === sh
                return (
                  <button
                    key={sh}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateStyle({ shadow: sh })}
                    className={cx(
                      'fc-press flex items-center justify-center rounded-control border px-2 py-1.5 text-[12px] font-semibold transition-colors',
                      'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      compact && 'min-h-10',
                      active
                        ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                        : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
                    )}
                  >
                    {SHADOW_LABEL[sh]}
                  </button>
                )
              })}
            </div>
          </div>

          <ColorSwatchTile
            spec={{ key: 'shadow_color', label: 'Shadow' }}
            value={resolved.shadow_color}
            active={openColorKey === 'shadow_color'}
            disabled={disabled}
            compact={compact}
            buttonRef={(el) => {
              swatchRefs.current.shadow_color = el
            }}
            onClick={() =>
              setOpenColorKey((prev) => (prev === 'shadow_color' ? null : 'shadow_color'))
            }
          />

          <StyleSliderRow
            id={`${baseId}-outline-width`}
            label="Outline width"
            rangeLabel={`${WIDGET_STYLE_OUTLINE_WIDTH_MIN} - ${WIDGET_STYLE_OUTLINE_WIDTH_MAX} px`}
            value={resolved.outline_width}
            min={WIDGET_STYLE_OUTLINE_WIDTH_MIN}
            max={WIDGET_STYLE_OUTLINE_WIDTH_MAX}
            disabled={disabled}
            compact={compact}
            onSliderChange={(next, merge) => updateStyle({ outline_width: next }, { merge })}
            onNumberCommit={(next) => updateStyle({ outline_width: next }, { merge: true })}
          />

          <ColorSwatchTile
            spec={{ key: 'outline', label: 'Outline' }}
            value={resolved.outline}
            active={openColorKey === 'outline'}
            disabled={disabled}
            compact={compact}
            buttonRef={(el) => {
              swatchRefs.current.outline = el
            }}
            onClick={() => setOpenColorKey((prev) => (prev === 'outline' ? null : 'outline'))}
          />
        </StyleSection>

        {supportsGoalBar && (
          <StyleSection
            id={`${baseId}-sec-bar`}
            title="Bar"
            open={openSections.bar}
            compact={compact}
            onToggle={() => toggleSection('bar')}
          >
            <StyleSliderRow
              id={`${baseId}-bar-height`}
              label="Bar height"
              rangeLabel={`${WIDGET_STYLE_BAR_HEIGHT_MIN} - ${WIDGET_STYLE_BAR_HEIGHT_MAX} px`}
              value={resolved.bar_height}
              min={WIDGET_STYLE_BAR_HEIGHT_MIN}
              max={WIDGET_STYLE_BAR_HEIGHT_MAX}
              disabled={disabled}
              compact={compact}
              onSliderChange={(next, merge) => updateStyle({ bar_height: next }, { merge })}
              onNumberCommit={(next) => updateStyle({ bar_height: next }, { merge: true })}
            />
          </StyleSection>
        )}

        <StyleSection
          id={`${baseId}-sec-motion`}
          title="Motion"
          open={openSections.motion}
          compact={compact}
          onToggle={() => toggleSection('motion')}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${baseId}-enter`} className="text-[12px] font-medium text-text-2">
                Enter
              </label>
              <Select
                id={`${baseId}-enter`}
                value={resolved.enter}
                onChange={(e) => updateStyle({ enter: e.target.value as WidgetAnim })}
                className={compact ? 'min-h-10' : 'h-8 text-[13px]'}
              >
                {WIDGET_ANIMS.map((a) => (
                  <option key={a} value={a}>
                    {ANIM_LABEL[a]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${baseId}-exit`} className="text-[12px] font-medium text-text-2">
                Exit
              </label>
              <Select
                id={`${baseId}-exit`}
                value={resolved.exit}
                onChange={(e) => updateStyle({ exit: e.target.value as WidgetAnim })}
                className={compact ? 'min-h-10' : 'h-8 text-[13px]'}
              >
                {WIDGET_ANIMS.map((a) => (
                  <option key={a} value={a}>
                    {ANIM_LABEL[a]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <StyleSliderRow
            id={`${baseId}-anim-ms`}
            label="Speed"
            rangeLabel={`${WIDGET_STYLE_ANIM_MS_MIN} - ${WIDGET_STYLE_ANIM_MS_MAX} ms`}
            value={resolved.anim_ms}
            min={WIDGET_STYLE_ANIM_MS_MIN}
            max={WIDGET_STYLE_ANIM_MS_MAX}
            step={50}
            disabled={disabled}
            compact={compact}
            onSliderChange={(next, merge) => updateStyle({ anim_ms: next }, { merge })}
            onNumberCommit={(next) => updateStyle({ anim_ms: next }, { merge: true })}
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Play size={14} weight="fill" aria-hidden="true" />}
            disabled={
              disabled ||
              !onPreviewMotion ||
              (resolved.enter === 'none' && resolved.exit === 'none')
            }
            onClick={onPreviewMotion}
            className={cx('w-full whitespace-nowrap', footerBtnHeight)}
          >
            Preview motion
          </Button>
        </StyleSection>
      </fieldset>

      <div className="sticky -bottom-3.5 z-10 -mx-3.5 -mb-3.5 flex flex-col gap-2 rounded-b-panel border-t border-line bg-surface-1 px-3.5 pt-3 pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<ArrowCounterClockwise size={14} aria-hidden="true" />}
            disabled={disabled || !inspection.hasOverrides}
            onClick={() => onChange(resetWidgetStyleToTheme(w))}
            className={cx('shrink-0 whitespace-nowrap px-2', footerBtnHeight)}
          >
            Reset
          </Button>
          {onApplyToAll && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={onApplyToAll}
              className={cx('shrink-0 whitespace-nowrap px-2.5', footerBtnHeight)}
            >
              Apply to all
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
            className={cx('w-full whitespace-nowrap', footerBtnHeight)}
          >
            Save as my theme
          </Button>
        )}
      </div>

      {activeColorSpec && (
        <PopoverSurface
          open={true}
          onClose={(reason) => closeColorPicker(reason === 'escape')}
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
              onClick={() => closeColorPicker(true)}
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
                    <Check
                      size={14}
                      weight="bold"
                      style={{ color: checkColor }}
                      aria-hidden="true"
                    />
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
              onFocus={() => {
                hexFocusedRef.current = true
              }}
              onChange={(e) => {
                const val = e.target.value
                setHexDraft(val)
                const trimmed = val.trim().toLowerCase()
                if (trimmed === 'transparent') {
                  setHexError(null)
                  updateStyle({ [activeColorSpec.key]: 'transparent' }, { merge: true })
                  return
                }
                const norm = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
                if (LIVE_HEX_RE.test(norm) && isColor(norm)) {
                  setHexError(null)
                  updateStyle({ [activeColorSpec.key]: norm }, { merge: true })
                }
              }}
              onBlur={() => {
                hexFocusedRef.current = false
                commitHexDraft(activeColorSpec.key, hexDraft)
              }}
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
        description="Save this Look, style variant, and customisations to reuse on any widget."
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
