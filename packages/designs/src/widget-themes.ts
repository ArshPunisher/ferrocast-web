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
    baseTheme: 'molten',
    styles: CLEAN_GLASS_WIDGET_STYLES,
  },
  {
    id: 'builtin.solid-minimal',
    name: 'Solid minimal',
    variant: 'solid_minimal',
    baseTheme: 'daylight',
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

/** Identifies the shared style if all styleable main-scene widgets use the same option. */
export function sceneWidgetThemeStyleId(
  widgets: readonly Widget[],
): WidgetThemeStyleOption['id'] | '' {
  const styled = widgets.filter(isMainSceneStyledWidget)
  if (styled.length === 0) return ''
  const first = widgetThemeStyleId(styled[0]!)
  if (!first) return ''
  return styled.every((w) => widgetThemeStyleId(w) === first) ? first : ''
}

/** Applies a built-in widget theme style (or clears back to the default `molten` style when empty). */
export function applyWidgetThemeStyleOption(
  w: Widget,
  optionId: WidgetThemeStyleOption['id'] | '',
): Widget {
  if (!isMainSceneStyledWidget(w)) return w
  if (!optionId) {
    const rest = { ...w.config }
    delete rest.style
    return { ...w, config: { ...rest, theme: DEFAULT_THEME } } as Widget
  }
  const opt = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === optionId)
  if (!opt) return w
  return {
    ...w,
    config: {
      ...w.config,
      theme: opt.baseTheme,
      style: structuredClone(opt.styles[w.kind]),
    },
  } as Widget
}
