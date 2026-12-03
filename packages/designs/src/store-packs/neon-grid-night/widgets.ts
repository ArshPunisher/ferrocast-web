import type { WidgetDesign, WidgetKind, WidgetStyle } from '@ferrocast/api'
import { live } from '../../kit'
import { NEON_DESIGN_IDS, NEON_ORIGIN, NEON_WIDGET_STYLES } from './tokens'

function storeWidget(
  id: string,
  name: string,
  description: string,
  widgetKind: Exclude<WidgetKind, 'layer'>,
  size: { w: number; h: number },
  config: Record<string, unknown>,
  style: WidgetStyle,
): WidgetDesign {
  return {
    schema: 1,
    id,
    name,
    description,
    tags: { style: 'bold', motion: 'lively' },
    pro: false,
    built_in: false,
    branded: false,
    origin: NEON_ORIGIN,
    created_at: 0,
    updated_at: 0,
    kind: 'widget',
    content: {
      widget: widgetKind,
      w: size.w,
      h: size.h,
      config,
      style,
    },
  }
}

export const neonGridNightGoal: WidgetDesign = storeWidget(
  NEON_DESIGN_IDS.goal,
  'Neon Grid Night Goal',
  'Electric cyan tube progress meter on a dark midnight plate.',
  'goal',
  { w: 520, h: 92 },
  live.goal(),
  NEON_WIDGET_STYLES.goal,
)

export const neonGridNightLabel: WidgetDesign = storeWidget(
  NEON_DESIGN_IDS.label,
  'Neon Grid Night Label',
  'Monospace telemetry pill outlined in glowing cyan.',
  'label',
  { w: 460, h: 64 },
  live.label('latest_follower', 'Latest follower: {value}'),
  NEON_WIDGET_STYLES.label,
)

export const neonGridNightEvents: WidgetDesign = storeWidget(
  NEON_DESIGN_IDS.events,
  'Neon Grid Night Events',
  'HUD event ticker rows with cyan brackets and dashed dividers.',
  'events',
  { w: 420, h: 320 },
  live.events(),
  NEON_WIDGET_STYLES.events,
)

export const neonGridNightChat: WidgetDesign = storeWidget(
  NEON_DESIGN_IDS.chat,
  'Neon Grid Night Chat',
  'Dark midnight chat lines framed by a hot magenta edge rail.',
  'chat',
  { w: 480, h: 640 },
  live.chat(),
  NEON_WIDGET_STYLES.chat,
)

export const NEON_GRID_NIGHT_WIDGETS: readonly WidgetDesign[] = [
  neonGridNightGoal,
  neonGridNightLabel,
  neonGridNightEvents,
  neonGridNightChat,
]
