// The design catalogue that ships inside Ferrocast (API.md §4 Designs). The overlay build
// writes it to `designs/catalog.json`, which the engine reads at start; the dashboard and the
// demo engine import it directly.

import type { Design } from '@ferrocast/api'
import { BUILTINS } from './registry'

export { BUILTINS }
export { CHARACTER_EVENT } from './characters'

/** The alert design a new install plays alerts with: Sparky peeks, in the Ferrocast colours. */
export const DEFAULT_ALERT_ID = 'builtin.sparky-peeks'

export const CATALOG_FORMAT = 'ferrocast-designs'
export const CATALOG_VERSION = 1

export interface Catalog {
  format: typeof CATALOG_FORMAT
  version: typeof CATALOG_VERSION
  designs: Design[]
}

export function catalog(): Catalog {
  return {
    format: CATALOG_FORMAT,
    version: CATALOG_VERSION,
    designs: structuredClone([...BUILTINS]),
  }
}

export function builtin(id: string): Design | undefined {
  return BUILTINS.find((d) => d.id === id)
}

export {
  MAIN_SCENE_STYLED_KINDS,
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
  applyWidgetStyleToAll,
  applyWidgetThemeStyleOption,
  buildWidgetThemeDesign,
  formatWidgetStyleColor,
  inspectWidgetStyle,
  isMainSceneStyledKind,
  isWidgetStyleCustom,
  normalizeWidgetStyleColor,
  normalizeWidgetThemeId,
  parseWidgetStyleColor,
  resetWidgetStyleToTheme,
  resolveWidgetStyle,
  resolveWidgetStyleValues,
  sanitizeWidgetStyle,
  sceneWidgetThemeStyleId,
  widgetBaseThemeOption,
  widgetStyleSelectionId,
  widgetStyleSupportsGoalBar,
  widgetStyleSupportsKey,
  widgetStyleSupportsTitleValue,
  widgetStyleSupportsUppercase,
  widgetStyleUsesAccent,
  widgetStyleUsesMuted,
  widgetThemeStyleId,
  type MainSceneStyledKind,
  type ParsedWidgetColor,
  type ResolvedWidgetStyle,
  type SceneWidgetThemeStyle,
  type WidgetStyleColorKey,
  type WidgetStyleInspection,
  type WidgetStyleOverrideKey,
  type WidgetStyleSelection,
  type WidgetThemeId,
  type WidgetThemeStyleOption,
} from './widget-themes'
