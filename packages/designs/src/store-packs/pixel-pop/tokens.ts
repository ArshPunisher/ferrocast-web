import type {
  AlertLook,
  BuiltinSound,
  Condition,
  EventKey,
  MotionIdle,
  MotionIn,
  MotionOut,
  MotionParticles,
  MotionRecipe,
  TextAnim,
} from '@ferrocast/api'
import { colors } from '../../kit'

export interface PixelPopTokens {
  readonly plate: '#141029'
  readonly plateDeep: '#0d0a1c'
  readonly text: '#fff9e6'
  readonly outline: '#06040f'
  readonly highlights: {
    readonly cyan: '#4df3ff'
    readonly mint: '#5effa8'
    readonly violet: '#c79eff'
    readonly coral: '#ff7aa8'
    readonly gold: '#ffe14d'
    readonly peach: '#ffae52'
  }
  readonly fonts: {
    readonly display: 'Silkscreen'
    readonly body: 'VT323'
  }
}

export const PIXEL_POP_TOKENS: PixelPopTokens = {
  plate: '#141029',
  plateDeep: '#0d0a1c',
  text: '#fff9e6',
  outline: '#06040f',
  highlights: {
    cyan: '#4df3ff',
    mint: '#5effa8',
    violet: '#c79eff',
    coral: '#ff7aa8',
    gold: '#ffe14d',
    peach: '#ffae52',
  },
  fonts: {
    display: 'Silkscreen',
    body: 'VT323',
  },
}

export type PixelAccentKey = keyof PixelPopTokens['highlights']

export function pixelColors(
  highlightKey: PixelAccentKey,
  accentKey: PixelAccentKey = highlightKey,
): AlertLook['colors'] {
  return colors(
    PIXEL_POP_TOKENS.text,
    PIXEL_POP_TOKENS.highlights[highlightKey],
    PIXEL_POP_TOKENS.plate,
    PIXEL_POP_TOKENS.highlights[accentKey],
    PIXEL_POP_TOKENS.outline,
  )
}

export interface PixelEventPreset {
  readonly highlight: PixelAccentKey
  readonly accent: PixelAccentKey
  readonly title: string
  readonly body: string
  readonly recipe: MotionRecipe
  readonly inAnim: MotionIn
  readonly outAnim: MotionOut
  readonly textAnim: TextAnim
  readonly idleAnim: MotionIdle
  readonly particles: MotionParticles
  readonly sound: BuiltinSound
  readonly crestClip: string
  readonly tagLabel: string
  readonly upgraded?: {
    readonly id: string
    readonly name: string
    readonly condition: Condition
    readonly highlight: PixelAccentKey
    readonly accent: PixelAccentKey
    readonly particles: MotionParticles
    readonly sound: BuiltinSound
    readonly shake?: boolean
    readonly flash?: boolean
    readonly zoomPunch?: boolean
  }
}

// Original stepped geometric pixel emblems (octa-star, stepped shield, diamond, coin, prism)
const CLIP_STEPPED_STAR =
  'polygon(38% 0%,62% 0%,62% 24%,76% 24%,76% 38%,100% 38%,100% 62%,76% 62%,76% 76%,62% 76%,62% 100%,38% 100%,38% 76%,24% 76%,24% 62%,0% 62%,0% 38%,24% 38%,24% 24%,38% 24%)'
const CLIP_STEPPED_DIAMOND =
  'polygon(40% 0%,60% 0%,60% 18%,82% 18%,82% 40%,100% 40%,100% 60%,82% 60%,82% 82%,60% 82%,60% 100%,40% 100%,40% 82%,18% 82%,18% 60%,0% 60%,0% 40%,18% 40%,18% 18%,40% 18%)'
const CLIP_STEPPED_CROWN =
  'polygon(0% 25%,18% 25%,18% 45%,36% 45%,36% 12%,64% 12%,64% 45%,82% 45%,82% 25%,100% 25%,100% 88%,0% 88%)'
const CLIP_STEPPED_SHIELD =
  'polygon(12% 0%,88% 0%,88% 18%,100% 18%,100% 62%,82% 62%,82% 82%,62% 82%,62% 100%,38% 100%,38% 82%,18% 82%,18% 62%,0% 62%,0% 18%,12% 18%)'
const CLIP_STEPPED_BOLT = 'polygon(32% 0%,78% 0%,60% 38%,92% 38%,38% 100%,48% 58%,14% 58%)'

export const PIXEL_CREST_JEWEL = CLIP_STEPPED_DIAMOND

export const PIXEL_EVENT_PRESETS: Record<Exclude<EventKey, 'jewels'>, PixelEventPreset> = {
  follow: {
    highlight: 'cyan',
    accent: 'cyan',
    title: '{name} joined',
    body: 'NEW CHALLENGER',
    recipe: 'arcade',
    inAnim: 'elastic',
    outAnim: 'tv_off',
    textAnim: 'pop_wave',
    idleAnim: 'jelly',
    particles: 'stars',
    sound: 'glint',
    crestClip: CLIP_STEPPED_STAR,
    tagLabel: '1UP',
  },
  sub: {
    highlight: 'mint',
    accent: 'mint',
    title: '{name} subscribed',
    body: 'LEVEL UP | {tier}',
    recipe: 'arcade',
    inAnim: 'confetti_pop',
    outAnim: 'black_hole',
    textAnim: 'pop_wave',
    idleAnim: 'jelly',
    particles: 'confetti',
    sound: 'cascade',
    crestClip: CLIP_STEPPED_CROWN,
    tagLabel: 'SUB',
    upgraded: {
      id: 'tier-3',
      name: 'Tier 3 Pixel',
      condition: { type: 'tier_at_least', tier: 3 },
      highlight: 'gold',
      accent: 'mint',
      particles: 'stars',
      sound: 'halo',
      flash: true,
    },
  },
  resub: {
    highlight: 'violet',
    accent: 'violet',
    title: '{name} subscribed for {months_text}',
    body: '{message}',
    recipe: 'arcade',
    inAnim: 'bolt',
    outAnim: 'zip',
    textAnim: 'pop_wave',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'halo',
    crestClip: CLIP_STEPPED_CROWN,
    tagLabel: 'STREAK',
    upgraded: {
      id: 'year-milestone',
      name: '12+ Months',
      condition: { type: 'months_at_least', months: 12 },
      highlight: 'gold',
      accent: 'violet',
      particles: 'confetti',
      sound: 'marimba',
      flash: true,
    },
  },
  gift: {
    highlight: 'coral',
    accent: 'coral',
    title: '{name} gifted {count_text}',
    body: 'PLAYER 2 HAS ENTERED',
    recipe: 'party',
    inAnim: 'confetti_pop',
    outAnim: 'fall',
    textAnim: 'pop_wave',
    idleAnim: 'jelly',
    particles: 'confetti',
    sound: 'bloom',
    crestClip: CLIP_STEPPED_STAR,
    tagLabel: 'GIFT',
    upgraded: {
      id: 'gift-bomb',
      name: 'Gift Swarm (5+)',
      condition: { type: 'amount_at_least', value: 5, currency: null },
      highlight: 'gold',
      accent: 'coral',
      particles: 'confetti',
      sound: 'marimba',
      shake: true,
      flash: true,
    },
  },
  member: {
    highlight: 'violet',
    accent: 'mint',
    title: '{name} joined the crew',
    body: 'NEW MEMBER | {tier}',
    recipe: 'arcade',
    inAnim: 'elastic',
    outAnim: 'tv_off',
    textAnim: 'pop_wave',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'cascade',
    crestClip: CLIP_STEPPED_CROWN,
    tagLabel: 'CREW',
  },
  bits: {
    highlight: 'gold',
    accent: 'gold',
    title: '{name} cheered {value}',
    body: '{message}',
    recipe: 'arcade',
    inAnim: 'elastic',
    outAnim: 'fall',
    textAnim: 'pop_wave',
    idleAnim: 'jelly',
    particles: 'coins',
    sound: 'tally',
    crestClip: CLIP_STEPPED_DIAMOND,
    tagLabel: 'BITS',
    upgraded: {
      id: 'cheer-1k',
      name: 'High Cheer (1000+)',
      condition: { type: 'amount_at_least', value: 1000, currency: null },
      highlight: 'gold',
      accent: 'peach',
      particles: 'coins',
      sound: 'marimba',
      shake: true,
      flash: true,
    },
  },
  kicks: {
    highlight: 'cyan',
    accent: 'mint',
    title: '{name} sent {value}',
    body: '{message}',
    recipe: 'arcade',
    inAnim: 'dash',
    outAnim: 'zip',
    textAnim: 'type',
    idleAnim: 'jelly',
    particles: 'sparks',
    sound: 'tally',
    crestClip: CLIP_STEPPED_BOLT,
    tagLabel: 'GIFT',
  },
  tip: {
    highlight: 'peach',
    accent: 'gold',
    title: '{name} tipped {amount}',
    body: '{message}',
    recipe: 'arcade',
    inAnim: 'slam',
    outAnim: 'fall',
    textAnim: 'pop_wave',
    idleAnim: 'jelly',
    particles: 'coins',
    sound: 'kalimba',
    crestClip: CLIP_STEPPED_DIAMOND,
    tagLabel: 'TIP',
    upgraded: {
      id: 'tip-big',
      name: 'Mega Tip',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'gold',
      accent: 'peach',
      particles: 'coins',
      sound: 'marimba',
      shake: true,
      zoomPunch: true,
    },
  },
  superchat: {
    highlight: 'gold',
    accent: 'peach',
    title: '{name} sent {amount}',
    body: '{message}',
    recipe: 'party',
    inAnim: 'bolt',
    outAnim: 'iris',
    textAnim: 'pop_wave',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'sparkle',
    crestClip: CLIP_STEPPED_STAR,
    tagLabel: 'SUPER',
    upgraded: {
      id: 'superchat-big',
      name: 'Mega Super Chat',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'gold',
      accent: 'coral',
      particles: 'stars',
      sound: 'marimba',
      flash: true,
      zoomPunch: true,
    },
  },
  raid: {
    highlight: 'coral',
    accent: 'gold',
    title: '{name} raided with {viewers_text}',
    body: 'BOSS WAVE INCOMING',
    recipe: 'heavy',
    inAnim: 'slam',
    outAnim: 'shatter',
    textAnim: 'stretch',
    idleAnim: 'heartbeat',
    particles: 'sparks',
    sound: 'lift',
    crestClip: CLIP_STEPPED_SHIELD,
    tagLabel: 'RAID',
    upgraded: {
      id: 'raid-fleet',
      name: 'Large Raid (50+)',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'gold',
      accent: 'coral',
      particles: 'sparks',
      sound: 'lift',
      shake: true,
      flash: true,
      zoomPunch: true,
    },
  },
  redeem: {
    highlight: 'mint',
    accent: 'cyan',
    title: '{name} redeemed {reward}',
    body: '{message}',
    recipe: 'arcade',
    inAnim: 'portal',
    outAnim: 'dissolve',
    textAnim: 'type',
    idleAnim: 'float',
    particles: 'stars',
    sound: 'droplet',
    crestClip: CLIP_STEPPED_BOLT,
    tagLabel: 'LOOT',
  },
}
