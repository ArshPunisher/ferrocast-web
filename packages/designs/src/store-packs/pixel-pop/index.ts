import type { AlertDesign, MotionTag, StyleTag } from '@ferrocast/api'
import { pixelPopLandscape } from './landscape'
import { PIXEL_POP_TOKENS, type PixelPopTokens } from './tokens'
import { pixelPopVertical } from './vertical'

export interface PixelPopPack {
  readonly id: 'pixel-pop'
  readonly kind: 'alert'
  readonly name: 'Pixel Pop'
  readonly description: string
  readonly version: '1.0.0'
  readonly tags: {
    readonly style: StyleTag
    readonly motion: MotionTag
    readonly categories: readonly string[]
  }
  readonly tokens: PixelPopTokens
  readonly layouts: {
    readonly landscape: AlertDesign
    readonly vertical: AlertDesign
  }
}

export const pixelPop: PixelPopPack = {
  id: 'pixel-pop',
  kind: 'alert',
  name: 'Pixel Pop',
  description: 'Chunky retro pixel alert shapes with arcade motion and high-contrast tokens.',
  version: '1.0.0',
  tags: {
    style: 'retro',
    motion: 'bouncy',
    categories: ['alerts', 'retro', 'pixel'],
  },
  tokens: PIXEL_POP_TOKENS,
  layouts: {
    landscape: pixelPopLandscape,
    vertical: pixelPopVertical,
  },
}

export { pixelPopLandscape, pixelPopVertical, PIXEL_POP_TOKENS }
export type { PixelPopTokens }
