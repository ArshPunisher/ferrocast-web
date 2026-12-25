// Bold streamer: high-impact obsidian broadcast plates, punchy molten-orange accent stripes,
// strong Bricolage Grotesque typography, and vivid complete progress bars.

import { BOLD_STREAMER_WIDGET_STYLES } from '../widget-style-presets'
import {
  brand,
  box,
  cam,
  countdown,
  enter,
  live,
  pattern,
  rotator,
  scene,
  surround,
  text,
  themeDesign,
  widget,
} from '../kit'

const BG = '#0b0e15'
const CARD = '#0d0f14f0'
const INK = '#ffffff'
const MUTED = '#cbd5e1'
const ACCENT = '#ff9a1f'
const HEAD = 'Bricolage Grotesque'
const BODY = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

export { BOLD_STREAMER_WIDGET_STYLES }

const mainScenePerimeterWidgets = () => [
  widget(
    'label',
    'label',
    [40, 40, 374, 49],
    live.label('latest_follower', 'Follower: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
  ),
  widget('goal', 'goal', [40, 114, 408, 95], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
  widget(
    'viewers',
    'viewers',
    [1650, 40, 230, 46],
    live.viewers(BOLD_STREAMER_WIDGET_STYLES.viewers),
  ),
  widget('alerts', 'alerts', [620, 40, 680, 289], live.alerts),
  widget('chat', 'chat', [1540, 120, 340, 357], live.chat(BOLD_STREAMER_WIDGET_STYLES.chat)),
  widget('events', 'events', [1540, 762, 340, 238], {
    ...live.events(BOLD_STREAMER_WIDGET_STYLES.events),
    max_items: 4,
  }),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#1a120a', angle: 150 }),
    pattern('stripes', [0, 0, 1920, 1080], 'stripes', '#ffffff06', { scale: 2.2 }),
    text('title', [140, 296, 1640, 150], {
      text: title,
      font: HEAD,
      size: 120,
      weight: 800,
      color: INK,
      uppercase: true,
      align: 'center',
      letter_spacing: -0.02,
      ...enter('rise', 120),
    }),
    text('sub', [340, 466, 1240, 54], {
      text: sub,
      font: BODY,
      size: 32,
      weight: 600,
      color: MUTED,
      align: 'center',
      ...enter('fade', 300),
    }),
    key === 'starting_soon'
      ? countdown('timer', [720, 616, 480, 96], 300, '{time}', {
          font: 'JetBrains Mono',
          size: 76,
          weight: 700,
          color: ACCENT,
          align: 'center',
        })
      : widget(
          'events',
          'events',
          [688, 649, 544, 221],
          live.events(BOLD_STREAMER_WIDGET_STYLES.events),
        ),
    widget('goal', 'goal', [60, 951, 442, 87], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
    widget(
      'latest',
      'label',
      [620, 971, 374, 49],
      live.label('latest_follower', 'Follower: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
    ),
    brand([1848, 996, 28, 28], 'mark', ACCENT),
  ])

export default themeDesign(
  {
    slug: 'bold-streamer',
    name: 'Bold streamer',
    description:
      'High-impact obsidian plates with vivid amber stripes, uppercase display labels, and hairline borders.',
    style: 'bold',
    motion: 'lively',
  },
  [
    waiting('starting_soon', 'Starting soon', 'Starting soon', 'Hype starts right here'),
    scene('in_game', 'In game', [
      ...mainScenePerimeterWidgets(),
      cam('cam', [40, 774, 396, 236], 'hud', {
        style: 'corners',
        color: ACCENT,
        accent: '#33d4ff',
        radius: 10,
      }),
      box('soc-bg', [603, 1005, 714, 37], {
        shape: 'rect',
        fill: CARD,
        stroke: '#ffffff14',
        stroke_width: 1,
        radius: 10,
      }),
      rotator('socials', [641, 1008, 639, 31], SOCIALS, {
        font: BODY,
        size: 17,
        weight: 700,
        color: INK,
        align: 'center',
      }),
      brand([1285, 1011, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1100, 619], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1100, 619], 'hud', {
        style: 'corners',
        color: ACCENT,
        accent: '#33d4ff',
        radius: 12,
      }),
      widget(
        'viewers',
        'viewers',
        [1647, 44, 213, 44],
        live.viewers(BOLD_STREAMER_WIDGET_STYLES.viewers),
      ),
      widget('alerts', 'alerts', [274, 150, 680, 289], live.alerts),
      widget('chat', 'chat', [1401, 140, 459, 476], live.chat(BOLD_STREAMER_WIDGET_STYLES.chat)),
      widget(
        'events',
        'events',
        [1401, 759, 459, 221],
        live.events(BOLD_STREAMER_WIDGET_STYLES.events),
      ),
      widget('goal', 'goal', [64, 912, 476, 92], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [664, 929, 391, 49],
        live.label('latest_sub', 'Latest sub: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
      ),
      rotator('socials', [1392, 1009, 408, 27], SOCIALS, {
        font: BODY,
        size: 15,
        weight: 700,
        color: INK,
        align: 'right',
      }),
      brand([1850, 1004, 26, 26], 'mark', ACCENT),
    ]),
    waiting('brb', 'Be right back', 'Be right back', 'Right back in a moment'),
    scene('ending', 'Ending', [
      box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#1a120a', angle: 165 }),
      text('title', [180, 240, 1560, 140], {
        text: 'Stream complete',
        font: HEAD,
        size: 112,
        weight: 800,
        color: INK,
        uppercase: true,
        align: 'center',
        letter_spacing: -0.02,
        ...enter('rise', 120),
      }),
      widget('events', 'events', [688, 488, 544, 272], {
        ...live.events(BOLD_STREAMER_WIDGET_STYLES.events),
        max_items: 5,
      }),
      widget(
        'top',
        'label',
        [722, 817, 476, 49],
        live.label('top_tip_session', 'Top tip: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
      ),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
