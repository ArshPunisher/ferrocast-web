import type { Scene, ThemeDesign, Widget } from '@ferrocast/api'
import {
  box,
  cam,
  countdown,
  cut,
  enter,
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
  PAPER_DESIGN_IDS,
  PAPER_FONTS,
  PAPER_ORIGIN,
  PAPER_PACK_DESCRIPTION,
  PAPER_PACK_NAME,
  PAPER_SPRING,
  PAPER_WIDGET_STYLES,
} from './tokens'

const SOCIALS = ['{socials}'] as const

const makeScene = (
  key: Scene['key'],
  name: string,
  width: number,
  height: number,
  layers: Widget[],
  background: string | null = PAPER_SPRING.paper,
): Scene => ({ key, name, width, height, background, layers })

const dioramaBackdrop = (w: number, h: number): Widget[] => {
  const isVertical = h > w
  const sunBox: Box = isVertical ? [680, 96, 260, 260] : [1430, 74, 320, 320]
  const hillFarY = Math.round(h * (isVertical ? 0.62 : 0.56))
  const hillMidY = Math.round(h * (isVertical ? 0.71 : 0.65))
  const hillNearY = Math.round(h * (isVertical ? 0.8 : 0.76))

  return [
    box('sky-sheet', [0, 0, w, h], {
      shape: 'rect',
      fill: PAPER_SPRING.skyPaper,
      fill2: PAPER_SPRING.paper,
      angle: 180,
    }),
    box('paper-sun', sunBox, {
      shape: 'ellipse',
      fill: PAPER_SPRING.butterSun,
      fill2: PAPER_SPRING.sunCore,
      angle: 180,
      shadow: 'soft',
      ...enter('zoom', 80, 'pulse'),
    }),
    cut('cloud-1', isVertical ? [72, 118, 250, 96] : [132, 114, 310, 118], 'cloud', {
      fill: PAPER_SPRING.paperCard,
      shadow: 'soft',
      ...enter('slide_left', 120, 'float'),
    }),
    cut('cloud-2', isVertical ? [460, 178, 210, 84] : [960, 86, 270, 102], 'cloud', {
      fill: PAPER_SPRING.paperCard,
      shadow: 'soft',
      ...enter('fade', 200, 'float'),
    }),
    cut('hill-far', [0, hillFarY, w, h - hillFarY], 'wave', {
      fill: PAPER_SPRING.lilacHill,
      shadow: 'soft',
      ...enter('rise', 80),
    }),
    cut('hill-mid', [0, hillMidY, w, h - hillMidY], 'wave', {
      fill: PAPER_SPRING.sageWash,
      shadow: 'soft',
      ...enter('rise', 160),
    }),
    cut('hill-near', [0, hillNearY, w, h - hillNearY], 'wave', {
      fill: PAPER_SPRING.mintHill,
      shadow: 'soft',
      ...enter('rise', 240),
    }),
    cut(
      'leaf-left',
      isVertical ? [40, 1340, 110, 150] : [76, 540, 128, 172],
      'leaf',
      { fill: PAPER_SPRING.leafSoft, shadow: 'soft', ...enter('pop', 260, 'float') },
      { rotation: -16 },
    ),
    cut(
      'leaf-right',
      isVertical ? [930, 1360, 110, 150] : [1716, 520, 128, 172],
      'leaf',
      { fill: PAPER_SPRING.leafSoft, shadow: 'soft', ...enter('pop', 320, 'float') },
      { rotation: 20 },
    ),
    cut('blossom-left', isVertical ? [110, 320, 56, 56] : [190, 290, 64, 64], 'sparkle', {
      fill: PAPER_SPRING.blushPetal,
      shadow: 'soft',
      ...enter('pop', 280, 'float'),
    }),
    cut('blossom-right', isVertical ? [910, 420, 52, 52] : [1670, 420, 58, 58], 'drop', {
      fill: PAPER_SPRING.blushPetal,
      shadow: 'soft',
      ...enter('pop', 340, 'float'),
    }),
    pattern('petals-drift', [0, 0, w, h], 'petals', PAPER_SPRING.petalDrift, {
      scale: 1.05,
      moving: true,
      delay: 120,
    }),
    pattern('leaves-drift', [0, 0, w, h], 'leaves', PAPER_SPRING.leafDrift, {
      scale: 0.9,
      moving: true,
      delay: 240,
    }),
  ]
}

const cardstockHero = (b: Box, badgeText: string): Widget[] => {
  const [x, y, w, h] = b
  const tabX = x + 16
  const tabY = y + 16
  const badgeW = Math.min(420, Math.round(w * 0.62))
  const badgeX = x + Math.round((w - badgeW) / 2)
  const sealX = x + Math.round((w - 56) / 2)

  return [
    box('hero-tab', [tabX, tabY, w, h], {
      shape: 'rect',
      fill: PAPER_SPRING.blushPetal,
      radius: 28,
      ...enter('fade', 80),
    }),
    box('hero-card', b, {
      shape: 'rect',
      fill: PAPER_SPRING.paperCardAlpha,
      stroke: PAPER_SPRING.forestText,
      stroke_width: 3,
      radius: 28,
      shadow: 'soft',
      ...enter('rise', 140),
    }),
    cut('hero-seal', [sealX, Math.max(0, y - 28), 56, 56], 'sparkle', {
      fill: PAPER_SPRING.berryText,
      shadow: 'soft',
      ...enter('pop', 260, 'pulse'),
    }),
    box('badge-pill', [badgeX, y + 46, badgeW, 44], {
      shape: 'rect',
      fill: PAPER_SPRING.sageWash,
      stroke: PAPER_SPRING.forestText,
      stroke_width: 2,
      radius: 22,
      ...enter('fade', 180),
    }),
    text('badge-text', [badgeX, y + 53, badgeW, 30], {
      text: badgeText,
      font: PAPER_FONTS.mono,
      size: 18,
      weight: 700,
      color: PAPER_SPRING.forestText,
      align: 'center',
      uppercase: true,
      letter_spacing: 0.12,
      ...enter('fade', 200),
    }),
  ]
}

const paperTitle = (words: string, b: Box, size: number) =>
  text('title', b, {
    text: words,
    font: PAPER_FONTS.display,
    size,
    weight: 700,
    color: PAPER_SPRING.ink,
    align: 'center',
    shadow: 'none',
    letter_spacing: -0.01,
    ...enter('rise', 220),
  })

const paperSub = (words: string, b: Box, size = 30) =>
  text('sub', b, {
    text: words,
    font: PAPER_FONTS.body,
    size,
    weight: 500,
    color: PAPER_SPRING.inkMuted,
    align: 'center',
    shadow: 'none',
    ...enter('fade', 340),
  })

const paperBeat = (b: Box, titleSize = 24) =>
  musicPiece('music', b, {
    look: 'wave',
    color: PAPER_SPRING.forestText,
    color2: PAPER_SPRING.berryText,
    text_color: PAPER_SPRING.ink,
    background: PAPER_SPRING.paperCard,
    font: PAPER_FONTS.body,
    title_size: titleSize,
    show_title: true,
    only_playing: true,
  })

const paperSocials = (b: Box, align: 'left' | 'center' | 'right' = 'center', size = 24) =>
  rotator('socials', b, SOCIALS, {
    font: PAPER_FONTS.body,
    size,
    weight: 600,
    color: PAPER_SPRING.ink,
    align,
    shadow: 'none',
  })

// ------------------------------------------------------------------ Landscape 1920x1080

function landscapeScenes(): Scene[] {
  const camHoleL: Box = [44, 56, 1220, 868]
  return [
    makeScene('starting_soon', 'Starting soon', 1920, 1080, [
      ...dioramaBackdrop(1920, 1080),
      ...cardstockHero([304, 132, 1296, 700], 'SPRING EDITION'),
      paperTitle('Starting soon', [360, 232, 1184, 118], 96),
      paperSub('Steeping tea and unfolding the stream. Live soon.', [380, 358, 1144, 48], 30),
      countdown(
        'timer',
        [652, 424, 600, 126],
        300,
        '{time}',
        {
          font: PAPER_FONTS.mono,
          size: 86,
          weight: 700,
          color: PAPER_SPRING.forestText,
          align: 'center',
          shadow: 'none',
          countdown_look: 'bar',
          countdown_up: true,
        },
        'Live now',
      ),
      paperBeat([412, 578, 1080, 140], 24),
      paperSocials([460, 756, 984, 44], 'center', 24),
      widget('goal', 'goal', [48, 940, 540, 96], live.goal(PAPER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [1332, 954, 540, 68],
        live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
      ),
      sound('sound', {
        on_show: 'chime',
        last_ticks: false,
        at_zero: 'chime',
        volume: 0.5,
        duck: true,
      }),
    ]),
    makeScene(
      'in_game',
      'In game',
      1920,
      1080,
      [
        cam('cam', [36, 700, 464, 276], 'polaroid', {
          style: 'double',
          color: PAPER_SPRING.forestText,
          accent: PAPER_SPRING.blushPetal,
          thickness: 4,
          radius: 18,
          label: 'Live',
        }),
        box('bar-paper', [0, 984, 1920, 96], {
          shape: 'rect',
          fill: PAPER_SPRING.paperCardAlpha,
          stroke: PAPER_SPRING.forestText,
          stroke_width: 2,
        }),
        paperSocials([44, 1010, 456, 40], 'left', 22),
        widget('alerts', 'alerts', [560, 48, 800, 420], live.alerts),
        widget(
          'latest',
          'label',
          [36, 32, 460, 68],
          live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
        ),
        widget('events', 'events', [1464, 32, 420, 344], live.events(PAPER_WIDGET_STYLES.events)),
        widget('goal', 'goal', [540, 994, 620, 68], live.goal(PAPER_WIDGET_STYLES.goal)),
        paperBeat([1196, 996, 688, 66], 22),
      ],
      null,
    ),
    makeScene(
      'just_chatting',
      'Just chatting',
      1920,
      1080,
      [
        ...surround('bg', camHoleL, { fill: PAPER_SPRING.paper }, { w: 1920, h: 1080 }),
        box('side-sky', [1308, 0, 612, 1080], {
          shape: 'rect',
          fill: PAPER_SPRING.skyPaper,
          fill2: PAPER_SPRING.paper,
          angle: 180,
        }),
        cut('side-hill', [1308, 740, 612, 340], 'wave', {
          fill: PAPER_SPRING.mintHill,
          shadow: 'soft',
        }),
        pattern('side-petals', [1308, 0, 612, 1080], 'petals', PAPER_SPRING.petalDrift, {
          scale: 0.95,
          moving: true,
        }),
        box('side-seam', [1306, 0, 3, 1080], {
          shape: 'rect',
          fill: PAPER_SPRING.forestText,
        }),
        cam('cam', camHoleL, 'polaroid', {
          style: 'double',
          color: PAPER_SPRING.forestText,
          accent: PAPER_SPRING.blushPetal,
          thickness: 4,
          radius: 20,
          label: 'Chat',
        }),
        widget('alerts', 'alerts', [254, 92, 800, 420], live.alerts),
        widget('chat', 'chat', [1332, 44, 552, 770], live.chat(PAPER_WIDGET_STYLES.chat)),
        box('socials-card', [1332, 834, 552, 52], {
          shape: 'rect',
          fill: PAPER_SPRING.paperCardAlpha,
          stroke: PAPER_SPRING.forestText,
          stroke_width: 2,
          radius: 14,
        }),
        paperSocials([1348, 842, 520, 36], 'center', 22),
        paperBeat([1332, 902, 552, 132], 22),
        widget(
          'latest',
          'label',
          [44, 960, 520, 72],
          live.label('latest_sub', 'Latest sub: {value}', PAPER_WIDGET_STYLES.label),
        ),
        widget('goal', 'goal', [596, 950, 668, 92], live.goal(PAPER_WIDGET_STYLES.goal)),
      ],
      null,
    ),
    makeScene('brb', 'Be right back', 1920, 1080, [
      ...dioramaBackdrop(1920, 1080),
      ...cardstockHero([248, 108, 1408, 840], 'SHORT PAUSE'),
      paperTitle('Be right back', [320, 204, 1264, 114], 90),
      paperSub('Pouring another cup of tea. Back in a few minutes.', [360, 326, 1184, 46], 30),
      paperBeat([372, 400, 1160, 140], 24),
      widget('events', 'events', [372, 572, 600, 280], {
        ...live.events(PAPER_WIDGET_STYLES.events),
        // Four rows fit above the social line; five would spill onto it.
        max_items: 4,
      }),
      widget('goal', 'goal', [1012, 594, 520, 96], live.goal(PAPER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [1012, 726, 520, 68],
        live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
      ),
      paperSocials([460, 874, 984, 44], 'center', 24),
      sound('sound', { on_show: 'chime', loop: 'wind', volume: 0.42, duck: true }),
    ]),
    makeScene('ending', 'Ending', 1920, 1080, [
      ...dioramaBackdrop(1920, 1080),
      ...cardstockHero([228, 96, 1448, 880], 'UNTIL NEXT STREAM'),
      paperTitle('Thanks for watching', [300, 188, 1304, 112], 84),
      paperSub(
        'Thank you for spending the afternoon in our spring garden.',
        [360, 308, 1184, 46],
        28,
      ),
      widget('events', 'events', [352, 390, 590, 344], live.events(PAPER_WIDGET_STYLES.events)),
      widget(
        'top',
        'label',
        [980, 408, 580, 68],
        live.label('top_supporter_session', 'Top fan: {value}', PAPER_WIDGET_STYLES.label),
      ),
      widget(
        'follows',
        'label',
        [980, 502, 580, 68],
        live.label('session_follows', 'Session follows: {value}', PAPER_WIDGET_STYLES.label),
      ),
      paperBeat([980, 598, 580, 128], 22),
      paperSocials([360, 882, 1184, 44], 'center', 24),
      sound('sound', { on_show: 'chime', volume: 0.48, duck: true }),
    ]),
  ]
}

// ------------------------------------------------------------------ Vertical 1080x1920

function verticalScenes(): Scene[] {
  const camHoleV: Box = [72, 96, 936, 760]
  return [
    makeScene('starting_soon', 'Starting soon', 1080, 1920, [
      ...dioramaBackdrop(1080, 1920),
      ...cardstockHero([68, 244, 928, 1100], 'SPRING EDITION'),
      paperTitle('Starting soon', [104, 358, 856, 170], 74),
      paperSub('Steeping tea and unfolding the garden. Live shortly.', [116, 536, 832, 84], 30),
      countdown(
        'timer',
        [180, 654, 704, 140],
        300,
        '{time}',
        {
          font: PAPER_FONTS.mono,
          size: 88,
          weight: 700,
          color: PAPER_SPRING.forestText,
          align: 'center',
          shadow: 'none',
          countdown_look: 'bar',
          countdown_up: true,
        },
        'Live now',
      ),
      paperBeat([116, 834, 832, 168], 24),
      paperSocials([116, 1110, 832, 52], 'center', 24),
      widget('goal', 'goal', [84, 1424, 912, 98], live.goal(PAPER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [84, 1558, 912, 74],
        live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
      ),
      sound('sound', {
        on_show: 'chime',
        last_ticks: false,
        at_zero: 'chime',
        volume: 0.5,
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
          [56, 56, 464, 70],
          live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
        ),
        widget('goal', 'goal', [544, 48, 480, 92], live.goal(PAPER_WIDGET_STYLES.goal)),
        widget('alerts', 'alerts', [24, 116, 1032, 580], live.alerts),
        cam('cam', [56, 1336, 420, 420], 'polaroid', {
          style: 'double',
          color: PAPER_SPRING.forestText,
          accent: PAPER_SPRING.blushPetal,
          thickness: 4,
          radius: 18,
          label: 'Live',
        }),
        widget('events', 'events', [504, 1322, 520, 344], live.events(PAPER_WIDGET_STYLES.events)),
        box('socials-card', [504, 1676, 520, 72], {
          shape: 'rect',
          fill: PAPER_SPRING.paperCardAlpha,
          stroke: PAPER_SPRING.forestText,
          stroke_width: 2,
          radius: 14,
        }),
        paperSocials([524, 1692, 480, 40], 'center', 22),
        box('bar-paper', [0, 1848, 1080, 72], {
          shape: 'rect',
          fill: PAPER_SPRING.mintHill,
          stroke: PAPER_SPRING.forestText,
          stroke_width: 2,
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
        ...surround('bg', camHoleV, { fill: PAPER_SPRING.paper }, { w: 1080, h: 1920 }),
        box('deck-sky', [0, 888, 1080, 1032], {
          shape: 'rect',
          fill: PAPER_SPRING.skyPaper,
          fill2: PAPER_SPRING.paper,
          angle: 180,
        }),
        cut('deck-hill', [0, 1520, 1080, 400], 'wave', {
          fill: PAPER_SPRING.mintHill,
          shadow: 'soft',
        }),
        pattern('deck-petals', [0, 888, 1080, 1032], 'petals', PAPER_SPRING.petalDrift, {
          scale: 0.95,
          moving: true,
        }),
        box('deck-seam', [0, 885, 1080, 3], {
          shape: 'rect',
          fill: PAPER_SPRING.forestText,
        }),
        cam('cam', camHoleV, 'polaroid', {
          style: 'double',
          color: PAPER_SPRING.forestText,
          accent: PAPER_SPRING.blushPetal,
          thickness: 4,
          radius: 20,
          label: 'Chat',
        }),
        widget('alerts', 'alerts', [24, 80, 1032, 580], live.alerts),
        widget('chat', 'chat', [64, 920, 952, 540], live.chat(PAPER_WIDGET_STYLES.chat)),
        paperBeat([64, 1488, 952, 132], 24),
        widget('goal', 'goal', [64, 1646, 464, 96], live.goal(PAPER_WIDGET_STYLES.goal)),
        widget(
          'latest',
          'label',
          [552, 1656, 464, 74],
          live.label('latest_sub', 'Latest sub: {value}', PAPER_WIDGET_STYLES.label),
        ),
        box('socials-card', [64, 1764, 952, 56], {
          shape: 'rect',
          fill: PAPER_SPRING.paperCardAlpha,
          stroke: PAPER_SPRING.forestText,
          stroke_width: 2,
          radius: 14,
        }),
        paperSocials([88, 1774, 904, 36], 'center', 22),
      ],
      null,
    ),
    makeScene('brb', 'Be right back', 1080, 1920, [
      ...dioramaBackdrop(1080, 1920),
      ...cardstockHero([68, 224, 928, 1380], 'SHORT PAUSE'),
      paperTitle('Be right back', [104, 336, 856, 160], 74),
      paperSub('Pouring a fresh pot of tea. Back shortly.', [116, 504, 832, 76], 30),
      paperBeat([108, 620, 848, 164], 24),
      widget('events', 'events', [108, 830, 848, 350], live.events(PAPER_WIDGET_STYLES.events)),
      widget('goal', 'goal', [108, 1222, 848, 96], live.goal(PAPER_WIDGET_STYLES.goal)),
      widget(
        'latest',
        'label',
        [108, 1354, 848, 72],
        live.label('latest_follower', 'Latest follower: {value}', PAPER_WIDGET_STYLES.label),
      ),
      paperSocials([108, 1492, 848, 52], 'center', 24),
      sound('sound', { on_show: 'chime', loop: 'wind', volume: 0.42, duck: true }),
    ]),
    makeScene('ending', 'Ending', 1080, 1920, [
      ...dioramaBackdrop(1080, 1920),
      ...cardstockHero([68, 200, 928, 1450], 'UNTIL NEXT STREAM'),
      paperTitle('Thanks for watching', [104, 312, 856, 168], 66),
      paperSub('Warm thanks for hanging out in the spring stream.', [116, 488, 832, 76], 28),
      widget('events', 'events', [108, 604, 848, 370], live.events(PAPER_WIDGET_STYLES.events)),
      widget(
        'top',
        'label',
        [108, 1016, 848, 72],
        live.label('top_supporter_session', 'Top fan: {value}', PAPER_WIDGET_STYLES.label),
      ),
      widget(
        'follows',
        'label',
        [108, 1118, 848, 72],
        live.label('session_follows', 'Session follows: {value}', PAPER_WIDGET_STYLES.label),
      ),
      paperBeat([108, 1232, 848, 156], 24),
      paperSocials([108, 1532, 848, 52], 'center', 24),
      sound('sound', { on_show: 'chime', volume: 0.48, duck: true }),
    ]),
  ]
}

export const paperCutSpringLandscape: ThemeDesign = {
  schema: 1,
  id: PAPER_DESIGN_IDS.landscape,
  name: PAPER_PACK_NAME,
  description: PAPER_PACK_DESCRIPTION,
  tags: { style: 'cozy', motion: 'smooth' },
  pro: false,
  built_in: false,
  branded: false,
  origin: PAPER_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'theme',
  content: {
    scenes: landscapeScenes(),
    alert_design: PAPER_DESIGN_IDS.alert,
  },
}

export const paperCutSpringVertical: ThemeDesign = {
  schema: 1,
  id: PAPER_DESIGN_IDS.vertical,
  name: `${PAPER_PACK_NAME} (Vertical)`,
  description:
    'Vertical 9:16 layout for Paper Cut Spring with layered cardstock hills and gentle petals.',
  tags: { style: 'cozy', motion: 'smooth' },
  pro: false,
  built_in: false,
  branded: false,
  origin: PAPER_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'theme',
  content: {
    scenes: verticalScenes(),
    alert_design: PAPER_DESIGN_IDS.alert,
  },
}
