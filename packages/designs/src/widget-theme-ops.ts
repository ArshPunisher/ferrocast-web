// Sparse widget style inspection, patch, reset, apply-to-all, and user WidgetDesign helpers.

import { DEFAULT_THEME, type Widget, type WidgetDesign, type WidgetStyle } from '@ferrocast/api'
import {
  BASE_THEME_DEFAULTS,
  OVERRIDE_KEYS,
  VALID_VARIANT_RE,
  WIDGET_THEME_STYLE_OPTIONS,
  hasOwn,
  type MainSceneStyledKind,
  type WidgetStyleInspection,
  type WidgetStyleOverrideKey,
  type WidgetStyleSelection,
  type WidgetThemeId,
  type WidgetThemeStyleOption,
} from './widget-theme-types'
import {
  baseThemeForWidget,
  clampStyleInt,
  isMainSceneStyledWidget,
  optionForVariant,
  resolveWidgetStyle,
  resolvedStylesEqual,
  sanitizeWidgetStyle,
  styleValuesEqual,
  widgetStyleSupportsKey,
} from './widget-theme-resolve'

/** Applies a built-in widget theme style sparsely (only `variant`, no derived preset values). */
export function applyWidgetThemeStyleOption(
  w: Widget,
  optionId: WidgetThemeStyleOption['id'] | '',
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const rest = { ...w.config } as Record<string, unknown>
  // Replacing a widget's style with a user-chosen theme style makes it user-owned rather than a
  // branded built-in widget design, avoiding orphaned design_id/branded pairs (engine check_branding).
  delete rest.design_id
  delete rest.branded
  if (!optionId) {
    delete rest.style
    return { ...w, config: { ...rest, theme: DEFAULT_THEME } } as Widget
  }
  const opt = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === optionId)
  if (!opt) return w
  return {
    ...w,
    config: {
      ...rest,
      theme: opt.baseTheme,
      style: { variant: opt.variant },
    },
  } as Widget
}

const LEGACY_PRESET_MUTED: Readonly<
  Partial<
    Record<
      WidgetThemeStyleOption['variant'],
      Readonly<Partial<Record<MainSceneStyledKind, string>>>
    >
  >
> = {
  bold_streamer: {
    viewers: '#cbd5e1',
    goal: '#cbd5e1',
    label: '#cbd5e1',
    chat: '#cbd5e1',
    events: '#cbd5e1',
  },
  clean_glass: {
    events: '#334155',
  },
  solid_minimal: {
    events: '#cbd5e1',
  },
}

function isLegacyUntouchedPreset(
  kind: MainSceneStyledKind,
  baseOpt: WidgetThemeStyleOption | undefined,
  sanitized: WidgetStyle,
): boolean {
  if (!baseOpt) return false
  const legacyMuted = LEGACY_PRESET_MUTED[baseOpt.variant]?.[kind]
  if (!legacyMuted) return false
  const preset = baseOpt.styles[kind]
  const presetKeys = OVERRIDE_KEYS.filter((k) => preset[k] !== undefined)
  if (presetKeys.length === 0) return false
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (preset[key] === undefined) {
      if (val !== undefined) return false
      continue
    }
    if (val === undefined) return false
    if (key === 'muted') {
      if (
        !styleValuesEqual('muted', val, legacyMuted) &&
        !styleValuesEqual('muted', val, preset.muted)
      ) {
        return false
      }
    } else if (!styleValuesEqual(key, val, preset[key])) {
      return false
    }
  }
  return styleValuesEqual('muted', sanitized.muted, legacyMuted)
}

function pruneRedundantOverrides(
  kind: MainSceneStyledKind,
  look: WidgetThemeId,
  rawStyle: WidgetStyle | null | undefined,
  opts?: { readonly chatFontSize?: number | undefined },
): WidgetStyle {
  const sanitized = sanitizeWidgetStyle(rawStyle)
  if (!sanitized) return {}
  delete sanitized.brand
  const baseOpt = optionForVariant(sanitized.variant)
  if (isLegacyUntouchedPreset(kind, baseOpt, sanitized)) {
    return sanitized.variant ? { variant: sanitized.variant } : {}
  }

  const working: Record<string, unknown> = {}
  if (sanitized.variant) working.variant = sanitized.variant
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (val === undefined) continue
    if (!widgetStyleSupportsKey(kind, key, sanitized.variant)) continue
    working[key] = val
  }

  for (const key of [...OVERRIDE_KEYS].reverse()) {
    if (working[key] === undefined) continue
    const candidate = { ...working }
    delete candidate[key]
    const withKey = resolveWidgetStyle(kind, look, working as WidgetStyle, opts)
    const withoutKey = resolveWidgetStyle(kind, look, candidate as WidgetStyle, opts)
    if (resolvedStylesEqual(kind, withKey, withoutKey)) {
      delete working[key]
    }
  }
  return working as WidgetStyle
}

function extractSparseOverrides(
  kind: MainSceneStyledKind,
  look: WidgetThemeId,
  rawStyle: WidgetStyle | null | undefined,
  opts?: { readonly chatFontSize?: number | undefined },
): WidgetStyle {
  const pruned = pruneRedundantOverrides(kind, look, rawStyle, opts)
  const out: Record<string, unknown> = {}
  for (const key of OVERRIDE_KEYS) {
    if (pruned[key] !== undefined) out[key] = pruned[key]
  }
  return out as WidgetStyle
}

function designLook(
  design: WidgetDesign,
  matchingOpt: WidgetThemeStyleOption | undefined,
): WidgetThemeId {
  const cfg = design.content.config as { theme?: unknown } | undefined
  if (typeof cfg?.theme === 'string' && hasOwn(BASE_THEME_DEFAULTS, cfg.theme)) {
    return cfg.theme as WidgetThemeId
  }
  return matchingOpt?.baseTheme ?? DEFAULT_THEME
}

/** Inspects a widget's Look + `config.style` against built-in presets and user-saved widget themes. */
export function inspectWidgetStyle(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): WidgetStyleInspection {
  if (!isMainSceneStyledWidget(w)) {
    return {
      selection: '',
      customized: false,
      hasOverrides: false,
      baseOption: undefined,
      matchedDesign: undefined,
    }
  }
  const look = baseThemeForWidget(w)
  const chatFontSize = w.kind === 'chat' ? w.config.font_size : undefined
  const style = sanitizeWidgetStyle(w.config.style)
  const baseOption = optionForVariant(style?.variant)
  const overrides = extractSparseOverrides(w.kind, look, style, { chatFontSize })
  const hasOverrides = Object.keys(overrides).length > 0

  const rawDesignId = (w.config as { design_id?: unknown }).design_id
  const designId = typeof rawDesignId === 'string' && rawDesignId ? rawDesignId : undefined
  const matchedUser = designId
    ? userThemes.find((d) => d.kind === 'widget' && !d.built_in && d.id === designId)
    : undefined
  if (matchedUser) {
    return {
      selection: `design:${matchedUser.id}`,
      customized: false,
      hasOverrides,
      baseOption,
      matchedDesign: matchedUser,
    }
  }

  if (baseOption) {
    return {
      selection: hasOverrides ? 'custom' : baseOption.id,
      customized: hasOverrides,
      hasOverrides,
      baseOption,
      matchedDesign: undefined,
    }
  }

  const hasGalleryVariant = Boolean(style?.variant)
  if (!hasOverrides && !hasGalleryVariant) {
    return {
      selection: '',
      customized: false,
      hasOverrides: false,
      baseOption: undefined,
      matchedDesign: undefined,
    }
  }

  return {
    selection: 'custom',
    customized: true,
    hasOverrides: hasOverrides || hasGalleryVariant,
    baseOption: undefined,
    matchedDesign: undefined,
  }
}

/** Returns whether any `config.style` override key is active relative to its Look/variant preset. */
export function isWidgetStyleCustom(w: Widget, userThemes: readonly WidgetDesign[] = []): boolean {
  return inspectWidgetStyle(w, userThemes).customized
}

/** Returns the Style tab selector value (`''`, `builtin.*`, `design:*`, or `'custom'`). */
export function widgetStyleSelectionId(
  w: Widget,
  userThemes: readonly WidgetDesign[] = [],
): WidgetStyleSelection {
  return inspectWidgetStyle(w, userThemes).selection
}

/**
 * Applies a sparse partial style patch to a widget, preserving `variant`, stripping derived
 * preset copies and stale `brand` metadata, and validating every value within engine bounds.
 */
export function applyWidgetStylePatch(
  w: Widget,
  patch: Partial<Record<keyof WidgetStyle, WidgetStyle[keyof WidgetStyle] | undefined>>,
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.design_id
  delete restConfig.branded

  const look = baseThemeForWidget(w)
  const chatFontSize = w.kind === 'chat' ? w.config.font_size : undefined
  const curStyle = sanitizeWidgetStyle(w.config.style)
  const priorOverrides = extractSparseOverrides(w.kind, look, curStyle, { chatFontSize })

  const nextStyle: Record<string, unknown> = { ...priorOverrides }
  if (curStyle?.variant) nextStyle.variant = curStyle.variant

  for (const [key, raw] of Object.entries(patch)) {
    if (key === 'brand') continue
    if (raw === undefined) {
      delete nextStyle[key]
      continue
    }
    nextStyle[key] = raw
  }

  const sanitized = sanitizeWidgetStyle(nextStyle as WidgetStyle)
  if (!sanitized) {
    delete restConfig.style
    return { ...w, config: restConfig } as unknown as Widget
  }

  const pruned = pruneRedundantOverrides(w.kind, look, sanitized, { chatFontSize })
  if (Object.keys(pruned).length === 0) {
    delete restConfig.style
    return { ...w, config: restConfig } as unknown as Widget
  }
  return { ...w, config: { ...restConfig, style: pruned } } as unknown as Widget
}

/** Applies a user-saved `WidgetDesign` style, restoring Look + variant + sparse overrides and recording `config.design_id`. */
export function applyUserWidgetDesign(w: Widget, design: WidgetDesign): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const restConfig = { ...w.config } as Record<string, unknown>
  delete restConfig.branded
  const sanitized = sanitizeWidgetStyle(design.content.style)
  const matchingOpt = sanitized?.variant ? optionForVariant(sanitized.variant) : undefined
  const restoredTheme = designLook(design, matchingOpt)
  const designMeta = {
    design_id: design.id,
    ...(design.branded ? { branded: true } : {}),
  }

  if (!sanitized) {
    delete restConfig.style
    return {
      ...w,
      config: { ...restConfig, ...designMeta, theme: restoredTheme },
    } as unknown as Widget
  }
  delete sanitized.brand

  const filteredStyle: Record<string, unknown> = {}
  if (sanitized.variant) filteredStyle.variant = sanitized.variant
  for (const key of OVERRIDE_KEYS) {
    const val = sanitized[key]
    if (val === undefined) continue
    if (!widgetStyleSupportsKey(w.kind, key, sanitized.variant)) continue
    filteredStyle[key] = val
  }

  if (Object.keys(filteredStyle).length === 0) {
    delete restConfig.style
    return {
      ...w,
      config: { ...restConfig, ...designMeta, theme: restoredTheme },
    } as unknown as Widget
  }

  return {
    ...w,
    config: {
      ...restConfig,
      ...designMeta,
      theme: restoredTheme,
      style: filteredStyle as WidgetStyle,
    },
  } as unknown as Widget
}

/** Builds a valid `WidgetDesign` storing Look + variant + sparse overrides (never derived values). */
export function buildWidgetThemeDesign(name: string, w: Widget): WidgetDesign {
  const cleanName = Array.from(name.trim()).slice(0, 60).join('') || 'Custom style'
  const kind: Exclude<Widget['kind'], 'layer'> = w.kind === 'layer' ? 'goal' : w.kind
  const look = baseThemeForWidget(w)
  const rawConfig = { ...w.config, theme: look } as Record<string, unknown>
  delete rawConfig.style
  delete rawConfig.design_id
  delete rawConfig.branded
  delete rawConfig.custom

  const curStyle = isMainSceneStyledWidget(w) ? sanitizeWidgetStyle(w.config.style) : undefined
  const existingVariant =
    curStyle?.variant && VALID_VARIANT_RE.test(curStyle.variant) ? curStyle.variant : undefined
  const overrides = isMainSceneStyledWidget(w)
    ? extractSparseOverrides(w.kind, look, curStyle, {
        chatFontSize: w.kind === 'chat' ? w.config.font_size : undefined,
      })
    : {}
  const style =
    sanitizeWidgetStyle({
      ...(existingVariant ? { variant: existingVariant } : {}),
      ...overrides,
    }) ?? {}

  return {
    schema: 1,
    id: 'new',
    kind: 'widget',
    name: cleanName,
    description: '',
    tags: { style: 'minimal', motion: 'still' },
    pro: false,
    built_in: false,
    branded: false,
    origin: { type: 'scratch', from: null },
    content: {
      widget: kind,
      w: clampStyleInt(w.w, 40, 1920),
      h: clampStyleInt(w.h, 20, 1080),
      config: rawConfig,
      style,
    },
    created_at: 0,
    updated_at: 0,
  }
}

/** Deletes override keys only while preserving `config.theme` (Look) and `variant`. */
export function resetWidgetStyleToTheme(w: Widget): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  const rest = { ...w.config } as Record<string, unknown>
  delete rest.design_id
  delete rest.branded
  const variant =
    typeof w.config.style?.variant === 'string' && VALID_VARIANT_RE.test(w.config.style.variant)
      ? w.config.style.variant
      : undefined
  if (variant) {
    return {
      ...w,
      config: { ...rest, theme: baseThemeForWidget(w), style: { variant } },
    } as unknown as Widget
  }
  delete rest.style
  return {
    ...w,
    config: { ...rest, theme: baseThemeForWidget(w) },
  } as unknown as Widget
}

/**
 * Copies the source widget's Look, `variant`, and applicable sparse override keys onto all
 * unlocked styleable widgets without writing derived values or marking untouched widgets Custom.
 */
export function applyWidgetStyleToAll(widgets: readonly Widget[], source: Widget): Widget[] {
  if (!isMainSceneStyledWidget(source)) return [...widgets]
  const sourceTheme = baseThemeForWidget(source)
  const sanitizedSource = sanitizeWidgetStyle(source.config.style)
  const variant = sanitizedSource?.variant
  const sourceOverrides = extractSparseOverrides(source.kind, sourceTheme, sanitizedSource, {
    chatFontSize: source.kind === 'chat' ? source.config.font_size : undefined,
  })

  return widgets.map((item) => {
    if (item.locked || !isMainSceneStyledWidget(item)) return item
    const restConfig = { ...item.config } as Record<string, unknown>
    delete restConfig.design_id
    delete restConfig.branded

    const nextStyle: Record<string, unknown> = {}
    if (variant) nextStyle.variant = variant
    for (const [key, val] of Object.entries(sourceOverrides)) {
      if (val === undefined) continue
      if (!widgetStyleSupportsKey(item.kind, key as WidgetStyleOverrideKey, variant)) continue
      nextStyle[key] = val
    }

    if (Object.keys(nextStyle).length === 0) {
      delete restConfig.style
      return { ...item, config: { ...restConfig, theme: sourceTheme } } as unknown as Widget
    }
    return {
      ...item,
      config: {
        ...restConfig,
        theme: sourceTheme,
        style: nextStyle as WidgetStyle,
      },
    } as unknown as Widget
  })
}
