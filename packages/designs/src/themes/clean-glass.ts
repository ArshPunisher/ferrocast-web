// Clean glass: light frosted glass cards with Cerulean accents, slate ink, and crisp hairline
// borders. Designed to stay legible over both dark gameplay and bright frames without blur.

import { CLEAN_GLASS_WIDGET_STYLES } from '../widget-style-presets'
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

const BG = '#eef4fa'
const GLASS = '#f8fafce6'
const INK = '#0f172a'
const MUTED = '#334155'
const ACCENT = '#0369a1'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

export { CLEAN_GLASS_WIDGET_STYLES }

const mainScenePerimeterWidgets = () => [
  widget('label', 'label', [40, 40, 357, 48], {
    ...live.label('latest_follower', 'Latest follower: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
    theme: 'daylight',
  }),
  widget('goal', 'goal', [40, 112, 391, 92], {
    ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
    theme: 'daylight',
  }),
  widget('viewers', 'viewers', [1659, 40, 221, 48], {
    ...live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
    theme: 'daylight',
  }),
  widget('alerts', 'alerts', [620, 40, 680, 289], { ...live.alerts, theme: 'daylight' }),
  widget('chat', 'chat', [1540, 120, 340, 357], {
    ...live.chat(CLEAN_GLASS_WIDGET_STYLES.chat),
    theme: 'daylight',
  }),
  widget('events', 'events', [1540, 762, 340, 238], {
    ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
    max_items: 4,
    theme: 'daylight',
  }),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#dbe7f4', angle: 155 }),
    pattern('dots', [0, 0, 1920, 1080], 'grid', '#0f172a08', { scale: 1.8 }),
    text('title', [140, 310, 1640, 140], {
      text: title,
      font: 'Space Grotesk',
      size: 112,
      weight: 700,
      color: INK,
      align: 'center',
      letter_spacing: -0.025,
      ...enter('rise', 120),
    }),
    text('sub', [360, 468, 1200, 52], {
      text: sub,
      font: FONT,
      size: 32,
      weight: 500,
      color: MUTED,
      align: 'center',
      ...enter('fade', 320),
    }),
    key === 'starting_soon'
      ? countdown('timer', [740, 620, 440, 92], 300, '{time}', {
          font: 'JetBrains Mono',
          size: 72,
          weight: 600,
          color: ACCENT,
          align: 'center',
        })
      : widget('events', 'events', [688, 649, 544, 221], {
          ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
          theme: 'daylight',
        }),
    widget('goal', 'goal', [60, 955, 425, 83], {
      ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
      theme: 'daylight',
    }),
    widget('latest', 'label', [600, 972, 374, 48], {
      ...live.label('latest_follower', 'Latest follower: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
      theme: 'daylight',
    }),
    brand([1848, 996, 28, 28], 'mark', ACCENT),
  ])

export default themeDesign(
  {
    slug: 'clean-glass',
    name: 'Clean glass',
    description:
      'Light frosted glass cards with Cerulean accents, crisp hairline borders, and slate ink.',
    style: 'minimal',
    motion: 'smooth',
  },
  [
    waiting(
      'starting_soon',
      'Starting soon',
      'Starting soon',
      'Getting everything ready for the stream',
    ),
    scene('in_game', 'In game', [
      ...mainScenePerimeterWidgets(),
      cam('cam', [40, 774, 396, 236], null, {
        style: 'line',
        color: '#ffffffd9',
        accent: '#0284c7',
        radius: 16,
      }),
      box('soc-bg', [603, 1003, 714, 41], {
        shape: 'rect',
        fill: GLASS,
        stroke: '#ffffffb8',
        stroke_width: 1,
        radius: 21,
      }),
      rotator('socials', [641, 1008, 639, 31], SOCIALS, {
        font: FONT,
        size: 17,
        weight: 600,
        color: INK,
        align: 'center',
      }),
      brand([1285, 1011, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1100, 619], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1100, 619], null, {
        style: 'line',
        color: '#ffffffd9',
        accent: '#0284c7',
        radius: 18,
      }),
      widget('viewers', 'viewers', [1656, 44, 204, 48], {
        ...live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
        theme: 'daylight',
      }),
      widget('alerts', 'alerts', [274, 150, 680, 289], { ...live.alerts, theme: 'daylight' }),
      widget('chat', 'chat', [1401, 140, 459, 476], {
        ...live.chat(CLEAN_GLASS_WIDGET_STYLES.chat),
        theme: 'daylight',
      }),
      widget('events', 'events', [1401, 759, 459, 221], {
        ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        theme: 'daylight',
      }),
      widget('goal', 'goal', [64, 912, 476, 88], {
        ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
        theme: 'daylight',
      }),
      widget('latest', 'label', [664, 928, 391, 48], {
        ...live.label('latest_sub', 'Latest sub: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
      rotator('socials', [1392, 1009, 408, 27], SOCIALS, {
        font: FONT,
        size: 15,
        weight: 600,
        color: MUTED,
        align: 'right',
      }),
      brand([1850, 1004, 26, 26], 'mark', ACCENT),
    ]),
    waiting('brb', 'Be right back', 'Be right back', 'Quick break, back in a moment'),
    scene('ending', 'Ending', [
      box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#dbe7f4', angle: 165 }),
      text('title', [180, 240, 1560, 140], {
        text: 'Thanks for watching',
        font: 'Space Grotesk',
        size: 108,
        weight: 700,
        color: INK,
        align: 'center',
        letter_spacing: -0.025,
        ...enter('rise', 120),
      }),
      widget('events', 'events', [688, 488, 544, 272], {
        ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        max_items: 5,
        theme: 'daylight',
      }),
      widget('top', 'label', [722, 818, 476, 48], {
        ...live.label('top_tip_session', 'Top tip: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
