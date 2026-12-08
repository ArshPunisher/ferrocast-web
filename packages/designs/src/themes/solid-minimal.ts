// Solid minimal: flat matte dark cards, single Arc cyan accent (#33d4ff), and zero borders.
// Designed for calm readability on both bright and dark stream backgrounds.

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

const BG = '#0b0e14'
const SURFACE = '#11141aed'
const INK = '#f8fafc'
const MUTED = '#cbd5e1'
const ACCENT = '#33d4ff'
const TRACK = '#ffffff1a'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

const baseStyle: WidgetStyle = {
  variant: 'solid_minimal',
  accent: ACCENT,
  text: INK,
  muted: MUTED,
  background: SURFACE,
  radius: 14,
  font: FONT,
}

export const SOLID_MINIMAL_WIDGET_STYLES: Readonly<{
  viewers: WidgetStyle
  goal: WidgetStyle
  label: WidgetStyle
  chat: WidgetStyle
  events: WidgetStyle
}> = {
  viewers: { ...baseStyle, radius: 12 },
  goal: { ...baseStyle, track: TRACK, radius: 14 },
  label: { ...baseStyle, radius: 14 },
  chat: { ...baseStyle, radius: 16 },
  events: { ...baseStyle, muted: ACCENT, radius: 16 },
}

const mainScenePerimeterWidgets = () => [
  widget(
    'label',
    'label',
    [40, 40, 420, 56],
    live.label('latest_follower', 'Latest follower: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
  ),
  widget('goal', 'goal', [40, 112, 460, 108], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
  widget(
    'viewers',
    'viewers',
    [1620, 40, 260, 54],
    live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
  ),
  widget('alerts', 'alerts', [560, 40, 800, 340], live.alerts),
  widget('chat', 'chat', [1480, 120, 400, 420], live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat)),
  widget('events', 'events', [1480, 720, 400, 280], {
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
          [640, 610, 640, 260],
          live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
        ),
    widget('goal', 'goal', [60, 940, 500, 98], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
    widget(
      'latest',
      'label',
      [600, 960, 440, 56],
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
      cam('cam', [40, 760, 420, 250], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 12,
      }),
      box('soc-bg', [540, 998, 840, 44], {
        shape: 'rect',
        fill: SURFACE,
        radius: 12,
      }),
      rotator('socials', [560, 1002, 800, 36], SOCIALS, {
        font: FONT,
        size: 20,
        weight: 600,
        color: MUTED,
        align: 'center',
      }),
      box('brand-bg', [1836, 1004, 44, 44], {
        shape: 'rect',
        fill: SURFACE,
        radius: 12,
      }),
      brand([1845, 1013, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1200, 675], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1200, 675], null, {
        style: 'line',
        color: '#ffffff2e',
        accent: ACCENT,
        radius: 14,
      }),
      widget(
        'viewers',
        'viewers',
        [1620, 44, 240, 54],
        live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
      ),
      widget('alerts', 'alerts', [264, 150, 800, 340], live.alerts),
      widget('chat', 'chat', [1320, 140, 540, 560], live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat)),
      widget(
        'events',
        'events',
        [1320, 720, 540, 260],
        live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
      ),
      widget('goal', 'goal', [64, 896, 560, 104], live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [664, 920, 460, 56],
        live.label('latest_sub', 'Latest sub: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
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
      widget('events', 'events', [640, 440, 640, 320], {
        ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
        max_items: 5,
      }),
      widget(
        'top',
        'label',
        [680, 810, 560, 56],
        live.label('top_tip_session', 'Top tip: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
      ),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
