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
import { NEON_DESIGN_IDS, NEON_FONTS, NEON_NIGHT, NEON_ORIGIN } from './tokens'

type PerEventLook = Partial<Record<EventKey, Partial<AlertLook>>>

interface ConditionalLook {
  event: EventKey
  id: string
  name: string
  condition: Condition
  priority?: number
  look: Partial<AlertLook>
}

const neonCss = css(
  `.f-neon .fa-text{background:linear-gradient(160deg,${NEON_NIGHT.panelGradientTop},${NEON_NIGHT.panelGradientBottom});border:2px solid var(--accent);border-radius:12px;padding:18px 32px;box-shadow:0 0 18px ${NEON_NIGHT.cyanGlow},inset 0 0 22px ${NEON_NIGHT.magentaMist}}`,
  // Up to 80% of a 1080-wide vertical canvas once the Alerts widget scales the stage to it.
  '.fa{max-width:670px}',
  // The card is as wide as its text; this floor keeps a short name at 60% or more of a vertical canvas.
  '.fa-text{min-width:370px}',
  '.fa-title{line-height:1.25;color:var(--c)}',
  `.fa-title .hl{color:var(--hl);text-shadow:0 0 12px ${NEON_NIGHT.cyanGlow}}`,
  '.fa-body{font-family:"Hanken Grotesk Variable",sans-serif;font-size:21px;font-weight:600;color:var(--c);text-transform:none;opacity:0.88}',
  `.f-neon .fa-media{border-radius:14px;border:2px solid ${NEON_NIGHT.magenta};background:var(--olc);box-shadow:0 0 22px ${NEON_NIGHT.magentaGlow}}`,
  '.fa-emblem{color:var(--hl)}',
  '.fa-emblem svg{filter:none}',
)

const neonBaseLook = baseLook({
  // Bare neon text with the Ferrocast bot beside it: no plate, no box round the character.
  frame: 'none',
  layout: 'left',
  media: { kind: 'graphic', ref: null, graphic: 'sparky-cheers' },
  media_size: 150,
  font: font(NEON_FONTS.display, 38, 800, { uppercase: true, letter_spacing: 0.03 }),
  colors: colors(
    NEON_NIGHT.text,
    NEON_NIGHT.cyanText,
    NEON_NIGHT.panelSolid,
    NEON_NIGHT.cyan,
    NEON_NIGHT.bgDeep,
  ),
  plate: false,
  shadow: 'glow',
  anim: motion('neon', 'tv_off', 'neon', 700, 450, 260),
  motion: {
    ...DEFAULT_MOTION,
    idle: 'glow',
    particles: 'sparks',
    colors: 'custom',
    custom_color: NEON_NIGHT.magenta,
    bounce: 35,
    speed: 105,
    stagger: 30,
    shake: true,
    flash: true,
    vignette: false,
    zoom_punch: false,
  },
  sound: { ref: null, builtin: 'halo', volume: 65 },
  duration_ms: 6500,
  css: neonCss,
})

const perEvent: PerEventLook = {
  follow: {
    title: '{name} locked onto the grid',
    body: 'Welcome to the night run.',
    sound: { ref: null, builtin: 'glint', volume: 60 },
  },
  sub: {
    colors: colors(
      NEON_NIGHT.text,
      NEON_NIGHT.magentaText,
      NEON_NIGHT.panelSolid,
      NEON_NIGHT.magenta,
      NEON_NIGHT.bgDeep,
    ),
    sound: { ref: null, builtin: 'bloom', volume: 68 },
  },
  resub: {
    colors: colors(
      NEON_NIGHT.text,
      NEON_NIGHT.magentaText,
      NEON_NIGHT.panelSolid,
      NEON_NIGHT.cyan,
      NEON_NIGHT.bgDeep,
    ),
    sound: { ref: null, builtin: 'halo', volume: 70 },
  },
  gift: {
    anim: motion('bolt', 'zip', 'neon', 650, 420, 240),
    sound: { ref: null, builtin: 'cascade', volume: 72 },
    duration_ms: 7200,
  },
  member: {
    sound: { ref: null, builtin: 'bloom', volume: 66 },
  },
  bits: {
    anim: motion('glitch', 'zip', 'decode', 620, 400, 220),
    sound: { ref: null, builtin: 'tally', volume: 68 },
  },
  kicks: {
    anim: motion('glitch', 'zip', 'decode', 620, 400, 220),
    sound: { ref: null, builtin: 'tally', volume: 68 },
  },
  tip: {
    colors: colors(
      NEON_NIGHT.text,
      NEON_NIGHT.magentaText,
      NEON_NIGHT.panelSolid,
      NEON_NIGHT.magenta,
      NEON_NIGHT.bgDeep,
    ),
    sound: { ref: null, builtin: 'sparkle', volume: 72 },
    duration_ms: 7200,
  },
  superchat: {
    colors: colors(
      NEON_NIGHT.text,
      NEON_NIGHT.magentaText,
      NEON_NIGHT.panelSolid,
      NEON_NIGHT.magenta,
      NEON_NIGHT.bgDeep,
    ),
    sound: { ref: null, builtin: 'sparkle', volume: 72 },
    duration_ms: 7200,
  },
  raid: {
    title: '{name} synced a squad of {viewers_text}',
    body: 'Opening another sector.',
    anim: motion('portal', 'dissolve', 'neon', 750, 480, 280),
    sound: { ref: null, builtin: 'lift', volume: 75 },
    duration_ms: 8200,
  },
  redeem: {
    anim: motion('dash', 'zip', 'neon', 580, 380, 220),
    sound: { ref: null, builtin: 'glint', volume: 62 },
  },
}

const extras: ConditionalLook[] = [
  {
    event: 'bits',
    id: 'bits-surge',
    name: '1,000 bits and up',
    condition: { type: 'amount_at_least', value: 1000, currency: null },
    priority: 10,
    look: {
      media_size: 144,
      colors: colors(
        NEON_NIGHT.text,
        NEON_NIGHT.goldText,
        NEON_NIGHT.panelSolid,
        NEON_NIGHT.magenta,
        NEON_NIGHT.bgDeep,
      ),
      duration_ms: 8600,
    },
  },
  {
    event: 'tip',
    id: 'tip-overdrive',
    name: 'Big tips',
    condition: { type: 'amount_at_least', value: 20, currency: null },
    priority: 10,
    look: {
      media_size: 148,
      colors: colors(
        NEON_NIGHT.text,
        NEON_NIGHT.goldText,
        NEON_NIGHT.panelSolid,
        NEON_NIGHT.magenta,
        NEON_NIGHT.bgDeep,
      ),
      anim: motion('bolt', 'tv_off', 'neon', 720, 480, 260),
      duration_ms: 9000,
    },
  },
  {
    event: 'resub',
    id: 'resub-year',
    name: '12+ months',
    condition: { type: 'months_at_least', months: 12 },
    priority: 10,
    look: {
      colors: colors(
        NEON_NIGHT.text,
        NEON_NIGHT.goldText,
        NEON_NIGHT.panelSolid,
        NEON_NIGHT.cyan,
        NEON_NIGHT.bgDeep,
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
      ...structuredClone(neonBaseLook),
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

export const neonGridNightAlert: AlertDesign = {
  schema: 4, // draws a Ferrocast character (design format 4, app 4.2)
  id: NEON_DESIGN_IDS.alert,
  name: 'Neon Grid Night Alerts',
  description:
    'Glowing cyan and magenta tube alert cards that flicker onto dark midnight overlays.',
  tags: { style: 'bold', motion: 'lively' },
  pro: false,
  built_in: false,
  branded: false,
  origin: NEON_ORIGIN,
  created_at: 0,
  updated_at: 0,
  kind: 'alert',
  content: {
    events: buildEvents(),
  },
}
