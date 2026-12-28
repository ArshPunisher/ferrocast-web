// Fonts from the app, a pack or the user's own file, loaded through FontFace.

import type { FontRef, ReelsApi } from '@ferrocast/api'
import { parseFontMetrics, type FontMetrics } from './textlayout'

export interface LoadedFont {
  family: string
  metrics: FontMetrics
}

const BUILTIN: Record<string, string> = {
  Anton: new URL('./fonts/Anton.ttf', import.meta.url).href,
  Mukta: new URL('./fonts/Mukta.ttf', import.meta.url).href,
}

const PLAIN: LoadedFont = {
  family: 'sans-serif',
  metrics: { upm: 1000, ascent: 1000, descent: 250 },
}

export function packFile(api: ReelsApi, ref: string): string {
  const slash = ref.indexOf('/')
  return api.packUrl(ref.slice(0, slash), ref.slice(slash + 1))
}

let serial = 0

const keyOf = (ref: FontRef) => `${ref.kind}:${ref.ref}`

const drawn = new Map<string, LoadedFont>()
const drawnListeners = new Set<() => void>()
let drawnVersion = 0
function drawnChanged() {
  drawnVersion++
  for (const fn of drawnListeners) fn()
}

/** The fonts now on screen, so handles around a text can measure it as it is drawn. */
export const drawnFonts = {
  get: (ref: FontRef): LoadedFont | undefined => drawn.get(keyOf(ref)),
  version: () => drawnVersion,
  subscribe(fn: () => void) {
    drawnListeners.add(fn)
    return () => {
      drawnListeners.delete(fn)
    }
  },
}

export class Fonts {
  /** Goes up whenever a font arrives, so text is laid out again. */
  version = 0
  private readonly held = new Map<string, LoadedFont | null>()
  private readonly faces: FontFace[] = []
  private readonly failed = new Map<string, FontRef>()
  private gone = false

  constructor(
    private readonly api: () => ReelsApi,
    private readonly onLoad: () => void,
    private readonly onProblem: (message: string) => void,
  ) {}

  /** `null` while it is still loading: text in a wrong font would jump. */
  get(ref: FontRef): LoadedFont | null {
    const key = keyOf(ref)
    const held = this.held.get(key)
    if (held !== undefined) return held
    this.held.set(key, null)
    void this.load(key, ref)
    return null
  }

  /** Tries the failed ones again: their pack may be installed by now. */
  retry() {
    const again = [...this.failed]
    this.failed.clear()
    for (const [key, ref] of again) void this.load(key, ref)
  }

  private async load(key: string, ref: FontRef) {
    let font = PLAIN
    try {
      const url =
        ref.kind === 'builtin'
          ? BUILTIN[ref.ref]
          : ref.kind === 'pack'
            ? packFile(this.api(), ref.ref)
            : this.api().mediaUrl(ref.ref)
      if (!url) throw new Error('no address')
      const response = await fetch(url)
      if (!response.ok) throw new Error('not found')
      const bytes = await response.arrayBuffer()
      const metrics = parseFontMetrics(bytes)
      if (!metrics) throw new Error('not a font')
      const family = `fc-reel-${++serial}`
      const face = new FontFace(family, bytes)
      await face.load()
      if (this.gone) return
      document.fonts.add(face)
      this.faces.push(face)
      font = { family, metrics }
    } catch {
      if (this.gone) return
      this.failed.set(key, ref)
      this.onProblem(
        'A font in this reel could not be loaded, so a plain font is shown. Install its pack or pick another font.',
      )
    }
    this.held.set(key, font)
    drawn.set(key, font)
    drawnChanged()
    this.version++
    this.onLoad()
  }

  dispose() {
    this.gone = true
    for (const face of this.faces) document.fonts.delete(face)
    this.faces.length = 0
    for (const [key, font] of this.held) if (font && drawn.get(key) === font) drawn.delete(key)
    drawnChanged()
    this.held.clear()
  }
}
