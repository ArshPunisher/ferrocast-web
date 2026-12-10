// Per-widget Style tab panel: Theme style, collapsible Text/Colours/Box/Bar/Motion sections,
// sparse override updates, colour popovers, and sticky Reset / Apply to all / Save footer.

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import {
  describeError,
  isColor,
  validateDesign,
  type Widget,
  type WidgetDesign,
  type WidgetStyle,
} from '@ferrocast/api'
import {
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
} from '@ferrocast/designs/widget-themes'
import { Badge, Button, Select, cx, toast } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { WidgetStyleColorPopover } from './WidgetStyleColorPopover'
import {
  EXTRA_COLOR_SPECS,
  LIVE_HEX_RE,
  isQuickFont,
  type ColorFieldSpec,
  type StyleSectionId,
} from './WidgetStylePrimitives'
import { WidgetStyleSaveDialog } from './WidgetStyleSaveDialog'
import { WidgetStyleSections } from './WidgetStyleSections'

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

        <WidgetStyleSections
          w={w}
          baseId={baseId}
          disabled={disabled}
          compact={compact}
          openSections={openSections}
          onToggleSection={toggleSection}
          fontTrayOpen={fontTrayOpen}
          onToggleFontTray={() => setFontTrayOpen((v) => !v)}
          resolved={resolved}
          styleCfg={styleCfg}
          titleDefaultFont={titleDefaultFont}
          valueDefaultFont={valueDefaultFont}
          baseColorSpecs={baseColorSpecs}
          openColorKey={openColorKey}
          swatchRefs={swatchRefs}
          onToggleColorKey={(key) => setOpenColorKey((prev) => (prev === key ? null : key))}
          supportsGoalBar={supportsGoalBar}
          supportsTitleValue={supportsTitleValue}
          supportsUppercase={supportsUppercase}
          customFontActive={customFontActive}
          footerBtnHeight={footerBtnHeight}
          onUpdateStyle={updateStyle}
          onPreviewMotion={onPreviewMotion}
        />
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
            className={cx('shrink-0 px-2 whitespace-nowrap', footerBtnHeight)}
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
              className={cx('shrink-0 px-2.5 whitespace-nowrap', footerBtnHeight)}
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
        <WidgetStyleColorPopover
          spec={activeColorSpec}
          anchorEl={swatchRefs.current[activeColorSpec.key] ?? null}
          parsed={activeParsed}
          hexDraft={hexDraft}
          hexError={hexError}
          opacityInputId={`${baseId}-color-opacity`}
          compact={compact}
          onClose={closeColorPicker}
          onPalettePick={(hex, nextOpacity) =>
            applyColorHexOpacity(activeColorSpec.key, hex, nextOpacity, false)
          }
          onNativeColorChange={(hex, nextOpacity) =>
            applyColorHexOpacity(activeColorSpec.key, hex, nextOpacity, true)
          }
          onHexFocus={() => {
            hexFocusedRef.current = true
          }}
          onHexDraftChange={(val) => {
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
          onHexBlur={() => {
            hexFocusedRef.current = false
            commitHexDraft(activeColorSpec.key, hexDraft)
          }}
          onHexSubmit={() => commitHexDraft(activeColorSpec.key, hexDraft)}
          onOpacityChange={(nextOpacity) =>
            applyColorHexOpacity(activeColorSpec.key, activeParsed.hex, nextOpacity, true)
          }
        />
      )}

      <WidgetStyleSaveDialog
        open={saveOpen}
        saving={saving}
        saveName={saveName}
        saveError={saveError}
        formId={`${baseId}-save-theme-form`}
        onClose={() => setSaveOpen(false)}
        onSaveNameChange={(name) => {
          setSaveName(name)
          setSaveError(null)
        }}
        onSubmit={() => void handleSaveTheme()}
      />
    </div>
  )
}
