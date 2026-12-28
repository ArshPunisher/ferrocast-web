// Titles and captions as SVG over the picture, in the canvas's own pixels. SVG places the baseline
// exactly (CSS line boxes follow other font metrics than libass does). Text is only ever set
// through `textContent`.

import type { Captions, ReelDoc, TextItem, TextStyle, TrackId } from '@ferrocast/api'
import type { CaptionLine, VisibleItems } from '../core/time'
import type { Fonts, LoadedFont } from './fonts'
import { baseline, cssSize, isJoined, isRtl, textLines, textMotion, wordLefts } from './textlayout'

const SVG = 'http://www.w3.org/2000/svg'

type Measure = (text: string, font: string) => number

function measurer(): Measure {
  const ctx = document.createElement('canvas').getContext('2d')
  return (text, font) => {
    if (!ctx) return text.length * parseFloat(font) * 0.5
    ctx.font = font
    return ctx.measureText(text).width
  }
}

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, name)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}

interface Run {
  text: string
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  fill: string
}

/** Shadow, then every outline, then every fill: the order libass paints in. */
function paint(parent: SVGElement, runs: Run[], style: TextStyle, font: LoadedFont) {
  const size = cssSize(style.size, font.metrics)
  const layer = (run: Run, fill: string, stroke: string | null, offset: number) => {
    const node = el('text', {
      x: run.x + offset,
      y: run.y + offset,
      'text-anchor': run.anchor,
      'font-family': font.family,
      'font-size': size,
      fill,
    })
    if (stroke && style.outline > 0) {
      node.setAttribute('stroke', stroke)
      node.setAttribute('stroke-width', String(style.outline * 2))
      node.setAttribute('stroke-linejoin', 'round')
      node.setAttribute('paint-order', 'stroke fill')
    }
    if (style.spacing && !isJoined(run.text))
      node.setAttribute('letter-spacing', String(style.spacing))
    node.style.whiteSpace = 'pre'
    node.textContent = run.text
    parent.appendChild(node)
  }
  if (style.shadow > 0)
    for (const run of runs) layer(run, style.shadow_colour, style.shadow_colour, style.shadow)
  if (style.outline > 0)
    for (const run of runs) layer(run, style.outline_colour, style.outline_colour, 0)
  for (const run of runs) layer(run, run.fill, null, 0)
}

function plate(parent: SVGElement, style: TextStyle, x: number, y: number, w: number, h: number) {
  const p = style.plate
  if (!p) return
  parent.appendChild(
    el('rect', {
      x: x - p.pad,
      y: y - p.pad,
      width: w + p.pad * 2,
      height: h + p.pad * 2,
      fill: p.colour,
      'fill-opacity': p.opacity / 100,
    }),
  )
}

interface Node {
  g: SVGGElement
  stamp: unknown[]
}

export class TextLayer {
  private readonly nodes = new Map<string, Node>()
  private readonly measure = measurer()

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly fonts: Fonts,
  ) {}

  /** Only touches the DOM when what is shown has changed. */
  update(doc: ReelDoc, visible: VisibleItems, t: number) {
    const box = `0 0 ${doc.canvas.w} ${doc.canvas.h}`
    if (this.svg.getAttribute('viewBox') !== box) this.svg.setAttribute('viewBox', box)
    const hidden = new Set((doc.tracks ?? []).filter((tr) => tr.hidden).map((tr) => tr.id))
    const shown = new Map<string, SVGGElement>()
    for (const { item, localMs } of [...visible.texts].sort((a, b) => a.item.lane - b.item.lane)) {
      if (hidden.has(`text:${item.lane}` as TrackId)) continue
      const key = `text:${item.id}`
      shown.set(key, this.title(key, item, localMs, doc.canvas))
    }
    // Captions lie over every title, as in the export.
    const captions = doc.captions
    if (captions?.on && visible.captionLine && !hidden.has('captions'))
      shown.set('captions', this.caption(captions, visible.captionLine, t))
    for (const [key, node] of this.nodes)
      if (!shown.has(key)) {
        node.g.remove()
        this.nodes.delete(key)
      }
    ;[...shown.values()].forEach((g, i) => {
      if (this.svg.children[i] !== g) this.svg.insertBefore(g, this.svg.children[i] ?? null)
    })
  }

  /** The node for `key`, emptied if anything in `stamp` differs from last time. */
  private node(key: string, stamp: unknown[]): { g: SVGGElement; stale: boolean } {
    let node = this.nodes.get(key)
    if (!node) {
      node = { g: el('g', {}), stamp: [] }
      this.nodes.set(key, node)
    }
    const stale = stamp.length !== node.stamp.length || stamp.some((v, i) => v !== node.stamp[i])
    if (stale) {
      node.stamp = stamp
      node.g.replaceChildren()
    }
    return { g: node.g, stale }
  }

  private width(text: string, style: TextStyle, font: LoadedFont) {
    const css = `${cssSize(style.size, font.metrics)}px ${font.family}`
    return this.measure(text, css) + (isJoined(text) ? 0 : style.spacing * [...text].length)
  }

  private title(key: string, item: TextItem, localMs: number, canvas: ReelDoc['canvas']) {
    const font = this.fonts.get(item.style.font)
    const { g, stale } = this.node(key, [item, this.fonts.version])
    if (!font) return g
    const { place } = item
    // libass scales the letters but not the outline, shadow or plate padding.
    const k = place.scale
    const { plate: behind, outline, shadow } = item.style
    const style: TextStyle = {
      ...item.style,
      outline: outline / k,
      shadow: shadow / k,
      plate: behind && { ...behind, pad: behind.pad / k },
    }
    if (stale) {
      const lines = (style.upper ? item.text.toUpperCase() : item.text).split('\n')
      const widths = lines.map((line) => this.width(line, style, font))
      const at = textLines(item.align, place.x, place.y, style.size, font.metrics, widths)
      for (const line of at) plate(g, style, line.left, line.top, line.width, style.size)
      const anchor = item.align === 'left' ? 'start' : item.align === 'right' ? 'end' : 'middle'
      paint(
        g,
        lines.map((text, i) => ({ text, x: at[i]!.x, y: at[i]!.y, anchor, fill: style.colour })),
        style,
        font,
      )
    }
    const m = textMotion(item, localMs, canvas)
    const transform =
      `translate(${place.x + m.dx} ${place.y + m.dy}) rotate(${place.rotation}) ` +
      `scale(${place.scale * m.scale}) translate(${-place.x} ${-place.y})`
    if (g.getAttribute('transform') !== transform) g.setAttribute('transform', transform)
    if (g.getAttribute('opacity') !== String(m.alpha)) g.setAttribute('opacity', String(m.alpha))
    return g
  }

  /** As `ass.rs`: the word last begun stays lit, key words keep their colour, `pop` starts big
   * and settles, `plate` puts a box behind the lit word. */
  private caption(captions: Captions, line: CaptionLine, t: number) {
    const { style, mode } = captions
    const font = this.fonts.get(style.font)
    let lit = -1
    if (mode !== 'none') line.words.forEach((w, i) => w.at <= t && (lit = i))
    let pop = 1
    const word = line.words[lit]
    if (mode === 'pop' && word) {
      const until = line.words[lit + 1]?.at ?? word.end
      const settle = Math.min(140, Math.max(60, (until - word.at) / 2))
      pop = Math.round((1 + 0.15 * Math.max(0, 1 - (t - word.at) / settle)) * 100) / 100
    }
    const stamp = [captions, line.startIndex, lit, pop, this.fonts.version]
    const { g, stale } = this.node('captions', stamp)
    if (!stale || !font) return g
    const words = line.words.map((w) => (style.upper ? w.text.toUpperCase() : w.text))
    // One joined word turns letter spacing off for its whole line.
    const spaced = words.some(isJoined) ? { ...style, spacing: 0 } : style
    const widths = words.map((w, i) => this.width(w, spaced, font) * (i === lit ? pop : 1))
    const space = this.width(' ', spaced, font) || style.size * 0.2
    const lefts = wordLefts(captions.x, widths, space, words.some(isRtl))
    const top = captions.y - style.size / 2
    const y = top + baseline(style.size, font.metrics)
    const left = Math.min(...lefts)
    plate(g, style, left, top, Math.max(...lefts.map((l, i) => l + widths[i]!)) - left, style.size)
    if (mode === 'plate' && lefts[lit] !== undefined) {
      const pad = style.plate?.pad ?? Math.min(40, Math.max(4, Math.round(style.size * 0.14)))
      g.appendChild(
        el('rect', {
          x: lefts[lit]! - pad,
          y: top - pad,
          width: widths[lit]! + pad * 2,
          height: style.size + pad * 2,
          fill: captions.active,
        }),
      )
    }
    const runs = words.map((text, i): Run => {
      const active = i === lit && mode !== 'plate'
      const fill = line.words[i]!.key ? captions.key : active ? captions.active : style.colour
      return { text, x: lefts[i]!, y, anchor: 'start', fill }
    })
    const big = pop > 1 ? runs[lit] : undefined
    const rest = runs.filter((run, i) => run !== big && !(mode === 'build' && i > lit))
    paint(g, rest, spaced, font)
    if (big) {
      // Grown from its left end on the baseline, inside the room it was given.
      const scaled = el('g', {
        transform: `translate(${big.x} ${y}) scale(${pop}) translate(${-big.x} ${-y})`,
      })
      paint(scaled, [big], spaced, font)
      g.appendChild(scaled)
    }
    return g
  }

  dispose() {
    for (const node of this.nodes.values()) node.g.remove()
    this.nodes.clear()
  }
}
