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
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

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

/** A title at `localMs`, the way the engine's `ass.rs` writes it: straight moves and fades, and a
 * pop that overshoots. */
export function textMotion(
  item: TextItem,
  localMs: number,
  canvas: { w: number; h: number },
): Motion {
  const { dur, enter, exit } = item
  const inDur = enter === 'none' ? 0 : Math.min(item.enter_dur, dur)
  const outDur = exit === 'none' ? 0 : Math.min(item.exit_dur, dur - inDur)
  const fadeIn = enter === 'pop' ? Math.min(inDur / 3, 80) : inDur
  const fadeOut = exit === 'pop' ? Math.min(outDur / 2, 100) : outDur
  const out: Motion = { alpha: 1, dx: 0, dy: 0, scale: 1 }
  if (fadeIn > 0) out.alpha *= clamp(localMs / fadeIn, 0, 1)
  if (fadeOut > 0) out.alpha *= clamp((dur - localMs) / fadeOut, 0, 1)
  if (localMs < inDur) {
    const [dx, dy] = away(enter, false, canvas)
    const left = 1 - localMs / inDur
    out.dx = dx * left
    out.dy = dy * left
    if (enter === 'pop') {
      const peak = Math.max(1, Math.floor((inDur * 7) / 10))
      out.scale =
        localMs < peak
          ? 0.6 + (0.48 * localMs) / peak
          : 1.08 - (0.08 * (localMs - peak)) / Math.max(1, inDur - peak)
    }
  } else if (outDur > 0 && localMs > dur - outDur) {
    const gone = (localMs - (dur - outDur)) / outDur
    const [dx, dy] = away(exit, true, canvas)
    out.dx = dx * gone
    out.dy = dy * gone
    if (exit === 'pop') out.scale = 1 - 0.4 * gone
  }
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
