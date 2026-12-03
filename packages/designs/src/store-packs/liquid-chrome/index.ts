import type { AlertDesign, MotionTag, StyleTag } from '@ferrocast/api'
import { liquidChromeLandscape } from './landscape'
import { LIQUID_CHROME_TOKENS, type LiquidChromeTokens } from './tokens'
import { liquidChromeVertical } from './vertical'

export interface LiquidChromePack {
  readonly id: 'liquid-chrome'
  readonly kind: 'alert'
  readonly name: 'Liquid Chrome'
  readonly description: string
  readonly version: '1.0.0'
  readonly tags: {
    readonly style: StyleTag
    readonly motion: MotionTag
    readonly categories: readonly string[]
  }
  readonly tokens: LiquidChromeTokens
  readonly layouts: {
    readonly landscape: AlertDesign
    readonly vertical: AlertDesign
  }
}

export const liquidChrome: LiquidChromePack = {
  id: 'liquid-chrome',
  kind: 'alert',
  name: 'Liquid Chrome',
  description: 'Metallic chrome gradients with liquid specular sweeps and smooth motion.',
  version: '1.0.0',
  tags: {
    style: 'tech',
    motion: 'smooth',
    categories: ['alerts', 'metallic', 'tech'],
  },
  tokens: LIQUID_CHROME_TOKENS,
  layouts: {
    landscape: liquidChromeLandscape,
    vertical: liquidChromeVertical,
  },
}

export { liquidChromeLandscape, liquidChromeVertical, LIQUID_CHROME_TOKENS }
export type { LiquidChromeTokens }
