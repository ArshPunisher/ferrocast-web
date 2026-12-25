// Brutal mono: a Swiss poster gone loud. Off-white paper, black ink, one signal orange.
// Huge Anton capitals set flush left, heavy rules, a faint grid, index numbers and mono
// metadata, hard offset shadows instead of glows. Nothing drifts; it just lands. The Spark
// sits in the crop mark at the corner like a printer's mark.

import {
  brand,
  box,
  cam,
  countdown,
  enter,
  live,
  mat,
  pattern,
  rotator,
  scene,
  surround,
  text,
  themeDesign,
  widget,
} from '../kit'

const PAPER = '#f2f0eb'
const INK = '#0a0a0a'
const SIGNAL = '#ff3b00'
const SOCIALS = ['{socials}'] as const

const inkLabel = {
  variant: 'underline',
  accent: SIGNAL,
  text: INK,
  background: PAPER,
  radius: 0,
  font: 'JetBrains Mono',
  uppercase: true,
}
const ticksGoal = {
  variant: 'ticks',
  accent: SIGNAL,
  track: '#d9d5cc',
  text: INK,
  background: PAPER,
  radius: 0,
  font: 'JetBrains Mono',
  uppercase: true,
}
const stackEvents = {
  variant: 'stack',
  accent: SIGNAL,
  text: INK,
  background: PAPER,
  font: 'JetBrains Mono',
  uppercase: true,
}
const anton = (size: number, color = INK) => ({
  font: 'Anton',
  size,
  weight: 400,
  color,
  uppercase: true,
  letter_spacing: -0.01,
})
const mono = (size: number, color = INK) => ({
  font: 'JetBrains Mono',
  size,
  weight: 600,
  color,
  uppercase: true,
  letter_spacing: 0.08,
})

/** Paper, a faint grid and the top bar with metadata. */
const sheet = (index: string, label: string) => [
  box('paper', [0, 0, 1920, 1080], { shape: 'rect', fill: PAPER }),
  pattern('grid', [0, 0, 1920, 1080], 'grid', '#0a0a0a0f', { scale: 3 }),
  box('bar', [0, 0, 1920, 64], { shape: 'rect', fill: INK }),
  text('bar-idx', [40, 14, 200, 40], { text: index, ...mono(26, SIGNAL) }),
  text('bar-label', [240, 14, 900, 40], { text: label, ...mono(26, PAPER) }),
  text('bar-date', [1240, 14, 600, 40], {
    text: 'Live broadcast  /  Vol. 01',
    ...mono(26, PAPER),
    align: 'right',
  }),
]

const rule = (id: string, x: number, y: number, w: number, h = 10, c = INK) =>
  box(id, [x, y, w, h], { shape: 'rect', fill: c, ...enter('wipe', 100) })

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    ...sheet(
      key === 'starting_soon' ? '01' : '02',
      key === 'starting_soon' ? 'Opening' : 'Intermission',
    ),
    text('title', [40, 110, 1300, 600], {
      text: title,
      ...anton(256),
      split: 'words',
      ...enter('rise', 100),
    }),
    rule('rule', 40, 720, 1840),
    text('sub', [40, 750, 1000, 50], { text: sub, ...mono(30), ...enter('fade', 500) }),
    ...(key === 'starting_soon'
      ? [
          box('timer-shadow', [1392, 252, 480, 300], { shape: 'rect', fill: SIGNAL }),
          box('timer-box', [1380, 240, 480, 300], { shape: 'rect', fill: INK }),
          text('timer-label', [1410, 262, 420, 40], { text: 'T minus', ...mono(26, SIGNAL) }),
          countdown(
            'timer',
            [1400, 300, 440, 220],
            300,
            '{time}',
            { ...anton(170, PAPER), align: 'center', ...enter('fade', 400) },
            'Now',
          ),
        ]
      : [widget('events', 'events', [1455, 240, 425, 357], live.events(stackEvents))]),
    widget('goal', 'goal', [1285, 765, 595, 85], live.goal(ticksGoal)),
    rule('rule-b', 40, 900, 1840, 4),
    rotator('socials', [40, 938, 765, 43], SOCIALS, mono(27)),
    widget(
      'latest',
      'label',
      [1285, 933, 595, 51],
      live.label('latest_follower', 'Latest follow: {value}', inkLabel),
    ),
    box('crop-h', [1840, 1040, 60, 4], { shape: 'rect', fill: INK }),
    box('crop-v', [1876, 1004, 4, 60], { shape: 'rect', fill: INK }),
    brand([1840, 1004, 28, 28], 'mark', INK),
  ])

export default themeDesign(
  {
    slug: 'brutal-mono',
    name: 'Brutal mono',
    description:
      'A loud Swiss poster: paper, black ink, one signal orange, huge Anton capitals and heavy rules.',
    style: 'minimal',
    motion: 'still',
  },
  [
    scene('in_game', 'In game', [
      box('tl', [40, 40, 391, 119], { shape: 'rect', fill: PAPER, shadow: 'hard' }),
      box('tl-bar', [40, 40, 391, 9], { shape: 'rect', fill: INK }),
      widget(
        'latest',
        'label',
        [54, 54, 364, 48],
        live.label('latest_follower', 'Follow: {value}', inkLabel),
      ),
      widget(
        'sub',
        'label',
        [54, 104, 364, 48],
        live.label('latest_sub', 'Sub: {value}', inkLabel),
      ),
      widget('alerts', 'alerts', [620, 40, 680, 357], live.alerts),
      box('tr', [1472, 40, 408, 102], { shape: 'rect', fill: PAPER, shadow: 'hard' }),
      box('tr-bar', [1472, 40, 408, 9], { shape: 'rect', fill: SIGNAL }),
      widget('goal', 'goal', [1480, 52, 391, 85], live.goal(ticksGoal)),
      mat('cam-mat', [44, 754, 378, 236], INK, 10),
      cam('cam', [44, 754, 378, 236], null, {
        style: 'line',
        color: INK,
        accent: SIGNAL,
        thickness: 2,
      }),
      box('cam-tag', [34, 704, 200, 44], { shape: 'rect', fill: INK }),
      text('cam-tag-t', [48, 710, 180, 34], { text: 'Cam 01', ...mono(24, PAPER) }),
      box('cam-tag-dot', [204, 718, 16, 16], { shape: 'rect', fill: SIGNAL }),
      brand([394, 1006, 26, 26], 'mark', SIGNAL),
      box('soc', [1438, 1008, 442, 44], { shape: 'rect', fill: INK }),
      rotator('socials', [1455, 1013, 408, 34], SOCIALS, { ...mono(20, PAPER), align: 'right' }),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [40, 104, 1100, 663], { fill: PAPER }),
      pattern('grid', [1320, 64, 600, 1016], 'grid', '#0a0a0a0f', { scale: 3 }),
      box('bar', [0, 0, 1920, 64], { shape: 'rect', fill: INK }),
      text('bar-idx', [40, 14, 200, 40], { text: '03', ...mono(26, SIGNAL) }),
      text('bar-label', [240, 14, 900, 40], { text: 'In conversation', ...mono(26, PAPER) }),
      mat('cam-mat', [40, 104, 1100, 663], INK, 10),
      cam('cam', [40, 104, 1100, 663], null, {
        style: 'line',
        color: INK,
        accent: SIGNAL,
        thickness: 2,
      }),
      text('chat-head', [1421, 96, 459, 110], { text: 'Chat', ...anton(110) }),
      rule('chat-rule', 1421, 210, 459, 8),
      widget(
        'chat',
        'chat',
        [1421, 230, 459, 544],
        live.chat({
          variant: 'lines',
          accent: SIGNAL,
          text: INK,
          background: '#f2f0eb00',
          font: 'Hanken Grotesk',
        }),
      ),
      widget('alerts', 'alerts', [250, 160, 680, 357], live.alerts),
      rule('rule-b', 40, 900, 1840, 4),
      widget('goal', 'goal', [40, 945, 527, 85], live.goal(ticksGoal)),
      widget(
        'latest',
        'label',
        [739, 959, 442, 51],
        live.label('latest_sub', 'Latest sub: {value}', inkLabel),
      ),
      rotator('socials', [1344, 965, 476, 37], SOCIALS, { ...mono(22), align: 'right' }),
      box('crop-h', [1840, 1040, 60, 4], { shape: 'rect', fill: INK }),
      box('crop-v', [1876, 1004, 4, 60], { shape: 'rect', fill: INK }),
      brand([1840, 1004, 28, 28], 'mark', INK),
    ]),
    waiting(
      'starting_soon',
      'Starting soon',
      'Starting soon',
      'Doors open in a few minutes. Find a seat.',
    ),
    waiting('brb', 'Be right back', 'Be right back', 'Short break. The stream will continue.'),
    scene('ending', 'Ending', [
      ...sheet('04', 'Closing'),
      text('title', [40, 110, 1300, 600], {
        text: 'That is all',
        ...anton(256),
        split: 'words',
        ...enter('rise', 100),
      }),
      rule('rule', 40, 720, 1840),
      text('sub', [40, 750, 1000, 50], {
        text: 'Thank you for watching. Same time next week.',
        ...mono(30),
      }),
      text('credits', [1455, 110, 425, 40], { text: 'Credits', ...mono(28, SIGNAL) }),
      widget('events', 'events', [1455, 160, 425, 340], live.events(stackEvents)),
      widget(
        'top',
        'label',
        [1285, 769, 595, 51],
        live.label('top_tip_session', 'Top tip: {value}', inkLabel),
      ),
      rule('rule-b', 40, 900, 1840, 4),
      rotator('socials', [40, 938, 765, 43], SOCIALS, mono(27)),
      box('crop-h', [1840, 1040, 60, 4], { shape: 'rect', fill: INK }),
      box('crop-v', [1876, 1004, 4, 60], { shape: 'rect', fill: INK }),
      brand([1840, 1004, 28, 28], 'mark', INK),
    ]),
  ],
  'builtin.sparky-peeks',
)
