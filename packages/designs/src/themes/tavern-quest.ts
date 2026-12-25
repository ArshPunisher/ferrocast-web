// Tavern quest: the back room of a fantasy inn before the party sets out. Dark oak walls,
// two crimson banners with gold crests, candles burning on the table and embers drifting
// up. The headline is a parchment notice in a gilded frame, sealed in red wax, and events
// read like a quest log. The Spark is pressed into the wax seal.

import {
  brand,
  box,
  cam,
  countdown,
  cut,
  enter,
  fancyFrame,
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

const OAK = '#2a1a10'
const OAK2 = '#120b06'
const PARCH = '#efe0bb'
const PARCH2 = '#d9bf8a'
const INK = '#2b1d10'
const WINE = '#7a1f1a'
const GOLD = '#d4a94a'
const CANDLE = '#ffb347'
const SOCIALS = ['{socials}'] as const

const noticeLabel = {
  variant: 'ticket',
  accent: WINE,
  text: INK,
  background: PARCH,
  radius: 4,
  font: 'Cinzel',
  font_size: 20,
}
const goldGoal = {
  variant: 'gold',
  accent: GOLD,
  track: '#2a1a10',
  text: PARCH,
  background: '#120b06e6',
  radius: 6,
  font: 'Cinzel',
}
const logEvents = {
  variant: 'timeline',
  accent: WINE,
  text: INK,
  font: 'Hanken Grotesk',
}
const cinzel = (size: number, color = INK) => ({
  font: 'Cinzel',
  size,
  weight: 800,
  color,
})
const kicker = (size: number, color = WINE) => ({
  font: 'Cinzel',
  size,
  weight: 700,
  color,
  letter_spacing: 0.22,
  uppercase: true,
})
const lore = (size: number, color = '#5a4128') => ({
  font: 'Playfair Display',
  size,
  weight: 500,
  italic: true,
  color,
})

const wall = () => [
  box('wall', [0, 0, 1920, 1080], { shape: 'rect', fill: OAK, fill2: OAK2, angle: 180 }),
  pattern('planks', [0, 0, 1920, 900], 'lines', '#00000038', { scale: 3 }),
  pattern('embers', [0, 240, 1920, 660], 'embers', CANDLE, { moving: true, scale: 0.6 }),
]

/** A crimson banner with a gold edge and a crest, hanging from the top. */
const banner = (id: string, x: number) => [
  cut(`${id}-edge`, [x - 8, 0, 196, 448], 'shield', { fill: GOLD, fill2: '#8f6a22', angle: 180 }),
  cut(`${id}-cloth`, [x, 0, 180, 430], 'shield', {
    fill: '#a32424',
    fill2: '#5e1010',
    angle: 180,
  }),
  cut(`${id}-crest`, [x + 50, 150, 80, 80], 'star', { fill: GOLD, shadow: 'soft' }),
]

/** A candle on the table: wax, a flickering flame and its halo. */
const candle = (id: string, x: number, bottom: number, h = 190) => [
  box(`${id}-halo`, [Math.min(x - 110, 1640), bottom - h - 190, 280, 280], {
    shape: 'ellipse',
    fill: '#ffb3471a',
    fill2: '#ffb34700',
    angle: 180,
    ...enter('fade', 200, 'pulse'),
  }),
  box(`${id}-wax`, [x, bottom - h, 60, h], {
    shape: 'rect',
    fill: '#f3e6c8',
    fill2: '#cdb88f',
    angle: 90,
    radius: 6,
  }),
  cut(`${id}-flame`, [x + 14, bottom - h - 70, 32, 64], 'drop', {
    fill: '#fff1c2',
    fill2: CANDLE,
    angle: 180,
    shadow: 'glow',
    ...enter('fade', 300, 'float'),
  }),
]

const table = (y: number) => [
  box('table', [0, y, 1920, 1080 - y], {
    shape: 'rect',
    fill: '#4a2e1a',
    fill2: '#24160c',
    angle: 180,
  }),
  box('table-edge', [0, y, 1920, 8], { shape: 'rect', fill: '#6b4428' }),
]

/** The parchment notice in a gilded frame. */
const notice = (x: number, y: number, w: number, h: number) => [
  box('parch', [x, y, w, h], {
    shape: 'rect',
    fill: PARCH,
    fill2: PARCH2,
    angle: 180,
    radius: 4,
    shadow: 'soft',
    ...enter('rise', 0),
  }),
  pattern('parch-grain', [x, y, w, h], 'paper', '#7a5a2a1f'),
  fancyFrame('parch-frame', [x - 10, y - 10, w + 20, h + 20], 'stitch', {
    color: GOLD,
    accent: '#8f6a22',
    thickness: 6,
    radius: 6,
  }),
]

/** A thin rule with a small diamond in the middle. */
const flourish = (cx: number, y: number) => [
  box('rule', [cx - 220, y + 7, 440, 2], { shape: 'rect', fill: '#7a1f1a80' }),
  cut('rule-gem', [cx - 9, y, 18, 18], 'diamond', { fill: WINE }),
]

const seal = (x: number, y: number) => [
  cut('seal', [x, y, 110, 110], 'blob', {
    fill: '#b02a26',
    fill2: '#6e1210',
    angle: 150,
    shadow: 'soft',
  }),
  brand([x + 42, y + 42, 26, 26], 'mark', PARCH),
]

const waiting = (key: 'starting_soon' | 'brb', name: string, title: string, sub: string) =>
  scene(key, name, [
    ...wall(),
    ...banner('ban-l', 110),
    ...banner('ban-r', 1630),
    ...notice(470, 110, 980, 690),
    text('kicker', [520, 150, 880, 34], {
      text: key === 'starting_soon' ? 'A notice to all adventurers' : 'The party rests',
      ...kicker(22),
      align: 'center',
      ...enter('fade', 100),
    }),
    text('title', [500, 196, 920, 130], {
      text: title,
      ...cinzel(98),
      align: 'center',
      ...enter('rise', 200),
    }),
    ...flourish(960, 338),
    text('sub', [540, 370, 840, 44], {
      text: sub,
      ...lore(28),
      align: 'center',
      ...enter('fade', 500),
    }),
    ...(key === 'starting_soon'
      ? [
          text('t-label', [540, 452, 840, 32], {
            text: 'The quest begins in',
            ...kicker(20, INK),
            align: 'center',
          }),
          countdown(
            'timer',
            [540, 490, 840, 160],
            300,
            '{time}',
            { ...cinzel(130, WINE), align: 'center', ...enter('zoom', 600) },
            'Onward!',
          ),
        ]
      : [
          widget('events', 'events', [671, 488, 578, 272], {
            ...live.events(logEvents),
            max_items: 4,
          }),
        ]),
    ...seal(1360, 720),
    ...table(880),
    ...candle('c1', 230, 900),
    ...candle('c2', 1630, 900, 150),
    rotator('socials', [535, 842, 850, 34], SOCIALS, {
      ...kicker(19, PARCH),
      align: 'center',
      letter_spacing: 0.16,
    }),
    widget('goal', 'goal', [400, 964, 476, 82], live.goal(goldGoal)),
    widget(
      'latest',
      'label',
      [1078, 975, 442, 53],
      live.label('latest_follower', 'New recruit: {value}', noticeLabel),
    ),
  ])

export default themeDesign(
  {
    slug: 'tavern-quest',
    name: 'Tavern quest',
    description:
      'A fantasy inn before the quest: parchment in a gilded frame, crimson banners, candles and a quest log.',
    style: 'retro',
    motion: 'smooth',
  },
  [
    scene('in_game', 'In game', [
      box('log', [40, 40, 408, 150], {
        shape: 'rect',
        fill: PARCH,
        fill2: PARCH2,
        angle: 180,
        radius: 4,
        shadow: 'soft',
      }),
      fancyFrame('log-frame', [34, 34, 420, 162], 'stitch', {
        color: GOLD,
        accent: '#8f6a22',
        thickness: 4,
        radius: 6,
      }),
      text('log-head', [60, 52, 367, 26], { text: 'Quest log', ...kicker(17) }),
      widget(
        'latest',
        'label',
        [54, 83, 381, 46],
        live.label('latest_follower', 'New recruit: {value}', {
          ...noticeLabel,
          variant: 'underline',
          background: '#00000000',
          font: 'Hanken Grotesk',
        }),
      ),
      widget(
        'sub',
        'label',
        [54, 132, 381, 46],
        live.label('latest_sub', 'Sworn in: {value}', {
          ...noticeLabel,
          variant: 'underline',
          background: '#00000000',
          font: 'Hanken Grotesk',
        }),
      ),
      widget('alerts', 'alerts', [620, 40, 680, 357], live.alerts),
      widget('goal', 'goal', [1455, 50, 425, 82], live.goal(goldGoal)),
      mat('cam-mat', [44, 744, 378, 236], OAK2, 10, 6),
      cam('cam', [44, 744, 378, 236], 'stitch', {
        color: GOLD,
        accent: '#8f6a22',
        thickness: 4,
        radius: 6,
      }),
      brand([394, 994, 24, 24], 'mark', GOLD),
      box('ev-plate', [1557, 671, 323, 289], { shape: 'rect', fill: '#120b06d9', radius: 6 }),
      text('ev-head', [1577, 685, 282, 26], { text: 'Deeds of the day', ...kicker(15, GOLD) }),
      widget('events', 'events', [1571, 717, 296, 230], {
        ...live.events({ ...logEvents, text: PARCH, accent: GOLD }),
        max_items: 4,
      }),
      rotator('socials', [1557, 995, 323, 31], SOCIALS, {
        ...kicker(15, PARCH),
        letter_spacing: 0.12,
        align: 'center',
        shadow: 'soft',
      }),
    ]),
    scene('just_chatting', 'Just chatting', [
      ...surround('bg', [60, 80, 1100, 685], { fill: OAK, fill2: OAK2, angle: 180 }),
      mat('cam-mat', [60, 80, 1100, 685], OAK2, 12, 6),
      cam('cam', [60, 80, 1100, 685], 'stitch', {
        color: GOLD,
        accent: '#8f6a22',
        thickness: 5,
        radius: 6,
      }),
      ...notice(1411, 90, 459, 629),
      text('chat-head', [1428, 109, 425, 37], {
        text: 'Tavern talk',
        ...cinzel(31),
        align: 'center',
      }),
      box('chat-rule', [1555, 151, 170, 2], { shape: 'rect', fill: '#7a1f1a80' }),
      widget(
        'chat',
        'chat',
        [1425, 165, 432, 541],
        live.chat({
          variant: 'plates',
          accent: GOLD,
          text: PARCH,
          background: '#2a1a10',
          radius: 4,
          font: 'Hanken Grotesk',
        }),
      ),
      widget('alerts', 'alerts', [270, 140, 680, 357], live.alerts),
      ...table(880),
      brand([1838, 104, 24, 24], 'mark', WINE),
      widget('goal', 'goal', [60, 964, 476, 82], live.goal(goldGoal)),
      widget(
        'latest',
        'label',
        [660, 975, 408, 53],
        live.label('latest_sub', 'Sworn in: {value}', noticeLabel),
      ),
      rotator('socials', [1255, 985, 425, 31], SOCIALS, {
        ...kicker(15, PARCH),
        letter_spacing: 0.12,
      }),
    ]),
    waiting(
      'starting_soon',
      'Starting soon',
      'Starting soon',
      'Sharpen your blades and pull up a stool.',
    ),
    waiting('brb', 'Be right back', 'Be right back', 'A short rest. The fire keeps burning.'),
    scene('ending', 'Ending', [
      ...wall(),
      ...banner('ban-l', 110),
      ...banner('ban-r', 1630),
      ...notice(470, 110, 980, 690),
      text('kicker', [520, 150, 880, 34], {
        text: 'Here ends the tale',
        ...kicker(22),
        align: 'center',
      }),
      text('title', [500, 196, 920, 130], {
        text: 'Quest complete',
        ...cinzel(92),
        align: 'center',
        ...enter('rise', 200),
      }),
      ...flourish(960, 338),
      text('sub', [540, 370, 840, 44], {
        text: 'Thank you for riding with the party.',
        ...lore(28),
        align: 'center',
      }),
      widget(
        'top',
        'label',
        [705, 440, 510, 53],
        live.label('top_tip_session', 'Top tribute: {value}', noticeLabel),
      ),
      widget(
        'subs',
        'label',
        [705, 521, 510, 53],
        live.label('session_subs', 'Sworn in tonight: {value}', noticeLabel),
      ),
      widget('events', 'events', [705, 618, 510, 162], { ...live.events(logEvents), max_items: 3 }),
      ...seal(1360, 720),
      ...table(880),
      ...candle('c1', 230, 900),
      ...candle('c2', 1630, 900, 150),
      rotator('socials', [535, 842, 850, 34], SOCIALS, {
        ...kicker(19, PARCH),
        align: 'center',
        letter_spacing: 0.16,
      }),
    ]),
  ],
  'builtin.sparky-peeks',
)
