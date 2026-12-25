// Solid minimal: flat matte dark cards, single Arc cyan accent (#33d4ff), and zero borders.
// Designed for calm readability on both bright and dark stream backgrounds.

import { SOLID_MINIMAL_WIDGET_STYLES } from '../widget-style-presets'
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

const BG = '#0b0e14'
const SURFACE = '#11141aed'
const INK = '#f8fafc'
const MUTED = '#cbd5e1'
const ACCENT = '#33d4ff'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

export { SOLID_MINIMAL_WIDGET_STYLES }

const mainScenePerimeterWidgets = () => [
  widget(
    'label',
    'label',
    [40, 40, 357, 48],
    live.label('latest_follower', 'Latest follower: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
  ),
  widget('goal', 'goal', [40, 112, 391, 92], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
  widget(
    'viewers',
    'viewers',
    [1659, 40, 221, 46],
    live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
  ),
  widget('alerts', 'alerts', [620, 40, 680, 289], live.alerts),
  widget('chat', 'chat', [1540, 120, 340, 357], live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat)),
  widget('events', 'events', [1540, 762, 340, 238], {
    ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
    max_items: 4,
  }),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#141923', angle: 165 }),
    pattern('dots', [0, 0, 1920, 1080], 'dots', '#ffffff08', { scale: 1.5 }),
    text('title', [140, 310, 1640, 140], {
      text: title,
      font: FONT,
      size: 112,
      weight: 700,
      color: INK,
      align: 'center',
      letter_spacing: -0.025,
      ...enter('rise', 100),
    }),
    text('sub', [360, 468, 1200, 52], {
      text: sub,
      font: FONT,
      size: 32,
      weight: 500,
      color: MUTED,
      align: 'center',
      ...enter('fade', 280),
    }),
    key === 'starting_soon'
      ? countdown('timer', [740, 620, 440, 92], 300, '{time}', {
          font: 'JetBrains Mono',
          size: 72,
          weight: 600,
          color: ACCENT,
          align: 'center',
        })
      : widget(
          'events',
          'events',
          [688, 649, 544, 221],
          live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
        ),
    widget('goal', 'goal', [60, 955, 425, 83], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
    widget(
      'latest',
      'label',
      [600, 972, 374, 48],
      live.label('latest_follower', 'Latest follower: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
    ),
    brand([1848, 996, 28, 28], 'mark', ACCENT),
  ])

export default themeDesign(
  {
    slug: 'solid-minimal',
    name: 'Solid minimal',
    description:
      'Flat matte dark cards with a single Arc cyan accent, zero borders, and crisp tabular numbers.',
    style: 'minimal',
    motion: 'still',
  },
  [
    waiting('starting_soon', 'Starting soon', 'Starting soon', 'Stream starts in just a moment'),
    scene('in_game', 'In game', [
      ...mainScenePerimeterWidgets(),
      cam('cam', [40, 774, 396, 236], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 12,
      }),
      box('soc-bg', [603, 1005, 714, 37], {
        shape: 'rect',
        fill: SURFACE,
        radius: 12,
      }),
      rotator('socials', [641, 1008, 639, 31], SOCIALS, {
        font: FONT,
        size: 17,
        weight: 600,
        color: MUTED,
        align: 'center',
      }),
      brand([1285, 1011, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1100, 619], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1100, 619], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 14,
      }),
      widget(
        'viewers',
        'viewers',
        [1656, 44, 204, 46],
        live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
      ),
      widget('alerts', 'alerts', [274, 150, 680, 289], live.alerts),
      widget('chat', 'chat', [1401, 140, 459, 476], live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat)),
      widget(
        'events',
        'events',
        [1401, 759, 459, 221],
        live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
      ),
      widget('goal', 'goal', [64, 912, 476, 88], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [664, 928, 391, 48],
        live.label('latest_sub', 'Latest sub: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
      ),
      rotator('socials', [1392, 1009, 408, 27], SOCIALS, {
        font: FONT,
        size: 15,
        weight: 600,
        color: MUTED,
        align: 'right',
      }),
      brand([1850, 1004, 26, 26], 'mark', ACCENT),
    ]),
    waiting('brb', 'Be right back', 'Be right back', 'Stepping away for a brief break'),
    scene('ending', 'Ending', [
      box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#141923', angle: 165 }),
      text('title', [180, 240, 1560, 140], {
        text: 'Thanks for watching',
        font: FONT,
        size: 108,
        weight: 700,
        color: INK,
        align: 'center',
        letter_spacing: -0.025,
        ...enter('rise', 100),
      }),
      widget('events', 'events', [688, 488, 544, 272], {
        ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
        max_items: 5,
      }),
      widget(
        'top',
        'label',
        [722, 818, 476, 48],
        live.label('top_tip_session', 'Top tip: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
      ),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
