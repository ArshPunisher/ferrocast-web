import type { WidgetDesign, WidgetKind, WidgetStyle } from '@ferrocast/api'
import { live } from '../../kit'
import { PAPER_DESIGN_IDS, PAPER_ORIGIN, PAPER_WIDGET_STYLES } from './tokens'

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
    tags: { style: 'cozy', motion: 'smooth' },
    pro: false,
    built_in: false,
    branded: false,
    origin: PAPER_ORIGIN,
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

export const paperCutSpringGoal: WidgetDesign = storeWidget(
  PAPER_DESIGN_IDS.goal,
  'Paper Cut Spring Goal',
  'Glossy botanical liquid meter over a soft cream cardstock surface.',
  'goal',
  { w: 540, h: 96 },
  live.goal(),
  PAPER_WIDGET_STYLES.goal,
)

export const paperCutSpringLabel: WidgetDesign = storeWidget(
  PAPER_DESIGN_IDS.label,
  'Paper Cut Spring Label',
  'Cut-out cream sticker tag bordered in crisp deep ink.',
  'label',
  { w: 460, h: 68 },
  live.label('latest_follower', 'Latest follower: {value}'),
  PAPER_WIDGET_STYLES.label,
)

export const paperCutSpringEvents: WidgetDesign = storeWidget(
  PAPER_DESIGN_IDS.events,
  'Paper Cut Spring Events',
  'Tilted cut-paper sticker cards stacking the newest stream events.',
  'events',
  { w: 420, h: 320 },
  live.events(),
  PAPER_WIDGET_STYLES.events,
)

export const paperCutSpringChat: WidgetDesign = storeWidget(
  PAPER_DESIGN_IDS.chat,
  'Paper Cut Spring Chat',
  'Warm cardstock speech bubbles with botanical highlights.',
  'chat',
  { w: 480, h: 640 },
  live.chat(),
  PAPER_WIDGET_STYLES.chat,
)

export const PAPER_CUT_SPRING_WIDGETS: readonly WidgetDesign[] = [
  paperCutSpringGoal,
  paperCutSpringLabel,
  paperCutSpringEvents,
  paperCutSpringChat,
]
