import {
  DEFAULT_MOTION,
  BASE_EVENT_KEYS,
  EVENT_LABEL,
  EVENT_TEXT,
  baseLook,
  withMotionTiming,
  type AlertDesign,
  type AlertLook,
  type Condition,
  type DesignVariation,
  type EventKey,
} from '@ferrocast/api'
import { colors, css, font, motion, scopeCss } from '../../kit'
import { PAPER_DESIGN_IDS, PAPER_FONTS, PAPER_ORIGIN, PAPER_SPRING } from './tokens'

type PerEventLook = Partial<Record<EventKey, Partial<AlertLook>>>

interface ConditionalLook {
  event: EventKey
  id: string
  name: string
  condition: Condition
  priority?: number
  look: Partial<AlertLook>
}

const paperCss = css(
  '.fa{gap:0}',
  `.f-plate .fa-text{background:var(--plate);border:3px solid var(--accent);border-radius:24px;box-shadow:0 12px 0 ${PAPER_SPRING.blushPetal},0 20px 36px -14px ${PAPER_SPRING.inkDropShadow};padding:42px 42px 22px;margin-top:-36px}`,
  // Up to 80% of a 1080-wide vertical canvas once the Alerts widget scales the stage to it.
  '.fa{max-width:670px}',
  // The card is as wide as its text; this floor keeps a short name at 60% or more of a vertical canvas.
  '.fa-text{min-width:510px}',
  '.fa-title{line-height:1.3;color:var(--c)}',
  `.fa-title .hl{color:var(--hl);text-decoration:underline;text-decoration-color:${PAPER_SPRING.blushPetal};text-decoration-thickness:4px;text-underline-offset:4px}`,
  '.fa-body{font-family:"Hanken Grotesk Variable",sans-serif;font-size:21px;font-weight:600;color:var(--c);opacity:0.86}',
  `.f-plate .fa-media{z-index:1;border-radius:50%;border:3px solid var(--accent);background:${PAPER_SPRING.skyPaper};box-shadow:0 6px 0 ${PAPER_SPRING.mintHill}}`,
  `.fa-emblem{background:radial-gradient(circle at 35% 30%,var(--plate) 0 42%,${PAPER_SPRING.sageWash} 43% 100%);color:var(--hl)}`,
  '.fa-emblem svg{filter:none}',
  `.fa-stage::before,.fa-stage::after{content:"";position:absolute;width:22px;height:16px;border-radius:100% 0 100% 0;background:${PAPER_SPRING.petalHex};animation:fc-paper-petal 1.8s ease-out .35s both}`,
  '.fa-stage::before{left:148px;top:84px;rotate:-24deg}',
  `.fa-stage::after{right:148px;bottom:86px;rotate:32deg;background:${PAPER_SPRING.mintHill};animation-delay:.6s}`,
  '@keyframes fc-paper-petal{from{transform:translate(-24px,-44px) rotate(-90deg);opacity:0}}',
)

const paperBaseLook = baseLook({
  frame: 'plate',
  layout: 'above',
  media: { kind: 'emblem', ref: null },
  media_size: 116,
  font: font(PAPER_FONTS.display, 42, 700, { letter_spacing: 0.01 }),
  colors: colors(
    PAPER_SPRING.ink,
    PAPER_SPRING.berryText,
    PAPER_SPRING.paperCard,
    PAPER_SPRING.forestText,
    PAPER_SPRING.paper,
  ),
  plate: true,
  shadow: 'soft',
  anim: motion('confetti_pop', 'fold', 'pop_wave', 750, 480, 260),
  motion: {
    ...DEFAULT_MOTION,
    idle: 'float',
    particles: 'petals',
    colors: 'custom',
    custom_color: PAPER_SPRING.petalHex,
    bounce: 28,
    speed: 86,
    stagger: 28,
    shake: false,
    flash: false,
    vignette: false,
    zoom_punch: false,
  },
  sound: { ref: null, builtin: 'bloom', volume: 58 },
  duration_ms: 6800,
  css: paperCss,
})

const perEvent: PerEventLook = {
  follow: {
    title: '{name} stopped by the garden',
    body: 'Warm spring welcome!',
    sound: { ref: null, builtin: 'feather', volume: 56 },
  },
  sub: {
    colors: colors(
      PAPER_SPRING.ink,
      PAPER_SPRING.forestText,
      PAPER_SPRING.paperCard,
      PAPER_SPRING.forestText,
      PAPER_SPRING.paper,
    ),
    sound: { ref: null, builtin: 'kalimba', volume: 62 },
  },
  resub: {
    sound: { ref: null, builtin: 'marimba', volume: 64 },
  },
  gift: {
    anim: motion('confetti_pop', 'dissolve', 'pop_wave', 760, 480, 260),
    sound: { ref: null, builtin: 'cascade', volume: 64 },
    duration_ms: 7400,
  },
  member: {
    sound: { ref: null, builtin: 'glint', volume: 60 },
  },
  bits: {
    sound: { ref: null, builtin: 'pebble', volume: 60 },
  },
  kicks: {
    sound: { ref: null, builtin: 'pebble', volume: 60 },
  },
  tip: {
    anim: motion('elastic', 'fold', 'pop_wave', 780, 480, 280),
    sound: { ref: null, builtin: 'bloom', volume: 66 },
    duration_ms: 7400,
  },
  superchat: {
    anim: motion('elastic', 'fold', 'pop_wave', 780, 480, 280),
    sound: { ref: null, builtin: 'bloom', volume: 66 },
    duration_ms: 7400,
  },
  raid: {
    title: '{name} arrived with {viewers_text}',
    body: 'Fresh breeze in the garden.',
    anim: motion('elastic', 'dissolve', 'pop_wave', 820, 500, 280),
    sound: { ref: null, builtin: 'halo', volume: 68 },
    duration_ms: 8200,
  },
  redeem: {
    sound: { ref: null, builtin: 'wink', volume: 58 },
  },
}

const extras: ConditionalLook[] = [
  {
    event: 'bits',
    id: 'bits-bloom',
    name: '1,000 bits and up',
    condition: { type: 'amount_at_least', value: 1000, currency: null },
    priority: 10,
    look: {
      media_size: 136,
      colors: colors(
        PAPER_SPRING.ink,
        PAPER_SPRING.ochreText,
        PAPER_SPRING.paperCard,
        PAPER_SPRING.forestText,
        PAPER_SPRING.paper,
      ),
      duration_ms: 8600,
    },
  },
  {
    event: 'tip',
    id: 'tip-garden',
    name: 'Generous tips',
    condition: { type: 'amount_at_least', value: 20, currency: null },
    priority: 10,
    look: {
      media_size: 140,
      colors: colors(
        PAPER_SPRING.ink,
        PAPER_SPRING.ochreText,
        PAPER_SPRING.paperCard,
        PAPER_SPRING.forestText,
        PAPER_SPRING.paper,
      ),
      duration_ms: 8800,
    },
  },
  {
    event: 'resub',
    id: 'resub-annual',
    name: '12+ months',
    condition: { type: 'months_at_least', months: 12 },
    priority: 10,
    look: {
      colors: colors(
        PAPER_SPRING.ink,
        PAPER_SPRING.forestText,
        PAPER_SPRING.paperCard,
        PAPER_SPRING.forestText,
        PAPER_SPRING.paper,
      ),
      duration_ms: 8400,
    },
  },
]

function buildLook(look: AlertLook): AlertLook {
  const scoped: AlertLook = { ...look, css: scopeCss(look.css, look.frame) }
  return withMotionTiming(scoped)
}

function buildEvents(): AlertDesign['content']['events'] {
  const events: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}
  for (const key of BASE_EVENT_KEYS) {
    const base: AlertLook = {
      ...structuredClone(paperBaseLook),
      ...EVENT_TEXT[key],
      ...(perEvent[key] ?? {}),
    }
    const variations: DesignVariation[] = [
      {
        id: `${key}-0`,
        name: `Every ${EVENT_LABEL[key].toLowerCase()}`,
        condition: null,
        priority: 0,
        look: buildLook(base),
      },
    ]
    for (const extra of extras) {
      if (extra.event !== key) continue
      variations.push({
        id: extra.id,
        name: extra.name,
        condition: extra.condition,
        priority: extra.priority ?? 10,
        look: buildLook({
          ...structuredClone(base),
          ...extra.look,
        }),
      })
    }
    events[key] = { variations }
  }
  return events
}

export const paperCutSpringAlert: AlertDesign = {
  schema: 1,
  id: PAPER_DESIGN_IDS.alert,
  name: 'Paper Cut Spring Alerts',
  description:
    'Layered cream cardstock alerts bordered in forest green with gently scattering petals.',
  tags: { style: 'cozy', motion: 'smooth' },
  pro: false,
  built_in: false,
  branded: false,
  origin: PAPER_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'alert',
  content: {
    events: buildEvents(),
  },
}
