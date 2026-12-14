// Renders an alert dressed by an alert design (API.md §4 Designs): the look's frame, layout,
// media, font, colours, highlight, shadow and outline, its entrance, exit and text
// animations, the text delay, and, on built-ins only, the small Spark mark where the design
// puts it. Viewer text goes in through textContent only (R-37); every value from the look is
// checked again here before it reaches CSS.

import { checkAndCanonicalizeCss, isColor, isMediaRef } from '@ferrocast/api/design'
import type { AlertLook, BrandSpot, RenderedAlert, TextPart } from '@ferrocast/api/types'
import designCss from '../styles/design-alert.css?inline'
import { el, mediaRef, safeText, warnOnce } from '../dom'
import { videoSources } from '../widgets/video-sources'
import { fontStack } from './fonts'
import { EASE_IN, EASE_OUT, IN, OUT, textAnimation, type Animate } from './motion'
import {
  buildWrapClusters,
  classifyTitleParts,
  estimateTextWidth,
  fitHeadline,
  graphemes,
  isComplexShapingWord,
  MIN_FIT_FONT_PX,
  normalizedLines,
  normalizedWidth,
  resolveCardMaxWidth,
  resolveTextMaxWidth,
  tokenizeTitleParts,
  trimNonNameTokens,
  type FitHeadlineResult,
  type TitleToken,
} from './text-fit'
import { isTextLoop, runTextLoop, simpleTextMs } from './text-motion'
import { isMotionIn, isMotionOut, isMotionText, motionOf, motionPlan } from '@ferrocast/api/motion'
import {
  Clock,
  Ctx,
  ENTRANCE_SOUND,
  OPENING_IN,
  EXIT_SOUND,
  burst,
  endIdle,
  runEntrance,
  runExit,
  runIdle,
  runText,
  type MotionHost,
  type MotionView,
} from './motion-engine'
import { Particles } from './motion-fx'
import { sparkSvg } from './spark'
import { buildGraphic, graphicEvent, graphicOf, graphicStyles } from './graphics'

const CANVAS_W = 800
const CANVAS_H = 450
const FRAMES = new Set(['plate', 'neon', 'comic', 'glass', 'pixel', 'banner', 'pill', 'none'])
const LAYOUTS = new Set(['above', 'left', 'right', 'over', 'text', 'custom'])
const SHADOW: Record<string, string> = {
  none: 'none',
  soft: '0 2px 14px rgb(0 0 0 / 0.55)',
  hard: '3px 3px 0 rgb(0 0 0 / 0.9)',
  glow: '0 0 16px var(--hl), 0 0 2px var(--hl)',
}
const LIGHT_PLATES = new Set(['comic'])

/** How far into the show a thumbnail's picture is taken: the words are in, nothing is leaving. */
/** How far the particle canvas reaches past the alert's 800 x 450 box (see Particles). */
const FX_MARGIN = 360
const STILL_MS = 2600
/** Sparky peeks ducks behind the words for part of each loop (down at 2600 ms): a still frame takes him up. */
const PEEKS_STILL_MS = 1800

export interface DesignAlertOptions {
  lowMotion: boolean
  /** Where bundled `asset:` files live, relative to the page (default `designs/assets/`). */
  assetBase?: string
  /** Turns a library media id into a URL (default: the overlay's own `media/<id>`). */
  mediaUrl?: (ref: string) => string | null
  /**
   * The alert's sound may play here (the overlay's audio, the designer's sound toggle): the
   * look's impact hits play too when it switches them on. Off by default.
   */
  impactSound?: boolean
}

export interface DesignAlert {
  readonly host: HTMLElement
  /** Starts the entrance and text animations. */
  start(): void
  /**
   * A picture of the alert at its fullest: the entrance has played, the words are in, and
   * everything is held there (`atMs` into the show). For a gallery thumbnail, where the
   * first frame of a character alert is empty.
   */
  still(atMs?: number): void
  /**
   * The alert at rest, still alive: like `still`, the entrance has played and the words are in,
   * but the loops keep going (the character, the idle motion, a letters loop). This is what a
   * "live" preview redraws after an edit, so the alert never freezes under the streamer's hands.
   */
  rest(atMs?: number): void
  /** Plays the exit and returns how long it takes, in ms. */
  exit(): number
  pause(): void
  resume(): void
  destroy(): void
}

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : d
const color = (v: unknown, d: string) => (isColor(v) ? (v as string) : d)

function parseHexRgbAlpha(c: string): { r: number; g: number; b: number; a: number } | null {
  if (c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const hex = c.slice(1)
  if (hex.length === 3 || hex.length === 4) {
    const r = parseInt(hex[0]! + hex[0]!, 16)
    const g = parseInt(hex[1]! + hex[1]!, 16)
    const b = parseInt(hex[2]! + hex[2]!, 16)
    const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) / 255 : 1
    return { r, g, b, a }
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  return null
}

function round2(n: number): number {
  const r = Math.round(n * 100) / 100
  return Object.is(r, -0) ? 0 : r
}

function resolveShadow(look: AlertLook, shadowId: string): { css: string; roomPx: number } {
  if (shadowId === 'none') return { css: 'none', roomPx: 0 }
  const s = look.shadow_style
  if (s && typeof s === 'object' && !Array.isArray(s)) {
    const safeColor = color(s.color, '#000000')
    const parsed = parseHexRgbAlpha(safeColor) ?? { r: 0, g: 0, b: 0, a: 1 }
    const opacity = num(s.opacity, 0, 100, 55)
    const blur = num(s.blur, 0, 40, 0)
    const distance = num(s.distance, 0, 40, 0)
    const angle = num(s.angle, 0, 359, 90)
    const rad = (angle * Math.PI) / 180
    const x = round2(Math.cos(rad) * distance)
    const y = round2(Math.sin(rad) * distance)
    const b = round2(blur)
    const alpha = Math.round(parsed.a * (opacity / 100) * 1000) / 1000
    const css = `${x}px ${y}px ${b}px rgb(${parsed.r} ${parsed.g} ${parsed.b} / ${alpha})`
    const reach = Math.ceil(distance + blur)
    return { css, roomPx: reach > 10 ? reach : 0 }
  }
  return { css: SHADOW[shadowId] ?? 'none', roomPx: 0 }
}

/** True for a light colour (`#rgb`, `#rrggbb`, `#rrggbbaa`): relative luminance over 0.5. */
export function isLightColor(c: string): boolean {
  const h = c.replace('#', '')
  const full =
    h.length === 3 || h.length === 4 ? [...h.slice(0, 3)].map((x) => x + x).join('') : h.slice(0, 6)
  if (!/^[0-9a-f]{6}$/i.test(full)) return false
  const lin = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4) > 0.5
}

function buildWordNode(
  text: string,
  hl: boolean,
  isName: boolean,
  isEllipsis?: boolean,
): HTMLElement {
  const cls = [hl ? 'w hl' : 'w', isEllipsis ? 'fa-ellipsis' : ''].filter(Boolean).join(' ')
  const w = el('span', cls)
  w.dir = 'auto'
  if (isName) w.dataset.name = '1'
  const units = isComplexShapingWord(text) ? [text] : graphemes(text)
  for (const c of units) {
    w.append(el('span', 'ch', c))
  }
  return w
}

function appendClusterNodes(
  nodes: Node[],
  cluster: readonly { text: string; hl: boolean; isName: boolean; isEllipsis?: boolean }[],
): void {
  const wordEls = cluster.map((t) => buildWordNode(t.text, t.hl, t.isName, t.isEllipsis))
  if (wordEls.length === 1) {
    nodes.push(wordEls[0]!)
    return
  }
  const wc = el('span', 'wc')
  for (const w of wordEls) wc.append(w)
  nodes.push(wc)
}

const RTL_SCRIPT_RE =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u
const LETTER_RE = /\p{L}/gu

function strongDirOf(text: string): 'ltr' | 'rtl' | null {
  for (const m of text.matchAll(LETTER_RE)) {
    return RTL_SCRIPT_RE.test(m[0]) ? 'rtl' : 'ltr'
  }
  return null
}

/**
 * `.w` / `.ch` use `inline-block`, which isolates each word as an opaque box in the Unicode Bidi
 * Algorithm and would reverse multi-word runs whose script opposes the headline's base direction.
 * Grouping consecutive opposite-direction words into an inline `dir` span keeps them reading
 * in their natural order while still allowing line wrapping at spaces.
 */
function groupOppositeBidiRuns(nodes: Node[], baseDir: 'ltr' | 'rtl' | 'auto'): Node[] {
  if (baseDir === 'auto') return nodes
  const opp: 'ltr' | 'rtl' = baseDir === 'rtl' ? 'ltr' : 'rtl'
  const out: Node[] = []
  let run: Node[] = []
  let runWords = 0
  let pendingSpace: Node | null = null
  const flush = () => {
    if (run.length === 0) return
    if (runWords >= 2) {
      const span = document.createElement('span')
      span.dir = opp
      span.append(...run)
      out.push(span)
    } else {
      out.push(...run)
    }
    if (pendingSpace) {
      out.push(pendingSpace)
      pendingSpace = null
    }
    run = []
    runWords = 0
  }
  for (const n of nodes) {
    if (n instanceof HTMLBRElement) {
      flush()
      out.push(n)
    } else if (n instanceof Text) {
      if (run.length > 0 && !pendingSpace) pendingSpace = n
      else {
        flush()
        out.push(n)
      }
    } else if (n instanceof Element) {
      const d = strongDirOf(n.textContent ?? '')
      if (d === opp) {
        if (pendingSpace) {
          run.push(pendingSpace)
          pendingSpace = null
        }
        run.push(n)
        runWords++
      } else {
        flush()
        out.push(n)
      }
    } else {
      flush()
      out.push(n)
    }
  }
  flush()
  return out
}

function renderTitleFromTokens(
  titleEl: HTMLElement,
  tokens: readonly TitleToken[],
  baseDir: 'ltr' | 'rtl' | 'auto' = 'auto',
): void {
  const nodes: Node[] = []
  let lineStart = true
  const clusters = buildWrapClusters(tokens)
  let firstContent = 0
  let lastContent = clusters.length - 1
  while (firstContent < clusters.length && clusters[firstContent] === 'newline') firstContent++
  while (lastContent >= firstContent && clusters[lastContent] === 'newline') lastContent--

  for (let i = firstContent; i <= lastContent; i++) {
    const item = clusters[i]!
    if (item === 'newline') {
      nodes.push(document.createElement('br'))
      lineStart = true
      continue
    }
    if (!lineStart && item.spaceBefore) {
      nodes.push(document.createTextNode(' '))
    }
    appendClusterNodes(nodes, item.tokens)
    lineStart = false
  }
  titleEl.replaceChildren(...groupOppositeBidiRuns(nodes, baseDir))
}

function renderTitleFromLines(
  titleEl: HTMLElement,
  fitted: FitHeadlineResult,
  baseDir: 'ltr' | 'rtl' | 'auto' = 'auto',
): void {
  const nodes: Node[] = []
  fitted.lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) {
      if (line.explicitBreakBefore) {
        const count = 1 + (line.emptyBreaksBefore ?? 0)
        for (let b = 0; b < count; b++) nodes.push(document.createElement('br'))
      } else if (line.spaceBeforeLine) {
        nodes.push(document.createTextNode(' '))
      }
    }
    const asTokens: TitleToken[] = line.tokens.map((t, idx) => ({
      kind: 'token',
      text: t.text,
      hl: t.hl,
      isName: t.isName,
      spaceBefore: idx > 0 && t.spaceBefore,
      glueToPrev: idx > 0 && !t.spaceBefore,
      ...(t.isEllipsis ? { isEllipsis: true } : {}),
    }))
    for (const item of buildWrapClusters(asTokens)) {
      if (item === 'newline') continue
      if (item.spaceBefore) nodes.push(document.createTextNode(' '))
      appendClusterNodes(nodes, item.tokens)
    }
  })
  titleEl.replaceChildren(...groupOppositeBidiRuns(nodes, baseDir))
}

function countRenderedLines(titleEl: HTMLElement, fontPx: number, cssScale = 1): number {
  const chars = Array.from(titleEl.querySelectorAll<HTMLElement>('.ch'))
  if (chars.length === 0) return 0
  const bandPx = Math.max(4, fontPx * 0.45) * cssScale
  const lh = parseFloat(getComputedStyle(titleEl).lineHeight || '')
  const lineH = (Number.isFinite(lh) && lh > 0 ? lh : fontPx * 1.15) * cssScale
  const csCh = getComputedStyle(chars[0]!)
  const padX = (parseFloat(csCh.paddingLeft) || 0) + (parseFloat(csCh.paddingRight) || 0)
  const padY = (parseFloat(csCh.paddingTop) || 0) + (parseFloat(csCh.paddingBottom) || 0)
  const tops: number[] = []
  let extraWrap = 0
  for (const ch of chars) {
    const cw = Math.max(0, ch.offsetWidth - padX)
    const chH = Math.max(0, ch.offsetHeight - padY)
    if (cw === 0 && chH === 0) continue
    const top = ch.offsetTop
    if (!tops.some((t) => Math.abs(t - top) < bandPx)) tops.push(top)
    if (chH > lineH * 1.65) {
      extraWrap += Math.max(0, Math.round(chH / lineH) - 1)
    }
  }
  let emptyLines = 0
  let brRun = 0
  let seenContent = false
  for (const node of Array.from(titleEl.childNodes)) {
    if (node instanceof HTMLBRElement) {
      if (seenContent) brRun++
    } else if (node instanceof Element) {
      if (brRun > 1) emptyLines += brRun - 1
      brRun = 0
      seenContent = true
    }
  }
  return tops.length + extraWrap + emptyLines
}

function bodyNode(parts: TextPart[]): HTMLElement {
  const b = el('div', 'fa-body')
  b.dir = 'auto'
  let budget = 500
  for (const part of parts) {
    if (budget <= 0) break
    const text = safeText(part.text, budget)
    budget -= Array.from(text).length
    b.append(part.hl ? el('span', 'hl', text) : document.createTextNode(text))
  }
  return b
}

/**
 * The picture slot when an alert has no picture of its own: Ferrocast's mark (the F and its
 * shard), not a tile with an event icon. A design that paints the box itself (a ball, a flame, a
 * porthole) keeps its art; the mark sits in it.
 */
function emblem(_key: string): HTMLElement {
  const box = el('div', 'fa-emblem')
  box.appendChild(sparkSvg('fa-emblem-mark'))
  return box
}

/**
 * Puts the F in the picture slot (the picture was missing or failed). The card then has its mark,
 * so the small Spark of a built-in design goes: one Ferrocast mark per alert, never two.
 */
function showEmblem(m: HTMLElement, key: string): void {
  m.replaceChildren(emblem(key))
  m.parentElement?.querySelectorAll('.fa-spark').forEach((e) => e.remove())
}

function isVideo(url: string, kind: string): boolean {
  return kind === 'video' || /^data:video\//i.test(url) || /\.(webm|mp4)(\?|#|$)/i.test(url)
}

function mediaNode(
  a: RenderedAlert,
  look: AlertLook,
  key: string,
  opts: DesignAlertOptions,
): HTMLElement {
  const m = el('div', 'fa-media')
  const graphic = graphicOf(look)
  if (graphic) {
    // One of Ferrocast's own drawn characters (built-in designs): no file, no `<img>`.
    m.classList.add('is-graphic')
    m.appendChild(buildGraphic(graphic, key))
    return m
  }
  const kind = look.media?.kind
  if (kind === 'none') {
    m.hidden = true
    return m
  }
  if (kind === 'image' || kind === 'video') {
    const ref = look.media.ref
    // A bundled `asset:` file, or a library id the engine sent as the alert's image.
    const urlFor = (r: unknown, id: string | null | undefined): string | null => {
      if (typeof r === 'string' && r.startsWith('asset:') && isMediaRef(r))
        return `${opts.assetBase ?? 'designs/assets/'}${r.slice(6)}`
      return id ? (opts.mediaUrl ? opts.mediaUrl(id) : mediaRef(id)) : null
    }
    const url = urlFor(ref, a.image)
    if (url) {
      if (isVideo(url, kind)) {
        const v = el('video')
        v.muted = true
        v.loop = true
        v.autoplay = true
        v.playsInline = true
        v.setAttribute('playsinline', '')
        // A see-through video may come with a Mac copy (HEVC with alpha); which file plays
        // first depends on the browser, like a video layer (see widgets/video-sources.ts).
        const altRef = kind === 'video' ? look.media.alt_ref : null
        const altUrl = altRef ? urlFor(altRef, altRef) : null
        if (altUrl) {
          // Errors on `<source>` elements do not reach the video: with every file failed, show
          // the event art (as a single failing `src` does).
          let failed = 0
          const sources = videoSources(url, altUrl, {
            userAgent: typeof navigator === 'object' ? navigator.userAgent : '',
            canPlayType: (t) => (typeof v.canPlayType === 'function' ? v.canPlayType(t) : 'maybe'),
          })
          for (const s of sources) {
            const source = el('source')
            source.src = s.url
            if (s.type) source.type = s.type
            source.addEventListener('error', () => {
              failed += 1
              if (failed >= sources.length) showEmblem(m, key)
            })
            v.appendChild(source)
          }
        } else {
          v.src = url
        }
        v.addEventListener('error', () => showEmblem(m, key))
        m.appendChild(v)
      } else {
        const i = el('img')
        i.alt = ''
        i.decoding = 'async'
        i.src = url
        i.addEventListener('error', () => showEmblem(m, key))
        m.appendChild(i)
      }
      return m
    }
  }
  // A text-only look has no picture slot (the card hides it): the small Spark carries the mark.
  if (look.layout !== 'text') m.appendChild(emblem(key))
  return m
}

/** Builds the alert. Throws only for an alert without a usable design (the caller falls back). */
export function buildDesignAlert(a: RenderedAlert, opts: DesignAlertOptions): DesignAlert {
  const view = a.design
  if (!view || typeof view !== 'object' || typeof view.look !== 'object' || view.look === null)
    throw new Error('alert has no design')
  const look = view.look
  const low = opts.lowMotion
  const host = el('div', 'fc-alert-host fc-design-host')
  const root: ShadowRoot | HTMLElement =
    typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : host
  const base = document.createElement('style')
  base.textContent = designCss
  root.appendChild(base)
  const graphic = graphicOf(look)
  if (graphic) {
    const gs = document.createElement('style')
    gs.textContent = graphicStyles(graphic)
    root.appendChild(gs)
  }

  const stage = el('div', 'fa-stage')
  const frame = FRAMES.has(look.frame) ? look.frame : 'plate'
  const layout = LAYOUTS.has(look.layout) ? look.layout : 'above'
  const card = el('div', `fa f-${frame} lay-${layout}`)
  if (look.media?.kind === 'none' && !graphic) card.classList.add('no-media')
  if (look.plate !== false) card.classList.add('plate')
  if (look.font?.uppercase) card.classList.add('up')
  if (look.font?.italic) card.classList.add('it')
  if (low) stage.classList.add('low')
  card.setAttribute('role', 'status')
  card.dataset.key = String(view.event_key ?? '').replace(/[^a-z]/g, '')
  if (graphic) {
    card.dataset.g = graphic
    card.dataset.ge = graphicEvent(view.event_key)
    if (look.anim?.text && look.anim.text !== 'none') card.dataset.gText = '1'
    if (look.anim?.text_loop && look.anim.text_loop !== 'none' && isTextLoop(look.anim.text_loop))
      card.dataset.gLoop = '1'
  }
  let customCssText = ''
  if (typeof look.css === 'string' && look.css.trim() !== '' && root !== host) {
    const checked = checkAndCanonicalizeCss('css', look.css)
    if (checked.error !== null) warnOnce('skipped unsafe custom CSS', checked.error)
    else customCssText = checked.css
  }
  const hasCustomCode =
    (typeof look.css === 'string' && look.css.trim() !== '') ||
    (typeof a.css === 'string' && a.css.trim() !== '') ||
    (a.custom !== null && typeof a.custom === 'object')
  if (hasCustomCode) card.dataset.custom = '1'
  const st = card.style
  const motion = motionOf(look)
  if (graphic) st.setProperty('--td', `${Math.round(motionPlan(look, { reduced: low }).textAt)}ms`)
  const colors = look.colors ?? ({} as AlertLook['colors'])
  const plate = color(colors.plate, '#101216')
  const baseFontSize = Math.round(num(look.font?.size, 10, 160, 42))
  const fontWeight = Math.round(num(look.font?.weight, 100, 900, 800))
  const letterSpacing = num(look.font?.letter_spacing, -0.2, 0.5, 0)
  const outlinePx = num(look.outline, 0, 12, 0)
  if (outlinePx > 0) card.dataset.ol = '1'
  const shadowId = SHADOW[look.shadow] ? look.shadow : 'none'
  if (shadowId !== 'none') card.dataset.sh = shadowId
  const useOlCopy = outlinePx > 0 && !hasCustomCode
  const useTextShadowOl = outlinePx > 0 && (useOlCopy || graphic !== null)
  if (useOlCopy) card.dataset.olCopy = '1'
  const mediaSize =
    layout === 'over' || (look.media?.kind === 'none' && !graphic)
      ? 0
      : num(look.media_size, 24, 480, 150)
  const cardMaxWidth = resolveCardMaxWidth(look.text_width, motion.position)
  const textMaxWidth = resolveTextMaxWidth({
    width: look.text_width,
    layout: layout as AlertLook['layout'],
    mediaKind: look.media?.kind ?? 'emblem',
    mediaSize,
    hasGraphic: graphic !== null,
    graphicId: graphic,
    spot: motion.position,
  })
  st.setProperty('--font', fontStack(look.font?.family))
  st.setProperty('--fs', `${baseFontSize}px`)
  st.setProperty('--fw', String(fontWeight))
  st.setProperty('--ls', `${letterSpacing}em`)
  st.setProperty('--cw', `${cardMaxWidth}px`)
  st.setProperty('--tw', `${textMaxWidth}px`)
  st.setProperty('--c', color(colors.text, '#eef0f4'))
  st.setProperty('--hl', color(colors.highlight, '#ffa424'))
  st.setProperty('--plate', plate)
  st.setProperty('--accent', color(colors.accent, '#33d4ff'))
  st.setProperty('--olc', color(colors.outline, '#07080a'))
  st.setProperty('--ol', `${outlinePx}px`)
  const { css: shadowCss, roomPx } = resolveShadow(look, shadowId)
  st.setProperty('--sh', useTextShadowOl ? 'none' : shadowCss)
  if (useTextShadowOl && shadowId !== 'none') st.setProperty('--g-sh', shadowCss)
  if (roomPx > 0) st.setProperty('--sh-room', `${roomPx}px`)
  st.setProperty('--ms', `${mediaSize}px`)
  st.setProperty('--ink', LIGHT_PLATES.has(frame) || /^#f/i.test(plate) ? '#0e1014' : '#eef0f4')
  // Frosted glass is mostly see-through: a light plate (a cream card's dark words) gets a
  // light pane, or the words vanish on a dark game.
  if (isLightColor(plate)) card.classList.add('plate-light')
  const off = look.offsets ?? { text_x: 0, text_y: 0, media_x: 0, media_y: 0 }
  st.setProperty('--tx', `${num(off.text_x, -400, 400, 0)}px`)
  st.setProperty('--ty', `${num(off.text_y, -400, 400, 0)}px`)
  st.setProperty('--mx', `${num(off.media_x, -400, 400, 0)}px`)
  st.setProperty('--my', `${num(off.media_y, -400, 400, 0)}px`)

  const media = mediaNode(a, look, String(view.event_key ?? ''), opts)
  card.appendChild(media)
  const emblemShown = media.querySelector('.fa-emblem') !== null
  const text = el('div', 'fa-text')
  const olLayer = useOlCopy ? el('div', 'fa-ol') : null
  const titleOl = useOlCopy ? el('div', 'fa-title-ol') : null
  const bodyOl = useOlCopy ? el('div', 'fa-body-ol') : null
  if (olLayer && titleOl && bodyOl) {
    olLayer.setAttribute('aria-hidden', 'true')
    titleOl.dir = 'auto'
    bodyOl.dir = 'auto'
    olLayer.append(titleOl, bodyOl)
    text.appendChild(olLayer)
  }
  const title = el('div', 'fa-title')
  title.dir = 'auto'
  const body = bodyNode(
    Array.isArray(view.body_parts) ? view.body_parts : [{ text: a.body, hl: false }],
  )
  const rawTitleParts: TextPart[] = Array.isArray(view.title_parts)
    ? view.title_parts
    : [{ text: a.title, hl: false }]
  const classifiedTitleParts = classifyTitleParts(
    rawTitleParts,
    typeof look.title === 'string' ? look.title : undefined,
  )
  // Resolve headline direction from the template's own words when present so an RTL viewer
  // name inside an LTR headline (e.g. "{name} just followed!") never flips "just followed!" RTL.
  const nonNameText = classifiedTitleParts
    .filter((p) => !p.isName)
    .map((p) => p.text)
    .join(' ')
  const titleDir: 'ltr' | 'rtl' | 'auto' =
    strongDirOf(nonNameText) ??
    strongDirOf(classifiedTitleParts.map((p) => p.text).join(' ')) ??
    'auto'
  title.dir = titleDir
  if (titleOl) titleOl.dir = titleDir
  const baseTokens = tokenizeTitleParts(classifiedTitleParts)
  const fallbackPadH = graphic ? (graphic === 'sparky-presents' ? 0 : 17) : 52
  const maxLines = normalizedLines(look.text_lines)
  const fontMeasureOpts = {
    weight: fontWeight,
    uppercase: look.font?.uppercase === true,
    italic: look.font?.italic === true,
    letterSpacingEm: letterSpacing,
  }
  const cloneForOl = (src: Element, isTitle: boolean): Node[] =>
    Array.from(src.childNodes).map((n) => {
      const copy = n.cloneNode(true)
      if (copy instanceof HTMLElement) {
        const fix = (elNode: Element) => {
          if (!(elNode instanceof HTMLElement)) return
          if (isTitle) {
            if (elNode.classList.contains('wc')) elNode.classList.replace('wc', 'wc-ol')
            if (elNode.classList.contains('w')) elNode.classList.replace('w', 'w-ol')
            if (elNode.classList.contains('ch')) elNode.classList.replace('ch', 'ch-ol')
            if (elNode.dataset.name === '1') {
              delete elNode.dataset.name
              elNode.dataset.olName = '1'
            }
          }
          if (elNode.classList.contains('hl')) elNode.classList.replace('hl', 'hl-ol')
        }
        fix(copy)
        copy.querySelectorAll('*').forEach(fix)
      }
      return copy
    })
  const syncOutlineCopy = () => {
    if (!titleOl || !bodyOl) return
    if (title.dataset.wrapName === '1') titleOl.dataset.wrapName = '1'
    else titleOl.removeAttribute('data-wrap-name')
    titleOl.replaceChildren(...cloneForOl(title, true))
    bodyOl.replaceChildren(...cloneForOl(body, false))
  }
  const updateGraphicLetterIndices = () => {
    if (graphic) {
      // The character's own letter motion (design-graphics.css): each letter knows its place.
      const letters = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
      card.style.setProperty('--ln', String(letters.length))
      letters.forEach((c, i) => {
        c.style.setProperty('--i', String(i))
        c.style.setProperty('--c', Math.abs(i - (letters.length - 1) / 2).toFixed(1))
      })
    }
    syncOutlineCopy()
  }

  const applyTitleFit = () => {
    const setFontSize = (px: number) => {
      if (px < baseFontSize) st.setProperty('--tfs', `${px}px`)
      else st.removeProperty('--tfs')
    }
    if (!baseTokens.some((t) => t.kind === 'token')) {
      setFontSize(baseFontSize)
      title.removeAttribute('data-wrap-name')
      title.replaceChildren()
      syncOutlineCopy()
      return
    }

    const stageRect = stage.getBoundingClientRect()
    if (stage.isConnected && stageRect.width > 1) {
      setFontSize(baseFontSize)
      title.removeAttribute('data-wrap-name')
      renderTitleFromTokens(title, baseTokens, titleDir)
      if (title.offsetHeight > 0) {
        const cssScale = stage.offsetWidth > 0 ? stage.offsetWidth / CANVAS_W : 1
        const csText = getComputedStyle(text)
        const csCard = getComputedStyle(card)
        const csTitle = getComputedStyle(title)
        const parsePx = (v: string, fb: number) => {
          const n = parseFloat(v)
          return Number.isFinite(n) && n > 0 ? n : fb
        }
        const cssTextMaxW = parsePx(csText.maxWidth, textMaxWidth)
        const cssCardMaxW = parsePx(csCard.maxWidth, cardMaxWidth)
        let boxMaxW: number
        if (layout === 'left' || layout === 'right') {
          const mediaW = media.hidden ? 0 : media.offsetWidth / cssScale
          const gapPx = media.hidden
            ? 0
            : parsePx(csCard.columnGap || csCard.gap, graphic ? 11 : 18)
          boxMaxW = Math.min(cssTextMaxW, Math.max(60, cssCardMaxW - mediaW - gapPx))
        } else if (layout === 'over') {
          const ml = parseFloat(csText.marginLeft || '0') || 0
          const mr = parseFloat(csText.marginRight || '0') || 0
          boxMaxW = Math.min(cssTextMaxW, Math.max(60, cssCardMaxW - ml - mr))
        } else {
          boxMaxW = Math.min(cssTextMaxW, cssCardMaxW)
        }
        const padH =
          (parseFloat(csText.paddingLeft || '0') || 0) +
          (parseFloat(csText.paddingRight || '0') || 0)
        const sw = parseFloat(csTitle.webkitTextStrokeWidth || '0') || 0
        const strokeReserve = Math.min(12, Math.max(sw, useTextShadowOl ? outlinePx : 0))
        const contentMaxW = Math.max(40, boxMaxW - padH - strokeReserve - 1)

        const boxWidthOf = (elNode: HTMLElement) => {
          const chs = Array.from(elNode.querySelectorAll<HTMLElement>('.ch'))
          if (chs.length > 0) {
            // Re-read computed padding on each call because setFontSize() changes --ch-px during fit().
            const csCh = getComputedStyle(chs[0]!)
            const chPadL = parseFloat(csCh.paddingLeft) || 0
            const chPadR = parseFloat(csCh.paddingRight) || 0
            let minL = Infinity
            let maxR = -Infinity
            for (const ch of chs) {
              const l = ch.offsetLeft + chPadL
              const r = ch.offsetLeft + ch.offsetWidth - chPadR
              if (l < minL) minL = l
              if (r > maxR) maxR = r
            }
            if (Number.isFinite(minL) && Number.isFinite(maxR)) {
              return Math.max(0, (maxR - minL) / cssScale)
            }
          }
          return elNode.scrollWidth / cssScale
        }
        const nameOverflowsInDom = (includeCluster = true) =>
          Array.from(title.querySelectorAll<HTMLElement>('[data-name="1"]')).some((w) => {
            if (boxWidthOf(w) > contentMaxW + 1) return true
            if (includeCluster && w.parentElement?.classList.contains('wc')) {
              return boxWidthOf(w.parentElement) > contentMaxW + 1
            }
            return false
          })
        const fitsCurrentDom = (px: number, allowWrapName = false) =>
          countRenderedLines(title, px, cssScale) <= maxLines &&
          (allowWrapName || !nameOverflowsInDom(true))

        if (!fitsCurrentDom(baseFontSize)) {
          let lo = MIN_FIT_FONT_PX
          let hi = baseFontSize - 1
          let best = -1
          while (lo <= hi) {
            const mid = (lo + hi) >> 1
            setFontSize(mid)
            if (fitsCurrentDom(mid)) {
              best = mid
              lo = mid + 1
            } else {
              hi = mid - 1
            }
          }

          if (best >= MIN_FIT_FONT_PX) {
            setFontSize(best)
          } else {
            setFontSize(MIN_FIT_FONT_PX)
            // Single name alone wider than box at 10px wraps by characters rather than truncating.
            const wrapName = nameOverflowsInDom(false)
            if (wrapName) title.dataset.wrapName = '1'
            if (!fitsCurrentDom(MIN_FIT_FONT_PX, wrapName)) {
              const trimmed = trimNonNameTokens(baseTokens, (cand) => {
                renderTitleFromTokens(title, cand, titleDir)
                if (wrapName) title.dataset.wrapName = '1'
                else title.removeAttribute('data-wrap-name')
                return fitsCurrentDom(MIN_FIT_FONT_PX, wrapName)
              })
              renderTitleFromTokens(title, trimmed.tokens, titleDir)
              if (wrapName) title.dataset.wrapName = '1'
            }
          }
        }
        updateGraphicLetterIndices()
        return
      }
    }

    const fallbackMaxW = Math.max(60, textMaxWidth - fallbackPadH - outlinePx - 1)
    const fitted = fitHeadline(classifiedTitleParts, {
      maxWidth: fallbackMaxW,
      maxLines,
      baseFontSize,
      measureWidth: (sampleText: string, px: number) =>
        estimateTextWidth(sampleText, px, fontMeasureOpts),
    })
    setFontSize(fitted.fontSize)
    if (fitted.wrapName) title.dataset.wrapName = '1'
    else title.removeAttribute('data-wrap-name')
    renderTitleFromLines(title, fitted, titleDir)
    updateGraphicLetterIndices()
  }

  let exited = false
  let fontListenerAttached = false
  let lastFontSig = ''
  const currentFontSig = () => {
    const fonts = document.fonts as FontFaceSet | undefined
    if (!fonts || typeof fonts[Symbol.iterator] !== 'function') return ''
    const family = typeof look.font?.family === 'string' ? look.font.family.trim() : ''
    let total = 0
    let matching = 0
    for (const face of fonts) {
      if (face.status !== 'loaded') continue
      total++
      if (family && face.family.replace(/^['"]|['"]$/g, '') === family) matching++
    }
    return `${matching}:${total}`
  }
  const watchFonts = () => {
    const fonts = document.fonts as FontFaceSet | undefined
    if (!fonts) return
    if (!fontListenerAttached && fonts.addEventListener) {
      fontListenerAttached = true
      fonts.addEventListener('loadingdone', onFontsLoaded)
    }
    if (typeof fonts[Symbol.iterator] !== 'function') return
    const family = typeof look.font?.family === 'string' ? look.font.family.trim() : ''
    if (!family) return
    const pending: Promise<unknown>[] = []
    for (const face of fonts) {
      if (face.family.replace(/^['"]|['"]$/g, '') === family && face.status !== 'loaded') {
        pending.push(face.load().catch(() => undefined))
      }
    }
    if (pending.length > 0) {
      void Promise.all(pending).then(() => {
        if (!exited && stage.isConnected) onFontsLoaded()
      })
    }
  }
  const detachFonts = () => {
    if (!fontListenerAttached) return
    fontListenerAttached = false
    document.fonts?.removeEventListener?.('loadingdone', onFontsLoaded)
  }

  text.appendChild(title)
  // A character, or the F in the picture slot, is Ferrocast's mark already: the small Spark is
  // left off beside it.
  const spot: BrandSpot | null =
    view.branded === true && !graphic && !emblemShown ? (look.brand ?? 'corner') : null
  if (spot === 'divider') {
    const d = el('div', 'fa-divider')
    d.appendChild(sparkSvg('fa-spark', true))
    text.appendChild(d)
    if (olLayer && bodyOl) {
      olLayer.insertBefore(el('div', 'fa-divider-ol'), bodyOl)
    }
  }
  text.appendChild(body)
  if (spot && spot !== 'divider') text.appendChild(sparkSvg(`fa-spark spot-${spot}`, true))
  card.appendChild(text)
  applyTitleFit()
  // The motion layers (zoom punch, shake, placement, idle loop) around the card; in the
  // middle spot the card sits exactly where it always did.
  const punch = el('div', 'fa-punch')
  const shk = el('div', 'fa-shk')
  const pos = el('div', 'fa-pos')
  pos.dataset.spot = motion.position
  if (normalizedWidth(look.text_width) === 'wide') pos.dataset.wide = '1'
  const wrap = el('div', 'fa-wrap')
  wrap.appendChild(card)
  pos.appendChild(wrap)
  shk.appendChild(pos)
  punch.appendChild(shk)
  stage.appendChild(punch)
  root.appendChild(stage)

  if (customCssText.trim() !== '' && root !== host) {
    const custom = document.createElement('style')
    custom.textContent = customCssText
    root.appendChild(custom)
  }

  // Scale the 800×450 alert canvas into the widget box.
  // Layout size, not the on-screen box: a preview that scales its whole stage down (the
  // Alerts page at phone width) would otherwise shrink the alert twice and push it into a
  // corner.
  const fit = () => {
    const r = { width: host.offsetWidth, height: host.offsetHeight }
    if (!r.width || !r.height) return
    const k = Math.min(r.width / CANVAS_W, r.height / CANVAS_H)
    stage.style.transform = `translate(${(r.width - CANVAS_W * k) / 2}px, ${(r.height - CANVAS_H * k) / 2}px) scale(${k})`
    stage.style.setProperty('--fa-stage-scale', String(Math.max(0.05, k)))
    scale = k
    fx?.fit(k * (globalThis.devicePixelRatio || 1))
  }
  let scale = 1
  // Made on first use: a look without particles, flashes or a vignette adds nothing.
  let fx: Particles | null = null
  let flash: HTMLElement | null = null
  let vig: HTMLElement | null = null
  const mv: MotionView = {
    W: CANVAS_W,
    H: CANVAS_H,
    stage,
    punch,
    shk,
    wrap,
    card,
    mini: false,
    colors: {
      accent: color(colors.accent, '#33d4ff'),
      highlight: color(colors.highlight, '#ffa424'),
      text: color(colors.text, '#eef0f4'),
    },
    chars: () => Array.from(title.querySelectorAll<HTMLElement>('.ch')),
    get flash() {
      if (!flash) {
        flash = el('div', 'fa-flash')
        flash.setAttribute('aria-hidden', 'true')
        stage.appendChild(flash)
      }
      return flash
    },
    // No vignette on a real alert (see impact in motion-engine.ts): nothing is drawn or added.
    get vig() {
      return (vig ??= el('div'))
    },
    get fx() {
      if (!fx) {
        const cv = el('canvas', 'fa-fx')
        cv.style.setProperty('--fx-m', `${FX_MARGIN}px`)
        cv.setAttribute('aria-hidden', 'true')
        shk.appendChild(cv)
        fx = new Particles(cv, CANVAS_W, CANVAS_H, FX_MARGIN)
        fx.fit(scale * (globalThis.devicePixelRatio || 1))
        if (paused) fx.pause()
      }
      return fx
    },
    clone(cls: string) {
      const c = card.cloneNode(true) as HTMLElement
      c.classList.add('fa-tmp', cls)
      c.removeAttribute('role')
      c.setAttribute('aria-hidden', 'true')
      // A copy never plays a second video (a shattered card would play twenty).
      for (const v of Array.from(c.querySelectorAll('video'))) v.replaceWith(el('div'))
      wrap.appendChild(c)
      return c
    },
  }
  const art = card.querySelector<HTMLElement>('.fa-graphic')
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
  ro?.observe(host)

  const anims: Animation[] = []
  const textAnims: Animation[] = []
  const ATo =
    (bucket: Animation[]): Animate =>
    (node, kf, o) => {
      if (!kf.length || typeof (node as HTMLElement).animate !== 'function') return null
      try {
        const an = (node as HTMLElement).animate(kf, o)
        an.finished?.catch?.(() => {})
        bucket.push(an)
        return an
      } catch {
        return null
      }
    }
  const A = ATo(anims)
  const AText = ATo(textAnims)
  const inMs = low ? 200 : num(look.anim?.in_ms, 0, 3000, 600)
  const outMs = low ? 200 : num(look.anim?.out_ms, 0, 3000, 400)
  let paused = false
  let startedAtMs: number | null = null
  let pausedAtMs: number | null = null
  let totalPausedMs = 0
  const activeElapsedMs = () => {
    if (startedAtMs === null) return 0
    const end = pausedAtMs ?? performance.now()
    return Math.max(0, end - startedAtMs - totalPausedMs)
  }

  const enterClock = new Clock()
  let textClock = new Clock()
  // What the entrance and text effects leave to tidy if the alert leaves before they finish.
  const tidy: (() => void)[] = []
  const textTidy: (() => void)[] = []
  const runTidyList = (list: (() => void)[]) => {
    for (const fn of list.splice(0)) {
      try {
        fn()
      } catch {
        /* already gone */
      }
    }
  }
  const cleanupTextMotion = () => {
    textClock.kill()
    runTidyList(textTidy)
    for (const an of textAnims.splice(0)) {
      try {
        an.cancel()
      } catch {
        /* already cancelled */
      }
    }
  }
  const MOTION_PROPS = new Set([
    'opacity',
    'transform',
    'translate',
    'scale',
    'rotate',
    'clipPath',
    'filter',
  ])
  const olKeyframes = (kfs: Keyframe[]): Keyframe[] => {
    let hasProp = false
    const out = kfs.map((kf) => {
      const next: Keyframe = {}
      for (const [k, v] of Object.entries(kf)) {
        if (k === 'offset') {
          if (typeof v === 'number') next.offset = v
        } else if (k === 'easing') {
          if (typeof v === 'string') next.easing = v
        } else if (MOTION_PROPS.has(k) && v !== undefined) {
          next[k] = v
          hasProp = true
        }
      }
      return next
    })
    if (!hasProp) return []

    // Ensure the outline copy never shows through semi-opaque letter fill:
    // whenever fill opacity < 1, outline opacity stays 0 and only fades in once fill reaches 1.
    const parseOpacity = (v: unknown): number | undefined => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
      if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v)
        return Number.isFinite(n) ? n : undefined
      }
      return undefined
    }
    const withOffsets = out.map((kf, idx) => ({
      kf,
      o: typeof kf.offset === 'number' ? kf.offset : idx / Math.max(1, out.length - 1),
      op: parseOpacity(kf.opacity),
    }))
    const opEntries = withOffsets
      .filter((x): x is typeof x & { op: number } => x.op !== undefined)
      .map((x) => ({ o: x.o, op: x.op, easing: x.kf.easing }))
    if (!opEntries.some((x) => x.op < 0.999)) return out

    const allSubOneAreStepped = opEntries
      .filter((x) => x.op < 0.999)
      .every((x) => x.easing === 'steps(1, end)')
    if (allSubOneAreStepped) {
      for (const x of withOffsets) {
        if (x.op !== undefined && x.op < 0.999) x.kf.opacity = 0
      }
      return out
    }

    let lastNonSolid = -1
    for (let i = 0; i < opEntries.length; i++) {
      if (opEntries[i]!.op < 0.999) lastNonSolid = i
    }
    const solidEntry = opEntries[lastNonSolid + 1]
    if (!solidEntry || solidEntry.o >= 0.98) {
      for (const x of withOffsets) {
        if (x.op !== undefined && x.op < 0.999) x.kf.opacity = 0
      }
      return out
    }

    const solidO = solidEntry.o
    const fadeEnd = Math.min(1, solidO + 0.18)
    let hasSolidKf = false
    let hasFadeEndKf = false
    for (const item of withOffsets) {
      item.kf.offset = item.o
      if (item.o <= solidO + 1e-6) {
        item.kf.opacity = 0
        if (Math.abs(item.o - solidO) < 1e-6) hasSolidKf = true
      } else if (item.o < fadeEnd - 1e-6) {
        delete item.kf.opacity
      } else {
        item.kf.opacity = 1
        if (Math.abs(item.o - fadeEnd) < 1e-6) hasFadeEndKf = true
      }
    }
    if (!hasSolidKf) out.push({ offset: solidO, opacity: 0 })
    if (!hasFadeEndKf) out.push({ offset: fadeEnd, opacity: 1 })
    out.sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0))
    return out
  }
  const mirrorLetterAnim = (
    node: Element,
    kfs: Keyframe[],
    timing: KeyframeAnimationOptions | EffectTiming,
    bucket: Animation[],
    shiftMs: number,
  ) => {
    if (!titleOl || !(node instanceof HTMLElement) || !node.classList.contains('ch')) return
    const chars = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
    const idx = chars.indexOf(node)
    if (idx === -1) return
    const olChar = titleOl.querySelectorAll<HTMLElement>('.ch-ol')[idx]
    if (!olChar || typeof olChar.animate !== 'function') return
    if (node.style.transformOrigin) olChar.style.transformOrigin = node.style.transformOrigin
    else if (olChar.style.transformOrigin) olChar.style.transformOrigin = ''
    const stripped = olKeyframes(kfs)
    if (!stripped.length) return
    try {
      const olAn = olChar.animate(stripped, timing as KeyframeAnimationOptions)
      olAn.finished?.catch?.(() => {})
      bucket.push(olAn)
      if (shiftMs > 0) olAn.currentTime = shiftMs
      if (paused) olAn.pause()
    } catch {
      /* ignore */
    }
  }
  const finishEntrance = () => {
    runTidyList(tidy)
    runTidyList(textTidy)
    // Letters still waiting to arrive land now, so the exit takes the whole name with it.
    for (const ch of Array.from(text.querySelectorAll('.ch, .ch-ol')))
      for (const an of ch.getAnimations?.() ?? []) {
        const it = an.effect?.getTiming().iterations
        if (typeof it === 'number' && Number.isFinite(it))
          try {
            an.finish()
          } catch {
            /* nothing to finish */
          }
      }
  }
  const exitClock = new Clock()
  const hostFor = (
    clock: Clock,
    bucket: Animation[],
    tidyList: (() => void)[],
    allowSound: boolean,
    getSyncShift: () => number = () => 0,
  ): MotionHost => ({
    clock,
    track: (an) => {
      bucket.push(an)
      const shift = getSyncShift()
      if (shift > 0) {
        try {
          an.currentTime = shift
        } catch {
          /* ignore */
        }
      }
      if (paused) an.pause()
      if (titleOl && bucket === textAnims) {
        const eff = an.effect as KeyframeEffect | null
        if (
          eff &&
          !eff.pseudoElement &&
          typeof eff.getKeyframes === 'function' &&
          eff.target instanceof Element
        ) {
          mirrorLetterAnim(eff.target, eff.getKeyframes(), eff.getTiming(), bucket, shift)
        }
      }
      return an
    },
    sound: allowSound && opts.impactSound === true && motion.impact_sounds,
    ownSound: !!a.sound || (look.sound?.builtin ?? 'none') !== 'none',
    volume: num(look.sound?.volume, 0, 100, 70),
    onEnd: (fn) => void tidyList.push(fn),
  })
  const intensity = motion.by_amount ? num(view.intensity, 0.6, 2, 1) : 1
  const ctx = new Ctx(mv, motion, hostFor(enterClock, anims, tidy, true), intensity)
  let idle: Animation[] = []
  let settledState: { atMs: number; alive: boolean } | null = null

  const startTextMotion = (elapsedMs = 0, silent = false) => {
    const textId = look.anim?.text ?? 'none'
    const chars = mv.chars()
    const plan = motionPlan(look, { chars: chars.length, reduced: low })
    const t0 = plan.textAt

    let dead = false
    let syncShift = elapsedMs
    const rawClock = new Clock()
    if (paused) rawClock.pause()
    const proxyClock = Object.assign(Object.create(Clock.prototype), {
      at(ms: number, fn: () => void) {
        if (dead) return
        const rem = ms - elapsedMs
        if (rem <= 0) {
          const prev = syncShift
          syncShift = Math.max(0, elapsedMs - ms)
          try {
            fn()
          } finally {
            syncShift = prev
          }
        } else {
          rawClock.at(rem, fn)
        }
      },
      pause: () => rawClock.pause(),
      resume: () => rawClock.resume(),
      kill: () => {
        dead = true
        rawClock.kill()
      },
    }) as Clock
    textClock = proxyClock

    const textCtx = new Ctx(
      mv,
      motion,
      hostFor(proxyClock, textAnims, textTidy, !silent, () => syncShift),
      intensity,
    )
    const fresher = isMotionText(textId) && !(textId === 'type' && look.motion === undefined)
    const syncTitleToOl = () => {
      if (!titleOl) return
      const chs = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
      const olChs = Array.from(titleOl.querySelectorAll<HTMLElement>('.ch-ol'))
      for (let i = 0; i < chs.length && i < olChs.length; i++) {
        const src = chs[i]!
        const dst = olChs[i]!
        if (dst.textContent !== src.textContent) dst.textContent = src.textContent
        if (dst.style.width !== src.style.width) dst.style.width = src.style.width
        if (dst.style.textAlign !== src.style.textAlign) dst.style.textAlign = src.style.textAlign
        if (dst.style.filter !== src.style.filter) dst.style.filter = src.style.filter
      }
    }
    let mirrorObs: MutationObserver | null = null
    if (
      !low &&
      titleOl &&
      (textId === 'decode' || textId === 'liquid') &&
      typeof MutationObserver === 'function'
    ) {
      mirrorObs = new MutationObserver(syncTitleToOl)
      mirrorObs.observe(title, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['style'],
      })
    }
    let arrived = t0 * textCtx.speed
    if (!low && graphic && textId === 'none') arrived += 560 + Math.max(0, chars.length - 1) * 22
    if (!low && fresher) {
      textCtx.off = 0
      arrived += runText(textId, textCtx, t0 * textCtx.speed)
    } else if (!low) {
      arrived += simpleTextMs(textId, chars.length) * textCtx.speed
      textAnimation(
        textId as Parameters<typeof textAnimation>[0],
        chars,
        Array.from(title.querySelectorAll('.hl')),
        t0,
        (node, kf, o) => {
          const an = AText(node, kf, o)
          if (an) {
            if (elapsedMs > 0) {
              try {
                an.currentTime = elapsedMs
              } catch {
                /* ignore */
              }
            }
            if (paused) an.pause()
          }
          mirrorLetterAnim(node, kf, o, textAnims, elapsedMs)
          return an
        },
      )
    }
    if (mirrorObs) {
      const obs = mirrorObs
      textTidy.push(() => {
        syncTitleToOl()
        obs.disconnect()
      })
    }
    const loop = look.anim?.text_loop
    if (!low && loop && loop !== 'none' && isTextLoop(loop)) {
      textCtx.off = 0
      runTextLoop(loop, textCtx, arrived)
    }
  }

  const settleAnimations = (list: Iterable<Animation>, atMs: number, alive: boolean) => {
    for (const an of list) {
      try {
        an.pause()
        const end = an.effect?.getComputedTiming().endTime
        const finite = typeof end === 'number' && Number.isFinite(end)
        const target = (an.effect as KeyframeEffect | null)?.target
        const letter =
          !!graphic &&
          target instanceof Element &&
          (target.classList.contains('ch') || target.classList.contains('ch-ol'))
        an.currentTime = finite ? (letter ? end : Math.min(atMs, end)) : atMs
        if (alive && !finite && !paused) an.play()
      } catch {
        /* an animation that cannot be moved stays where it is */
      }
    }
  }

  /**
   * Draws the alert at its fullest (`atMs` into the show): the entrance and the words' arrival
   * are finished and held there. With `alive`, what loops (the character, the idle motion, a
   * letters loop) carries on from that moment; otherwise everything stands still.
   */
  const settle = (atMs: number, alive: boolean) => {
    self.start()
    finishEntrance()
    // Whatever the entrance still had planned (particles, an idle loop) never starts.
    enterClock.kill()
    textClock.kill()
    // A video holds on its first frame when still (autoplay would carry on after the picture is
    // taken); a living alert lets it play.
    if (!alive)
      for (const v of Array.from(host.shadowRoot?.querySelectorAll('video') ?? [])) {
        v.autoplay = false
        v.loop = false
        v.pause()
      }
    const all = new Set<Animation>([...anims, ...textAnims])
    for (const an of host.shadowRoot?.getAnimations?.() ?? []) all.add(an)
    // The moment asked for can be earlier than the alert has fully arrived (the Live preview draws
    // a held alert at the point it had reached, and an edit 0.6 s into a play asks for 0.6 s):
    // anything that arrives later, like the words of Sparky peeks "after 0.8 s", would be held
    // hidden in its delay for good. The picture is drawn no earlier than its last arrival, and
    // what loops carries on from there.
    let at = atMs
    for (const an of all) {
      const target = (an.effect as KeyframeEffect | null)?.target
      // (A letter of the headline is finished whatever the moment: below.)
      if (
        !(target instanceof Element) ||
        !card.contains(target) ||
        target.classList.contains('ch') ||
        target.classList.contains('ch-ol')
      )
        continue
      // A short repeat (the headline glow, three pulses) is decoration, not an arrival: it
      // must not drag the picture to the end of its run.
      if ((an.effect?.getTiming().iterations ?? 1) > 1) continue
      const end = an.effect?.getComputedTiming().endTime
      if (typeof end === 'number' && Number.isFinite(end)) at = Math.max(at, end)
    }
    atMs = at
    settledState = { atMs, alive }
    settleAnimations(all, atMs, alive)
    // The idle loop the entrance would have started once it landed.
    if (alive && !low && motion.idle !== 'none' && !paused) idle = runIdle(motion.idle, ctx)
  }

  function onFontsLoaded() {
    if (exited || !stage.isConnected) return
    const sig = currentFontSig()
    if (sig && sig === lastFontSig) return
    lastFontSig = sig
    cleanupTextMotion()
    applyTitleFit()
    if (settledState) {
      startTextMotion(0, true)
      runTidyList(textTidy)
      textClock.kill()
      const textOnly = new Set<Animation>(textAnims)
      for (const ch of Array.from(text.querySelectorAll('.ch, .ch-ol, .hl')))
        for (const an of ch.getAnimations?.() ?? []) textOnly.add(an)
      settleAnimations(textOnly, settledState.atMs, settledState.alive)
    } else {
      startTextMotion(activeElapsedMs(), true)
    }
  }

  const self: DesignAlert = {
    host,
    start() {
      settledState = null
      startedAtMs = performance.now()
      pausedAtMs = paused ? startedAtMs : null
      totalPausedMs = 0
      fit()
      applyTitleFit()
      lastFontSig = currentFontSig()
      watchFonts()
      // The character starts its loop with the headline.
      art?.classList.add('on')
      if (graphic) card.classList.add('g-on')
      const id = look.anim?.in
      const chars = mv.chars()
      const plan = motionPlan(look, { chars: chars.length, reduced: low })
      // Waits for the beat (0 unless "Land on the beat" is on).
      const wait = plan.delay
      ctx.off = wait
      const fresh = isMotionIn(id)
      if (fresh && low) {
        // Reduced motion: a short fade, and the entrance still sounds.
        A(card, [{ opacity: 0 }, { opacity: 1 }], {
          duration: 240,
          delay: wait,
          fill: 'both',
          easing: EASE_OUT,
        })
        enterClock.at(wait, () => ctx.sfx(ENTRANCE_SOUND[id], ctx.k, OPENING_IN.has(id)))
      } else if (fresh) {
        runEntrance(id, ctx)
      } else {
        const enter = IN[id as keyof typeof IN] ?? IN.fade
        const kf = low ? (id === 'none' ? [] : IN.fade.kf) : enter.kf
        A(card, kf, {
          duration: inMs,
          delay: wait,
          easing: (!low && enter.ease) || EASE_IN,
          fill: 'both',
        })
        // Particles picked by hand land as a 1.0 entrance finishes (it has none of its own).
        const p = motion.particles
        if (!low && p !== 'auto' && p !== 'none') enterClock.at(wait + inMs, () => burst(ctx, p))
      }
      const t0 = plan.textAt
      const textId = look.anim?.text ?? 'none'
      // The 1.1 entrances bring the words in with the card (unless a text delay asks them to wait).
      if (
        (!fresh || low || (textId === 'none' && t0 > wait)) &&
        !(id === 'none' && t0 === 0 && !graphic && textId === 'none')
      )
        for (const c of Array.from(text.children))
          if (!c.classList.contains('fa-spark')) {
            const kfs = low
              ? [{ opacity: 0 }, { opacity: 1 }]
              : c.classList.contains('fa-ol')
                ? [
                    { opacity: 0, offset: 0 },
                    { opacity: 0, offset: 0.1 },
                    { opacity: 1, offset: 0.3 },
                    { opacity: 1, offset: 1 },
                  ]
                : [
                    { opacity: 0, offset: 0 },
                    { opacity: 1, offset: 0.1 },
                    { opacity: 1, offset: 1 },
                  ]
            A(c, kfs, {
              duration: low ? 1 : 260,
              delay: t0,
              fill: 'both',
              easing: 'ease-out',
            })
          }
      startTextMotion(0, false)
      if (!low && motion.idle !== 'none')
        enterClock.at(wait + plan.enter, () => (idle = runIdle(motion.idle, ctx)))
      const shard = text.querySelector('.spot-corner .sh, .spot-edge .sh, .spot-badge .sh')
      if (shard)
        A(
          shard,
          low
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { opacity: 0, transform: 'translate(10px,-26px) rotate(-18deg)' },
                { opacity: 1, transform: 'translate(0,2px) rotate(3deg)', offset: 0.7 },
                { opacity: 1, transform: 'none' },
              ],
          {
            duration: 520,
            delay: wait + plan.enter + 120,
            fill: 'both',
            easing: EASE_IN,
          },
        )
      if (paused) for (const an of anims) an.pause()
    },
    exit() {
      exited = true
      detachFonts()
      if (art) art.dataset.state = 'out'
      // What the entrance still had planned (a late hit, the idle loop) never starts now.
      enterClock.kill()
      textClock.kill()
      finishEntrance()
      endIdle(idle, ctx)
      idle = []
      // Loops end before the exit; one-shot animations stay where they finished.
      for (const an of [...anims, ...textAnims]) {
        const it = an.effect?.getTiming().iterations
        if (typeof it === 'number' && it > 1) an.cancel()
      }
      const out = look.anim?.out
      if (isMotionOut(out)) {
        const x = new Ctx(mv, motion, hostFor(exitClock, anims, tidy, true), intensity)
        if (low) {
          A(card, [{ opacity: 1 }, { opacity: 0 }], {
            duration: 220,
            easing: EASE_OUT,
            fill: 'forwards',
          })
          x.sfx(EXIT_SOUND[out])
          return 220
        }
        return Math.max(1, Math.round(runExit(out, x)))
      }
      if (out === 'none') {
        card.style.opacity = '0'
        stage.style.opacity = '0'
        return 0
      }
      const kf = low ? OUT.fade : (OUT[out as keyof typeof OUT] ?? OUT.fade)
      A(card, kf.length ? kf : [{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.max(outMs, 1),
        easing: EASE_OUT,
        fill: 'forwards',
      })
      return Math.max(outMs, 1)
    },
    pause() {
      paused = true
      if (pausedAtMs === null) pausedAtMs = performance.now()
      card.classList.add('is-paused')
      stage.classList.add('is-paused')
      for (const an of [...anims, ...textAnims]) an.pause()
      enterClock.pause()
      textClock.pause()
      exitClock.pause()
      fx?.pause()
    },
    resume() {
      paused = false
      if (pausedAtMs !== null) {
        totalPausedMs += performance.now() - pausedAtMs
        pausedAtMs = null
      }
      card.classList.remove('is-paused')
      stage.classList.remove('is-paused')
      for (const an of [...anims, ...textAnims]) if (an.playState === 'paused') an.play()
      enterClock.resume()
      textClock.resume()
      exitClock.resume()
      fx?.resume()
    },
    still(atMs = graphic === 'sparky-peeks' ? PEEKS_STILL_MS : STILL_MS) {
      settle(atMs, false)
    },
    rest(atMs = graphic === 'sparky-peeks' ? PEEKS_STILL_MS : STILL_MS) {
      settle(atMs, true)
    },
    destroy() {
      exited = true
      detachFonts()
      enterClock.kill()
      textClock.kill()
      exitClock.kill()
      finishEntrance()
      fx?.destroy()
      for (const an of [...anims, ...textAnims]) an.cancel()
      ro?.disconnect()
      host.remove()
    },
  }
  return self
}
