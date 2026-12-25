import {
  BASE_EVENT_KEYS,
  FX_PRESETS,
  validateDesign,
  type Design,
  type Scene,
  type Widget,
  type WidgetStyle,
} from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../src'
import * as storePacksModule from '../src/store-packs'

const EXPECTED_ALERT_PACK_IDS = ['pixel-pop', 'liquid-chrome', 'minimal-ink'] as const
const ALERT_COLOR_TOKENS = new Set<string>(['--c', '--hl', '--plate', '--accent', '--olc', '--ink'])

const KNOWN_FONTS = new Set<string>([
  'Bricolage Grotesque',
  'Hanken Grotesk',
  'JetBrains Mono',
  'Bricolage Grotesque Variable',
  'Hanken Grotesk Variable',
  'JetBrains Mono Variable',
  'Anton',
  'Audiowide',
  'Baloo 2',
  'Bangers',
  'Bebas Neue',
  'Caveat',
  'Caveat Brush',
  'Cinzel',
  'Creepster',
  'Fredoka',
  'Monoton',
  'Orbitron',
  'Oswald',
  'Pacifico',
  'Playfair Display',
  'Press Start 2P',
  'Righteous',
  'Russo One',
  'Silkscreen',
  'Space Grotesk',
  'Teko',
  'VT323',
  'Poppins',
  'Lora',
  'Permanent Marker',
  'Rubik',
  'Nunito',
  'Montserrat',
  'Archivo Black',
  'Noto Sans Devanagari',
  'Mukta',
  'system',
  'Impact',
  'Georgia',
  'Arial Black',
  'Verdana',
  'Trebuchet MS',
  'Courier New',
])

const CSS_GENERIC_FONTS = new Set<string>(['sans-serif', 'serif', 'monospace', 'system-ui'])
const KNOWN_FX = new Set<string>(FX_PRESETS)

interface NormalizedPack {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly landscape: Design | undefined
  readonly vertical: Design | undefined
  readonly alert: Design | undefined
  readonly widgets: readonly Design[]
  readonly tokens: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDesign(value: unknown): value is Design {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['kind'] === 'string' &&
    isRecord(value['content'])
  )
}

function extractLayouts(pack: Record<string, unknown>): {
  readonly landscape: Design | undefined
  readonly vertical: Design | undefined
} {
  const layouts = isRecord(pack['layouts']) ? pack['layouts'] : undefined
  if (layouts) {
    return {
      landscape: isDesign(layouts['landscape']) ? layouts['landscape'] : undefined,
      vertical: isDesign(layouts['vertical']) ? layouts['vertical'] : undefined,
    }
  }

  if (isDesign(pack['landscape']) || isDesign(pack['vertical'])) {
    return {
      landscape: isDesign(pack['landscape']) ? pack['landscape'] : undefined,
      vertical: isDesign(pack['vertical']) ? pack['vertical'] : undefined,
    }
  }

  if (Array.isArray(pack['designs'])) {
    const designs = pack['designs'].filter(isDesign)
    const vertical = designs.find((d) => hasVerticalGeometry(d) || d.id.includes('vertical'))
    const landscape = designs.find((d) => d !== vertical)
    return { landscape, vertical }
  }

  return { landscape: undefined, vertical: undefined }
}

function isPackObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || typeof value['id'] !== 'string') return false
  if (isDesign(value)) return false
  return (
    isRecord(value['layouts']) ||
    isDesign(value['landscape']) ||
    isDesign(value['vertical']) ||
    Array.isArray(value['designs'])
  )
}

function collectStorePacks(): NormalizedPack[] {
  const candidates: Record<string, unknown>[] = []
  const mod = storePacksModule as Record<string, unknown>

  const storePacksArr = mod['STORE_PACKS']
  if (Array.isArray(storePacksArr)) {
    for (const item of storePacksArr) {
      if (isPackObject(item)) candidates.push(item)
    }
  }

  for (const exported of Object.values(mod)) {
    if (Array.isArray(exported)) {
      for (const item of exported) {
        if (isPackObject(item)) candidates.push(item)
      }
    } else if (isPackObject(exported)) {
      candidates.push(exported)
    }
  }

  const seen = new Set<string>()
  const packs: NormalizedPack[] = []
  for (const raw of candidates) {
    const id = raw['id']
    if (typeof id !== 'string' || seen.has(id)) continue
    seen.add(id)
    const { landscape, vertical } = extractLayouts(raw)
    const alert = isDesign(raw['alert']) ? raw['alert'] : undefined
    const widgets = Array.isArray(raw['widgets']) ? raw['widgets'].filter(isDesign) : []
    packs.push({
      id,
      name: typeof raw['name'] === 'string' ? raw['name'] : id,
      description: typeof raw['description'] === 'string' ? raw['description'] : '',
      landscape,
      vertical,
      alert,
      widgets,
      tokens: raw['tokens'],
    })
  }
  return packs
}

function allDesignsOf(pack: NormalizedPack): Design[] {
  return [pack.landscape, pack.vertical, pack.alert, ...pack.widgets].filter(
    (d): d is Design => d !== undefined,
  )
}

function hasVerticalGeometry(design: Design): boolean {
  if (design.kind === 'scene') {
    return design.content.height > design.content.width
  }
  if (design.kind === 'theme') {
    const scenes = design.content.scenes
    return scenes.length > 0 && scenes.every((scene) => scene.height > scene.width)
  }
  if (design.kind === 'alert') {
    const looks = Object.values(design.content.events).flatMap((group) =>
      (group?.variations ?? []).map((v) => v.look),
    )
    const allPortraitLayout =
      looks.length > 0 &&
      looks.every(
        (look) => look.layout === 'above' || look.layout === 'over' || look.layout === 'text',
      )
    return design.id.includes('vertical') && allPortraitLayout
  }
  return false
}

interface Rgba {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

const DEFAULT_BACKDROPS: readonly Rgba[] = [
  { r: 13, g: 16, b: 22, a: 1 },
  { r: 232, g: 238, b: 245, a: 1 },
]

function parseHexColor(hex: string): Rgba | null {
  const clean = hex.trim().toLowerCase()
  if (!/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(clean)) return null
  const body = clean.slice(1)
  if (body.length === 3 || body.length === 4) {
    const r = Number.parseInt((body[0] ?? '0') + (body[0] ?? '0'), 16)
    const g = Number.parseInt((body[1] ?? '0') + (body[1] ?? '0'), 16)
    const b = Number.parseInt((body[2] ?? '0') + (body[2] ?? '0'), 16)
    const a = body.length === 4 ? Number.parseInt((body[3] ?? 'f') + (body[3] ?? 'f'), 16) / 255 : 1
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a)) {
      return null
    }
    return { r, g, b, a }
  }
  if (body.length === 6 || body.length === 8) {
    const r = Number.parseInt(body.slice(0, 2), 16)
    const g = Number.parseInt(body.slice(2, 4), 16)
    const b = Number.parseInt(body.slice(4, 6), 16)
    const a = body.length === 8 ? Number.parseInt(body.slice(6, 8), 16) / 255 : 1
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a)) {
      return null
    }
    return { r, g, b, a }
  }
  return null
}

function isTransparentColor(value: string | null | undefined): boolean {
  if (!value) return true
  const clean = value.trim().toLowerCase()
  if (clean === 'transparent') return true
  const parsed = parseHexColor(clean)
  return parsed !== null && parsed.a === 0
}

function parseColorOrTransparent(value: string): Rgba | null {
  if (value.trim().toLowerCase() === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 }
  }
  return parseHexColor(value)
}

function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a + bg.a * (1 - fg.a)
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
    a,
  }
}

function relativeLuminance(rgb: Rgba): number {
  const channels = [rgb.r, rgb.g, rgb.b].map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const [r = 0, g = 0, b = 0] = channels
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastPair(fg: Rgba, bg: Rgba): number {
  const l1 = relativeLuminance(fg)
  const l2 = relativeLuminance(bg)
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  return Number.isFinite(ratio) ? ratio : 0
}

function contrastRatio(
  fgHex: string,
  bgColor: string | Rgba,
  baseColor: string | Rgba | null = null,
): number {
  const fgRaw = parseColorOrTransparent(fgHex)
  const bgRaw = typeof bgColor === 'string' ? parseColorOrTransparent(bgColor) : bgColor
  if (!fgRaw || !bgRaw) return 0
  if (fgRaw.a <= 0) return 1

  if (bgRaw.a >= 1) {
    const effectiveFg = fgRaw.a < 1 ? compositeOver(fgRaw, bgRaw) : fgRaw
    return contrastPair(effectiveFg, bgRaw)
  }

  let backdrops: readonly Rgba[]
  if (baseColor === null) {
    backdrops = DEFAULT_BACKDROPS
  } else {
    const parsed = typeof baseColor === 'string' ? parseColorOrTransparent(baseColor) : baseColor
    if (!parsed) return 0
    if (parsed.a <= 0) {
      backdrops = DEFAULT_BACKDROPS
    } else if (parsed.a < 1) {
      backdrops = DEFAULT_BACKDROPS.map((sample) => compositeOver(parsed, sample))
    } else {
      backdrops = [parsed]
    }
  }

  if (backdrops.length === 0) return 0
  let worst = Number.POSITIVE_INFINITY
  for (const backdrop of backdrops) {
    const effectiveBg = compositeOver(bgRaw, backdrop)
    const effectiveFg = fgRaw.a < 1 ? compositeOver(fgRaw, effectiveBg) : fgRaw
    const ratio = contrastPair(effectiveFg, effectiveBg)
    if (ratio < worst) worst = ratio
  }
  return Number.isFinite(worst) ? worst : 0
}

function extractCssFontFamilies(cssText: string): string[] {
  const fonts: string[] = []
  const regex = /font-family\s*:\s*([^;}]+)/gi
  let match: RegExpExecArray | null = regex.exec(cssText)
  while (match !== null) {
    const decl = match[1] ?? ''
    for (const part of decl.split(',')) {
      const cleaned = part.trim().replace(/^['"]|['"]$/g, '')
      if (cleaned.length > 0) fonts.push(cleaned)
    }
    match = regex.exec(cssText)
  }
  return fonts
}

function extractCssColorDecls(cssText: string): string[] {
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '')
  const colors: string[] = []
  const regex = /(?:^|[;{])\s*color\s*:\s*([^;}]+)/gi
  let match: RegExpExecArray | null = regex.exec(stripped)
  while (match !== null) {
    const val = (match[1] ?? '').trim()
    if (val.length > 0) colors.push(val)
    match = regex.exec(stripped)
  }
  return colors
}

function splitTopLevelComma(inner: string): [string, string | null] | null {
  let depth = 0
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth < 0) return null
    } else if (ch === ',' && depth === 0) {
      return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()]
    }
  }
  return depth === 0 ? [inner.trim(), null] : null
}

function isValidAlertColorTokenDecl(decl: string): boolean {
  const trimmed = decl.trim()
  if (!trimmed.startsWith('var(') || !trimmed.endsWith(')')) return false
  const parts = splitTopLevelComma(trimmed.slice(4, -1))
  if (!parts) return false
  const [varName, fallback] = parts
  if (!ALERT_COLOR_TOKENS.has(varName)) return false
  if (fallback === null) return true
  // Reject literal fallbacks that bypass the renderer's palette tokens.
  return fallback.length > 0 && isValidAlertColorTokenDecl(fallback)
}

function styleOfWidget(w: Widget): WidgetStyle | undefined {
  if (w.kind === 'layer') return undefined
  return (w.config as { style?: WidgetStyle }).style
}

function compositedSurfaceUnder(layer: Widget, scene: Scene): Rgba | null {
  const cx = layer.x + layer.w / 2
  const cy = layer.y + layer.h / 2
  let acc: Rgba
  if (scene.background === null) {
    acc = { r: 0, g: 0, b: 0, a: 0 }
  } else {
    const parsedBg = parseColorOrTransparent(scene.background)
    if (!parsedBg) return null
    acc = parsedBg
  }

  for (const candidate of scene.layers) {
    if (candidate === layer) break
    if (candidate.hidden) continue
    if (candidate.kind !== 'layer' || candidate.config.type !== 'shape') continue
    const inside =
      cx >= candidate.x &&
      cx <= candidate.x + candidate.w &&
      cy >= candidate.y &&
      cy <= candidate.y + candidate.h
    if (!inside) continue

    const opacity =
      typeof candidate.opacity === 'number' && Number.isFinite(candidate.opacity)
        ? Math.min(Math.max(candidate.opacity, 0), 1)
        : 1
    if (opacity === 0) continue

    const fill = candidate.config.pattern ? candidate.config.fill2 : candidate.config.fill
    if (!fill || isTransparentColor(fill)) continue
    const parsedFill = parseHexColor(fill)
    if (!parsedFill) return null
    const layerRgba: Rgba = { ...parsedFill, a: parsedFill.a * opacity }
    if (layerRgba.a > 0) acc = compositeOver(layerRgba, acc)
  }

  return acc.a > 0 ? acc : null
}

function assertWidgetStyleContrast(
  style: WidgetStyle,
  label: string,
  sceneBg: string | null = null,
  backingSurface: Rgba | string | null = sceneBg,
): void {
  const bg = style.background
  const text = style.text
  const hasWidgetBg = Boolean(bg && !isTransparentColor(bg))
  const effectiveSurface: string | Rgba = hasWidgetBg ? bg! : (backingSurface ?? 'transparent')
  const surfaceBackdrop: string | Rgba | null = hasWidgetBg ? backingSurface : null

  if (text) {
    const ratio = contrastRatio(text, effectiveSurface, surfaceBackdrop)
    expect(ratio, `${label} text contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
  }
  if (style.variant === 'ribbon' && style.accent && text) {
    const ratio = contrastRatio(text, style.accent, backingSurface)
    expect(ratio, `${label} ribbon text/accent ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
  }
  if (
    (style.variant === 'liquid' || style.variant === 'hud' || style.variant === 'ticker') &&
    style.accent
  ) {
    const ratio = contrastRatio(style.accent, effectiveSurface, surfaceBackdrop)
    expect(ratio, `${label} ${style.variant} accent/bg ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
      4.5,
    )
  }
}

function isVisibleLayer(layer: Widget): boolean {
  if (layer.hidden === true) return false
  const opacity =
    typeof layer.opacity === 'number' && Number.isFinite(layer.opacity)
      ? Math.min(Math.max(layer.opacity, 0), 1)
      : 1
  return opacity > 0
}

function assertSceneLayerContrast(layer: Widget, scene: Scene, label: string): void {
  if (!isVisibleLayer(layer)) return
  if (layer.kind === 'layer') {
    if (layer.config.type === 'text' && layer.config.color) {
      const surface = compositedSurfaceUnder(layer, scene)
      expect(surface, `${label} missing backing surface`).not.toBeNull()
      if (surface) {
        const ratio = contrastRatio(layer.config.color, surface, null)
        expect(ratio, `${label} contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    if (layer.config.type === 'music' && layer.config.show_title !== false) {
      const textColor = layer.config.text_color ?? layer.config.color
      if (textColor) {
        const hasMusicBg = Boolean(
          layer.config.background && !isTransparentColor(layer.config.background),
        )
        const backing = compositedSurfaceUnder(layer, scene)
        const surface: string | Rgba = hasMusicBg
          ? layer.config.background!
          : (backing ?? 'transparent')
        const backdrop: Rgba | null = hasMusicBg ? backing : null
        const ratio = contrastRatio(textColor, surface, backdrop)
        expect(ratio, `${label} music contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  } else {
    const style = styleOfWidget(layer)
    if (style) {
      const backing = compositedSurfaceUnder(layer, scene)
      assertWidgetStyleContrast(style, label, scene.background, backing)
    }
  }
}

function collectDesignFontsAndFx(design: Design): {
  readonly fonts: string[]
  readonly fxPresets: string[]
} {
  const fonts: string[] = []
  const fxPresets: string[] = []

  const scanWidget = (layer: Widget): void => {
    if (layer.kind === 'layer') {
      if (layer.config.type === 'fx') fxPresets.push(layer.config.preset)
      if ((layer.config.type === 'text' || layer.config.type === 'music') && layer.config.font) {
        fonts.push(layer.config.font)
      }
      return
    }
    const style = styleOfWidget(layer)
    if (style?.font) fonts.push(style.font)
  }

  if (design.kind === 'alert') {
    for (const group of Object.values(design.content.events)) {
      for (const variation of group?.variations ?? []) {
        fonts.push(variation.look.font.family)
        fonts.push(...extractCssFontFamilies(variation.look.css))
      }
    }
  } else if (design.kind === 'scene') {
    for (const layer of design.content.layers) scanWidget(layer)
  } else if (design.kind === 'theme') {
    for (const scene of design.content.scenes) {
      for (const layer of scene.layers) scanWidget(layer)
    }
  } else if (design.kind === 'widget') {
    if (design.content.style.font) fonts.push(design.content.style.font)
  }

  return { fonts, fxPresets }
}

const packs = collectStorePacks()

describe('store-packs', () => {
  it('exports the three alert store packs with unique IDs and keeps all store packs outside BUILTINS', () => {
    const storePackIds = storePacksModule.STORE_PACKS.map((p) => p.id)
    expect(new Set(storePackIds).size).toBe(storePackIds.length)
    const themePackIds = storePacksModule.THEME_STORE_PACKS.map((p) => p.id)
    expect(new Set(themePackIds).size).toBe(themePackIds.length)
    const combinedPackIds = [...storePackIds, ...themePackIds]
    expect(new Set(combinedPackIds).size).toBe(combinedPackIds.length)

    const packIds = packs.map((p) => p.id)
    expect(new Set(packIds).size).toBe(packIds.length)
    for (const expectedId of EXPECTED_ALERT_PACK_IDS) {
      expect(storePackIds, `STORE_PACKS missing "${expectedId}"`).toContain(expectedId)
      expect(packIds).toContain(expectedId)
    }

    const builtinIds = new Set(BUILTINS.map((b) => b.id))
    const allDesignIds: string[] = []
    for (const pack of packs) {
      expect(pack.id).toMatch(/^[a-z0-9-]+$/)
      expect(pack.name.trim().length).toBeGreaterThan(0)
      expect(pack.description.trim().length).toBeGreaterThan(0)
      expect(pack.description).not.toMatch(/[—–]/)
      expect(pack.landscape).toBeDefined()
      expect(pack.vertical).toBeDefined()
      for (const design of allDesignsOf(pack)) {
        allDesignIds.push(design.id)
        expect(builtinIds.has(design.id), `${design.id} must not be in BUILTINS`).toBe(false)
        expect(design.built_in).toBe(false)
        expect(design.branded).toBe(false)
        expect(design.pro).toBe(false)
      }
    }
    expect(new Set(allDesignIds).size).toBe(allDesignIds.length)
  })

  it('passes @ferrocast/api validateDesign for both landscape and vertical layouts', () => {
    for (const pack of packs) {
      expect(pack.landscape, `${pack.id} landscape missing`).toBeDefined()
      expect(pack.vertical, `${pack.id} vertical missing`).toBeDefined()
      for (const design of allDesignsOf(pack)) {
        expect(validateDesign(design), `${pack.id} (${design.id}) invalid`).toBeNull()
      }
    }
  })

  it('provides a valid vertical layout for every pack', () => {
    for (const pack of packs) {
      expect(pack.vertical, `${pack.id} missing vertical layout`).toBeDefined()
      if (!pack.vertical || !pack.landscape) continue

      expect(pack.vertical.id).not.toBe(pack.landscape.id)
      expect(hasVerticalGeometry(pack.vertical), `${pack.id} vertical layout invalid`).toBe(true)
    }
  })

  it('uses only known bundled/design/system fonts and known fx presets', () => {
    for (const pack of packs) {
      for (const design of allDesignsOf(pack)) {
        const { fonts, fxPresets } = collectDesignFontsAndFx(design)

        for (const fontName of fonts) {
          if (CSS_GENERIC_FONTS.has(fontName)) continue
          expect(
            KNOWN_FONTS.has(fontName),
            `${pack.id} (${design.id}) uses unknown font "${fontName}"`,
          ).toBe(true)
        }

        for (const preset of fxPresets) {
          expect(
            KNOWN_FX.has(preset),
            `${pack.id} (${design.id}) uses unknown fx preset "${preset}"`,
          ).toBe(true)
        }
      }
    }
  })

  it('meets the >= 4.5:1 text contrast rule and binds alert CSS text colours via tokens', () => {
    for (const pack of packs) {
      for (const design of allDesignsOf(pack)) {
        if (design.kind === 'alert') {
          for (const [eventName, group] of Object.entries(design.content.events)) {
            for (const variation of group?.variations ?? []) {
              const { text, highlight, plate } = variation.look.colors
              const textContrast = contrastRatio(text, plate)
              const highlightContrast = contrastRatio(highlight, plate)

              expect(
                textContrast,
                `${design.id}:${eventName}:${variation.id} text contrast ${textContrast.toFixed(2)}`,
              ).toBeGreaterThanOrEqual(4.5)

              expect(
                highlightContrast,
                `${design.id}:${eventName}:${variation.id} highlight contrast ${highlightContrast.toFixed(2)}`,
              ).toBeGreaterThanOrEqual(4.5)

              const colorDecls = extractCssColorDecls(variation.look.css)
              for (const decl of colorDecls) {
                expect(
                  isValidAlertColorTokenDecl(decl),
                  `${design.id}:${eventName} CSS color must reference a renderer token without bypass fallback, found "${decl}"`,
                ).toBe(true)
              }

              expect(variation.look.css).not.toMatch(/\binfinite\b/i)
              expect(variation.look.css).not.toMatch(/backdrop-filter/i)
              expect(variation.look.css).not.toMatch(/https?:\/\//i)
            }
          }
        } else if (design.kind === 'widget') {
          assertWidgetStyleContrast(design.content.style, `${pack.id}:${design.id}`)
        } else {
          const scenes: readonly Scene[] =
            design.kind === 'theme' ? design.content.scenes : [design.content]
          for (const scene of scenes) {
            for (const layer of scene.layers) {
              assertSceneLayerContrast(layer, scene, `${design.id}:${scene.key}:${layer.id}`)
            }
          }
        }
      }

      if (isRecord(pack.tokens)) {
        const checkPair = (fg: unknown, bg: unknown, label: string): void => {
          if (typeof fg === 'string' && typeof bg === 'string') {
            expect(contrastRatio(fg, bg), `${pack.id} token ${label}`).toBeGreaterThanOrEqual(4.5)
          }
        }

        checkPair(pack.tokens['text'], pack.tokens['plate'], 'text/plate')
        checkPair(pack.tokens['text'], pack.tokens['plateTint'], 'text/plateTint')
        if (isRecord(pack.tokens['highlights'])) {
          for (const [name, hex] of Object.entries(pack.tokens['highlights'])) {
            checkPair(hex, pack.tokens['plate'], `highlights.${name}/plate`)
            checkPair(hex, pack.tokens['plateTint'], `highlights.${name}/plateTint`)
          }
        }
        if (isRecord(pack.tokens['paper'])) {
          const p = pack.tokens['paper']
          checkPair(p['text'], p['plate'], 'paper.text/paper.plate')
          checkPair(p['highlight'], p['plate'], 'paper.highlight/paper.plate')
        }
        if (isRecord(pack.tokens['ink'])) {
          const k = pack.tokens['ink']
          checkPair(k['text'], k['plate'], 'ink.text/ink.plate')
          checkPair(k['highlight'], k['plate'], 'ink.highlight/ink.plate')
        }
      }
    }
  })

  it('rejects malformed hex colours, invalid CSS token references, and uncomposited translucent surfaces', () => {
    expect(contrastRatio('#gg0000', '#000000')).toBe(0)
    expect(contrastRatio('#0g0000', '#000000')).toBe(0)
    expect(contrastRatio('#000000', '#000000', 'transparent')).toBe(1)
    expect(contrastRatio('#ffffff', '#00000080', 'invalid')).toBe(0)

    expect(isValidAlertColorTokenDecl('var(--c)')).toBe(true)
    expect(isValidAlertColorTokenDecl('var(--hl)')).toBe(true)
    expect(isValidAlertColorTokenDecl('var(--plate)')).toBe(true)
    expect(isValidAlertColorTokenDecl('var(--c, var(--ink))')).toBe(true)
    expect(isValidAlertColorTokenDecl('var(--unbound, #141029)')).toBe(false)
    expect(isValidAlertColorTokenDecl('var(--c, #141029)')).toBe(false)
    expect(isValidAlertColorTokenDecl('var(--unbound)')).toBe(false)
    expect(isValidAlertColorTokenDecl('#141029')).toBe(false)

    const textLayer: Widget = {
      id: 'txt',
      kind: 'layer',
      x: 20,
      y: 20,
      w: 200,
      h: 40,
      config: { type: 'text', text: 'Test', color: '#000000' },
    }
    const scene: Scene = {
      key: 'starting_soon',
      name: 'Test',
      width: 1920,
      height: 1080,
      background: '#ffffff',
      layers: [
        {
          id: 'plate',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 300,
          h: 100,
          config: { type: 'shape', shape: 'rect', fill: '#000000' },
        },
        {
          id: 'wash',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 300,
          h: 100,
          config: { type: 'shape', shape: 'rect', fill: '#ffffff33' },
        },
        textLayer,
      ],
    }
    const surface = compositedSurfaceUnder(textLayer, scene)
    expect(surface).not.toBeNull()
    expect(contrastRatio('#000000', surface!, null)).toBeLessThan(1.7)

    // Translucent scene background (#00000066) must not be composited twice under white text.
    const translucentScene: Scene = {
      key: 'starting_soon',
      name: 'Translucent',
      width: 1920,
      height: 1080,
      background: '#00000066',
      layers: [
        {
          id: 'white-text',
          kind: 'layer',
          x: 20,
          y: 20,
          w: 200,
          h: 40,
          config: { type: 'text', text: 'Test', color: '#ffffff' },
        },
        {
          id: 'white-music',
          kind: 'layer',
          x: 20,
          y: 80,
          w: 300,
          h: 60,
          config: { type: 'music', text_color: '#ffffff', background: 'transparent' },
        },
        {
          id: 'white-label',
          kind: 'label',
          x: 20,
          y: 160,
          w: 300,
          h: 60,
          config: {
            source: 'latest_follower',
            template: '{value}',
            theme: 'molten',
            style: { text: '#ffffff' },
          },
        },
      ],
    }
    for (const layer of translucentScene.layers) {
      expect(() => assertSceneLayerContrast(layer, translucentScene, layer.id)).toThrow()
    }

    // Transparent music and omitted-background widgets without a backing surface must check backdrop samples.
    const unbackedScene: Scene = {
      key: 'in_game',
      name: 'Unbacked',
      width: 1920,
      height: 1080,
      background: null,
      layers: [
        {
          id: 'black-music',
          kind: 'layer',
          x: 20,
          y: 20,
          w: 300,
          h: 60,
          config: { type: 'music', text_color: '#000000', background: 'transparent' },
        },
        {
          id: 'black-label',
          kind: 'label',
          x: 20,
          y: 100,
          w: 300,
          h: 60,
          config: {
            source: 'latest_follower',
            template: '{value}',
            theme: 'molten',
            style: { text: '#000000' },
          },
        },
        {
          id: 'opaque-label',
          kind: 'label',
          x: 20,
          y: 180,
          w: 300,
          h: 60,
          config: {
            source: 'latest_follower',
            template: '{value}',
            theme: 'molten',
            style: { text: '#000000', background: '#ffffff' },
          },
        },
      ],
    }
    expect(() =>
      assertSceneLayerContrast(unbackedScene.layers[0]!, unbackedScene, 'black-music'),
    ).toThrow()
    expect(() =>
      assertSceneLayerContrast(unbackedScene.layers[1]!, unbackedScene, 'black-label'),
    ).toThrow()
    expect(() =>
      assertSceneLayerContrast(unbackedScene.layers[2]!, unbackedScene, 'opaque-label'),
    ).not.toThrow()
  })

  it('covers all alert event kinds including follow, sub/resub, gift, raid, tip/superchat, member, and youtube jewels', () => {
    for (const expectedId of EXPECTED_ALERT_PACK_IDS) {
      const pack = packs.find((p) => p.id === expectedId)
      expect(pack, `Missing expected alert pack "${expectedId}"`).toBeDefined()
      if (!pack) continue

      for (const design of [pack.landscape, pack.vertical]) {
        expect(design?.kind).toBe('alert')
        if (!design || design.kind !== 'alert') continue

        for (const key of BASE_EVENT_KEYS) {
          const variations = design.content.events[key]?.variations ?? []
          expect(variations.length, `${design.id} missing event "${key}"`).toBeGreaterThan(0)
          expect(variations.some((v) => v.condition === null)).toBe(true)

          for (const variation of variations) {
            expect(variation.name).not.toMatch(/[—–]/)
            expect(variation.look.title).not.toMatch(/[—–]/)
            expect(variation.look.body).not.toMatch(/[—–]/)
          }
        }

        // No 4.0-only 'jewels' key; schema 4 only for a pack whose alert draws a Ferrocast
        // character (store catalog re-keyed 26 Dec 2026, see store-pack-copy.test.ts).
        const usesCharacter = JSON.stringify(design).includes('"kind":"graphic"')
        expect(design.schema).toBe(usesCharacter ? 4 : 1)
        expect(design.content.events.jewels).toBeUndefined()

        const bitsVariations = design.content.events.bits?.variations ?? []
        const jewelsVariation = bitsVariations.find(
          (v) => v.condition?.type === 'platform_is' && v.condition.platform === 'youtube',
        )
        expect(jewelsVariation, `${design.id} missing YouTube Jewels variation`).toBeDefined()
      }
    }
  })
})
