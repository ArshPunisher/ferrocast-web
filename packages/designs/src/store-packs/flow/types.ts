import type {
  AlertLook,
  LayerShadow,
  MotionTag,
  StyleTag,
  TextAnim,
  TextEffect,
} from '@ferrocast/api'

/** A file in `packages/designs/store-media/`, named by its digest (the id a design uses for it). */
export interface MediaFile {
  /** Lowercase SHA-256 hex of the file: the media id inside the design. */
  readonly sha256: string
  readonly mime: 'video/webm' | 'video/mp4' | 'image/jpeg' | 'image/png' | 'image/webp'
  readonly bytes: number
  /** Path under `store-media/`: `<pack id>/<sha256>.<ext>`. */
  readonly file: string
}

/** One looping Flow clip: VP9 webm, an H.264 mp4 for engines without VP9, and its first frame. */
export interface MediaVideo {
  readonly webm: MediaFile
  readonly mp4?: MediaFile
  readonly poster: MediaFile
}

export type FlowSceneName = 'starting_soon' | 'brb' | 'ending'

export interface FlowPalette {
  readonly bg: string
  readonly text: string
  readonly muted: string
  readonly accent: string
  readonly accent2: string
  /** A dark (or light) plate behind small text, with alpha. */
  readonly panel: string
}

export interface FlowAlertSpec {
  readonly frame: AlertLook['frame']
  readonly layout: AlertLook['layout']
  readonly anim: AlertLook['anim']
  readonly fontSize: number
  readonly weight: number
  readonly uppercase?: boolean
  readonly letterSpacing?: number
  readonly shadow?: AlertLook['shadow']
  readonly plate?: string
  /** Card size of the clip (px) when the pack has one. */
  readonly mediaSize?: number
  readonly sound?: AlertLook['sound']['builtin']
  readonly css?: string
  readonly followTitle: string
  readonly followBody: string
  /** Keeps the plate and the pack's own clip (the owner kept these as they are, 26 Dec 2026).
   * Every other theme pack shows a Ferrocast character beside bare text instead. */
  readonly keepPlate?: boolean
}

export interface FlowPackSpec {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly tags: { readonly style: StyleTag; readonly motion: MotionTag }
  /** Lowest Ferrocast the pack runs right on (a font that ships later raises it). */
  readonly minAppVersion?: string
  /** The store version the pack ships at (default 1.0.0); raise it when the pack's files change. */
  readonly version?: string
  readonly palette: FlowPalette
  readonly fonts: { readonly display: string; readonly body: string }
  readonly title: {
    readonly effect?: TextEffect
    readonly color2?: string
    readonly textAnim?: TextAnim
    readonly split?: 'letters' | 'words'
    readonly weight: number
    /** How wide the title face runs, as a factor on the default letter width (a pixel font is wide). */
    readonly wide?: number
    readonly uppercase?: boolean
    readonly letterSpacing?: number
    readonly shadow?: LayerShadow
    readonly outline?: number
    readonly outlineColor?: string
  }
  readonly copy: Readonly<Record<FlowSceneName, readonly [title: string, sub: string]>>
  readonly media: {
    readonly loop: MediaVideo
    /** Another clip for one scene (a calmer BRB, say); the rest use `loop`. */
    readonly scenes?: Partial<Record<FlowSceneName | 'just_chatting', MediaVideo>>
    /** The emblem's alert clip: a 4 s loop keyed to alpha (a VP9 WebM, plus the HEVC alpha Mac copy). */
    readonly alert?: { readonly webm: MediaFile; readonly mac?: MediaFile }
  }
  /** How much of the pack's background colour washes over the clip, per scene (0 to 1). */
  readonly shade: Readonly<Record<FlowSceneName | 'just_chatting', number>>
  /** Layout maps (see grid.ts), one per scene kind. */
  readonly layout: {
    readonly start: string
    readonly brb: string
    readonly end: string
    readonly chat: string
    readonly game: string
    readonly alert: string
  }
  /** A light pack: the chat sits on a dark plate so platform nick colours stay readable. */
  readonly chatDark?: boolean
  /** Put a soft dark plate under the title block (art too busy for bare text). */
  readonly titlePlate?: boolean
  /** The countdown's colour when the accent would vanish into the art. */
  readonly timerColor?: string
  readonly camVariant?: 'hud' | 'tube' | 'sketch' | 'film' | 'vhs' | 'circle' | 'deco'
  readonly alert: FlowAlertSpec
}

/** What an alert-only pack (a mascot) needs: the alert part of a pack spec, and no scenes. */
export type FlowAlertOnlySpec = Pick<
  FlowPackSpec,
  'id' | 'name' | 'description' | 'tags' | 'palette' | 'fonts' | 'alert' | 'minAppVersion'
> & {
  readonly media: { readonly loop?: MediaVideo; readonly alert?: FlowPackSpec['media']['alert'] }
}

/**
 * The 1080x1920 layout of a Flow pack. The clips are 9:16 cuts of the landscape art (cut by
 * `scripts/prepare-flow-vertical.mjs`); the maps are 18x16 grids (see grid.ts), one per scene kind.
 */
export interface FlowVerticalSpec {
  readonly media: { readonly loop: MediaVideo; readonly brb?: MediaVideo }
  readonly layout: {
    readonly start: string
    readonly brb: string
    readonly end: string
    readonly chat: string
    readonly game: string
    readonly alert: string
  }
  /** How the pack's text sits in its boxes (the landscape rule keyed on x does not fit 1080). */
  readonly align: 'left' | 'center' | 'right'
}
