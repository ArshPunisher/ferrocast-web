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

export interface LiquidChromeTokens {
  readonly plate: '#0c1118'
  readonly plateTint: '#17202c'
  readonly text: '#f3f7fc'
  readonly outline: '#05080d'
  readonly highlights: {
    readonly cyan: '#73e8ff'
    readonly silver: '#cad6e6'
    readonly cobalt: '#8fb8ff'
    readonly emerald: '#6ef2c4'
    readonly rose: '#ff9ec7'
    readonly champagne: '#ffd27a'
    readonly violet: '#c6b0ff'
  }
  readonly fonts: {
    readonly display: 'Orbitron'
    readonly body: 'Space Grotesk'
  }
}

export const LIQUID_CHROME_TOKENS: LiquidChromeTokens = {
  plate: '#0c1118',
  plateTint: '#17202c',
  text: '#f3f7fc',
  outline: '#05080d',
  highlights: {
    cyan: '#73e8ff',
    silver: '#cad6e6',
    cobalt: '#8fb8ff',
    emerald: '#6ef2c4',
    rose: '#ff9ec7',
    champagne: '#ffd27a',
    violet: '#c6b0ff',
  },
  fonts: {
    display: 'Orbitron',
    body: 'Space Grotesk',
  },
}

export type ChromeAccentKey = keyof LiquidChromeTokens['highlights']

export function chromeColors(
  highlightKey: ChromeAccentKey,
  accentKey: ChromeAccentKey = 'silver',
): AlertLook['colors'] {
  return colors(
    LIQUID_CHROME_TOKENS.text,
    LIQUID_CHROME_TOKENS.highlights[highlightKey],
    LIQUID_CHROME_TOKENS.plate,
    LIQUID_CHROME_TOKENS.highlights[accentKey],
    LIQUID_CHROME_TOKENS.outline,
  )
}

export interface ChromeEventPreset {
  readonly highlight: ChromeAccentKey
  readonly accent: ChromeAccentKey
  readonly title: string
  readonly body: string
  readonly recipe: MotionRecipe
  readonly inAnim: MotionIn
  readonly outAnim: MotionOut
  readonly textAnim: TextAnim
  readonly idleAnim: MotionIdle
  readonly particles: MotionParticles
  readonly sound: BuiltinSound
  readonly orbShape: string
  readonly upgraded?: {
    readonly id: string
    readonly name: string
    readonly condition: Condition
    readonly highlight: ChromeAccentKey
    readonly accent: ChromeAccentKey
    readonly particles: MotionParticles
    readonly sound: BuiltinSound
    readonly zoomPunch?: boolean
  }
}

const ORB_DROP = '58% 42% 62% 38% / 44% 58% 42% 56%'
const ORB_SPHERE = '50%'
const ORB_CAPSULE = '42% 58% 48% 52% / 56% 44% 56% 44%'
const ORB_FACET = '30% 70% 66% 34% / 38% 36% 64% 62%'

export const CHROME_ORB_JEWEL = ORB_FACET

export const CHROME_EVENT_PRESETS: Record<Exclude<EventKey, 'jewels'>, ChromeEventPreset> = {
  follow: {
    highlight: 'cyan',
    accent: 'silver',
    title: '{name} followed',
    body: 'WELCOME ABOARD',
    recipe: 'clean',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'sparks',
    sound: 'glint',
    orbShape: ORB_DROP,
  },
  sub: {
    highlight: 'silver',
    accent: 'cyan',
    title: '{name} subscribed',
    body: 'THANK YOU | {tier}',
    recipe: 'clean',
    inAnim: 'elastic',
    outAnim: 'fold',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'cascade',
    orbShape: ORB_SPHERE,
    upgraded: {
      id: 'tier-3',
      name: 'Tier 3 Chrome',
      condition: { type: 'tier_at_least', tier: 3 },
      highlight: 'champagne',
      accent: 'silver',
      particles: 'stars',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  resub: {
    highlight: 'cobalt',
    accent: 'silver',
    title: '{name} subscribed for {months_text}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'float',
    particles: 'stars',
    sound: 'halo',
    orbShape: ORB_CAPSULE,
    upgraded: {
      id: 'year-milestone',
      name: '12+ Months',
      condition: { type: 'months_at_least', months: 12 },
      highlight: 'champagne',
      accent: 'cobalt',
      particles: 'sparks',
      sound: 'sparkle',
      zoomPunch: true,
    },
  },
  gift: {
    highlight: 'rose',
    accent: 'silver',
    title: '{name} gifted {count_text}',
    body: 'FOR THE WHOLE STREAM',
    recipe: 'molten',
    inAnim: 'elastic',
    outAnim: 'iris',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'bloom',
    orbShape: ORB_FACET,
    upgraded: {
      id: 'gift-bomb',
      name: 'Gift Wave (5+)',
      condition: { type: 'amount_at_least', value: 5, currency: null },
      highlight: 'champagne',
      accent: 'rose',
      particles: 'sparks',
      sound: 'cascade',
      zoomPunch: true,
    },
  },
  member: {
    highlight: 'emerald',
    accent: 'silver',
    title: '{name} joined',
    body: 'NEW MEMBER | {tier}',
    recipe: 'clean',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'cascade',
    orbShape: ORB_SPHERE,
  },
  bits: {
    highlight: 'champagne',
    accent: 'silver',
    title: '{name} cheered {value}',
    body: '{message}',
    recipe: 'molten',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'sparks',
    sound: 'tally',
    orbShape: ORB_DROP,
    upgraded: {
      id: 'cheer-1k',
      name: 'High Cheer (1000+)',
      condition: { type: 'amount_at_least', value: 1000, currency: null },
      highlight: 'champagne',
      accent: 'cyan',
      particles: 'stars',
      sound: 'sparkle',
      zoomPunch: true,
    },
  },
  kicks: {
    highlight: 'cyan',
    accent: 'emerald',
    title: '{name} sent {value}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'fold',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'sparks',
    sound: 'tally',
    orbShape: ORB_CAPSULE,
  },
  tip: {
    highlight: 'champagne',
    accent: 'silver',
    title: '{name} tipped {amount}',
    body: '{message}',
    recipe: 'molten',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'sparks',
    sound: 'kalimba',
    orbShape: ORB_SPHERE,
    upgraded: {
      id: 'tip-big',
      name: 'Prime Tip',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'champagne',
      accent: 'cobalt',
      particles: 'stars',
      sound: 'sparkle',
      zoomPunch: true,
    },
  },
  superchat: {
    highlight: 'champagne',
    accent: 'violet',
    title: '{name} sent {amount}',
    body: '{message}',
    recipe: 'molten',
    inAnim: 'elastic',
    outAnim: 'iris',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'stars',
    sound: 'sparkle',
    orbShape: ORB_FACET,
    upgraded: {
      id: 'superchat-big',
      name: 'Apex Super Chat',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'champagne',
      accent: 'cyan',
      particles: 'sparks',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  raid: {
    highlight: 'violet',
    accent: 'cyan',
    title: '{name} raided with {viewers_text}',
    body: 'WELCOME IN',
    recipe: 'molten',
    inAnim: 'portal',
    outAnim: 'iris',
    textAnim: 'cascade',
    idleAnim: 'glow',
    particles: 'sparks',
    sound: 'lift',
    orbShape: ORB_SPHERE,
    upgraded: {
      id: 'raid-fleet',
      name: 'Chrome Surge (50+)',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      highlight: 'cyan',
      accent: 'violet',
      particles: 'stars',
      sound: 'lift',
      zoomPunch: true,
    },
  },
  redeem: {
    highlight: 'silver',
    accent: 'emerald',
    title: '{name} redeemed {reward}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'elastic',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'float',
    particles: 'sparks',
    sound: 'droplet',
    orbShape: ORB_DROP,
  },
}
