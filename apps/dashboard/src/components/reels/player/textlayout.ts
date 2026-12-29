// Text sizes, line positions and animations, in canvas pixels. No DOM.

import type { ReelTextAnim, TextItem } from '@ferrocast/api'

export interface FontMetrics {
  upm: number
  ascent: number
  descent: number
}

/** REELS.md D6: the document's size is the ASS size (the font's whole Windows line). */
export const cssSize = (size: number, m: FontMetrics) => (size * m.upm) / (m.ascent + m.descent)

/** From the top of a line of ASS size `size` down to its baseline. */
export const baseline = (size: number, m: FontMetrics) => (size * m.ascent) / (m.ascent + m.descent)

/** `unitsPerEm`, `winAscent` and `winDescent` out of a TrueType or OpenType file. */
export function parseFontMetrics(buffer: ArrayBuffer): FontMetrics | null {
  try {
    const view = new DataView(buffer)
    const tables = new Map<string, number>()
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16
      const tag = String.fromCharCode(...new Uint8Array(buffer, at, 4))
      tables.set(tag, view.getUint32(at + 8))
    }
    const head = tables.get('head')
    const os2 = tables.get('OS/2')
    if (head === undefined || os2 === undefined) return null
    const m = {
      upm: view.getUint16(head + 18),
      ascent: view.getUint16(os2 + 74),
      descent: view.getUint16(os2 + 76),
    }
    return m.upm && m.ascent + m.descent ? m : null
  } catch {
    return null
  }
}

const JOINED =
  /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Syriac}]/u
/** A script whose letters join: letter spacing would tear it (REELS.md D13). */
export const isJoined = (text: string) => JOINED.test(text)
export const isRtl = (text: string) =>
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}]/u.test(text)

/** True when a line starts with a right-to-left letter and has no others: then it starts at its
 * right end. A number or a sign in front of it stays on the left. */
export const isAllRtl = (text: string) =>
  /^\s*[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}]/u.test(text) &&
  !/\p{L}/u.test(text.replace(/[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}]/gu, ''))

/** Where each line's anchor and baseline go. As ASS `\\an4`, `\\an5`, `\\an6`: `x` is the block's
 * left edge, centre or right edge, and `y` its middle. */
export function textLines(
  align: TextItem['align'],
  x: number,
  y: number,
  size: number,
  m: FontMetrics,
  widths: number[],
): { x: number; y: number; left: number; top: number; width: number }[] {
  const top = y - (widths.length * size) / 2
  return widths.map((width, i) => {
    const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2
    return { x, y: top + i * size + baseline(size, m), left, top: top + i * size, width }
  })
}

export interface Motion {
  alpha: number
  dx: number
  dy: number
  scale: number
  scaleX: number
  drot: number
  blur: number
  wipe: { left: number; right: number } | null
  revealed: number | null
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const SPIN_DEG = 180
const MAX_SPIN_DEG = 360
const FLIP_DEG = 90
const MIN_BLUR_PX = 4
const MAX_BLUR_PX = 24

const GRAPHEME_SEG =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null

/** Splits text into whole grapheme clusters (including Devanagari conjuncts and emoji). */
export function graphemes(text: string): string[] {
  if (!text) return []
  if (GRAPHEME_SEG) return Array.from(GRAPHEME_SEG.segment(text), (s) => s.segment)
  return [...text]
}

export function splitNormalizedLines(raw: string): string[] {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
}

export function blurRadiusPx(item: TextItem): number {
  return clamp(item.style.size * item.place.scale * 0.16, MIN_BLUR_PX, MAX_BLUR_PX)
}

function fadeInMs(anim: ReelTextAnim, inDur: number): number {
  switch (anim) {
    case 'none':
    case 'typewriter':
    case 'wipe':
      return 0
    case 'pop':
    case 'zoom':
    case 'bounce':
    case 'spin':
    case 'flip':
      return Math.min(inDur / 3, 80)
    case 'fade':
    case 'rise':
    case 'drop':
    case 'slide_left':
    case 'slide_right':
    case 'blur':
      return inDur
  }
}

function fadeOutMs(anim: ReelTextAnim, outDur: number): number {
  switch (anim) {
    case 'none':
    case 'typewriter':
    case 'wipe':
      return 0
    case 'pop':
    case 'zoom':
    case 'bounce':
    case 'spin':
    case 'flip':
      return Math.min(outDur / 2, 100)
    case 'fade':
    case 'rise':
    case 'drop':
    case 'slide_left':
    case 'slide_right':
    case 'blur':
      return outDur
  }
}

/** The edges a wipe runs between: what the turned text can cover at most, as `ass.rs`. */
export function wipeXBounds(
  { style, place, align }: TextItem,
  lines: string[],
  canvas: { w: number; h: number },
): { x0: number; x1: number } {
  const maxChars = Math.max(1, ...lines.map((l) => graphemes(l).length))
  const size = style.size * place.scale
  const margin = style.outline * 2 + style.shadow + (style.plate?.pad ?? 0) * 2 + size * 0.4 + 12
  const width = maxChars * (size * 0.82 + Math.max(0, style.spacing) * place.scale) + margin
  const height = Math.max(1, lines.length) * size + margin
  const left = align === 'left' ? -margin / 2 : align === 'right' ? margin / 2 - width : -width / 2
  const turn = (place.rotation * Math.PI) / 180
  const a = left * Math.cos(turn)
  const b = (left + width) * Math.cos(turn)
  const up = Math.abs((height / 2) * Math.sin(turn))
  const x0 = clamp(place.x + Math.min(a, b) - up, 0, canvas.w)
  return { x0, x1: clamp(place.x + Math.max(a, b) + up, x0, canvas.w) }
}

/** Where a moving animation starts from (or, `leaving`, goes to). */
function away(
  anim: ReelTextAnim,
  leaving: boolean,
  canvas: { w: number; h: number },
): [number, number] {
  const dx = clamp(canvas.w * 0.1, 40, 160) * (leaving ? -1 : 1)
  const dy = clamp(canvas.h * 0.04, 24, 96) * (leaving ? -1 : 1)
  if (anim === 'rise') return [0, dy]
  if (anim === 'drop') return [0, -dy]
  if (anim === 'slide_left') return [dx, 0]
  if (anim === 'slide_right') return [-dx, 0]
  return [0, 0]
}

/** Visible grapheme count when typewriter enter or exit is active, or `null` otherwise. */
export function typewriterCount(item: TextItem, localMs: number): number | null {
  const { dur, enter, exit } = item
  const inDur = enter === 'none' ? 0 : Math.min(item.enter_dur, dur)
  const outDur = exit === 'none' ? 0 : Math.min(item.exit_dur, dur - inDur)
  const hasIn = enter === 'typewriter' && inDur > 0
  const hasOut = exit === 'typewriter' && outDur > 0
  if (!hasIn && !hasOut) return null
  const raw = item.style.upper ? item.text.toUpperCase() : item.text
  const n = splitNormalizedLines(raw).reduce((sum, line) => sum + graphemes(line).length, 0)
  if (n === 0) return 0
  let count = n
  if (hasIn && localMs < inDur) {
    let shown = 0
    for (let i = 0; i < n; i++) {
      const rev = Math.floor(((i + 1) * inDur) / (n + 1))
      if (localMs >= rev) shown++
      else break
    }
    count = shown
  }
  const t0 = dur - outDur
  if (hasOut && localMs >= t0) {
    let kept = 0
    for (let i = 0; i < n; i++) {
      const hide = t0 + Math.floor(((n - i) * outDur) / (n + 1))
      if (localMs < hide) kept++
      else break
    }
    count = Math.min(count, kept)
  }
  return count
}

/** A title at `localMs`, matching `ass.rs` curves and clamps. */
export function textMotion(
  item: TextItem,
  localMs: number,
  canvas: { w: number; h: number },
): Motion {
  const { dur, enter, exit } = item
  const inDur = enter === 'none' ? 0 : Math.min(item.enter_dur, dur)
  const outDur = exit === 'none' ? 0 : Math.min(item.exit_dur, dur - inDur)
  const fadeIn = fadeInMs(enter, inDur)
  const fadeOut = fadeOutMs(exit, outDur)
  const out: Motion = {
    alpha: 1,
    dx: 0,
    dy: 0,
    scale: 1,
    scaleX: 1,
    drot: 0,
    blur: 0,
    wipe: null,
    revealed: typewriterCount(item, localMs),
  }
  if (fadeIn > 0) out.alpha *= clamp(localMs / fadeIn, 0, 1)
  if (fadeOut > 0) out.alpha *= clamp((dur - localMs) / fadeOut, 0, 1)

  const blurPx = blurRadiusPx(item)
  if (localMs < inDur) {
    const [dx, dy] = away(enter, false, canvas)
    const left = 1 - localMs / inDur
    const prog = localMs / inDur
    out.dx = dx * left
    out.dy = dy * left
    if (enter === 'pop') {
      const peak = Math.max(1, Math.floor((inDur * 7) / 10))
      out.scale =
        localMs < peak
          ? 0.6 + (0.48 * localMs) / peak
          : 1.08 - (0.08 * (localMs - peak)) / Math.max(1, inDur - peak)
    } else if (enter === 'bounce') {
      const peak = Math.max(1, Math.floor((inDur * 13) / 20))
      out.scale =
        localMs < peak
          ? 0.35 + (0.87 * localMs) / peak
          : 1.22 - (0.22 * (localMs - peak)) / Math.max(1, inDur - peak)
    } else if (enter === 'zoom') {
      out.scale = 0.2 + 0.8 * prog
    } else if (enter === 'spin') {
      out.drot = clamp(-SPIN_DEG * left, -MAX_SPIN_DEG, MAX_SPIN_DEG)
    } else if (enter === 'flip') {
      const deg = clamp(FLIP_DEG * left, -FLIP_DEG, FLIP_DEG)
      out.scaleX = clamp(Math.cos((deg * Math.PI) / 180), 0, 1)
    } else if (enter === 'blur') {
      out.blur = clamp(blurPx * left, 0, MAX_BLUR_PX)
    } else if (enter === 'wipe') {
      const raw = item.style.upper ? item.text.toUpperCase() : item.text
      const { x0, x1 } = wipeXBounds(item, splitNormalizedLines(raw), canvas)
      out.wipe = { left: x0, right: x0 + (x1 - x0) * prog }
    }
  } else if (outDur > 0 && localMs > dur - outDur) {
    const tOut = localMs - (dur - outDur)
    const gone = clamp(tOut / outDur, 0, 1)
    const [dx, dy] = away(exit, true, canvas)
    out.dx = dx * gone
    out.dy = dy * gone
    if (exit === 'pop') {
      out.scale = 1 - 0.4 * gone
    } else if (exit === 'zoom') {
      out.scale = 1 - 0.8 * gone
    } else if (exit === 'bounce') {
      const peak = Math.max(1, Math.floor((outDur * 3) / 10))
      out.scale =
        tOut < peak
          ? 1 + (0.14 * tOut) / peak
          : 1.14 - (0.79 * (tOut - peak)) / Math.max(1, outDur - peak)
    } else if (exit === 'spin') {
      out.drot = clamp(SPIN_DEG * gone, -MAX_SPIN_DEG, MAX_SPIN_DEG)
    } else if (exit === 'flip') {
      const deg = clamp(-FLIP_DEG * gone, -FLIP_DEG, FLIP_DEG)
      out.scaleX = clamp(Math.cos((deg * Math.PI) / 180), 0, 1)
    } else if (exit === 'blur') {
      out.blur = clamp(blurPx * gone, 0, MAX_BLUR_PX)
    } else if (exit === 'wipe') {
      const raw = item.style.upper ? item.text.toUpperCase() : item.text
      const { x0, x1 } = wipeXBounds(item, splitNormalizedLines(raw), canvas)
      out.wipe = { left: x0 + (x1 - x0) * gone, right: x1 }
    }
  }
  out.scale = Math.max(0.01, out.scale)
  return out
}

/** The left edge of each word of a caption line centred at `x`. */
export function wordLefts(x: number, widths: number[], space: number, rtl: boolean): number[] {
  const total = widths.reduce((a, b) => a + b, 0) + space * Math.max(0, widths.length - 1)
  let at = x - total / 2
  return widths.map((width) => {
    const left = rtl ? 2 * x - at - width : at
    at += width + space
    return left
  })
}
