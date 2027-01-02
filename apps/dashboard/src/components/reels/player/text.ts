// Titles and captions as SVG over the picture, in the canvas's own pixels. SVG places the baseline
// exactly (CSS line boxes follow other font metrics than libass does). Text is only ever set
// through `textContent`.

import type { Captions, ReelDoc, TextItem, TextStyle, TrackId } from '@ferrocast/api'
import { groupCaptionLines, type CaptionLine, type VisibleItems } from '../core/time'
import type { Fonts, LoadedFont } from './fonts'
import {
  baseline,
  cssSize,
  graphemes,
  isJoined,
  isAllRtl,
  isRtl,
  splitNormalizedLines,
  textLines,
  textMotion,
  typewriterCount,
  wordLefts,
} from './textlayout'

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
  hidden?: string | undefined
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
    const full = run.hidden ? `${run.text}${run.hidden}` : run.text
    if (style.spacing && !isJoined(full)) node.setAttribute('letter-spacing', String(style.spacing))
    node.style.whiteSpace = 'pre'
    if (run.hidden) {
      const vis = el('tspan', {})
      vis.textContent = run.text
      const hid = el('tspan', { 'fill-opacity': 0, 'stroke-opacity': 0 })
      hid.textContent = run.hidden
      node.appendChild(vis)
      node.appendChild(hid)
    } else {
      node.textContent = run.text
    }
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
  motionG?: SVGGElement | undefined
  effectG?: SVGGElement | undefined
  blurNode?: SVGFEGaussianBlurElement | undefined
  clipRect?: SVGRectElement | undefined
  blurId?: string | undefined
  clipId?: string | undefined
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
  private node(key: string, stamp: unknown[]): { entry: Node; stale: boolean } {
    let entry = this.nodes.get(key)
    if (!entry) {
      entry = { g: el('g', {}), stamp: [] }
      this.nodes.set(key, entry)
    }
    const stale = stamp.length !== entry.stamp.length || stamp.some((v, i) => v !== entry.stamp[i])
    if (stale) {
      entry.stamp = stamp
      entry.g.replaceChildren()
      // They move to a group inside once a blur or a wipe needs `g` to stand still.
      entry.g.removeAttribute('transform')
      entry.g.removeAttribute('opacity')
      entry.motionG = undefined
      entry.effectG = undefined
      entry.blurNode = undefined
      entry.clipRect = undefined
      entry.blurId = undefined
      entry.clipId = undefined
    }
    return { entry, stale }
  }

  private width(text: string, style: TextStyle, font: LoadedFont) {
    const css = `${cssSize(style.size, font.metrics)}px ${font.family}`
    return this.measure(text, css) + (isJoined(text) ? 0 : style.spacing * [...text].length)
  }

  private title(key: string, item: TextItem, localMs: number, canvas: ReelDoc['canvas']) {
    const font = this.fonts.get(item.style.font)
    const revealed = typewriterCount(item, localMs)
    const { entry, stale } = this.node(key, [item, revealed, this.fonts.version])
    const { g } = entry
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
    const hasBlur = item.enter === 'blur' || item.exit === 'blur'
    const hasWipe = item.enter === 'wipe' || item.exit === 'wipe'
    const safeId = key.replace(/[^a-zA-Z0-9_-]/g, '_')
    if (stale) {
      let target: SVGGElement = g
      if (hasBlur || hasWipe) {
        const defs = el('defs', {})
        if (hasBlur) {
          const blurId = `fc-blur-${safeId}`
          const filter = el('filter', {
            id: blurId,
            filterUnits: 'userSpaceOnUse',
            x: -64,
            y: -64,
            width: canvas.w + 128,
            height: canvas.h + 128,
          })
          const blurNode = el('feGaussianBlur', { stdDeviation: 0 })
          filter.appendChild(blurNode)
          defs.appendChild(filter)
          entry.blurId = blurId
          entry.blurNode = blurNode
        }
        if (hasWipe) {
          const clipId = `fc-clip-${safeId}`
          const clip = el('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' })
          const clipRect = el('rect', { x: 0, y: 0, width: canvas.w, height: canvas.h })
          clip.appendChild(clipRect)
          defs.appendChild(clip)
          entry.clipId = clipId
          entry.clipRect = clipRect
        }
        g.appendChild(defs)
        const effectG = el('g', {})
        const motionG = el('g', {})
        effectG.appendChild(motionG)
        g.appendChild(effectG)
        entry.effectG = effectG
        entry.motionG = motionG
        target = motionG
      }
      const lines = splitNormalizedLines(style.upper ? item.text.toUpperCase() : item.text)
      const widths = lines.map((line) => this.width(line, style, font))
      const at = textLines(item.align, place.x, place.y, style.size, font.metrics, widths)
      const anchor = item.align === 'left' ? 'start' : item.align === 'right' ? 'end' : 'middle'
      let remaining = revealed
      const runs: Run[] = lines.map((line, i) => {
        if (remaining === null) {
          plate(target, style, at[i]!.left, at[i]!.top, at[i]!.width, style.size)
          return { text: line, x: at[i]!.x, y: at[i]!.y, anchor, fill: style.colour }
        }
        const grs = graphemes(line)
        const take = Math.min(grs.length, Math.max(0, remaining))
        remaining -= take
        const visText = grs.slice(0, take).join('')
        const hidText = grs.slice(take).join('')
        if (take > 0) {
          const visW = this.width(visText, style, font)
          // Right-to-left text is typed from the right.
          const left = at[i]!.left + (isAllRtl(line) ? at[i]!.width - visW : 0)
          plate(target, style, left, at[i]!.top, visW, style.size)
        }
        return {
          text: visText,
          hidden: hidText || undefined,
          x: at[i]!.x,
          y: at[i]!.y,
          anchor,
          fill: style.colour,
        }
      })
      paint(target, runs, style, font)
    }
    const m = textMotion(item, localMs, canvas)
    const sx = place.scale * m.scale * m.scaleX
    const sy = place.scale * m.scale
    const transform =
      `translate(${place.x + m.dx} ${place.y + m.dy}) rotate(${place.rotation + m.drot}) ` +
      `scale(${sx} ${sy}) translate(${-place.x} ${-place.y})`
    const motionEl = entry.motionG ?? g
    if (motionEl.getAttribute('transform') !== transform)
      motionEl.setAttribute('transform', transform)
    if (motionEl.getAttribute('opacity') !== String(m.alpha))
      motionEl.setAttribute('opacity', String(m.alpha))
    if (entry.effectG) {
      if (entry.blurNode && entry.blurId) {
        if (m.blur > 0.05) {
          entry.blurNode.setAttribute('stdDeviation', (m.blur * 0.6).toFixed(2))
          entry.effectG.setAttribute('filter', `url(#${entry.blurId})`)
        } else {
          entry.effectG.removeAttribute('filter')
        }
      }
      if (entry.clipRect && entry.clipId) {
        if (m.wipe) {
          entry.clipRect.setAttribute('x', m.wipe.left.toFixed(1))
          entry.clipRect.setAttribute('width', Math.max(0, m.wipe.right - m.wipe.left).toFixed(1))
          entry.effectG.setAttribute('clip-path', `url(#${entry.clipId})`)
        } else {
          entry.effectG.removeAttribute('clip-path')
        }
      }
    }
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
    if ((mode === 'pop' || mode === 'plate') && word) {
      const lines = groupCaptionLines(captions.words, captions.max_words)
      const lineIdx = lines.findIndex((l) => l.startIndex === line.startIndex)
      const nextLine = lineIdx >= 0 ? lines[lineIdx + 1] : undefined
      const lineUntil = nextLine ? Math.min(line.end, nextLine.at) : line.end
      const until = line.words[lit + 1] ? Math.min(line.words[lit + 1]!.at, lineUntil) : lineUntil
      const settle = Math.min(140, Math.max(60, Math.max(0, until - word.at) / 2))
      const boost = mode === 'pop' ? 0.15 : 0.06
      pop = Math.round((1 + boost * Math.max(0, 1 - (t - word.at) / settle)) * 100) / 100
    }
    const stamp = [captions, line.startIndex, lit, pop, this.fonts.version]
    const { entry, stale } = this.node('captions', stamp)
    const { g } = entry
    if (!stale || !font) return g
    const words = line.words.map((w) => (style.upper ? w.text.toUpperCase() : w.text))
    // One joined word turns letter spacing off for its whole line.
    const spaced = words.some(isJoined) ? { ...style, spacing: 0 } : style
    const widths = words.map((w, i) => this.width(w, spaced, font) * (i === lit ? pop : 1))
    const space = this.width(' ', spaced, font) || style.size * 0.2
    const lefts = wordLefts(captions.x, widths, space, words.some(isRtl))
    const top = captions.y - style.size / 2
    const y = top + baseline(style.size, font.metrics)
    const visEnd = mode === 'build' ? lit : words.length - 1
    if (visEnd >= 0) {
      const visLefts = lefts.slice(0, visEnd + 1)
      const visWidths = widths.slice(0, visEnd + 1)
      const plateLeft = Math.min(...visLefts)
      const plateRight = Math.max(...visLefts.map((l, i) => l + visWidths[i]!))
      const ascent = y - top
      const plateTop = pop > 1 && lit >= 0 ? top - ascent * (pop - 1) : top
      const plateH = pop > 1 && lit >= 0 ? style.size * pop : style.size
      plate(g, style, plateLeft, plateTop, plateRight - plateLeft, plateH)
    }
    if (mode === 'plate' && lefts[lit] !== undefined) {
      const pad = style.plate?.pad ?? Math.min(40, Math.max(4, Math.round(style.size * 0.14)))
      const ascent = y - top
      g.appendChild(
        el('rect', {
          x: lefts[lit]! - pad,
          y: top - ascent * (pop - 1) - pad,
          width: widths[lit]! + pad * 2,
          height: style.size * pop + pad * 2,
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
