// Clean glass: light frosted glass cards with Cerulean accents, slate ink, and crisp hairline
// borders. Designed to stay legible over both dark gameplay and bright frames without blur.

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

const BG = '#eef4fa'
const GLASS = '#f8fafce6'
const INK = '#0f172a'
const MUTED = '#334155'
const ACCENT = '#0369a1'
const TRACK = '#0f172a1a'
const FONT = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

const baseStyle: WidgetStyle = {
  variant: 'clean_glass',
  accent: ACCENT,
  text: INK,
  muted: MUTED,
  background: GLASS,
  radius: 16,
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
  goal: { ...baseStyle, track: TRACK, radius: 16 },
  label: { ...baseStyle, radius: 14 },
  chat: { ...baseStyle, radius: 18 },
  events: { ...baseStyle, muted: INK, radius: 16 },
}

const mainScenePerimeterWidgets = () => [
  widget('label', 'label', [40, 40, 420, 56], {
    ...live.label('latest_follower', 'Latest follower: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
    theme: 'daylight',
  }),
  widget('goal', 'goal', [40, 112, 460, 108], {
    ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
    theme: 'daylight',
  }),
  widget('viewers', 'viewers', [1620, 40, 260, 56], {
    ...live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
    theme: 'daylight',
  }),
  widget('alerts', 'alerts', [560, 40, 800, 340], { ...live.alerts, theme: 'daylight' }),
  widget('chat', 'chat', [1480, 120, 400, 420], {
    ...live.chat(CLEAN_GLASS_WIDGET_STYLES.chat),
    theme: 'daylight',
  }),
  widget('events', 'events', [1480, 720, 400, 280], {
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
      : widget('events', 'events', [640, 610, 640, 260], {
          ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
          theme: 'daylight',
        }),
    widget('goal', 'goal', [60, 940, 500, 98], {
      ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
      theme: 'daylight',
    }),
    widget('latest', 'label', [600, 960, 440, 56], {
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
      cam('cam', [40, 760, 420, 250], null, {
        style: 'line',
        color: '#ffffffd9',
        accent: '#0284c7',
        radius: 16,
      }),
      box('soc-bg', [540, 996, 840, 48], {
        shape: 'rect',
        fill: GLASS,
        stroke: '#ffffffb8',
        stroke_width: 1,
        radius: 24,
      }),
      rotator('socials', [560, 1002, 800, 36], SOCIALS, {
        font: FONT,
        size: 20,
        weight: 600,
        color: INK,
        align: 'center',
      }),
      box('brand-bg', [1836, 1004, 44, 44], {
        shape: 'rect',
        fill: GLASS,
        stroke: '#ffffffb8',
        stroke_width: 1,
        radius: 12,
      }),
      brand([1845, 1013, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1200, 675], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1200, 675], null, {
        style: 'line',
        color: '#ffffffd9',
        accent: '#0284c7',
        radius: 18,
      }),
      widget('viewers', 'viewers', [1620, 44, 240, 56], {
        ...live.viewers(CLEAN_GLASS_WIDGET_STYLES.viewers),
        theme: 'daylight',
      }),
      widget('alerts', 'alerts', [264, 150, 800, 340], { ...live.alerts, theme: 'daylight' }),
      widget('chat', 'chat', [1320, 140, 540, 560], {
        ...live.chat(CLEAN_GLASS_WIDGET_STYLES.chat),
        theme: 'daylight',
      }),
      widget('events', 'events', [1320, 720, 540, 260], {
        ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        theme: 'daylight',
      }),
      widget('goal', 'goal', [64, 896, 560, 104], {
        ...live.goal(CLEAN_GLASS_WIDGET_STYLES.goal),
        theme: 'daylight',
      }),
      widget('latest', 'label', [664, 920, 460, 56], {
        ...live.label('latest_sub', 'Latest sub: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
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
      widget('events', 'events', [640, 440, 640, 320], {
        ...live.events(CLEAN_GLASS_WIDGET_STYLES.events),
        max_items: 5,
        theme: 'daylight',
      }),
      widget('top', 'label', [680, 810, 560, 56], {
        ...live.label('top_tip_session', 'Top tip: {value}', CLEAN_GLASS_WIDGET_STYLES.label),
        theme: 'daylight',
      }),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
