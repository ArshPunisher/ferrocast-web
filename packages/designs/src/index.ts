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
  WIDGET_THEME_STYLE_OPTIONS,
  applyWidgetThemeStyleOption,
  isMainSceneStyledKind,
  sceneWidgetThemeStyleId,
  widgetThemeStyleId,
  type MainSceneStyledKind,
  type SceneWidgetThemeStyle,
  type WidgetThemeStyleOption,
} from './widget-themes'
