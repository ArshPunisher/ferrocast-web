// Clean glass: smoked frosted dark glass cards with subtle ice-blue highlights, calm slate
// typography and emerald completion pills. Designed for crisp readability over game scenes.

import type { WidgetStyle } from '@ferrocast/api'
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

const BG = '#0b1019'
const INK = '#f4f7fb'
const MUTED = '#b4c0d1'
const GLASS = '#0f141dc9'
const ACCENT = '#38bdf8'
const TRACK = '#ffffff29'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

const baseStyle: WidgetStyle = {
  variant: 'clean_glass',
  accent: ACCENT,
  text: INK,
  muted: MUTED,
  background: GLASS,
  radius: 14,
  font: FONT,
}

export const CLEAN_GLASS_WIDGET_STYLES: Readonly<{
  viewers: WidgetStyle
  goal: WidgetStyle
  label: WidgetStyle
  chat: WidgetStyle
  events: WidgetStyle
}> = {
  viewers: { ...baseStyle, radius: 32 },
  goal: { ...baseStyle, track: TRACK, radius: 14 },
  label: { ...baseStyle, radius: 28 },
  chat: { ...baseStyle, radius: 12 },
  events: { ...baseStyle, radius: 12 },
}

const mainScenePerimeterWidgets = () => [
  widget(
    'label',
    'label',
    [40, 40, 420, 56],
    live.label('latest_follower', 'Latest follower: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
  ),
  widget('goal', 'goal', [40, 112, 460, 108], live.goal(CLEAN_GLASS_WIDGET_STYLES.goal)),
  widget(
    'viewers',
    'viewers',
    [1620, 40, 260, 52],
    live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
  ),
  widget('alerts', 'alerts', [560, 40, 800, 340], live.alerts),
  widget('chat', 'chat', [1480, 120, 400, 420], live.chat(CLEAN_GLASS_WIDGET_STYLES.chat)),
  widget('events', 'events', [1480, 720, 400, 280], {
    ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
    max_items: 4,
  }),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#152036', angle: 155 }),
    pattern('dots', [0, 0, 1920, 1080], 'grid', '#ffffff06', { scale: 1.8 }),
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
      : widget(
          'events',
          'events',
          [640, 610, 640, 260],
          live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        ),
    widget('goal', 'goal', [60, 940, 500, 98], live.goal(CLEAN_GLASS_WIDGET_STYLES.goal)),
    widget(
      'latest',
      'label',
      [600, 960, 440, 56],
      live.label('latest_follower', 'Latest follower: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
    ),
    brand([1848, 996, 28, 28], 'mark', ACCENT),
  ])

export default themeDesign(
  {
    slug: 'clean-glass',
    name: 'Clean glass',
    description:
      'Smoked frosted glass cards with ice-blue accents, crisp specular edges, and tabular numbers.',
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
      cam('cam', [40, 760, 420, 250], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 16,
      }),
      rotator('socials', [540, 1004, 840, 36], SOCIALS, {
        font: FONT,
        size: 20,
        weight: 600,
        color: MUTED,
        align: 'center',
      }),
      brand([1850, 1020, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1200, 675], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1200, 675], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 18,
      }),
      widget(
        'viewers',
        'viewers',
        [1620, 44, 240, 50],
        live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
      ),
      widget('alerts', 'alerts', [264, 150, 800, 340], live.alerts),
      widget('chat', 'chat', [1320, 140, 540, 560], live.chat(CLEAN_GLASS_WIDGET_STYLES.chat)),
      widget(
        'events',
        'events',
        [1320, 720, 540, 260],
        live.events(CLEAN_GLASS_WIDGET_STYLES.events),
      ),
      widget('goal', 'goal', [64, 896, 560, 104], live.goal(CLEAN_GLASS_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [664, 920, 460, 56],
        live.label('latest_sub', 'Latest sub: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
      ),
      rotator('socials', [1320, 1004, 480, 32], SOCIALS, {
        font: FONT,
        size: 18,
        weight: 600,
        color: MUTED,
        align: 'right',
      }),
      brand([1850, 1004, 26, 26], 'mark', ACCENT),
    ]),
    waiting('brb', 'Be right back', 'Be right back', 'Quick break, back in a moment'),
    scene('ending', 'Ending', [
      box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: BG, fill2: '#152036', angle: 165 }),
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
      widget('events', 'events', [640, 440, 640, 320], {
        ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        max_items: 5,
      }),
      widget(
        'top',
        'label',
        [680, 810, 560, 56],
        live.label('top_tip_session', 'Top tip: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
      ),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
