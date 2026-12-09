import type {
  AlertLook,
  LookLayout,
  MotionSpot,
  TextLines,
  TextPart,
  TextWidth,
} from '@ferrocast/api/types'
import { DEFAULT_TEXT_LINES, DEFAULT_TEXT_WIDTH, HIGHLIGHT_VARS } from '@ferrocast/api'

export interface ClassifiedPart {
  text: string
  hl: boolean
  isName: boolean
}

export interface FontMeasureOptions {
  weight?: number | undefined
  uppercase?: boolean | undefined
  italic?: boolean | undefined
  letterSpacingEm?: number | undefined
}

export interface TextMaxWidthOptions {
  width?: TextWidth | undefined
  layout: LookLayout
  mediaKind: AlertLook['media']['kind']
  mediaSize: number
  hasGraphic: boolean
  graphicId?: string | null | undefined
  spot?: MotionSpot | undefined
}

export interface FittedToken {
  text: string
  hl: boolean
  isName: boolean
  spaceBefore: boolean
  isEllipsis?: boolean
  isBrokenName?: boolean
}

export interface FittedLine {
  tokens: FittedToken[]
  explicitBreakBefore?: boolean
}

export interface FitHeadlineOptions {
  maxWidth: number
  maxLines?: TextLines | undefined
  baseFontSize: number
  measureWidth: (text: string, fontSizePx: number) => number
  minShrinkRatio?: number | undefined
  softFloorPx?: number | undefined
  hardFloorPx?: number | undefined
}

export interface FitHeadlineResult {
  fontSize: number
  shrank: boolean
  truncated: boolean
  lines: FittedLine[]
}

const ALERT_BOX_W_MC = 760
const ALERT_BOX_W_WIDE_MC = 796
const ALERT_BOX_W_CORNER = 672
const OVER_MARGIN_X = 40
const STANDARD_GAP = 18
const GRAPHIC_GAP_DEFAULT = 4
const GRAPHIC_GAP_PRESENTS = 11
const ELLIPSIS = '…'
const MAX_TITLE_GRAPHEMES = 300

const HIGHLIGHT_SET = new Set<string>(HIGHLIGHT_VARS)
const NO_SPACE_SCRIPTS_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Extended_Pictographic}]/u
const COMPLEX_SHAPING_RE =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Gujarati}\p{Script=Gurmukhi}\p{Script=Oriya}\p{Script=Sinhala}\p{Script=Thai}]/u
const WIDE_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const EMOJI_RE = /\p{Extended_Pictographic}/u
const PUNCT_ATTACH_RE = /^[,.;:!?…)\]】」』%]+$/u

type SegmenterLike = { segment(input: string): Iterable<{ segment: string }> }
const IntlSeg = (
  Intl as {
    Segmenter?: new (loc: undefined, opts: { granularity: 'grapheme' | 'word' }) => SegmenterLike
  }
).Segmenter
const graphemeSegmenter: SegmenterLike | null = IntlSeg
  ? new IntlSeg(undefined, { granularity: 'grapheme' })
  : null
const wordSegmenter: SegmenterLike | null = IntlSeg
  ? new IntlSeg(undefined, { granularity: 'word' })
  : null

/** Splits text into user-perceived grapheme clusters so ZWJ emoji and Indic clusters never tear. */
export function graphemes(text: string): string[] {
  if (!text) return []
  if (graphemeSegmenter) {
    const out: string[] = []
    for (const seg of graphemeSegmenter.segment(text)) out.push(seg.segment)
    return out
  }
  return Array.from(text)
}

/** True when splitting glyphs into isolated inline-block `.ch` spans would sever cursive/ligature shaping. */
export function isComplexShapingWord(word: string): boolean {
  return COMPLEX_SHAPING_RE.test(word)
}

function normalizedWidth(w: TextWidth | undefined): TextWidth {
  return w === 'narrow' || w === 'wide' ? w : DEFAULT_TEXT_WIDTH
}

export function normalizedLines(n: number | undefined): TextLines {
  return n === 1 || n === 3 ? n : DEFAULT_TEXT_LINES
}

/** Max width of the `.fa` alert card on the 800x450 canvas for Narrow/Normal/Wide and spot. */
export function resolveCardMaxWidth(width: TextWidth | undefined, spot: MotionSpot = 'mc'): number {
  if (spot !== 'mc') return ALERT_BOX_W_CORNER
  return normalizedWidth(width) === 'wide' ? ALERT_BOX_W_WIDE_MC : ALERT_BOX_W_MC
}

/**
 * Sensible max-widths on the 800x450 alert canvas for Narrow / Normal / Wide,
 * accounting for corner placement insets and side-by-side artwork in Left/Right layouts.
 */
export function resolveTextMaxWidth(opts: TextMaxWidthOptions): number {
  const width = normalizedWidth(opts.width)
  const cardMax = resolveCardMaxWidth(width, opts.spot ?? 'mc')

  if (opts.layout === 'over') {
    const avail = Math.max(200, cardMax - OVER_MARGIN_X)
    if (width === 'narrow') return Math.min(avail, 380)
    if (width === 'wide') return avail
    return Math.min(avail, 520)
  }

  if (opts.layout === 'left' || opts.layout === 'right') {
    const mediaW =
      opts.mediaKind === 'none' && !opts.hasGraphic && opts.mediaSize <= 0
        ? 0
        : Math.min(480, Math.max(24, opts.mediaSize || 150))
    const gap = opts.hasGraphic
      ? opts.graphicId === 'sparky-presents'
        ? GRAPHIC_GAP_PRESENTS
        : GRAPHIC_GAP_DEFAULT
      : STANDARD_GAP
    const avail = Math.max(160, Math.floor(cardMax - mediaW - gap))
    if (width === 'narrow') return Math.min(420, Math.max(160, Math.round(avail * 0.58)))
    if (width === 'wide') return avail
    if (opts.hasGraphic) return avail
    return Math.min(600, Math.max(160, Math.round(avail * 0.86)))
  }

  if (width === 'narrow') return Math.min(cardMax, 420)
  if (width === 'wide') return cardMax
  // Character alerts carry large unboxed type and keep the full normal box width so built-ins match ~31% of a 1920 px stream.
  return Math.min(cardMax, opts.hasGraphic ? cardMax : 640)
}

/** Parses unescaped highlight variable names from a title template in appearance order. */
function highlightVarOrder(titleTemplate: string): string[] {
  const vars: string[] = []
  let i = 0
  while (i < titleTemplate.length) {
    const ch = titleTemplate[i]
    if (ch === '{') {
      if (titleTemplate[i + 1] === '{') {
        i += 2
        continue
      }
      const close = titleTemplate.indexOf('}', i + 1)
      if (close > i + 1) {
        const inner = titleTemplate.slice(i + 1, close)
        const key = inner.split('|')[0]?.trim() ?? ''
        if (HIGHLIGHT_SET.has(key)) vars.push(key)
        i = close + 1
        continue
      }
    }
    i += 1
  }
  return vars
}

/**
 * Tags rendered `title_parts` with `isName` so the fit algorithm protects every `{name}` token
 * from mid-name breaking or truncation, even when `{amount}` appears before `{name}`.
 */
export function classifyTitleParts(
  parts: readonly TextPart[],
  titleTemplate?: string,
): ClassifiedPart[] {
  if (!parts.length) return []
  const hlIndices: number[] = []
  parts.forEach((p, idx) => {
    if (p.hl) hlIndices.push(idx)
  })
  const nameIndices = new Set<number>()
  if (titleTemplate && typeof titleTemplate === 'string') {
    const vars = highlightVarOrder(titleTemplate)
    if (vars.length === hlIndices.length) {
      vars.forEach((v, k) => {
        if (v === 'name') nameIndices.add(hlIndices[k]!)
      })
    } else if (vars.includes('name') && hlIndices.length > 0) {
      nameIndices.add(hlIndices[0]!)
    }
  } else if (hlIndices.length > 0) {
    nameIndices.add(hlIndices[0]!)
  }
  return parts.map((p, idx) => ({
    text: p.text,
    hl: p.hl,
    isName: nameIndices.has(idx),
  }))
}

function charEmWidth(g: string, opts: FontMeasureOptions): number {
  if (g === ' ') return 0.28
  if (g === '\n' || g === '\r' || g === '\t') return 0
  const s = opts.uppercase ? g.toUpperCase() : g
  let em: number
  if (EMOJI_RE.test(s)) em = 1.15
  else if (WIDE_SCRIPT_RE.test(s)) em = 1.0
  else if ("ilI1|!.,:;'`".includes(s)) em = 0.3
  else if ('fjrt/\\-()[]'.includes(s)) em = 0.4
  else if ('MWmw@%#₹$€£'.includes(s)) em = 0.8
  else if (s >= 'A' && s <= 'Z') em = 0.66
  else em = 0.56
  return em + Math.max(0, opts.letterSpacingEm ?? 0)
}

/** Deterministic width estimator when off-DOM (happy-dom unit tests or unmounted nodes). */
export function estimateTextWidth(
  text: string,
  fontSizePx: number,
  opts: FontMeasureOptions = {},
): number {
  if (!text || fontSizePx <= 0) return 0
  const boldBoost = (opts.weight ?? 800) >= 700 ? 1.04 : 1
  let totalEm = 0
  for (const g of graphemes(text)) totalEm += charEmWidth(g, opts)
  return totalEm * fontSizePx * boldBoost
}

interface InternalToken {
  kind: 'token' | 'newline'
  text: string
  hl: boolean
  isName: boolean
  spaceBefore: boolean
  glueToPrev: boolean
  isEllipsis?: boolean
  isBrokenName?: boolean
}

function segmentNonNameChunk(chunk: string): string[] {
  if (!NO_SPACE_SCRIPTS_RE.test(chunk) || !wordSegmenter) return [chunk]
  const raw: string[] = []
  for (const seg of wordSegmenter.segment(chunk)) raw.push(seg.segment)
  const merged: string[] = []
  for (const piece of raw) {
    if (!piece) continue
    if (merged.length > 0 && PUNCT_ATTACH_RE.test(piece)) {
      merged[merged.length - 1] += piece
    } else {
      merged.push(piece)
    }
  }
  return merged.length > 0 ? merged : [chunk]
}

function tokenizeParts(parts: readonly ClassifiedPart[]): InternalToken[] {
  const tokens: InternalToken[] = []
  let budget = MAX_TITLE_GRAPHEMES
  let pendingSpace = false

  for (const part of parts) {
    if (budget <= 0) break
    const gs = graphemes(String(part.text ?? '').replace(/\r\n?/g, '\n')).slice(0, budget)
    budget -= gs.length
    const clean = gs.join('')
    if (!clean) continue

    for (const piece of clean.split(/(\s+)/)) {
      if (!piece) continue
      if (/^\s+$/.test(piece)) {
        if (piece.includes('\n')) {
          const nlCount = (piece.match(/\n/g) ?? []).length
          for (let n = 0; n < nlCount; n++) {
            tokens.push({
              kind: 'newline',
              text: '\n',
              hl: false,
              isName: false,
              spaceBefore: false,
              glueToPrev: false,
            })
          }
          pendingSpace = false
        } else {
          pendingSpace = true
        }
        continue
      }

      if (part.isName) {
        const hadSpace = pendingSpace
        pendingSpace = false
        tokens.push({
          kind: 'token',
          text: piece,
          hl: part.hl,
          isName: true,
          spaceBefore: hadSpace,
          glueToPrev: !hadSpace && tokens.length > 0 && tokens[tokens.length - 1]!.kind === 'token',
        })
      } else {
        const pieces = segmentNonNameChunk(piece)
        pieces.forEach((seg, idx) => {
          const hadSpace = idx === 0 && pendingSpace
          if (idx === 0) pendingSpace = false
          const prev = tokens[tokens.length - 1]
          const isBreakableScript = idx > 0
          const glue =
            !hadSpace &&
            !isBreakableScript &&
            prev !== undefined &&
            prev.kind === 'token' &&
            (PUNCT_ATTACH_RE.test(seg) || seg.length <= 2 || prev.isName)
          tokens.push({
            kind: 'token',
            text: seg,
            hl: part.hl,
            isName: false,
            spaceBefore: hadSpace,
            glueToPrev: glue,
          })
        })
      }
    }
  }
  return tokens
}

interface WrapCluster {
  tokens: InternalToken[]
  spaceBefore: boolean
  hasName: boolean
}

function buildClusters(tokens: readonly InternalToken[]): (WrapCluster | 'newline')[] {
  const out: (WrapCluster | 'newline')[] = []
  for (const tok of tokens) {
    if (tok.kind === 'newline') {
      out.push('newline')
      continue
    }
    const prev = out[out.length - 1]
    if (tok.glueToPrev && prev && prev !== 'newline') {
      prev.tokens.push(tok)
      if (tok.isName) prev.hasName = true
    } else {
      out.push({ tokens: [tok], spaceBefore: tok.spaceBefore, hasName: tok.isName })
    }
  }
  return out
}

interface MeasureCache {
  (text: string, fontSizePx: number): number
}

function makeCachedMeasure(fn: (text: string, fontSizePx: number) => number): MeasureCache {
  const cache = new Map<string, number>()
  return (text: string, fontSizePx: number) => {
    if (!text) return 0
    const key = `${fontSizePx}\0${text}`
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    const w = Math.max(0, fn(text, fontSizePx))
    cache.set(key, w)
    return w
  }
}

interface LayoutSimulation {
  lines: InternalToken[][]
  overflowsSingleLine: boolean
  nameOverflows: boolean
}

function simulateLayout(
  tokens: readonly InternalToken[],
  maxWidth: number,
  fontSizePx: number,
  measure: MeasureCache,
): LayoutSimulation {
  const clusters = buildClusters(tokens)
  const spaceW = measure(' ', fontSizePx)
  const lines: InternalToken[][] = [[]]
  let curW = 0
  let overflowsSingleLine = false
  let nameOverflows = false

  for (const item of clusters) {
    if (item === 'newline') {
      lines.push([])
      curW = 0
      continue
    }
    const text = item.tokens.map((t) => t.text).join('')
    const itemW = measure(text, fontSizePx)
    if (itemW > maxWidth + 0.5) {
      overflowsSingleLine = true
      if (item.hasName) nameOverflows = true
    }

    const line = lines[lines.length - 1]!
    const needSpace = line.length > 0 && item.spaceBefore
    const addedW = (needSpace ? spaceW : 0) + itemW

    if (line.length > 0 && curW + addedW > maxWidth + 0.5) {
      lines.push(item.tokens.map((t, i) => (i === 0 ? { ...t, spaceBefore: false } : t)))
      curW = itemW
    } else {
      item.tokens.forEach((t, i) => {
        if (i === 0 && line.length === 0) line.push({ ...t, spaceBefore: false })
        else line.push(t)
      })
      curW += addedW
    }
  }

  return {
    lines: lines.filter((l) => l.length > 0),
    overflowsSingleLine,
    nameOverflows,
  }
}

function fitsCleanly(
  tokens: readonly InternalToken[],
  maxWidth: number,
  maxLines: number,
  fontSizePx: number,
  measure: MeasureCache,
): boolean {
  const sim = simulateLayout(tokens, maxWidth, fontSizePx, measure)
  return sim.lines.length <= maxLines && !sim.overflowsSingleLine
}

function nameFitsAtSize(
  tokens: readonly InternalToken[],
  maxWidth: number,
  maxLines: number,
  fontSizePx: number,
  measure: MeasureCache,
): boolean {
  let firstNameIdx = -1
  let lastNameIdx = -1
  tokens.forEach((t, idx) => {
    if (t.kind === 'token' && t.isName) {
      if (firstNameIdx < 0) firstNameIdx = idx
      lastNameIdx = idx
    }
  })
  if (firstNameIdx < 0) return true
  const nameTokens = tokens.filter((t) => t.kind === 'token' && t.isName)
  const hasTrailing = tokens.slice(lastNameIdx + 1).some((t) => t.kind === 'token')
  const check = hasTrailing
    ? [...nameTokens, makeEllipsisToken(true)]
    : firstNameIdx > 0
      ? [
          makeEllipsisToken(false),
          ...nameTokens.map((t, i) =>
            i === 0 ? { ...t, spaceBefore: true, glueToPrev: false } : t,
          ),
        ]
      : nameTokens
  const sim = simulateLayout(check, maxWidth, fontSizePx, measure)
  return !sim.nameOverflows && !sim.overflowsSingleLine && sim.lines.length <= maxLines
}

function splitLongTokenByGraphemes(
  tok: InternalToken,
  maxWidth: number,
  fontSizePx: number,
  measure: MeasureCache,
): InternalToken[] {
  const gs = graphemes(tok.text)
  if (gs.length <= 1) return [tok]
  const out: InternalToken[] = []
  let buf = ''
  for (const g of gs) {
    const next = buf + g
    if (buf && measure(next, fontSizePx) > maxWidth + 0.5) {
      out.push({
        ...tok,
        text: buf,
        spaceBefore: out.length === 0 ? tok.spaceBefore : false,
        glueToPrev: false,
        isBrokenName: tok.isName,
      })
      buf = g
    } else {
      buf = next
    }
  }
  if (buf) {
    out.push({
      ...tok,
      text: buf,
      spaceBefore: out.length === 0 ? tok.spaceBefore : false,
      glueToPrev: false,
      isBrokenName: tok.isName,
    })
  }
  return out
}

function splitOversizedNonNameTokens(
  tokens: readonly InternalToken[],
  maxWidth: number,
  fontSizePx: number,
  measure: MeasureCache,
): InternalToken[] {
  const out: InternalToken[] = []
  for (const t of tokens) {
    if (t.kind === 'newline' || t.isName || measure(t.text, fontSizePx) <= maxWidth + 0.5) {
      out.push(t)
      continue
    }
    out.push(...splitLongTokenByGraphemes(t, maxWidth, fontSizePx, measure))
  }
  return out
}

function makeEllipsisToken(spaceBefore: boolean): InternalToken {
  return {
    kind: 'token',
    text: ELLIPSIS,
    hl: false,
    isName: false,
    spaceBefore,
    glueToPrev: !spaceBefore,
    isEllipsis: true,
  }
}

/** Attempts to trim `tok` by graphemes + `'…'` when it's CJK/emoji or long single token. */
function trimTokenWithEllipsis(
  prefix: readonly InternalToken[],
  tok: InternalToken,
  maxWidth: number,
  maxLines: number,
  fontSizePx: number,
  measure: MeasureCache,
): InternalToken[] | null {
  const gs = graphemes(tok.text)
  if (gs.length <= 1) return null
  if (!NO_SPACE_SCRIPTS_RE.test(tok.text) && gs.length <= 10) return null
  for (let keep = gs.length - 1; keep >= 1; keep--) {
    const cutText = `${gs.slice(0, keep).join('')}${ELLIPSIS}`
    const candidate: InternalToken[] = [...prefix, { ...tok, text: cutText, isEllipsis: false }]
    if (fitsCleanly(candidate, maxWidth, maxLines, fontSizePx, measure)) return candidate
  }
  return null
}

function truncateTokensWithNameProtection(
  rawTokens: readonly InternalToken[],
  maxWidth: number,
  maxLines: number,
  fontSizePx: number,
  measure: MeasureCache,
): { tokens: InternalToken[]; truncated: boolean } {
  let tokens = splitOversizedNonNameTokens(rawTokens, maxWidth, fontSizePx, measure)
  if (fitsCleanly(tokens, maxWidth, maxLines, fontSizePx, measure)) {
    return { tokens, truncated: false }
  }

  let firstNameIdx = -1
  let lastNameIdx = -1
  tokens.forEach((t, idx) => {
    if (t.kind === 'token' && t.isName) {
      if (firstNameIdx < 0) firstNameIdx = idx
      lastNameIdx = idx
    }
  })

  // Phase 1: trim non-name tokens strictly AFTER the last `{name}` token.
  const minEnd = lastNameIdx >= 0 ? lastNameIdx + 1 : 0
  for (let cut = tokens.length - 1; cut >= minEnd; cut--) {
    const dropped = tokens[cut]!
    if (dropped.kind === 'newline') {
      const prefix = tokens.slice(0, cut)
      if (fitsCleanly(prefix, maxWidth, maxLines, fontSizePx, measure)) {
        return { tokens: [...prefix], truncated: true }
      }
      continue
    }
    const prefix = tokens.slice(0, cut)
    const partial = trimTokenWithEllipsis(prefix, dropped, maxWidth, maxLines, fontSizePx, measure)
    if (partial) return { tokens: partial, truncated: true }

    const prev = prefix[prefix.length - 1]
    const needSpaceBeforeEllipsis =
      prev !== undefined && prev.kind === 'token' && prev.isName && dropped.spaceBefore
    const candidate = [...prefix, makeEllipsisToken(needSpaceBeforeEllipsis)]
    if (fitsCleanly(candidate, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: candidate, truncated: true }
    }
  }

  // If `{name}` starts at index 0 and its trailing message was trimmed away completely, keep `{name}`
  // unbroken rather than falling into grapheme-slicing `{name}`.
  if (firstNameIdx === 0 && lastNameIdx >= 0) {
    const onlyProtected = tokens.slice(0, lastNameIdx + 1).filter((t) => t.kind === 'token')
    if (fitsCleanly(onlyProtected, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: onlyProtected, truncated: true }
    }
  }

  // Phase 2: `{name}` sits after a long leading message; strip prefix tokens while keeping `{name}` whole.
  if (firstNameIdx > 0) {
    const tail = tokens.slice(firstNameIdx)
    const withoutNewlines = tail.filter((t) => t.kind !== 'newline')
    // Try keeping from start of prefix (`prefix.slice(0, k) + '… ' + tail`) while dropping tail of prefix.
    for (let k = firstNameIdx - 1; k >= 1; k--) {
      const keptPrefix = tokens.slice(0, k).filter((t) => t.kind !== 'newline')
      if (keptPrefix.length === 0) continue
      const candidate: InternalToken[] = [
        ...keptPrefix,
        makeEllipsisToken(false),
        ...withoutNewlines.map((t, i) =>
          i === 0 ? { ...t, spaceBefore: true, glueToPrev: false } : t,
        ),
      ]
      if (fitsCleanly(candidate, maxWidth, maxLines, fontSizePx, measure)) {
        return { tokens: candidate, truncated: true }
      }
    }

    // Try just `'… ' + nameAndAfter`
    const leadEllipsis: InternalToken[] = [
      makeEllipsisToken(false),
      ...withoutNewlines.map((t, i) =>
        i === 0 ? { ...t, spaceBefore: true, glueToPrev: false } : t,
      ),
    ]
    if (fitsCleanly(leadEllipsis, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: leadEllipsis, truncated: true }
    }

    // Try trimming suffix after `{name}` if `{name}` wasn't already at end
    const onlyProtected = withoutNewlines.slice(0, lastNameIdx - firstNameIdx + 1)
    const justProtectedWithEllipsis: InternalToken[] = [
      ...onlyProtected.map((t, i) =>
        i === 0 ? { ...t, spaceBefore: false, glueToPrev: false } : t,
      ),
      makeEllipsisToken(true),
    ]
    if (fitsCleanly(justProtectedWithEllipsis, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: justProtectedWithEllipsis, truncated: true }
    }
    if (fitsCleanly(onlyProtected, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: onlyProtected, truncated: true }
    }
    tokens = onlyProtected
  }

  // Phase 3: Last-resort safety if a single adversarial 120-char unbroken `{name}` exceeds maxLines*maxWidth at 10px.
  const broken: InternalToken[] = []
  for (const t of tokens) {
    if (t.kind === 'newline') continue
    if (measure(t.text, fontSizePx) > maxWidth + 0.5) {
      broken.push(...splitLongTokenByGraphemes(t, maxWidth, fontSizePx, measure))
    } else {
      broken.push(t)
    }
  }
  for (let cut = broken.length - 1; cut >= 1; cut--) {
    const candidate = [...broken.slice(0, cut), makeEllipsisToken(false)]
    if (fitsCleanly(candidate, maxWidth, maxLines, fontSizePx, measure)) {
      return { tokens: candidate, truncated: true }
    }
  }
  return { tokens: broken.slice(0, 1), truncated: true }
}

/**
 * Computes fitted font size, line wraps, and ellipsis truncation for an alert headline.
 * Runs identically against DOM measurement (preview + OBS) or off-DOM width estimation (unit tests).
 */
export function fitHeadline(
  parts: readonly ClassifiedPart[],
  opts: FitHeadlineOptions,
): FitHeadlineResult {
  const baseFontSize = Math.max(10, Math.min(160, Math.round(opts.baseFontSize)))
  const maxWidth = Math.max(60, opts.maxWidth)
  const maxLines = normalizedLines(opts.maxLines)
  const softFloor =
    opts.softFloorPx ??
    Math.max(Math.min(baseFontSize, 12), Math.round(baseFontSize * (opts.minShrinkRatio ?? 0.6)))
  const hardFloor = Math.min(softFloor, opts.hardFloorPx ?? 10)
  const measure = makeCachedMeasure(opts.measureWidth)

  const tokens = tokenizeParts(parts)
  if (!tokens.some((t) => t.kind === 'token')) {
    return { fontSize: baseFontSize, shrank: false, truncated: false, lines: [] }
  }

  // Fast path: everything already fits at baseFontSize within maxLines.
  let chosenSize = baseFontSize
  if (!fitsCleanly(tokens, maxWidth, maxLines, baseFontSize, measure)) {
    // Tier 1: auto-shrink from baseFontSize down to softFloor trying to fit all text cleanly.
    let lo = softFloor
    let hi = baseFontSize - 1
    let bestAll = -1
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (fitsCleanly(tokens, maxWidth, maxLines, mid, measure)) {
        bestAll = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }

    if (bestAll >= softFloor) {
      chosenSize = bestAll
    } else if (!nameFitsAtSize(tokens, maxWidth, maxLines, softFloor, measure)) {
      // Tier 2: shrink below softFloor only as far as needed so every `{name}` token fits whole.
      let loName = hardFloor
      let hiName = softFloor - 1
      let bestName = hardFloor
      while (loName <= hiName) {
        const mid = Math.floor((loName + hiName) / 2)
        if (nameFitsAtSize(tokens, maxWidth, maxLines, mid, measure)) {
          bestName = mid
          loName = mid + 1
        } else {
          hiName = mid - 1
        }
      }
      chosenSize = bestName
    } else {
      chosenSize = softFloor
    }
  }

  const { tokens: finalTokens, truncated } = truncateTokensWithNameProtection(
    tokens,
    maxWidth,
    maxLines,
    chosenSize,
    measure,
  )
  const sim = simulateLayout(finalTokens, maxWidth, chosenSize, measure)
  const lines: FittedLine[] = sim.lines.slice(0, maxLines).map((line, lineIdx) => {
    const firstTok = line[0]
    const prevLast = lineIdx > 0 ? sim.lines[lineIdx - 1]?.at(-1) : undefined
    const hadNewlineBetween =
      lineIdx > 0 &&
      firstTok !== undefined &&
      prevLast !== undefined &&
      (() => {
        const a = finalTokens.indexOf(prevLast)
        const b = finalTokens.indexOf(firstTok)
        return a >= 0 && b > a && finalTokens.slice(a + 1, b).some((t) => t.kind === 'newline')
      })()
    return {
      ...(hadNewlineBetween ? { explicitBreakBefore: true } : {}),
      tokens: line.map((t, idx) => ({
        text: t.text,
        hl: t.hl,
        isName: t.isName,
        spaceBefore: idx > 0 && t.spaceBefore,
        ...(t.isEllipsis ? { isEllipsis: true } : {}),
        ...(t.isBrokenName ? { isBrokenName: true } : {}),
      })),
    }
  })

  return {
    fontSize: chosenSize,
    shrank: chosenSize < baseFontSize,
    truncated,
    lines,
  }
}
