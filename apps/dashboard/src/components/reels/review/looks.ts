// The panel's two choices: where the cam and the game sit, and how the captions look.

import type { Captions, CaptionMode, FontRef, Hex, ReelDoc } from '@ferrocast/api'
import { buildLayoutForPreset, type LayoutPreset, type SourceSize } from '../core/ops'

export const LAYOUTS: { value: LayoutPreset; label: string }[] = [
  { value: 'split', label: 'Cam and game' },
  { value: 'face', label: 'Big face' },
  { value: 'pip', label: 'Corner cam' },
  { value: 'full', label: 'Full game' },
]

/** The one place a layout is put on a reel: every part gets it (core does the cropping). */
export function withLayout(
  doc: ReelDoc,
  preset: LayoutPreset,
  sizes: SourceSize | Readonly<Record<string, SourceSize>>,
  fallback: SourceSize = { w: 1920, h: 1080 },
): ReelDoc {
  const isSingle = (v: SourceSize | Readonly<Record<string, SourceSize>>): v is SourceSize =>
    'w' in v && 'h' in v && typeof v.w === 'number' && typeof v.h === 'number'
  const resolve = (mediaId: string): SourceSize => {
    if (isSingle(sizes)) return sizes
    const ref = doc.media[mediaId]?.ref
    return sizes[mediaId] ?? (ref ? sizes[ref] : undefined) ?? fallback
  }
  return {
    ...doc,
    main: doc.main.map((s) => ({
      ...s,
      layout: buildLayoutForPreset(
        preset,
        doc.canvas,
        { main: resolve(s.media), cam: s.cam ? resolve(s.cam.media) : null },
        s.layout,
        s.cam_area,
      ),
    })),
  }
}

export type CaptionLook = 'punch' | 'hype' | 'clean' | 'plate'

interface Look {
  value: CaptionLook
  label: string
  font: FontRef
  size: number
  colour: Hex
  outline: number
  upper: boolean
  mode: CaptionMode
  active: Hex
}

const anton: FontRef = { kind: 'builtin', ref: 'Anton' }
const mukta: FontRef = { kind: 'builtin', ref: 'Mukta' }

// Only the built-in fonts, so captions work before any download (REELS.md D17).
export const CAPTION_LOOKS: Look[] = [
  {
    value: 'punch',
    label: 'Punch',
    font: anton,
    size: 150,
    colour: '#ffffff',
    outline: 8,
    upper: true,
    mode: 'colour',
    active: '#ffa424',
  },
  {
    value: 'hype',
    label: 'Hype',
    font: mukta,
    size: 140,
    colour: '#5fdcff',
    outline: 8,
    upper: false,
    mode: 'pop',
    active: '#ffffff',
  },
  {
    value: 'clean',
    label: 'Clean',
    font: mukta,
    size: 110,
    colour: '#ffffff',
    outline: 4,
    upper: false,
    mode: 'colour',
    active: '#ffa424',
  },
  {
    value: 'plate',
    label: 'Plate',
    font: mukta,
    size: 120,
    colour: '#ffffff',
    outline: 6,
    upper: false,
    mode: 'plate',
    active: '#ffa424',
  },
]

export function captionLook(c: Captions | null): CaptionLook | null {
  if (!c?.on) return null
  if (c.mode === 'plate') return 'plate'
  if (c.style.font.ref === 'Anton') return 'punch'
  if (c.style.font.ref === 'Mukta') return c.mode === 'pop' ? 'hype' : 'clean'
  return null
}

export function withCaptionLook(doc: ReelDoc, value: CaptionLook): ReelDoc {
  const look = CAPTION_LOOKS.find((l) => l.value === value)!
  const old = doc.captions
  const captions: Captions = {
    on: true,
    words: old?.words ?? [],
    x: old?.x ?? Math.round(doc.canvas.w / 2),
    y: old?.y ?? Math.round(doc.canvas.h * 0.7),
    max_words: old?.max_words ?? 3,
    key: old?.key ?? '#33d4ff',
    mode: look.mode,
    active: look.active,
    style: {
      font: look.font,
      size: look.size,
      colour: look.colour,
      outline: look.outline,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: null,
      spacing: 0,
      upper: look.upper,
    },
  }
  return { ...doc, captions }
}
