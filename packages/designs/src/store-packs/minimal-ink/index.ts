import type { AlertDesign, MotionTag, StyleTag } from '@ferrocast/api'
import { minimalInkLandscape } from './landscape'
import { MINIMAL_INK_TOKENS, type MinimalInkTokens } from './tokens'
import { minimalInkVertical } from './vertical'

export interface MinimalInkPack {
  readonly id: 'minimal-ink'
  readonly kind: 'alert'
  readonly name: 'Minimal Ink'
  readonly description: string
  readonly version: '1.0.3'
  /** Alert characters arrived in 4.2. */
  readonly minAppVersion: '4.2.0'
  readonly tags: {
    readonly style: StyleTag
    readonly motion: MotionTag
    readonly categories: readonly string[]
  }
  readonly tokens: MinimalInkTokens
  readonly layouts: {
    readonly landscape: AlertDesign
    readonly vertical: AlertDesign
  }
}

export const minimalInk: MinimalInkPack = {
  id: 'minimal-ink',
  kind: 'alert',
  name: 'Minimal Ink',
  description: 'Monochrome black-and-white editorial typography with clean architectural motion.',
  version: '1.0.3',
  minAppVersion: '4.2.0',
  tags: {
    style: 'minimal',
    motion: 'smooth',
    categories: ['alerts', 'minimal', 'monochrome'],
  },
  tokens: MINIMAL_INK_TOKENS,
  layouts: {
    landscape: minimalInkLandscape,
    vertical: minimalInkVertical,
  },
}

export { minimalInkLandscape, minimalInkVertical, MINIMAL_INK_TOKENS }
export type { MinimalInkTokens }
