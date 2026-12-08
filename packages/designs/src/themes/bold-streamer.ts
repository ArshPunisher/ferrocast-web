// Bold streamer: high-impact obsidian broadcast plates, punchy molten-orange accent stripes,
// strong Bricolage Grotesque typography, and vivid complete progress bars.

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

const BG = '#0b0e15'
const CARD = '#0d0f14f0'
const INK = '#ffffff'
const MUTED = '#cbd5e1'
const WIDGET_MUTED = '#ffb347'
const ACCENT = '#ff9a1f'
const TRACK = '#ffffff1f'
const HEAD = 'Bricolage Grotesque'
const BODY = 'Hanken Grotesk'
const SOCIALS = ['{socials}'] as const

const baseStyle: WidgetStyle = {
  variant: 'bold_streamer',
  accent: ACCENT,
  text: INK,
  muted: WIDGET_MUTED,
  background: CARD,
  radius: 10,
  font: HEAD,
}

export const BOLD_STREAMER_WIDGET_STYLES: Readonly<{
  viewers: WidgetStyle
  goal: WidgetStyle
  label: WidgetStyle
  chat: WidgetStyle
  events: WidgetStyle
}> = {
  viewers: { ...baseStyle, radius: 10 },
  goal: { ...baseStyle, track: TRACK, radius: 10 },
  label: { ...baseStyle, font: BODY, radius: 10 },
  chat: { ...baseStyle, font: BODY, radius: 10 },
  events: { ...baseStyle, font: BODY, radius: 10 },
}

const mainScenePerimeterWidgets = () => [
  widget(
    'label',
    'label',
    [40, 40, 440, 58],
    live.label('latest_follower', 'Follower: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
  ),
  widget('goal', 'goal', [40, 114, 480, 112], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
  widget(
    'viewers',
    'viewers',
    [1610, 40, 270, 54],
    live.viewers(BOLD_STREAMER_WIDGET_STYLES.viewers),
  ),
  widget('alerts', 'alerts', [560, 40, 800, 340], live.alerts),
  widget('chat', 'chat', [1480, 120, 400, 420], live.chat(BOLD_STREAMER_WIDGET_STYLES.chat)),
  widget('events', 'events', [1480, 720, 400, 280], {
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
          [640, 610, 640, 260],
          live.events(BOLD_STREAMER_WIDGET_STYLES.events),
        ),
    widget('goal', 'goal', [60, 936, 520, 102], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
    widget(
      'latest',
      'label',
      [620, 958, 440, 58],
      live.label('latest_follower', 'Follower: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
    ),
    brand([1848, 996, 28, 28], 'mark', ACCENT),
  ])

export default themeDesign(
  {
    slug: 'bold-streamer',
    name: 'Bold streamer',
    description:
      'High-impact obsidian plates with vivid amber stripes, uppercase display labels, and bold borders.',
    style: 'bold',
    motion: 'lively',
  },
  [
    waiting('starting_soon', 'Starting soon', 'Starting soon', 'Hype starts right here'),
    scene('in_game', 'In game', [
      ...mainScenePerimeterWidgets(),
      cam('cam', [40, 760, 420, 250], 'hud', {
        style: 'corners',
        color: ACCENT,
        accent: '#33d4ff',
        radius: 10,
      }),
      box('soc-bg', [540, 998, 840, 44], {
        shape: 'rect',
        fill: CARD,
        stroke: '#ffffff14',
        stroke_width: 1,
        radius: 10,
      }),
      rotator('socials', [560, 1002, 800, 36], SOCIALS, {
        font: BODY,
        size: 20,
        weight: 700,
        color: INK,
        align: 'center',
      }),
      box('brand-bg', [1836, 1004, 44, 44], {
        shape: 'rect',
        fill: CARD,
        stroke: '#ffffff14',
        stroke_width: 1,
        radius: 10,
      }),
      brand([1845, 1013, 26, 26], 'mark', ACCENT),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [64, 140, 1200, 675], { shape: 'rect', fill: BG }),
      cam('cam', [64, 140, 1200, 675], 'hud', {
        style: 'corners',
        color: ACCENT,
        accent: '#33d4ff',
        radius: 12,
      }),
      widget(
        'viewers',
        'viewers',
        [1610, 44, 250, 52],
        live.viewers(BOLD_STREAMER_WIDGET_STYLES.viewers),
      ),
      widget('alerts', 'alerts', [264, 150, 800, 340], live.alerts),
      widget('chat', 'chat', [1320, 140, 540, 560], live.chat(BOLD_STREAMER_WIDGET_STYLES.chat)),
      widget(
        'events',
        'events',
        [1320, 720, 540, 260],
        live.events(BOLD_STREAMER_WIDGET_STYLES.events),
      ),
      widget('goal', 'goal', [64, 896, 560, 108], live.goal(BOLD_STREAMER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [664, 920, 460, 58],
        live.label('latest_sub', 'Latest sub: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
      ),
      rotator('socials', [1320, 1004, 480, 32], SOCIALS, {
        font: BODY,
        size: 18,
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
      widget('events', 'events', [640, 440, 640, 320], {
        ...live.events(BOLD_STREAMER_WIDGET_STYLES.events),
        max_items: 5,
      }),
      widget(
        'top',
        'label',
        [680, 810, 560, 58],
        live.label('top_tip_session', 'Top tip: {value}', BOLD_STREAMER_WIDGET_STYLES.label),
      ),
      brand([1848, 996, 28, 28], 'mark', ACCENT),
    ]),
  ],
  'builtin.sparky-peeks',
)
