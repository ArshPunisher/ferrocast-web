import type {
  AlertLook,
  LookLayout,
  MotionSpot,
  TextLines,
  TextPart,
  TextWidth,
} from '@ferrocast/api/types'
import { DEFAULT_TEXT_LINES, DEFAULT_TEXT_WIDTH, HIGHLIGHT_VARS } from '@ferrocast/api'
import { tameText } from '@ferrocast/api/format'
import { Template, withPlurals, type TemplatePiece } from '@ferrocast/api/template'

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

export interface TitleToken {
  kind: 'token' | 'newline'
  text: string
  hl: boolean
  isName: boolean
  spaceBefore: boolean
  glueToPrev: boolean
  isEllipsis?: boolean
}

export interface FittedToken {
  text: string
  hl: boolean
  isName: boolean
  spaceBefore: boolean
  isEllipsis?: boolean
}

export interface FittedLine {
  tokens: FittedToken[]
  explicitBreakBefore?: boolean
  emptyBreaksBefore?: number
  spaceBeforeLine?: boolean
}

export interface FitHeadlineOptions {
  maxWidth: number
  maxLines?: TextLines | undefined
  baseFontSize: number
  measureWidth: (text: string, fontSizePx: number) => number
}

export interface FitHeadlineResult {
  fontSize: number
  shrank: boolean
  truncated: boolean
  wrapName: boolean
  lines: FittedLine[]
}

export const MIN_FIT_FONT_PX = 10
export const MAX_TITLE_GRAPHEMES = 300

const ALERT_BOX_W_MC = 760
const ALERT_BOX_W_WIDE_MC = 796
const ALERT_BOX_W_CORNER = 672
const ALERT_BOX_W_WIDE_CORNER = 736
const OVER_MARGIN_X = 40
const STANDARD_GAP = 18
const GRAPHIC_GAP_DEFAULT = 4
const GRAPHIC_GAP_PRESENTS = 11
const ELLIPSIS = '…'
const NAME_BUDGET_RESERVE = 100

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

export function normalizedWidth(w: TextWidth | undefined): TextWidth {
  return w === 'narrow' || w === 'wide' ? w : DEFAULT_TEXT_WIDTH
}

export function normalizedLines(n: number | undefined): TextLines {
  return n === 1 || n === 3 ? n : DEFAULT_TEXT_LINES
}

/** Max width of the `.fa` alert card on the 800x450 canvas for Narrow/Normal/Wide and spot. */
export function resolveCardMaxWidth(width: TextWidth | undefined, spot: MotionSpot = 'mc'): number {
  const w = normalizedWidth(width)
  if (spot === 'mc') return w === 'wide' ? ALERT_BOX_W_WIDE_MC : ALERT_BOX_W_MC
  return w === 'wide' ? ALERT_BOX_W_WIDE_CORNER : ALERT_BOX_W_CORNER
}

/**
 * Sensible max-widths on the 800x450 alert canvas for Narrow / Normal / Wide,
 * accounting for corner placement insets and side-by-side artwork in Left/Right layouts.
 */
export function resolveTextMaxWidth(opts: TextMaxWidthOptions): number {
  const width = normalizedWidth(opts.width)
  const spot = opts.spot ?? 'mc'
  const cardMax = resolveCardMaxWidth(width, spot)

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
    const availFor = (cMax: number) => Math.max(120, Math.floor(cMax - mediaW - gap))
    const normalAvail = availFor(resolveCardMaxWidth('normal', spot))
    const wideAvail = availFor(resolveCardMaxWidth('wide', spot))
    const normalW = opts.hasGraphic
      ? normalAvail
      : Math.min(600, Math.max(120, Math.round(normalAvail * 0.86)))
    const narrowW = Math.min(
      420,
      Math.max(100, Math.round(normalAvail * 0.58)),
      Math.max(100, normalW - 24),
    )
    if (width === 'narrow') return narrowW
    if (width === 'wide') return wideAvail
    return normalW
  }

  if (width === 'narrow') return Math.min(cardMax, 420)
  if (width === 'wide') return cardMax
  // Character alerts carry large unboxed type and keep the full normal box width so built-ins match ~31% of a 1920 px stream.
  return opts.hasGraphic ? cardMax : Math.min(cardMax, 640)
}

/** Caps raw UTF-16 length before `tameText` (strips bidi controls & zalgo stacks) like `safeText`. */
export function sanitizeTitleText(raw: unknown, maxGraphemes = MAX_TITLE_GRAPHEMES): string {
  if (typeof raw !== 'string' || !raw) return ''
  const cap = Math.max(4, maxGraphemes) * 4
  const bounded = raw.length > cap ? raw.slice(0, cap) : raw
  return tameText(bounded).replace(/\r\n?/g, '\n')
}

function isHlPiece(p: TemplatePiece): boolean {
  return 'name' in p && HIGHLIGHT_SET.has(p.name)
}

function isNonHlVarPiece(p: TemplatePiece): boolean {
  return 'name' in p && !HIGHLIGHT_SET.has(p.name)
}

function canSkipPiece(p: TemplatePiece): boolean {
  return 'name' in p || p.text === ''
}

function sliceMatchesNonHlText(slice: readonly TemplatePiece[], text: string): boolean {
  let hasNonHlPiece = false
  let hasNonHlVar = false
  const lits: string[] = []
  for (const p of slice) {
    if ('text' in p) {
      hasNonHlPiece = true
      lits.push(p.text)
    } else if (!HIGHLIGHT_SET.has(p.name)) {
      hasNonHlPiece = true
      hasNonHlVar = true
    }
  }
  if (!hasNonHlPiece) return false
  if (!hasNonHlVar) return lits.join('') === text
  let pos = 0
  for (const lit of lits) {
    if (!lit) continue
    const idx = text.indexOf(lit, pos)
    if (idx < 0) return false
    pos = idx + lit.length
  }
  return true
}

function sliceMatchesHl(slice: readonly TemplatePiece[]): boolean {
  let hasHl = false
  for (const p of slice) {
    if ('text' in p && p.text !== '') return false
    if ('name' in p && HIGHLIGHT_SET.has(p.name)) hasHl = true
  }
  return hasHl
}

/**
 * Aligns rendered `parts` against parsed template pieces so `{name}` is found reliably even when
 * earlier highlighted variables render empty or merge together.
 */
function alignTemplateParts(
  tplPieces: readonly TemplatePiece[],
  parts: readonly TextPart[],
): boolean[] | null {
  const M = tplPieces.length
  const N = parts.length
  type State = { score: number; names: boolean[] } | null
  const memo = new Map<number, State>()
  const key = (j: number, i: number) => j * (M + 1) + i

  const solve = (j: number, i: number): State => {
    const k = key(j, i)
    if (memo.has(k)) return memo.get(k)!

    if (j === N) {
      let penalty = 0
      for (let t = i; t < M; t++) {
        const p = tplPieces[t]!
        if (!canSkipPiece(p)) {
          memo.set(k, null)
          return null
        }
        if ('name' in p && p.name === 'name') penalty -= 1
      }
      const res: State = { score: penalty, names: [] }
      memo.set(k, res)
      return res
    }

    const part = parts[j]!
    let best: State = null

    for (let skipTo = i; skipTo < M; skipTo++) {
      if (skipTo > i && !canSkipPiece(tplPieces[skipTo - 1]!)) break
      for (let end = skipTo + 1; end <= M; end++) {
        const slice = tplPieces.slice(skipTo, end)
        let matchScore = 0
        let isNamePart = false
        if (part.hl) {
          if (!sliceMatchesHl(slice)) continue
          for (const p of slice) {
            if ('name' in p && p.name === 'name') {
              isNamePart = true
              matchScore += 10
            }
          }
        } else {
          if (!sliceMatchesNonHlText(slice, part.text)) continue
          const exact = !slice.some(isNonHlVarPiece)
          matchScore += exact ? 100 : 10
        }
        const rest = solve(j + 1, end)
        if (!rest) continue
        let skipPenalty = 0
        for (let s = i; s < skipTo; s++) {
          const p = tplPieces[s]!
          if ('name' in p && p.name === 'name') skipPenalty -= 1
        }
        const total = matchScore + skipPenalty + rest.score
        if (!best || total > best.score) {
          best = { score: total, names: [isNamePart, ...rest.names] }
        }
      }
    }

    memo.set(k, best)
    return best
  }

  return solve(0, 0)?.names ?? null
}

/**
 * Tags rendered `title_parts` with `isName` and sanitizes text with `tameText`, protecting every
 * `{name}` occurrence from truncation even when `{amount}` or empty variables precede it.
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

  let isNameFlags: boolean[] | null = null
  if (titleTemplate && typeof titleTemplate === 'string') {
    try {
      const tplPieces = Template.parse(withPlurals(titleTemplate)).templatePieces()
      const hasNameVar = tplPieces.some((p) => 'name' in p && p.name === 'name')
      if (!hasNameVar) {
        isNameFlags = parts.map(() => false)
      } else {
        isNameFlags = alignTemplateParts(tplPieces, parts)
        if (!isNameFlags) {
          const hlVars = tplPieces.filter(isHlPiece).map((p) => (p as { name: string }).name)
          const flags = parts.map(() => false)
          if (hlVars.length === hlIndices.length) {
            hlVars.forEach((v, k) => {
              if (v === 'name') flags[hlIndices[k]!] = true
            })
          } else if (hlIndices.length > 0) {
            flags[hlIndices[0]!] = true
          }
          isNameFlags = flags
        }
      }
    } catch {
      isNameFlags = null
    }
  }

  if (!isNameFlags) {
    isNameFlags = parts.map((_, idx) => hlIndices.length > 0 && idx === hlIndices[0])
  }

  return parts.map((p, idx) => ({
    text: sanitizeTitleText(p.text ?? '', MAX_TITLE_GRAPHEMES),
    hl: p.hl,
    isName: isNameFlags[idx] === true,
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

/**
 * Sanitizes and tokenizes `ClassifiedPart[]` into words and explicit newline tokens,
 * reserving grapheme budget for `{name}` so oversized message prefixes cannot starve viewer names.
 */
export function tokenizeTitleParts(parts: readonly ClassifiedPart[]): TitleToken[] {
  const sanitized = parts.map((p) => ({
    ...p,
    tamed: sanitizeTitleText(p.text ?? '', MAX_TITLE_GRAPHEMES),
  }))

  let nameNeed = 0
  for (const p of sanitized) {
    if (p.isName && p.tamed) nameNeed += graphemes(p.tamed).length
  }
  const reservedName = Math.min(NAME_BUDGET_RESERVE, nameNeed)
  let nonNameBudget = Math.max(0, MAX_TITLE_GRAPHEMES - reservedName)
  let nameBudget = MAX_TITLE_GRAPHEMES

  const tokens: TitleToken[] = []
  let pendingSpace = false

  for (const part of sanitized) {
    if (!part.tamed) continue
    let gs: string[]
    if (part.isName) {
      if (nameBudget <= 0) continue
      gs = graphemes(part.tamed).slice(0, nameBudget)
      nameBudget -= gs.length
    } else {
      if (nonNameBudget <= 0) continue
      gs = graphemes(part.tamed).slice(0, nonNameBudget)
      nonNameBudget -= gs.length
    }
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
        const prev = tokens[tokens.length - 1]
        tokens.push({
          kind: 'token',
          text: piece,
          hl: part.hl,
          isName: true,
          spaceBefore: hadSpace,
          glueToPrev: !hadSpace && prev !== undefined && prev.kind === 'token',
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

export interface WrapCluster {
  tokens: TitleToken[]
  spaceBefore: boolean
  hasName: boolean
}

/** Groups glued adjacent tokens (`{name}!`, `word…`) so wrapping keeps them together. */
export function buildWrapClusters(tokens: readonly TitleToken[]): (WrapCluster | 'newline')[] {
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

export function makeEllipsisToken(spaceBefore: boolean): TitleToken {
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

function trimTrailingNewlines(list: readonly TitleToken[]): TitleToken[] {
  let end = list.length
  while (end > 0 && list[end - 1]!.kind === 'newline') end--
  return list.slice(0, end)
}

function suffixCutCandidate(tokens: readonly TitleToken[], cut: number): TitleToken[] {
  const prefix = trimTrailingNewlines(tokens.slice(0, cut))
  const dropped = tokens[cut]!
  const prev = prefix[prefix.length - 1]
  const needSpace =
    prev !== undefined && prev.kind === 'token' && prev.isName && dropped.spaceBefore
  return [...prefix, makeEllipsisToken(needSpace)]
}

/**
 * Trims ONLY non-name tokens until `fitsFn` succeeds (with ellipsis where text was dropped).
 * Never removes or cuts any `{name}` character.
 */
export function trimNonNameTokens(
  tokens: readonly TitleToken[],
  fitsFn: (candidate: readonly TitleToken[]) => boolean,
): { tokens: TitleToken[]; truncated: boolean } {
  if (fitsFn(tokens)) return { tokens: [...tokens], truncated: false }

  let firstNameIdx = -1
  let lastNameIdx = -1
  let firstWordIdx = -1
  tokens.forEach((t, idx) => {
    if (t.kind === 'token') {
      if (firstWordIdx < 0) firstWordIdx = idx
      if (t.isName) {
        if (firstNameIdx < 0) firstNameIdx = idx
        lastNameIdx = idx
      }
    }
  })
  if (firstWordIdx < 0) return { tokens: [], truncated: false }

  // Case 1: no `{name}` in headline — keep at least the first word and binary-search suffix cut.
  if (lastNameIdx < 0) {
    const cuts: number[] = []
    for (let cut = firstWordIdx + 1; cut < tokens.length; cut++) {
      if (tokens.slice(cut).some((t) => t.kind === 'token')) cuts.push(cut)
    }
    if (cuts.length > 0) {
      let lo = 0
      let hi = cuts.length - 1
      let best = -1
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (fitsFn(suffixCutCandidate(tokens, cuts[mid]!))) {
          best = mid
          lo = mid + 1
        } else {
          hi = mid - 1
        }
      }
      if (best >= 0) {
        return { tokens: suffixCutCandidate(tokens, cuts[best]!), truncated: true }
      }
    }
    // Single oversized non-name first word: keep at least one grapheme + '…' (never bare '…').
    const first = tokens[firstWordIdx]!
    const gs = graphemes(first.text)
    if (gs.length > 1) {
      let loG = 1
      let hiG = gs.length - 1
      let bestG = 1
      while (loG <= hiG) {
        const midG = (loG + hiG) >> 1
        const cand: TitleToken[] = [
          { ...first, text: `${gs.slice(0, midG).join('')}${ELLIPSIS}`, spaceBefore: false },
        ]
        if (fitsFn(cand)) {
          bestG = midG
          loG = midG + 1
        } else {
          hiG = midG - 1
        }
      }
      const cand: TitleToken[] = [
        { ...first, text: `${gs.slice(0, bestG).join('')}${ELLIPSIS}`, spaceBefore: false },
      ]
      return { tokens: cand, truncated: true }
    }
    return { tokens: [first, makeEllipsisToken(false)], truncated: true }
  }

  // Case 2: `{name}` is present. First try trimming strictly trailing non-name tokens after `lastNameIdx`.
  const suffixCuts: number[] = []
  for (let cut = lastNameIdx + 1; cut < tokens.length; cut++) {
    if (tokens.slice(cut).some((t) => t.kind === 'token')) suffixCuts.push(cut)
  }
  const hasTrailing = suffixCuts.length > 0

  if (hasTrailing) {
    let lo = 0
    let hi = suffixCuts.length - 1
    let best = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (fitsFn(suffixCutCandidate(tokens, suffixCuts[mid]!))) {
        best = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    if (best >= 0) {
      return { tokens: suffixCutCandidate(tokens, suffixCuts[best]!), truncated: true }
    }
  }

  // Next, if prefix tokens exist before `firstNameIdx`, keep protected name slice intact and trim prefix.
  if (firstNameIdx > 0) {
    const core = hasTrailing
      ? [...tokens.slice(firstNameIdx, lastNameIdx + 1), makeEllipsisToken(true)]
      : trimTrailingNewlines(tokens.slice(firstNameIdx))

    const buildPrefixCand = (k: number, tail: readonly TitleToken[]): TitleToken[] => {
      const leadTail = tail.map((t, i) =>
        i === 0 ? { ...t, spaceBefore: true, glueToPrev: false } : t,
      )
      const kept = trimTrailingNewlines(tokens.slice(0, k))
      if (kept.length > 0) return [...kept, makeEllipsisToken(false), ...leadTail]
      return [makeEllipsisToken(false), ...leadTail]
    }

    let loP = 0
    let hiP = firstNameIdx - 1
    let bestP = -1
    while (loP <= hiP) {
      const midP = (loP + hiP) >> 1
      if (fitsFn(buildPrefixCand(midP, core))) {
        bestP = midP
        loP = midP + 1
      } else {
        hiP = midP - 1
      }
    }
    if (bestP >= 0) {
      return { tokens: buildPrefixCand(bestP, core), truncated: true }
    }
  }

  // Finally, keep all `{name}` tokens unbroken (dropping any remaining non-name tokens around/between them).
  const onlyNames: TitleToken[] = []
  let sawGap = false
  for (const t of tokens) {
    if (t.kind === 'newline' || !t.isName) {
      if (onlyNames.length > 0) sawGap = true
      continue
    }
    const spaceBefore = onlyNames.length > 0 && (t.spaceBefore || sawGap)
    onlyNames.push({
      ...t,
      spaceBefore,
      glueToPrev: onlyNames.length > 0 && !spaceBefore && t.glueToPrev,
    })
    sawGap = false
  }
  if (hasTrailing) {
    const withTrailingEllipsis = [...onlyNames, makeEllipsisToken(true)]
    if (fitsFn(withTrailingEllipsis)) {
      return { tokens: withTrailingEllipsis, truncated: true }
    }
  }
  return { tokens: onlyNames, truncated: true }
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

function simulateLayout(
  tokens: readonly TitleToken[],
  maxWidth: number,
  fontSizePx: number,
  measure: MeasureCache,
  allowNameWrap = false,
): { lineCount: number; lines: FittedLine[]; nameOverflows: boolean; clusterOverflows: boolean } {
  const clusters = buildWrapClusters(tokens)
  const spaceW = measure(' ', fontSizePx)
  const lines: {
    tokens: TitleToken[]
    explicitBreakBefore: boolean
    spaceBeforeLine: boolean
    extraWrapLines: number
  }[] = [{ tokens: [], explicitBreakBefore: false, spaceBeforeLine: false, extraWrapLines: 0 }]
  let curW = 0
  let nameOverflows = false
  let clusterOverflows = false

  for (const item of clusters) {
    if (item === 'newline') {
      lines.push({
        tokens: [],
        explicitBreakBefore: true,
        spaceBeforeLine: false,
        extraWrapLines: 0,
      })
      curW = 0
      continue
    }
    const text = item.tokens.map((t) => t.text).join('')
    const itemW = measure(text, fontSizePx)
    if (itemW > maxWidth + 0.5) {
      if (item.hasName && !allowNameWrap) nameOverflows = true
      if (item.tokens.length > 1 && !allowNameWrap) clusterOverflows = true
    }

    // Non-name single words (and wrapped names when allowed at 10px) wrap internally via overflow-wrap: anywhere.
    if ((!item.hasName || allowNameWrap) && itemW > maxWidth + 0.5 && item.tokens.length === 1) {
      const tok = item.tokens[0]!
      const wrappedLines = Math.max(1, Math.ceil(itemW / maxWidth))
      const line = lines[lines.length - 1]!
      if (line.tokens.length > 0) {
        lines.push({
          tokens: [tok],
          explicitBreakBefore: false,
          spaceBeforeLine: item.spaceBefore,
          extraWrapLines: wrappedLines - 1,
        })
      } else {
        line.tokens.push(tok)
        line.extraWrapLines += wrappedLines - 1
      }
      curW = maxWidth
      continue
    }

    const line = lines[lines.length - 1]!
    const needSpace = line.tokens.length > 0 && item.spaceBefore
    const addedW = (needSpace ? spaceW : 0) + itemW

    if (line.tokens.length > 0 && curW + addedW > maxWidth + 0.5) {
      lines.push({
        tokens: [...item.tokens],
        explicitBreakBefore: false,
        spaceBeforeLine: item.spaceBefore,
        extraWrapLines: 0,
      })
      curW = itemW
    } else {
      line.tokens.push(...item.tokens)
      curW += addedW
    }
  }

  const outLines: {
    tokens: TitleToken[]
    explicitBreakBefore: boolean
    emptyBreaksBefore: number
    spaceBeforeLine: boolean
    extraWrapLines: number
  }[] = []
  let emptyBetween = 0
  let seenNonEmpty = false
  for (const l of lines) {
    if (l.tokens.length === 0) {
      if (seenNonEmpty && l.explicitBreakBefore) emptyBetween++
      continue
    }
    outLines.push({
      tokens: l.tokens,
      explicitBreakBefore: seenNonEmpty && (l.explicitBreakBefore || emptyBetween > 0),
      emptyBreaksBefore: seenNonEmpty ? emptyBetween : 0,
      spaceBeforeLine: l.spaceBeforeLine,
      extraWrapLines: l.extraWrapLines,
    })
    seenNonEmpty = true
    emptyBetween = 0
  }
  const lineCount = outLines.reduce((acc, l) => acc + 1 + l.extraWrapLines + l.emptyBreaksBefore, 0)
  return {
    lineCount,
    lines: outLines.map((l) => ({
      ...(l.explicitBreakBefore ? { explicitBreakBefore: true } : {}),
      ...(l.emptyBreaksBefore > 0 ? { emptyBreaksBefore: l.emptyBreaksBefore } : {}),
      ...(l.spaceBeforeLine ? { spaceBeforeLine: true } : {}),
      tokens: l.tokens.map((t, idx) => ({
        text: t.text,
        hl: t.hl,
        isName: t.isName,
        spaceBefore: idx > 0 && t.spaceBefore,
        ...(t.isEllipsis ? { isEllipsis: true } : {}),
      })),
    })),
    nameOverflows,
    clusterOverflows,
  }
}

/**
 * Off-DOM headline fitter (used before DOM mount and in happy-dom unit tests):
 * binary-searches font size `[baseFontSize .. 10px]` until the headline fits `maxLines`
 * and every `{name}` cluster fits `maxWidth`; if still oversized at 10px, trims only non-name text
 * and lets a single oversized `{name}` wrap by characters rather than cutting it.
 */
export function fitHeadline(
  parts: readonly ClassifiedPart[],
  opts: FitHeadlineOptions,
): FitHeadlineResult {
  const baseFontSize = Math.max(MIN_FIT_FONT_PX, Math.min(160, Math.round(opts.baseFontSize)))
  const maxWidth = Math.max(60, opts.maxWidth)
  const maxLines = normalizedLines(opts.maxLines)
  const measure = makeCachedMeasure(opts.measureWidth)

  const tokens = tokenizeTitleParts(parts)
  if (!tokens.some((t) => t.kind === 'token')) {
    return { fontSize: baseFontSize, shrank: false, truncated: false, wrapName: false, lines: [] }
  }

  const fitsAtSize = (cand: readonly TitleToken[], px: number, allowNameWrap = false) => {
    const sim = simulateLayout(cand, maxWidth, px, measure, allowNameWrap)
    return sim.lineCount <= maxLines && !sim.nameOverflows && !sim.clusterOverflows
  }

  let chosenSize = baseFontSize
  let finalTokens = tokens
  let truncated = false
  let wrapName = false

  if (!fitsAtSize(tokens, baseFontSize)) {
    let lo = MIN_FIT_FONT_PX
    let hi = baseFontSize - 1
    let best = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (fitsAtSize(tokens, mid)) {
        best = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }

    if (best >= MIN_FIT_FONT_PX) {
      chosenSize = best
    } else {
      chosenSize = MIN_FIT_FONT_PX
      // Check if any single name token alone exceeds maxWidth at 10px.
      wrapName = tokens.some(
        (t) => t.kind === 'token' && t.isName && measure(t.text, MIN_FIT_FONT_PX) > maxWidth + 0.5,
      )
      const trimmed = trimNonNameTokens(tokens, (cand) =>
        fitsAtSize(cand, MIN_FIT_FONT_PX, wrapName),
      )
      finalTokens = trimmed.tokens
      truncated = trimmed.truncated
    }
  }

  const sim = simulateLayout(finalTokens, maxWidth, chosenSize, measure, wrapName)
  return {
    fontSize: chosenSize,
    shrank: chosenSize < baseFontSize,
    truncated,
    wrapName,
    lines: sim.lines,
  }
}
