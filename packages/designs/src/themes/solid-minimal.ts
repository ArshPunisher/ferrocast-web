// Solid minimal: crisp matte paper surfaces, fine slate hairline edges, obsidian ink, and
// understated sky accents. Built to read cleanly on bright or busy frames.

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

const PAPER = '#eaeff5'
const SURFACE = '#fafbfcf5'
const INK = '#111827'
const MUTED = '#4b5563'
const ACCENT = '#0284c7'
const TRACK = '#dce3ec'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

const baseStyle: WidgetStyle = {
  variant: 'solid_minimal',
  accent: ACCENT,
  text: INK,
  muted: MUTED,
  background: SURFACE,
  radius: 12,
  font: FONT,
}

export const SOLID_MINIMAL_WIDGET_STYLES: Readonly<{
  viewers: WidgetStyle
  goal: WidgetStyle
  label: WidgetStyle
  chat: WidgetStyle
  events: WidgetStyle
}> = {
  viewers: { ...baseStyle, radius: 32 },
  goal: { ...baseStyle, track: TRACK, radius: 12 },
  label: { ...baseStyle, radius: 12 },
  chat: { ...baseStyle, radius: 10 },
  events: { ...baseStyle, radius: 10 },
}

const mainScenePerimeterWidgets = () => [
  widget('label', 'label', [40, 40, 420, 56], {
    ...live.label('latest_follower', 'Latest follower: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
    theme: 'daylight',
  }),
  widget('goal', 'goal', [40, 112, 460, 108], {
    ...live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal),
    theme: 'daylight',
  }),
  widget('viewers', 'viewers', [1620, 40, 260, 52], {
    ...live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
    theme: 'daylight',
  }),
  widget('alerts', 'alerts', [560, 40, 800, 340], live.alerts),
  widget('chat', 'chat', [1480, 120, 400, 420], {
    ...live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat),
    theme: 'daylight',
  }),
  widget('events', 'events', [1480, 720, 400, 280], {
    ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
    max_items: 4,
    theme: 'daylight',
  }),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: PAPER, fill2: '#dde5ef', angle: 165 }),
    pattern('dots', [0, 0, 1920, 1080], 'dots', '#1118270a', { scale: 1.5 }),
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
      : widget('events', 'events', [640, 610, 640, 260], {
          ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
          theme: 'daylight',
        }),
    widget('goal', 'goal', [60, 940, 500, 98], {
      ...live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal),
      theme: 'daylight',
    }),
    widget('latest', 'label', [600, 960, 440, 56], {
      ...live.label(
        'latest_follower',
        'Latest follower: {value}',
        SOLID_MINIMAL_WIDGET_STYLES.label,
      ),
      theme: 'daylight',
    }),
    brand([1848, 996, 28, 28], 'mark', INK),
  ])

export default themeDesign(
  {
    slug: 'solid-minimal',
    name: 'Solid minimal',
    description:
      'Crisp opaque off-white cards with slate hairline borders, high-contrast ink, and calm spacing.',
    style: 'minimal',
    motion: 'still',
  },
  [
    waiting('starting_soon', 'Starting soon', 'Starting soon', 'Stream starts in just a moment'),
    scene('in_game', 'In game', [
      ...mainScenePerimeterWidgets(),
      cam('cam', [40, 760, 420, 250], null, {
        style: 'line',
        color: '#ffffff',
        accent: ACCENT,
        radius: 12,
      }),
      rotator('socials', [540, 1004, 840, 36], SOCIALS, {
        font: FONT,
        size: 20,
        weight: 600,
        color: INK,
        align: 'center',
      }),
      brand([1850, 1020, 26, 26], 'mark', INK),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1200, 675], { shape: 'rect', fill: PAPER }),
      cam('cam', [64, 140, 1200, 675], null, {
        style: 'line',
        color: '#ffffff',
        accent: ACCENT,
        radius: 14,
      }),
      widget('viewers', 'viewers', [1620, 44, 240, 50], {
        ...live.viewers(SOLID_MINIMAL_WIDGET_STYLES.viewers),
        theme: 'daylight',
      }),
      widget('alerts', 'alerts', [264, 150, 800, 340], live.alerts),
      widget('chat', 'chat', [1320, 140, 540, 560], {
        ...live.chat(SOLID_MINIMAL_WIDGET_STYLES.chat),
        theme: 'daylight',
      }),
      widget('events', 'events', [1320, 720, 540, 260], {
        ...live.events(SOLID_MINIMAL_WIDGET_STYLES.events),
        theme: 'daylight',
      }),
      widget('goal', 'goal', [64, 896, 560, 104], {
        ...live.goal(SOLID_MINIMAL_WIDGET_STYLES.goal),
        theme: 'daylight',
      }),
      widget('latest', 'label', [664, 920, 460, 56], {
        ...live.label('latest_sub', 'Latest sub: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
      rotator('socials', [1320, 1004, 480, 32], SOCIALS, {
        font: FONT,
        size: 18,
        weight: 600,
        color: INK,
        align: 'right',
      }),
      brand([1850, 1004, 26, 26], 'mark', INK),
    ]),
    waiting('brb', 'Be right back', 'Be right back', 'Stepping away for a brief break'),
    scene('ending', 'Ending', [
      box('bg', [0, 0, 1920, 1080], { shape: 'rect', fill: PAPER, fill2: '#dde5ef', angle: 165 }),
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
        theme: 'daylight',
      }),
      widget('top', 'label', [680, 810, 560, 56], {
        ...live.label('top_tip_session', 'Top tip: {value}', SOLID_MINIMAL_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
      brand([1848, 996, 28, 28], 'mark', INK),
    ]),
  ],
  'builtin.sparky-peeks',
)
