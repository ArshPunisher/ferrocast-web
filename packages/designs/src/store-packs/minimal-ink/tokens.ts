import type {
  AlertLook,
  BuiltinSound,
  Condition,
  EventKey,
  MotionIdle,
  MotionIn,
  MotionOut,
  MotionRecipe,
  TextAnim,
} from '@ferrocast/api'
import { colors } from '../../kit'

export interface MinimalInkTokens {
  readonly paper: {
    readonly plate: '#ffffff'
    readonly text: '#0d0d0d'
    readonly highlight: '#242424'
    readonly accent: '#171717'
    readonly outline: '#ffffff'
  }
  readonly ink: {
    readonly plate: '#0d0d0d'
    readonly text: '#ffffff'
    readonly highlight: '#e5e5e5'
    readonly accent: '#f2f2f2'
    readonly outline: '#0d0d0d'
  }
  readonly fonts: {
    readonly display: 'Space Grotesk'
    readonly mono: 'Courier New'
  }
}

export const MINIMAL_INK_TOKENS: MinimalInkTokens = {
  paper: {
    plate: '#ffffff',
    text: '#0d0d0d',
    highlight: '#242424',
    accent: '#171717',
    outline: '#ffffff',
  },
  ink: {
    plate: '#0d0d0d',
    text: '#ffffff',
    highlight: '#e5e5e5',
    accent: '#f2f2f2',
    outline: '#0d0d0d',
  },
  fonts: {
    display: 'Space Grotesk',
    mono: 'Courier New',
  },
}

export type InkPolarity = 'paper' | 'ink'

export function inkColors(polarity: InkPolarity): AlertLook['colors'] {
  const p = MINIMAL_INK_TOKENS[polarity]
  return colors(p.text, p.highlight, p.plate, p.accent, p.outline)
}

export interface InkEventPreset {
  readonly polarity: InkPolarity
  readonly title: string
  readonly body: string
  readonly recipe: MotionRecipe
  readonly inAnim: MotionIn
  readonly outAnim: MotionOut
  readonly textAnim: TextAnim
  readonly idleAnim: MotionIdle
  readonly sound: BuiltinSound
  readonly indexTag: string
  readonly upgraded?: {
    readonly id: string
    readonly name: string
    readonly condition: Condition
    readonly polarity: InkPolarity
    readonly indexTag: string
    readonly sound: BuiltinSound
    readonly zoomPunch?: boolean
  }
}

export const INK_JEWELS_TAG = '06 / JEWELS'

export const INK_EVENT_PRESETS: Record<Exclude<EventKey, 'jewels'>, InkEventPreset> = {
  follow: {
    polarity: 'paper',
    title: '{name} followed',
    body: 'WELCOME',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'fold',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'pebble',
    indexTag: '01 / FOLLOW',
  },
  sub: {
    polarity: 'paper',
    title: '{name} subscribed',
    body: 'THANK YOU | {tier}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'dissolve',
    textAnim: 'type',
    idleAnim: 'none',
    sound: 'feather',
    indexTag: '02 / SUB',
    upgraded: {
      id: 'tier-3',
      name: 'Tier 3 Edition',
      condition: { type: 'tier_at_least', tier: 3 },
      polarity: 'ink',
      indexTag: '02 / TIER 3',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  resub: {
    polarity: 'paper',
    title: '{name} subscribed for {months_text}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'fold',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'feather',
    indexTag: '03 / RESUB',
    upgraded: {
      id: 'year-milestone',
      name: '12+ Months',
      condition: { type: 'months_at_least', months: 12 },
      polarity: 'ink',
      indexTag: '03 / YEAR+',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  gift: {
    polarity: 'ink',
    title: '{name} gifted {count_text}',
    body: 'THANK YOU',
    recipe: 'clean',
    inAnim: 'flip_shine',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'hearth',
    indexTag: '04 / GIFT',
    upgraded: {
      id: 'gift-bomb',
      name: 'Gift Archive (5+)',
      condition: { type: 'amount_at_least', value: 5, currency: null },
      polarity: 'ink',
      indexTag: '04 / MASS GIFT',
      sound: 'cascade',
      zoomPunch: true,
    },
  },
  member: {
    polarity: 'paper',
    title: '{name} joined',
    body: 'NEW MEMBER | {tier}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'fold',
    textAnim: 'type',
    idleAnim: 'none',
    sound: 'feather',
    indexTag: '05 / MEMBER',
  },
  bits: {
    polarity: 'paper',
    title: '{name} cheered {value}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'zip',
    textAnim: 'type',
    idleAnim: 'none',
    sound: 'pebble',
    indexTag: '06 / BITS',
    upgraded: {
      id: 'cheer-1k',
      name: 'High Cheer (1000+)',
      condition: { type: 'amount_at_least', value: 1000, currency: null },
      polarity: 'ink',
      indexTag: '06 / 1000+',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  kicks: {
    polarity: 'paper',
    title: '{name} sent {value}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'zip',
    textAnim: 'type',
    idleAnim: 'none',
    sound: 'pebble',
    indexTag: '07 / KICKS',
  },
  tip: {
    polarity: 'ink',
    title: '{name} tipped {amount}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'pour',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'kalimba',
    indexTag: '08 / TIP',
    upgraded: {
      id: 'tip-big',
      name: 'Patron Tip',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      polarity: 'ink',
      indexTag: '08 / PATRON',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  superchat: {
    polarity: 'ink',
    title: '{name} sent {amount}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'pour',
    outAnim: 'dissolve',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'kalimba',
    indexTag: '09 / SUPER',
    upgraded: {
      id: 'superchat-big',
      name: 'Featured Super Chat',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      polarity: 'ink',
      indexTag: '09 / FEATURE',
      sound: 'halo',
      zoomPunch: true,
    },
  },
  raid: {
    polarity: 'ink',
    title: '{name} raided with {viewers_text}',
    body: 'ARRIVING NOW',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'fold',
    textAnim: 'cascade',
    idleAnim: 'none',
    sound: 'hearth',
    indexTag: '10 / RAID',
    upgraded: {
      id: 'raid-fleet',
      name: 'Major Raid (50+)',
      condition: { type: 'amount_at_least', value: 50, currency: null },
      polarity: 'ink',
      indexTag: '10 / SURGE',
      sound: 'lift',
      zoomPunch: true,
    },
  },
  redeem: {
    polarity: 'paper',
    title: '{name} redeemed {reward}',
    body: '{message}',
    recipe: 'clean',
    inAnim: 'dash',
    outAnim: 'zip',
    textAnim: 'type',
    idleAnim: 'none',
    sound: 'droplet',
    indexTag: '11 / REDEEM',
  },
}
