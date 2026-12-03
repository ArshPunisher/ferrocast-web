import type { AlertLook, Design, Widget } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { STORE_PACKS, THEME_STORE_PACKS } from '../src/store-packs'

// A vertical stream is watched on a phone, so type on the 1080-wide canvas has to stay large.
// An alert is laid out in an 800 x 450 stage and the Alerts widget scales that stage to fit its
// box: `min(w / 800, h / 450)`. Sizes below are canvas pixels (design px times that scale).
const CANVAS_W = 1080
const MIN_TITLE = 36
const MIN_BODY = 26
const MIN_TAG = 22
const MAX_CARD = CANVAS_W * 0.8
const CARD_GAP = 18
const STAGE_W = 800
const STAGE_H = 450

const stageScale = (w: number, h: number): number => Math.min(w / STAGE_W, h / STAGE_H)

interface Measured {
  title: number
  body: number
  tags: number[]
  cardMax: number
  /** `min-width` of the plate (`.fa-text`), the part of the card that carries the text. */
  plateMin: number | null
}

type Specificity = readonly [number, number, number]

interface CascadeCandidate<T> {
  readonly important: 0 | 1
  readonly specificity: Specificity
  readonly order: number
  readonly value: T
}

function isVisibleWidget(widget: Widget): boolean {
  if (widget.hidden === true) return false
  const opacity =
    typeof widget.opacity === 'number' && Number.isFinite(widget.opacity)
      ? Math.min(Math.max(widget.opacity, 0), 1)
      : 1
  return opacity > 0
}

function visibleVerticalAlerts(theme: Design): Array<{ sceneKey: string; w: number; h: number }> {
  if (theme.kind !== 'theme') throw new Error('not a theme')
  const boxes: Array<{ sceneKey: string; w: number; h: number }> = []
  for (const scene of theme.content.scenes) {
    for (const layer of scene.layers) {
      if (layer.kind !== 'alerts' || !isVisibleWidget(layer)) continue
      boxes.push({ sceneKey: scene.key, w: layer.w, h: layer.h })
    }
  }
  return boxes
}

function stripCssComments(css: string): string {
  let out = ''
  let quote: string | null = null
  for (let i = 0; i < css.length; i++) {
    const ch = css[i] ?? ''
    if (quote) {
      out += ch
      if (ch === '\\') out += css[++i] ?? ''
      else if (ch === quote || ch === '\n') quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
    } else if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end === -1 ? css.length : end + 1
    } else {
      out += ch
    }
  }
  return out
}

function splitTopLevel(input: string, sep: string): string[] {
  const parts: string[] = []
  let parenDepth = 0
  let bracketDepth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < input.length; i++) {
    const ch = input[i] ?? ''
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '(') {
      parenDepth += 1
    } else if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1
    } else if (ch === '[') {
      bracketDepth += 1
    } else if (ch === ']') {
      if (bracketDepth > 0) bracketDepth -= 1
    } else if (ch === sep && parenDepth === 0 && bracketDepth === 0) {
      parts.push(input.slice(start, i))
      start = i + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

function maxSpecificity(a: Specificity, b: Specificity): Specificity {
  if (a[0] !== b[0]) return a[0] > b[0] ? a : b
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b
  return a[2] >= b[2] ? a : b
}

function compareCascade<T>(a: CascadeCandidate<T>, b: CascadeCandidate<T>): number {
  if (a.important !== b.important) return a.important - b.important
  if (a.specificity[0] !== b.specificity[0]) return a.specificity[0] - b.specificity[0]
  if (a.specificity[1] !== b.specificity[1]) return a.specificity[1] - b.specificity[1]
  if (a.specificity[2] !== b.specificity[2]) return a.specificity[2] - b.specificity[2]
  return a.order - b.order
}

function pickWinner<T>(
  current: CascadeCandidate<T> | null,
  next: CascadeCandidate<T>,
): CascadeCandidate<T> {
  if (!current || compareCascade(next, current) >= 0) return next
  return current
}

function stripFunctionalPseudo(selector: string): { rest: string; added: Specificity } {
  let added: Specificity = [0, 0, 0]
  let rest = ''
  let i = 0
  while (i < selector.length) {
    const sub = selector.slice(i)
    const m = /^:(where|is|not|has)\(/i.exec(sub)
    if (!m) {
      rest += selector[i]
      i += 1
      continue
    }
    const fn = (m[1] ?? '').toLowerCase()
    let depth = 1
    let j = i + m[0].length
    let quote: string | null = null
    while (j < selector.length && depth > 0) {
      const ch = selector[j] ?? ''
      if (quote) {
        if (ch === '\\') j += 1
        else if (ch === quote) quote = null
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '(') {
        depth += 1
      } else if (ch === ')') {
        depth -= 1
      }
      j += 1
    }
    const inner = selector.slice(i + m[0].length, depth === 0 ? j - 1 : j)
    if (fn !== 'where') {
      let best: Specificity = [0, 0, 0]
      for (const arg of splitTopLevel(inner, ',')) {
        if (arg.trim()) best = maxSpecificity(best, selectorSpecificity(arg))
      }
      added = [added[0] + best[0], added[1] + best[1], added[2] + best[2]]
    }
    rest += ' '
    i = j
  }
  return { rest, added }
}

function selectorSpecificity(selector: string): Specificity {
  const { rest, added } = stripFunctionalPseudo(selector.trim())
  let [a, b, c] = added
  let s = rest

  // Strip attribute selectors (each counts as class-level specificity).
  s = s.replace(/\[[^\]]*\]/g, () => {
    b += 1
    return ' '
  })
  // Pseudo-elements count toward C (including legacy single-colon before/after).
  s = s.replace(/::[\w-]+|:(?:before|after)\b/gi, () => {
    c += 1
    return ' '
  })
  // IDs count toward A.
  s = s.replace(/#[\w-]+/g, () => {
    a += 1
    return ' '
  })
  // Classes and pseudo-classes count toward B.
  s = s.replace(/(?:\.|:)[\w-]+/g, () => {
    b += 1
    return ' '
  })
  // Remaining type selectors count toward C.
  for (const match of s.matchAll(/\b[a-zA-Z][\w-]*/g)) {
    if (match[0]) c += 1
  }

  return [a, b, c]
}

function subjectCompound(selector: string): string {
  // Split on combinators outside parens/brackets/quotes and return the final compound selector.
  let parenDepth = 0
  let bracketDepth = 0
  let quote: string | null = null
  let lastSplit = 0
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i] ?? ''
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') parenDepth += 1
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1
    else if (ch === '[') bracketDepth += 1
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1
    else if (parenDepth === 0 && bracketDepth === 0 && /[\s>+~]/.test(ch)) {
      lastSplit = i + 1
    }
  }
  return selector.slice(lastSplit).trim()
}

function isBodySelector(selector: string): boolean {
  const subject = subjectCompound(selector)
  if (!subject || /::?(?:before|after)\b/i.test(subject)) return false
  return /(?:^|[^.\w-])\.fa-body(?![\w-])/.test(subject)
}

function isCardRootSelector(selector: string): boolean {
  return /^\s*(?:\.f-[\w-]+\s+)?\.fa(?::where\(\.f-[\w-]+\))?\s*$/.test(selector)
}

function isPlateSelector(selector: string): boolean {
  return /^\s*(?:(?:\.f-[\w-]+)?:where\(\.f-[\w-]+\)\s+|\.f-[\w-]+\s+)?\.fa-text\s*$/.test(selector)
}

function pseudoTargetKey(selector: string): string | null {
  const subject = subjectCompound(selector)
  const m = /(::?(?:before|after))(?![\w-])\s*$/i.exec(subject)
  if (!m) return null
  const normalized = subject
    .replace(/:where\([^)]*\)/gi, '')
    .replace(/\.f-[\w-]+/g, '')
    .replace(/::?(before|after)\b/i, (_, p: string) => `::${p.toLowerCase()}`)
    .trim()
  return normalized
}

function parsePxLength(raw: string, propName: string): number {
  const trimmed = raw.trim()
  const m = /^(\d+(?:\.\d+)?)px$/i.exec(trimmed)
  if (!m) {
    throw new Error(`Ambiguous or non-px ${propName} declaration: "${trimmed}"`)
  }
  return Number(m[1])
}

const FONT_SHORTHAND_PREFIX_KW = new Set([
  'normal',
  'italic',
  'oblique',
  'small-caps',
  'bold',
  'bolder',
  'lighter',
  'ultra-condensed',
  'extra-condensed',
  'condensed',
  'semi-condensed',
  'semi-expanded',
  'expanded',
  'extra-expanded',
  'ultra-expanded',
])

function parseFontShorthandSize(raw: string): number {
  const beforeComma = splitTopLevel(raw, ',')[0]?.trim() ?? ''
  const tokens = splitTopLevel(beforeComma, ' ')
    .map((t) => t.trim())
    .filter(Boolean)

  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (FONT_SHORTHAND_PREFIX_KW.has(lower)) continue
    if (/^\d+(?:\.\d+)?$/.test(token)) continue
    const sizeToken = token.split('/')[0]?.trim() ?? ''
    return parsePxLength(sizeToken, 'font')
  }
  throw new Error(`Ambiguous font shorthand declaration without px size: "${raw}"`)
}

function parseRuleBlocks(css: string): Array<{ selector: string; decls: string }> {
  const clean = stripCssComments(css)
  const rules: Array<{ selector: string; decls: string }> = []
  let i = 0
  while (i < clean.length) {
    const open = clean.indexOf('{', i)
    if (open < 0) break
    let depth = 0
    let end = open
    let quote: string | null = null
    for (; end < clean.length; end++) {
      const ch = clean[end] ?? ''
      if (quote) {
        if (ch === '\\') end += 1
        else if (ch === quote) quote = null
        continue
      }
      if (ch === '"' || ch === "'") quote = ch
      else if (ch === '{') depth += 1
      else if (ch === '}' && --depth === 0) break
    }
    const prelude = clean.slice(i, open).trim()
    const body = clean.slice(open + 1, end)
    if (prelude.startsWith('@')) {
      const atName = prelude.slice(1).split(/[\s(]/)[0]?.toLowerCase() ?? ''
      if (
        atName !== 'keyframes' &&
        atName !== '-webkit-keyframes' &&
        atName !== 'font-face' &&
        atName !== 'property'
      ) {
        if (/\.fa(?:-body)?\b|::?(?:before|after)/i.test(body)) {
          throw new Error(
            `Ambiguous conditional CSS rule "${prelude}" cannot be statically measured`,
          )
        }
      }
    } else if (prelude) {
      rules.push({ selector: prelude, decls: body })
    }
    i = end + 1
  }
  return rules
}

function parseDeclarations(
  decls: string,
): Array<{ prop: string; value: string; important: boolean }> {
  const out: Array<{ prop: string; value: string; important: boolean }> = []
  for (const rawDecl of splitTopLevel(decls, ';')) {
    const colon = rawDecl.indexOf(':')
    if (colon < 0) continue
    const prop = rawDecl.slice(0, colon).trim().toLowerCase()
    let value = rawDecl.slice(colon + 1).trim()
    if (!prop || !value) continue
    let important = false
    if (/\s*!\s*important\s*$/i.test(value)) {
      important = true
      value = value.replace(/\s*!\s*important\s*$/i, '').trim()
    }
    out.push({ prop, value, important })
  }
  return out
}

function hasNonEmptyCssContent(value: string): boolean {
  const trimmed = value.trim()
  if (/^(['"])([\s\S]*)\1$/.test(trimmed)) {
    return trimmed.slice(1, -1).length > 0
  }
  return false
}

/** Type sizes of one alert look, in design px, evaluated with CSS cascade rules. */
function measure(look: AlertLook): Measured {
  let bodyWinner: CascadeCandidate<number> | null = null
  let cardMaxWinner: CascadeCandidate<number> | null = null
  let plateMinWinner: CascadeCandidate<number> | null = null
  const tagMap = new Map<
    string,
    {
      content: CascadeCandidate<boolean> | null
      fontSize: CascadeCandidate<number> | null
    }
  >()

  let order = 0
  for (const rule of parseRuleBlocks(look.css)) {
    const decls = parseDeclarations(rule.decls)
    for (const rawSel of splitTopLevel(rule.selector, ',')) {
      const sel = rawSel.trim()
      if (!sel) continue
      const specificity = selectorSpecificity(sel)

      if (isBodySelector(sel)) {
        for (const decl of decls) {
          if (decl.prop !== 'font-size' && decl.prop !== 'font') continue
          const size =
            decl.prop === 'font-size'
              ? parsePxLength(decl.value, 'font-size')
              : parseFontShorthandSize(decl.value)
          bodyWinner = pickWinner(bodyWinner, {
            important: decl.important ? 1 : 0,
            specificity,
            order: order++,
            value: size,
          })
        }
      }

      if (isCardRootSelector(sel)) {
        for (const decl of decls) {
          if (decl.prop !== 'max-width') continue
          const maxWidth = parsePxLength(decl.value, 'max-width')
          cardMaxWinner = pickWinner(cardMaxWinner, {
            important: decl.important ? 1 : 0,
            specificity,
            order: order++,
            value: maxWidth,
          })
        }
      }

      if (isPlateSelector(sel)) {
        for (const decl of decls) {
          if (decl.prop !== 'min-width') continue
          plateMinWinner = pickWinner(plateMinWinner, {
            important: decl.important ? 1 : 0,
            specificity,
            order: order++,
            value: parsePxLength(decl.value, 'min-width'),
          })
        }
      }

      const tagKey = pseudoTargetKey(sel)
      if (tagKey) {
        const entry = tagMap.get(tagKey) ?? { content: null, fontSize: null }
        for (const decl of decls) {
          if (decl.prop === 'content') {
            entry.content = pickWinner(entry.content, {
              important: decl.important ? 1 : 0,
              specificity,
              order: order++,
              value: hasNonEmptyCssContent(decl.value),
            })
          } else if (decl.prop === 'font-size' || decl.prop === 'font') {
            const size =
              decl.prop === 'font-size'
                ? parsePxLength(decl.value, 'font-size')
                : parseFontShorthandSize(decl.value)
            entry.fontSize = pickWinner(entry.fontSize, {
              important: decl.important ? 1 : 0,
              specificity,
              order: order++,
              value: size,
            })
          }
        }
        tagMap.set(tagKey, entry)
      }
    }
  }

  const tags: number[] = []
  for (const tag of tagMap.values()) {
    if (tag.content?.value && tag.fontSize) {
      tags.push(tag.fontSize.value)
    }
  }

  return {
    title: look.font.size,
    body: bodyWinner ? bodyWinner.value : look.font.size * 0.5,
    tags,
    cardMax: cardMaxWinner ? cardMaxWinner.value : 760,
    plateMin: plateMinWinner ? plateMinWinner.value : null,
  }
}

function looksOf(design: Design): AlertLook[] {
  if (design.kind !== 'alert') return []
  return Object.values(design.content.events).flatMap((g) => g?.variations.map((v) => v.look) ?? [])
}

function check(label: string, design: Design, scale: number): void {
  const looks = looksOf(design)
  expect(looks.length, `${label} has looks`).toBeGreaterThan(0)
  for (const look of looks) {
    const m = measure(look)
    expect(
      m.title * scale,
      `${label} title ${m.title}px x ${scale.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(MIN_TITLE)
    expect(
      m.body * scale,
      `${label} body ${m.body}px x ${scale.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(MIN_BODY)
    for (const t of m.tags)
      expect(t * scale, `${label} tag ${t}px x ${scale.toFixed(2)}`).toBeGreaterThanOrEqual(MIN_TAG)
    expect(
      m.cardMax * scale,
      `${label} card max-width ${m.cardMax}px x ${scale.toFixed(2)}`,
    ).toBeLessThanOrEqual(MAX_CARD + 1)
    expect(
      m.cardMax * scale,
      `${label} card max-width ${m.cardMax}px x ${scale.toFixed(2)} is too narrow`,
    ).toBeGreaterThanOrEqual(CANVAS_W * 0.6)
    // The card is as wide as its text, so a short name gives a narrow card. `max-width` only
    // caps it; the floor is the plate's `min-width` (plus the picture beside it in a row).
    const media = look.media_size
    const row = look.layout === 'left' || look.layout === 'right'
    const floor = row ? (m.plateMin ?? 0) + media + CARD_GAP : Math.max(m.plateMin ?? 0, media)
    expect(
      floor * scale,
      `${label} narrowest card ${floor}px x ${scale.toFixed(2)} (plate min-width ${m.plateMin ?? 'none'}) must be at least 60% of the canvas`,
    ).toBeGreaterThanOrEqual(CANVAS_W * 0.6)
  }
}

describe('vertical alerts stay readable on a phone (1080-wide canvas)', () => {
  it('alert packs: the vertical card, shown by an Alerts widget as wide as the canvas', () => {
    for (const pack of STORE_PACKS) {
      check(`${pack.id} vertical`, pack.layouts.vertical as unknown as Design, CANVAS_W / STAGE_W)
    }
  })

  it('theme packs: the alert as each vertical scene’s visible Alerts widget scales it', () => {
    for (const pack of THEME_STORE_PACKS) {
      const alert = pack.alert as unknown as Design
      const theme = pack.layouts.vertical as unknown as Design
      const visibleAlerts = visibleVerticalAlerts(theme)
      expect(
        visibleAlerts.length,
        `${pack.id} vertical scenes with a visible Alerts widget`,
      ).toBeGreaterThan(0)
      for (const box of visibleAlerts) {
        check(`${pack.id} vertical/${box.sceneKey}`, alert, stageScale(box.w, box.h))
      }
    }
  })

  it('skips hidden and fully transparent Alerts widgets and resolves browser CSS cascade for body/tags/card', () => {
    const sampleAlert = STORE_PACKS[0]?.layouts.vertical
    expect(sampleAlert).toBeDefined()
    if (!sampleAlert) return
    const baseLookSample = sampleAlert.content.events.follow!.variations[0]!.look

    // Hidden and opacity-0 Alerts widgets must not count toward visible vertical Alerts.
    const hiddenOnlyTheme: Design = {
      schema: 1,
      id: 'test-hidden-alerts-theme',
      name: 'Hidden Alerts',
      description: 'Test fixture',
      tags: { style: 'minimal', motion: 'smooth' },
      pro: false,
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      created_at: 0,
      updated_at: 0,
      kind: 'theme',
      content: {
        alert_design: null,
        scenes: [
          {
            key: 'in_game',
            name: 'In game',
            width: 1080,
            height: 1920,
            background: null,
            layers: [
              {
                id: 'alerts-hidden',
                kind: 'alerts',
                x: 24,
                y: 80,
                w: 1032,
                h: 580,
                hidden: true,
                config: { theme: 'molten', rule_ids: null },
              },
              {
                id: 'alerts-transparent',
                kind: 'alerts',
                x: 24,
                y: 700,
                w: 1032,
                h: 580,
                opacity: 0,
                config: { theme: 'molten', rule_ids: null },
              },
            ],
          },
        ],
      },
    }
    expect(visibleVerticalAlerts(hiddenOnlyTheme)).toEqual([])

    // Later declarations, higher-specificity rules, !important, and font shorthand override earlier ones.
    expect(
      measure({ ...baseLookSample, css: '.fa-body { font-size: 32px; font-size: 10px; }' }).body,
    ).toBe(10)
    expect(
      measure({
        ...baseLookSample,
        css: '.f-plate .fa-body { font-size: 10px; } .fa-body { font-size: 32px; }',
      }).body,
    ).toBe(10)
    expect(
      measure({
        ...baseLookSample,
        css: '.fa-body { font-size: 10px !important; } .f-plate .fa-body { font-size: 32px; }',
      }).body,
    ).toBe(10)
    expect(
      measure({
        ...baseLookSample,
        css: '.fa-body { font-size: 32px; font: 600 10px/1.2 sans-serif; }',
      }).body,
    ).toBe(10)
    expect(
      measure({
        ...baseLookSample,
        css: '.fa { max-width: 640px; max-width: 240px; }',
      }).cardMax,
    ).toBe(240)
    expect(
      measure({
        ...baseLookSample,
        css: '.fa-text::after { content: "TAG"; font-size: 24px; } .f-pixel .fa-text::after { font-size: 10px; }',
      }).tags,
    ).toEqual([10])

    // Unmeasurable / ambiguous font-size declarations must fail instead of falling back silently.
    expect(() => measure({ ...baseLookSample, css: '.fa-body { font-size: 0.5rem; }' })).toThrow(
      /Ambiguous or non-px/,
    )
    expect(() =>
      measure({
        ...baseLookSample,
        css: '@media (min-width: 1px) { .fa-body { font-size: 10px; } }',
      }),
    ).toThrow(/Ambiguous conditional/)
  })
})
