import type { Scene, ThemeDesign, Widget } from '@ferrocast/api'
import {
  box,
  cam,
  countdown,
  enter,
  fx,
  live,
  musicPiece,
  pattern,
  rotator,
  sound,
  surround,
  text,
  widget,
  type Box,
} from '../../kit'
import {
  NEON_DESIGN_IDS,
  NEON_FONTS,
  NEON_NIGHT,
  NEON_ORIGIN,
  NEON_PACK_DESCRIPTION,
  NEON_PACK_NAME,
  NEON_WIDGET_STYLES,
} from './tokens'

const SOCIALS = ['{socials}'] as const

const makeScene = (
  key: Scene['key'],
  name: string,
  width: number,
  height: number,
  layers: Widget[],
  background: string | null = NEON_NIGHT.bg,
): Scene => ({ key, name, width, height, background, layers })

const gridBackdrop = (w: number, h: number, speed = 1.1, reactive = true): Widget[] => [
  fx('world', [0, 0, w, h], {
    preset: 'nightdrive',
    color: NEON_NIGHT.cyan,
    color2: NEON_NIGHT.magenta,
    background: NEON_NIGHT.bg,
    speed,
    density: 1.1,
    reactive,
  }),
  pattern(
    'grid-floor',
    [0, Math.round(h * 0.44), w, h - Math.round(h * 0.44)],
    'perspective',
    NEON_NIGHT.cyanWash,
    { scale: 1.2, moving: true },
  ),
  pattern('crt-lines', [0, 0, w, h], 'scanlines', NEON_NIGHT.scanlineTint, {
    scale: 1,
    moving: false,
  }),
  box('shade', [0, 0, w, h], {
    shape: 'rect',
    fill: NEON_NIGHT.shadeTop,
    fill2: NEON_NIGHT.shadeBottom,
    angle: 180,
  }),
]

const heroCard = (b: Box, badgeText: string): Widget[] => {
  const [x, y, w, h] = b
  const pillW = Math.min(440, Math.round(w * 0.65))
  const pillX = x + Math.round((w - pillW) / 2)
  return [
    box('hero-plate', b, {
      shape: 'rect',
      fill: NEON_NIGHT.panel,
      stroke: NEON_NIGHT.cyan,
      stroke_width: 2,
      radius: 18,
      shadow: 'glow',
      ...enter('fade', 60),
    }),
    box('hero-accent', [x, y, w, 6], {
      shape: 'rect',
      fill: NEON_NIGHT.magenta,
      fill2: NEON_NIGHT.cyan,
      angle: 90,
      radius: 6,
      ...enter('wipe', 100),
    }),
    box('badge-plate', [pillX, y + 36, pillW, 44], {
      shape: 'rect',
      fill: NEON_NIGHT.bgDeep,
      stroke: NEON_NIGHT.magenta,
      stroke_width: 2,
      radius: 22,
      ...enter('drop', 120),
    }),
    text('badge-text', [pillX, y + 43, pillW, 30], {
      text: badgeText,
      font: NEON_FONTS.mono,
      size: 20,
      weight: 700,
      color: NEON_NIGHT.magentaText,
      align: 'center',
      uppercase: true,
      letter_spacing: 0.14,
      ...enter('fade', 150),
    }),
    // Bottom corner trim accent kept subtle below card edge.
    box('hero-foot-line', [x + 36, y + h - 18, w - 72, 2], {
      shape: 'rect',
      fill: NEON_NIGHT.cyan,
      fill2: NEON_NIGHT.magenta,
      angle: 90,
    }),
  ]
}

const neonTitle = (words: string, b: Box, size: number) =>
  text('title', b, {
    text: words,
    font: NEON_FONTS.display,
    size,
    weight: 800,
    color: NEON_NIGHT.text,
    align: 'center',
    effect: 'neon',
    color2: NEON_NIGHT.cyan,
    uppercase: true,
    letter_spacing: 0.04,
    ...enter('rise', 180),
  })

const neonSub = (words: string, b: Box, size = 30) =>
  text('sub', b, {
    text: words,
    font: NEON_FONTS.body,
    size,
    weight: 500,
    color: NEON_NIGHT.textMuted,
    align: 'center',
    ...enter('fade', 320),
  })

const neonBeat = (b: Box, titleSize = 24) =>
  musicPiece('music', b, {
    look: 'wave',
    color: NEON_NIGHT.cyan,
    color2: NEON_NIGHT.magenta,
    text_color: NEON_NIGHT.text,
    background: NEON_NIGHT.panelDeep,
    font: NEON_FONTS.body,
    title_size: titleSize,
    show_title: true,
    only_playing: true,
  })

const neonSocials = (b: Box, align: 'left' | 'center' | 'right' = 'center', size = 24) =>
  rotator('socials', b, SOCIALS, {
    font: NEON_FONTS.body,
    size,
    weight: 600,
    color: NEON_NIGHT.text,
    align,
  })

// ------------------------------------------------------------------ Landscape 1920x1080

function landscapeScenes(): Scene[] {
  const camHoleL: Box = [44, 56, 1220, 868]
  return [
    makeScene('starting_soon', 'Starting soon', 1920, 1080, [
      ...gridBackdrop(1920, 1080, 1.15, true),
      ...heroCard([260, 130, 1400, 740], 'SIGNAL ONLINE'),
      neonTitle('Starting soon', [320, 232, 1280, 124], 96),
      neonSub('Powering up the midnight grid. Stream starts shortly.', [360, 366, 1200, 48], 30),
      countdown(
        'timer',
        [660, 434, 600, 140],
        300,
        '{time}',
        {
          font: NEON_FONTS.mono,
          size: 88,
          weight: 700,
          color: NEON_NIGHT.cyanText,
          align: 'center',
          shadow: 'glow',
          countdown_look: 'digital',
          countdown_up: true,
        },
        'Live now',
      ),
      neonBeat([380, 600, 1160, 148], 26),
      neonSocials([460, 782, 1000, 44], 'center', 24),
      widget('goal', 'goal', [48, 944, 540, 88], live.goal(NEON_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [1332, 956, 540, 64],
        live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
      ),
      sound('sound', {
        on_show: 'riser',
        last_ticks: true,
        at_zero: 'impact',
        volume: 0.55,
        duck: true,
      }),
    ]),
    makeScene(
      'in_game',
      'In game',
      1920,
      1080,
      [
        cam('cam', [36, 706, 464, 276], 'tube', {
          style: 'glow',
          color: NEON_NIGHT.cyan,
          accent: NEON_NIGHT.magenta,
          thickness: 3,
          radius: 14,
          label: 'Live',
        }),
        fx('bar', [0, 990, 1920, 90], {
          preset: 'nightdrive',
          color: NEON_NIGHT.cyan,
          color2: NEON_NIGHT.magenta,
          background: NEON_NIGHT.bg,
          speed: 0.85,
          density: 0.7,
          reactive: true,
        }),
        box('bar-seam', [0, 988, 1920, 2], {
          shape: 'rect',
          fill: NEON_NIGHT.cyan,
          fill2: NEON_NIGHT.magenta,
          angle: 90,
          shadow: 'glow',
        }),
        box('socials-plate', [28, 1002, 480, 56], {
          shape: 'rect',
          fill: NEON_NIGHT.panel,
          stroke: NEON_NIGHT.magenta,
          stroke_width: 1,
          radius: 10,
        }),
        neonSocials([44, 1011, 448, 38], 'left', 22),
        widget('alerts', 'alerts', [560, 48, 800, 420], live.alerts),
        widget(
          'latest',
          'label',
          [36, 32, 460, 64],
          live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
        ),
        widget('events', 'events', [1464, 32, 420, 290], live.events(NEON_WIDGET_STYLES.events)),
        widget('goal', 'goal', [540, 998, 620, 64], live.goal(NEON_WIDGET_STYLES.goal)),
        neonBeat([1196, 996, 688, 66], 22),
      ],
      null,
    ),
    makeScene(
      'just_chatting',
      'Just chatting',
      1920,
      1080,
      [
        ...surround('bg', camHoleL, { fill: NEON_NIGHT.bg }, { w: 1920, h: 1080 }),
        fx('side-fx', [1308, 0, 612, 1080], {
          preset: 'nightdrive',
          color: NEON_NIGHT.cyan,
          color2: NEON_NIGHT.magenta,
          background: NEON_NIGHT.bg,
          speed: 0.75,
          density: 0.8,
          reactive: true,
        }),
        box('side-shade', [1308, 0, 612, 1080], { shape: 'rect', fill: NEON_NIGHT.panelSide }),
        box('side-seam', [1306, 0, 3, 1080], {
          shape: 'rect',
          fill: NEON_NIGHT.magenta,
          fill2: NEON_NIGHT.cyan,
          angle: 180,
        }),
        cam('cam', camHoleL, 'tube', {
          style: 'glow',
          color: NEON_NIGHT.cyan,
          accent: NEON_NIGHT.magenta,
          thickness: 4,
          radius: 18,
          label: 'Chat',
        }),
        widget('alerts', 'alerts', [254, 92, 800, 420], live.alerts),
        widget('chat', 'chat', [1332, 44, 552, 780], live.chat(NEON_WIDGET_STYLES.chat)),
        box('socials-plate', [1332, 842, 552, 48], {
          shape: 'rect',
          fill: NEON_NIGHT.panel,
          radius: 10,
        }),
        neonSocials([1348, 848, 520, 36], 'center', 22),
        neonBeat([1332, 906, 552, 128], 22),
        widget(
          'latest',
          'label',
          [44, 962, 520, 68],
          live.label('latest_sub', 'Latest sub: {value}', NEON_WIDGET_STYLES.label),
        ),
        widget('goal', 'goal', [596, 952, 668, 88], live.goal(NEON_WIDGET_STYLES.goal)),
      ],
      null,
    ),
    makeScene('brb', 'Be right back', 1920, 1080, [
      ...gridBackdrop(1920, 1080, 0.75, true),
      ...heroCard([240, 110, 1440, 840], 'STANDBY MODE'),
      neonTitle('Be right back', [320, 208, 1280, 120], 92),
      neonSub('Stepping away for a short recharge. Back soon.', [360, 338, 1200, 46], 30),
      neonBeat([360, 412, 1200, 144], 24),
      widget('events', 'events', [360, 586, 620, 260], live.events(NEON_WIDGET_STYLES.events)),
      widget('goal', 'goal', [1020, 608, 540, 92], live.goal(NEON_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [1020, 736, 540, 68],
        live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
      ),
      neonSocials([460, 876, 1000, 44], 'center', 24),
      sound('sound', { on_show: 'whoosh', loop: 'hum', volume: 0.45, duck: true }),
    ]),
    makeScene('ending', 'Ending', 1920, 1080, [
      ...gridBackdrop(1920, 1080, 0.55, false),
      ...heroCard([220, 96, 1480, 880], 'SIGNAL SIGN-OFF'),
      neonTitle('Thanks for watching', [300, 192, 1320, 112], 78),
      neonSub('Appreciate everyone who tuned into tonight’s run.', [360, 314, 1200, 46], 28),
      widget('events', 'events', [340, 396, 600, 320], live.events(NEON_WIDGET_STYLES.events)),
      widget(
        'top',
        'label',
        [980, 412, 600, 68],
        live.label('top_supporter_session', 'Top fan: {value}', NEON_WIDGET_STYLES.label),
      ),
      widget(
        'follows',
        'label',
        [980, 504, 600, 68],
        live.label('session_follows', 'Session follows: {value}', NEON_WIDGET_STYLES.label),
      ),
      neonBeat([980, 600, 600, 124], 22),
      neonSocials([360, 884, 1200, 44], 'center', 24),
      sound('sound', { on_show: 'chime', volume: 0.5, duck: true }),
    ]),
  ]
}

// ------------------------------------------------------------------ Vertical 1080x1920

function verticalScenes(): Scene[] {
  const camHoleV: Box = [72, 96, 936, 760]
  return [
    makeScene('starting_soon', 'Starting soon', 1080, 1920, [
      ...gridBackdrop(1080, 1920, 1.15, true),
      ...heroCard([64, 240, 952, 1120], 'SIGNAL ONLINE'),
      neonTitle('Starting soon', [100, 356, 880, 180], 70),
      neonSub('Warming up the midnight grid. Stream starts soon.', [110, 540, 860, 84], 30),
      countdown(
        'timer',
        [190, 668, 700, 150],
        300,
        '{time}',
        {
          font: NEON_FONTS.mono,
          size: 92,
          weight: 700,
          color: NEON_NIGHT.cyanText,
          align: 'center',
          shadow: 'glow',
          countdown_look: 'digital',
          countdown_up: true,
        },
        'Live now',
      ),
      neonBeat([120, 868, 840, 180], 26),
      neonSocials([120, 1144, 840, 56], 'center', 26),
      widget('goal', 'goal', [84, 1432, 912, 96], live.goal(NEON_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [84, 1564, 912, 72],
        live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
      ),
      sound('sound', {
        on_show: 'riser',
        last_ticks: true,
        at_zero: 'impact',
        volume: 0.55,
        duck: true,
      }),
    ]),
    makeScene(
      'in_game',
      'In game',
      1080,
      1920,
      [
        widget(
          'latest',
          'label',
          [56, 56, 464, 68],
          live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
        ),
        widget('goal', 'goal', [544, 48, 480, 88], live.goal(NEON_WIDGET_STYLES.goal)),
        widget('alerts', 'alerts', [24, 116, 1032, 580], live.alerts),
        cam('cam', [56, 1340, 420, 420], 'tube', {
          style: 'glow',
          color: NEON_NIGHT.cyan,
          accent: NEON_NIGHT.magenta,
          thickness: 3,
          radius: 16,
          label: 'Live',
        }),
        widget('events', 'events', [504, 1340, 520, 310], live.events(NEON_WIDGET_STYLES.events)),
        box('socials-plate', [504, 1682, 520, 68], {
          shape: 'rect',
          fill: NEON_NIGHT.panel,
          stroke: NEON_NIGHT.magenta,
          stroke_width: 1,
          radius: 10,
        }),
        neonSocials([524, 1696, 480, 40], 'center', 22),
        fx('bar', [0, 1848, 1080, 72], {
          preset: 'nightdrive',
          color: NEON_NIGHT.cyan,
          color2: NEON_NIGHT.magenta,
          background: NEON_NIGHT.bg,
          speed: 0.85,
          density: 0.7,
          reactive: true,
        }),
        box('bar-seam', [0, 1846, 1080, 2], {
          shape: 'rect',
          fill: NEON_NIGHT.cyan,
          fill2: NEON_NIGHT.magenta,
          angle: 90,
        }),
      ],
      null,
    ),
    makeScene(
      'just_chatting',
      'Just chatting',
      1080,
      1920,
      [
        ...surround('bg', camHoleV, { fill: NEON_NIGHT.bg }, { w: 1080, h: 1920 }),
        fx('deck-fx', [0, 888, 1080, 1032], {
          preset: 'nightdrive',
          color: NEON_NIGHT.cyan,
          color2: NEON_NIGHT.magenta,
          background: NEON_NIGHT.bg,
          speed: 0.75,
          density: 0.8,
          reactive: true,
        }),
        box('deck-shade', [0, 888, 1080, 1032], { shape: 'rect', fill: NEON_NIGHT.panelSide }),
        box('deck-seam', [0, 885, 1080, 3], {
          shape: 'rect',
          fill: NEON_NIGHT.magenta,
          fill2: NEON_NIGHT.cyan,
          angle: 90,
        }),
        cam('cam', camHoleV, 'tube', {
          style: 'glow',
          color: NEON_NIGHT.cyan,
          accent: NEON_NIGHT.magenta,
          thickness: 4,
          radius: 20,
          label: 'Chat',
        }),
        widget('alerts', 'alerts', [24, 80, 1032, 580], live.alerts),
        widget('chat', 'chat', [64, 920, 952, 540], live.chat(NEON_WIDGET_STYLES.chat)),
        neonBeat([64, 1488, 952, 132], 24),
        widget('goal', 'goal', [64, 1648, 464, 92], live.goal(NEON_WIDGET_STYLES.goal)),
        widget(
          'latest',
          'label',
          [552, 1658, 464, 72],
          live.label('latest_sub', 'Latest sub: {value}', NEON_WIDGET_STYLES.label),
        ),
        box('socials-plate', [64, 1764, 952, 56], {
          shape: 'rect',
          fill: NEON_NIGHT.panel,
          radius: 10,
        }),
        neonSocials([88, 1774, 904, 36], 'center', 22),
      ],
      null,
    ),
    makeScene('brb', 'Be right back', 1080, 1920, [
      ...gridBackdrop(1080, 1920, 0.75, true),
      ...heroCard([64, 220, 952, 1400], 'STANDBY MODE'),
      neonTitle('Be right back', [100, 340, 880, 160], 70),
      neonSub('Resetting the station. Back in a few minutes.', [110, 504, 860, 80], 30),
      neonBeat([112, 624, 856, 164], 24),
      widget('events', 'events', [112, 836, 856, 350], live.events(NEON_WIDGET_STYLES.events)),
      widget('goal', 'goal', [112, 1228, 856, 96], live.goal(NEON_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [112, 1360, 856, 72],
        live.label('latest_follower', 'Latest follower: {value}', NEON_WIDGET_STYLES.label),
      ),
      neonSocials([112, 1500, 856, 52], 'center', 24),
      sound('sound', { on_show: 'whoosh', loop: 'hum', volume: 0.45, duck: true }),
    ]),
    makeScene('ending', 'Ending', 1080, 1920, [
      ...gridBackdrop(1080, 1920, 0.55, false),
      ...heroCard([64, 200, 952, 1460], 'SIGNAL SIGN-OFF'),
      neonTitle('Thanks for watching', [100, 316, 880, 168], 54),
      neonSub('Catch you in the next transmission.', [110, 492, 860, 76], 28),
      widget('events', 'events', [112, 608, 856, 370], live.events(NEON_WIDGET_STYLES.events)),
      widget(
        'top',
        'label',
        [112, 1020, 856, 72],
        live.label('top_supporter_session', 'Top fan: {value}', NEON_WIDGET_STYLES.label),
      ),
      widget(
        'follows',
        'label',
        [112, 1122, 856, 72],
        live.label('session_follows', 'Session follows: {value}', NEON_WIDGET_STYLES.label),
      ),
      neonBeat([112, 1236, 856, 156], 24),
      neonSocials([112, 1536, 856, 52], 'center', 24),
      sound('sound', { on_show: 'chime', volume: 0.5, duck: true }),
    ]),
  ]
}

export const neonGridNightLandscape: ThemeDesign = {
  schema: 1,
  id: NEON_DESIGN_IDS.landscape,
  name: NEON_PACK_NAME,
  description: NEON_PACK_DESCRIPTION,
  tags: { style: 'bold', motion: 'lively' },
  pro: false,
  built_in: false,
  branded: false,
  origin: NEON_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'theme',
  content: {
    scenes: landscapeScenes(),
    alert_design: NEON_DESIGN_IDS.alert,
  },
}

export const neonGridNightVertical: ThemeDesign = {
  schema: 1,
  id: NEON_DESIGN_IDS.vertical,
  name: `${NEON_PACK_NAME} (Vertical)`,
  description: 'Vertical 9:16 layout for Neon Grid Night with cyan and magenta grid motion.',
  tags: { style: 'bold', motion: 'lively' },
  pro: false,
  built_in: false,
  branded: false,
  origin: NEON_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'theme',
  content: {
    scenes: verticalScenes(),
    alert_design: NEON_DESIGN_IDS.alert,
  },
}
