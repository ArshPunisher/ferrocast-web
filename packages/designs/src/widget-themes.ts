// Widget theme style presets derived from the three built-in main-scene themes
// (`builtin.clean-glass`, `builtin.solid-minimal`, `builtin.bold-streamer`).

import { DEFAULT_THEME, type Widget, type WidgetStyle } from '@ferrocast/api'
import { CLEAN_GLASS_WIDGET_STYLES } from './themes/clean-glass'
import { SOLID_MINIMAL_WIDGET_STYLES } from './themes/solid-minimal'
import { BOLD_STREAMER_WIDGET_STYLES } from './themes/bold-streamer'

export type MainSceneStyledKind = 'viewers' | 'goal' | 'label' | 'chat' | 'events'
export type MainSceneStyledWidget = Extract<Widget, { kind: MainSceneStyledKind }>

export const MAIN_SCENE_STYLED_KINDS: ReadonlySet<Widget['kind']> = new Set<MainSceneStyledKind>([
  'viewers',
  'goal',
  'label',
  'chat',
  'events',
])

export interface WidgetThemeStyleOption {
  readonly id: 'builtin.clean-glass' | 'builtin.solid-minimal' | 'builtin.bold-streamer'
  readonly name: string
  readonly variant: 'clean_glass' | 'solid_minimal' | 'bold_streamer'
  readonly baseTheme: 'molten' | 'daylight'
  readonly styles: Readonly<Record<MainSceneStyledKind, WidgetStyle>>
}

export const WIDGET_THEME_STYLE_OPTIONS: readonly WidgetThemeStyleOption[] = [
  {
    id: 'builtin.clean-glass',
    name: 'Clean glass',
    variant: 'clean_glass',
    baseTheme: 'daylight',
    styles: CLEAN_GLASS_WIDGET_STYLES,
  },
  {
    id: 'builtin.solid-minimal',
    name: 'Solid minimal',
    variant: 'solid_minimal',
    baseTheme: 'molten',
    styles: SOLID_MINIMAL_WIDGET_STYLES,
  },
  {
    id: 'builtin.bold-streamer',
    name: 'Bold streamer',
    variant: 'bold_streamer',
    baseTheme: 'molten',
    styles: BOLD_STREAMER_WIDGET_STYLES,
  },
] as const

export function isMainSceneStyledKind(kind: Widget['kind']): kind is MainSceneStyledKind {
  return MAIN_SCENE_STYLED_KINDS.has(kind)
}

function isMainSceneStyledWidget(w: Widget): w is MainSceneStyledWidget {
  return isMainSceneStyledKind(w.kind)
}

/** Identifies which built-in theme style (`builtin.*`) matches a widget's current `config.style.variant`. */
export function widgetThemeStyleId(w: Widget): WidgetThemeStyleOption['id'] | '' {
  if (!isMainSceneStyledWidget(w)) return ''
  const variant = w.config.style?.variant
  const match = WIDGET_THEME_STYLE_OPTIONS.find((opt) => opt.variant === variant)
  return match ? match.id : ''
}

export type SceneWidgetThemeStyle = WidgetThemeStyleOption['id'] | '' | 'mixed'

/** Identifies the shared style across styleable main-scene widgets, or `'mixed'` when they disagree. */
export function sceneWidgetThemeStyleId(widgets: readonly Widget[]): SceneWidgetThemeStyle {
  const styled = widgets.filter(isMainSceneStyledWidget)
  if (styled.length === 0) return ''
  const first = widgetThemeStyleId(styled[0]!)
  return styled.every((w) => widgetThemeStyleId(w) === first) ? first : 'mixed'
}

/** Applies a built-in widget theme style (or clears back to the default `molten` style when empty). */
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
      style: structuredClone(opt.styles[w.kind]),
    },
  } as Widget
}
