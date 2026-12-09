import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  newAlertDesign,
  previewAlert,
  sample,
  renderOnto,
  renderAlert,
  defaultRules,
  newVariation,
  type AlertDesign,
  type AlertLook,
  type EventKey,
  type TextPart,
} from '@ferrocast/api'
import { buildDesignAlert } from '../src/design/alert'
import {
  classifyTitleParts,
  estimateTextWidth,
  fitHeadline,
  graphemes,
  isComplexShapingWord,
  resolveTextMaxWidth,
} from '../src/design/text-fit'

describe('text-fit layout math & segmentation', () => {
  it('computes distinct Narrow < Normal < Wide max-widths across layouts and corners', () => {
    for (const layout of ['above', 'left', 'right', 'over', 'text', 'custom'] as const) {
      const n = resolveTextMaxWidth({
        width: 'narrow',
        layout,
        mediaKind: 'emblem',
        mediaSize: 180,
        hasGraphic: false,
        spot: 'mc',
      })
      const m = resolveTextMaxWidth({
        width: 'normal',
        layout,
        mediaKind: 'emblem',
        mediaSize: 180,
        hasGraphic: false,
        spot: 'mc',
      })
      const w = resolveTextMaxWidth({
        width: 'wide',
        layout,
        mediaKind: 'emblem',
        mediaSize: 180,
        hasGraphic: false,
        spot: 'mc',
      })
      expect(n, layout).toBeLessThan(m)
      expect(m, layout).toBeLessThan(w)
    }

    const mcWide = resolveTextMaxWidth({
      width: 'wide',
      layout: 'above',
      mediaKind: 'none',
      mediaSize: 150,
      hasGraphic: false,
      spot: 'mc',
    })
    const cornerWide = resolveTextMaxWidth({
      width: 'wide',
      layout: 'above',
      mediaKind: 'none',
      mediaSize: 150,
      hasGraphic: false,
      spot: 'tl',
    })
    expect(mcWide).toBe(796)
    expect(cornerWide).toBe(672)

    const sideWide = resolveTextMaxWidth({
      width: 'wide',
      layout: 'left',
      mediaKind: 'graphic',
      mediaSize: 210,
      hasGraphic: true,
      graphicId: 'sparky-presents',
      spot: 'mc',
    })
    expect(sideWide).toBeLessThan(600)
    expect(sideWide).toBeGreaterThanOrEqual(550)
  })

  it('identifies the {name} token even when {amount} precedes it', () => {
    const parts: TextPart[] = [
      { text: 'Huge ', hl: false },
      { text: '₹500', hl: true },
      { text: ' from ', hl: false },
      { text: 'PixelPanda', hl: true },
      { text: '!', hl: false },
    ]
    const classified = classifyTitleParts(parts, 'Huge {amount} from {name}!')
    expect(classified.map((p) => p.isName)).toEqual([false, false, false, true, false])
  })

  it('auto-shrinks font before clamping and truncates with ellipsis when exceeding maxLines', () => {
    const measure = (t: string, px: number) => estimateTextWidth(t, px, { weight: 800 })
    const medium = [
      { text: 'PixelPanda', hl: true, isName: true },
      { text: ' just followed!', hl: false, isName: false },
    ]
    // At base 56px in 480px width and 1 line, shrinks rather than cutting off words.
    const oneLineFit = fitHeadline(medium, {
      maxWidth: 480,
      maxLines: 1,
      baseFontSize: 56,
      measureWidth: measure,
    })
    expect(oneLineFit.shrank).toBe(true)
    expect(oneLineFit.truncated).toBe(false)
    expect(oneLineFit.lines).toHaveLength(1)
    expect(
      oneLineFit.lines
        .map((l) => l.tokens.map((t) => (t.spaceBefore ? ` ${t.text}` : t.text)).join(''))
        .join(' '),
    ).toContain('just followed!')

    // With a long message past the shrink floor, clamps to maxLines with ellipsis while keeping {name}.
    const veryLong = [
      { text: 'PixelPanda', hl: true, isName: true },
      {
        text: ' just dropped an unbelievable streak message thanking every single person watching tonight',
        hl: false,
        isName: false,
      },
    ]
    const clamped1 = fitHeadline(veryLong, {
      maxWidth: 360,
      maxLines: 1,
      baseFontSize: 56,
      measureWidth: measure,
    })
    const clamped3 = fitHeadline(veryLong, {
      maxWidth: 360,
      maxLines: 3,
      baseFontSize: 56,
      measureWidth: measure,
    })
    expect(clamped1.shrank).toBe(true)
    expect(clamped1.truncated).toBe(true)
    expect(clamped1.lines).toHaveLength(1)
    const text1 = clamped1.lines.map((l) => l.tokens.map((t) => t.text).join('')).join(' ')
    expect(text1).toContain('PixelPanda')
    expect(text1.endsWith('…')).toBe(true)

    expect(clamped3.lines.length).toBeLessThanOrEqual(3)
    expect(clamped3.lines.length).toBeGreaterThan(clamped1.lines.length)
  })

  it('keeps long single-word viewer names unbroken by shrinking below the message floor', () => {
    const measure = (t: string, px: number) => estimateTextWidth(t, px, { weight: 800 })
    const parts = [
      { text: 'TheLegendaryChaiDrinker_9000xX', hl: true, isName: true },
      { text: ' just tipped ', hl: false, isName: false },
      { text: '₹500', hl: true, isName: false },
      { text: ' for a clutch victory!', hl: false, isName: false },
    ]
    const fitted = fitHeadline(parts, {
      maxWidth: 320,
      maxLines: 2,
      baseFontSize: 56,
      measureWidth: measure,
    })
    expect(fitted.shrank).toBe(true)
    expect(fitted.fontSize).toBeLessThan(34)
    const nameTokens = fitted.lines.flatMap((l) => l.tokens).filter((t) => t.isName)
    expect(nameTokens.map((t) => t.text).join('')).toBe('TheLegendaryChaiDrinker_9000xX')
    // Fits on one token span, not split mid-name.
    expect(nameTokens).toHaveLength(1)
  })

  it('keeps {name} whole even when it sits after a long leading message', () => {
    const measure = (t: string, px: number) => estimateTextWidth(t, px, { weight: 700 })
    const parts = [
      {
        text: 'An extraordinarily celebratory milestone announcement for ',
        hl: false,
        isName: false,
      },
      { text: 'MeeraPlays', hl: true, isName: true },
    ]
    const fitted = fitHeadline(parts, {
      maxWidth: 340,
      maxLines: 1,
      baseFontSize: 52,
      measureWidth: measure,
    })
    expect(fitted.truncated).toBe(true)
    expect(fitted.lines).toHaveLength(1)
    const rendered = fitted.lines[0]!.tokens.map((t) =>
      t.spaceBefore ? ` ${t.text}` : t.text,
    ).join('')
    expect(rendered).toContain('MeeraPlays')
    expect(rendered).toContain('…')
  })

  it('handles emoji ZWJ, flag, and skin-tone clusters without tearing', () => {
    const emojiStr = '👨‍👩‍👧‍👦🇮🇳👍🏽🎉🔥'
    expect(graphemes(emojiStr)).toEqual(['👨‍👩‍👧‍👦', '🇮🇳', '👍🏽', '🎉', '🔥'])

    const measure = (t: string, px: number) => estimateTextWidth(t, px, { weight: 800 })
    const parts = [
      { text: 'PixelPanda👨‍👩‍👧‍👦', hl: true, isName: true },
      { text: ' 🎉🔥🚀✨🎊🙌💯🎈🏆🎁🥂🍾🥳🎊', hl: false, isName: false },
    ]
    const fitted = fitHeadline(parts, {
      maxWidth: 300,
      maxLines: 1,
      baseFontSize: 52,
      measureWidth: measure,
    })
    const rendered = fitted.lines
      .flatMap((l) => l.tokens)
      .map((t) => t.text)
      .join('')
    expect(rendered).toContain('PixelPanda👨‍👩‍👧‍👦')
    expect(rendered).toContain('…')
    // Combined ZWJ family cluster stays unbroken (no orphaned zero-width joiners).
    expect(rendered.includes('\u200d')).toBe(true)
    expect(rendered.endsWith('\u200d…')).toBe(false)
  })

  it('wraps and clamps CJK, Devanagari, and Arabic text without breaking complex shaping', () => {
    const measure = (t: string, px: number) => estimateTextWidth(t, px, { weight: 700 })

    // Japanese / CJK without spaces
    const cjkFitted = fitHeadline(
      [
        { text: 'さくら', hl: true, isName: true },
        {
          text: 'さんがスーパーチャットで長い応援メッセージを送ってくれました本当にありがとうございます',
          hl: false,
          isName: false,
        },
      ],
      { maxWidth: 320, maxLines: 2, baseFontSize: 48, measureWidth: measure },
    )
    expect(cjkFitted.truncated).toBe(true)
    expect(cjkFitted.lines.length).toBeLessThanOrEqual(2)
    const cjkOut = cjkFitted.lines
      .flatMap((l) => l.tokens)
      .map((t) => t.text)
      .join('')
    expect(cjkOut).toContain('さくら')
    expect(cjkOut.endsWith('…')).toBe(true)

    // Devanagari & Arabic word shaping detection
    expect(isComplexShapingWord('स्वागत')).toBe(true)
    expect(isComplexShapingWord('مباشر')).toBe(true)
    expect(isComplexShapingWord('PixelPanda')).toBe(false)

    const hiFitted = fitHeadline(
      [
        { text: 'आरव', hl: true, isName: true },
        {
          text: ' लाइव स्ट्रीम में जुड़ने और शानदार सुपरचैट भेजने के लिए दिल से धन्यवाद',
          hl: false,
          isName: false,
        },
      ],
      { maxWidth: 320, maxLines: 2, baseFontSize: 48, measureWidth: measure },
    )
    expect(hiFitted.lines.length).toBeLessThanOrEqual(2)
    const hiOut = hiFitted.lines
      .flatMap((l) => l.tokens)
      .map((t) => t.text)
      .join(' ')
    expect(hiOut).toContain('आरव')

    const arFitted = fitHeadline(
      [
        { text: 'أحمد', hl: true, isName: true },
        {
          text: ' شكرا جزيلا لدعمك الرائع والمتواصل في البث المباشر اليوم',
          hl: false,
          isName: false,
        },
      ],
      { maxWidth: 320, maxLines: 2, baseFontSize: 48, measureWidth: measure },
    )
    expect(arFitted.lines.length).toBeLessThanOrEqual(2)
    expect(
      arFitted.lines
        .flatMap((l) => l.tokens)
        .map((t) => t.text)
        .join(' '),
    ).toContain('أحمد')
  })
})

describe('buildDesignAlert text_width & text_lines DOM integration', () => {
  let stageHost: HTMLDivElement | null = null
  beforeEach(() => {
    stageHost = document.body.appendChild(document.createElement('div'))
  })
  afterEach(() => {
    stageHost?.remove()
    stageHost = null
  })

  function buildFor(patch: Partial<AlertLook>, evKey: EventKey = 'follow') {
    const d = newAlertDesign('TextBoxDOM') as AlertDesign
    const v = d.content.events[evKey]!.variations[0]!
    Object.assign(v.look, patch)
    const a = previewAlert(d, evKey)!
    return buildDesignAlert(a, { lowMotion: true })
  }

  it('applies --tw for Narrow/Normal/Wide and --tfs on shrink', () => {
    const narrow = buildFor({ layout: 'above', text_width: 'narrow' })
    const normal = buildFor({ layout: 'above' })
    const wide = buildFor({ layout: 'above', text_width: 'wide' })

    expect(
      narrow.host.shadowRoot!.querySelector<HTMLElement>('.fa')!.style.getPropertyValue('--tw'),
    ).toBe('420px')
    expect(
      normal.host.shadowRoot!.querySelector<HTMLElement>('.fa')!.style.getPropertyValue('--tw'),
    ).toBe('640px')
    expect(
      wide.host.shadowRoot!.querySelector<HTMLElement>('.fa')!.style.getPropertyValue('--tw'),
    ).toBe('796px')

    const oneLine = buildFor({
      layout: 'above',
      text_width: 'narrow',
      text_lines: 1,
      title: '{name} just subscribed with an enormous celebratory message for the whole stream!',
    })
    const card = oneLine.host.shadowRoot!.querySelector<HTMLElement>('.fa')!
    const tfs = parseInt(card.style.getPropertyValue('--tfs'), 10)
    expect(tfs).toBeLessThan(
      oneLine.host.shadowRoot!.querySelector<HTMLElement>('.fa')!.style.getPropertyValue('--fs')
        ? parseInt(card.style.getPropertyValue('--fs'), 10)
        : 999,
    )
    expect(card.querySelector('.fa-title')!.textContent).toContain('…')
    expect(card.querySelector('[data-name="1"]')?.textContent).toBeTruthy()
  })

  it('keeps Devanagari & Arabic connected words unbroken in single .ch spans', () => {
    const d = newAlertDesign('HindiArabic') as AlertDesign
    const v = d.content.events.follow!.variations[0]!
    v.look.title = '{name} स्वागत مباشر'
    const ev = sample('follow', 'twitch')!
    const a = renderOnto(
      renderAlert('a1', defaultRules()[0]!, newVariation('v1', 'v1'), ev),
      d,
      'follow',
      v,
      ev,
    )
    const built = buildDesignAlert(a, { lowMotion: true })
    const root = built.host.shadowRoot!
    const chTexts = Array.from(root.querySelectorAll('.fa-title .ch')).map((n) => n.textContent)
    expect(chTexts).toContain('स्वागत')
    expect(chTexts).toContain('مباشر')
  })
})
