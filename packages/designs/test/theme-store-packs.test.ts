import {
  ANIM_IN,
  ANIM_OUT,
  BASE_EVENT_KEYS,
  FX_PRESETS,
  TEXT_ANIMS,
  isBrandLayer,
  isMotionIn,
  isMotionOut,
  isMotionText,
  previewAlert,
  validateDesign,
  type AlertDesign,
  type AlertLook,
  type LayerConfig,
  type Scene,
  type Widget,
  type WidgetStyle,
} from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../src'
import {
  NEON_PACK_ID,
  PAPER_PACK_ID,
  THEME_STORE_DESIGNS,
  THEME_STORE_PACKS,
} from '../src/store-packs'

/** Mirrors shipped bundled, Google design, and system fonts in apps/overlays/src/design/fonts.ts. */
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
  'Impact',
  'Georgia',
  'Arial Black',
  'Verdana',
  'Trebuchet MS',
  'Courier New',
  'system',
])

const CSS_GENERIC_FAMILIES = new Set<string>(['sans-serif', 'serif', 'monospace', 'system-ui'])
const KNOWN_FX_SET = new Set<string>(FX_PRESETS)
const KNOWN_ANIM_IN = new Set<string>(ANIM_IN)
const KNOWN_ANIM_OUT = new Set<string>(ANIM_OUT)
const KNOWN_TEXT_ANIM = new Set<string>(TEXT_ANIMS)
const KNOWN_LOOPS = new Set<string>(['none', 'float', 'pulse', 'shimmer'])
const REQUIRED_SCENES = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending'] as const
const EXPECTED_PACK_IDS = [NEON_PACK_ID, PAPER_PACK_ID] as const
const ALERT_COLOR_TOKENS = new Set<string>(['--c', '--hl', '--plate', '--accent', '--olc', '--ink'])

interface Rgba {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

const DEFAULT_BACKDROPS: readonly Rgba[] = [
  { r: 5, g: 7, b: 14, a: 1 },
  { r: 250, g: 248, b: 244, a: 1 },
]

function parseHex(hex: string): Rgba | null {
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
  const parsed = parseHex(clean)
  return parsed !== null && parsed.a === 0
}

function parseColorOrTransparent(value: string): Rgba | null {
  if (value.trim().toLowerCase() === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 }
  }
  return parseHex(value)
}

function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a + bg.a * (1 - fg.a)
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
    a,
  }
}

function luminance(rgb: Rgba): number {
  const toLin = (c: number): number => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * toLin(rgb.r) + 0.7152 * toLin(rgb.g) + 0.0722 * toLin(rgb.b)
}

function contrastPair(fg: Rgba, bg: Rgba): number {
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  return Number.isFinite(ratio) ? ratio : 0
}

function minContrastRatio(
  fgHex: string,
  bgColor: string | Rgba,
  baseColor: string | Rgba | null = null,
): number {
  const fg = parseColorOrTransparent(fgHex)
  const bg = typeof bgColor === 'string' ? parseColorOrTransparent(bgColor) : bgColor
  if (!fg || !bg) return 0
  if (fg.a <= 0) return 1

  // Opaque backgrounds do not depend on any backdrop beneath them.
  if (bg.a >= 1) {
    const ink = fg.a < 1 ? over(fg, bg) : fg
    return contrastPair(ink, bg)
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
      backdrops = DEFAULT_BACKDROPS.map((sample) => over(parsed, sample))
    } else {
      backdrops = [parsed]
    }
  }

  if (backdrops.length === 0) return 0
  let worst = Number.POSITIVE_INFINITY
  for (const backdrop of backdrops) {
    const surface = over(bg, backdrop)
    const ink = fg.a < 1 ? over(fg, surface) : fg
    const ratio = contrastPair(ink, surface)
    if (ratio < worst) worst = ratio
  }
  return Number.isFinite(worst) ? worst : 0
}

function extractCssColorDecls(cssText: string): string[] {
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  const re = /(?:^|[;{])\s*color\s*:\s*([^;}]+)/gi
  let m: RegExpExecArray | null = re.exec(stripped)
  while (m !== null) {
    const val = (m[1] ?? '').trim()
    if (val.length > 0) out.push(val)
    m = re.exec(stripped)
  }
  return out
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
  return fallback.length > 0 && isValidAlertColorTokenDecl(fallback)
}

function extractCssFontFamilies(cssText: string): string[] {
  const out: string[] = []
  const re = /font-family\s*:\s*([^;}]+)/gi
  let m: RegExpExecArray | null = re.exec(cssText)
  while (m !== null) {
    const decl = m[1] ?? ''
    for (const part of decl.split(',')) {
      const name = part.trim().replace(/^['"]|['"]$/g, '')
      if (name.length > 0) out.push(name)
    }
    m = re.exec(cssText)
  }
  return out
}

function styleOfWidget(w: Widget): WidgetStyle | undefined {
  if (w.kind === 'layer') return undefined
  const cfg = w.config as { style?: WidgetStyle }
  return cfg.style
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
    const ratio = minContrastRatio(text, effectiveSurface, surfaceBackdrop)
    expect(
      ratio,
      `${label} text/${hasWidgetBg ? 'background' : 'backing'} contrast (${ratio.toFixed(2)})`,
    ).toBeGreaterThanOrEqual(4.5)
  }
  if (style.variant === 'ribbon' && style.accent && text) {
    const ratio = minContrastRatio(text, style.accent, backingSurface)
    expect(
      ratio,
      `${label} ribbon text/accent contrast (${ratio.toFixed(2)})`,
    ).toBeGreaterThanOrEqual(4.5)
  }
  if (
    (style.variant === 'liquid' || style.variant === 'hud' || style.variant === 'ticker') &&
    style.accent
  ) {
    const ratio = minContrastRatio(style.accent, effectiveSurface, surfaceBackdrop)
    expect(
      ratio,
      `${label} ${style.variant} accent/bg contrast (${ratio.toFixed(2)})`,
    ).toBeGreaterThanOrEqual(4.5)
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

function visibleWebcams(scene: Scene): Widget[] {
  return scene.layers.filter(
    (l) => l.kind === 'layer' && l.config.type === 'webcam' && isVisibleLayer(l),
  )
}

function assertSceneLayerContrast(layer: Widget, scene: Scene, label: string): void {
  if (!isVisibleLayer(layer)) return
  if (layer.kind === 'layer') {
    if (layer.config.type === 'text' && layer.config.color) {
      const bg = surfaceUnder(layer, scene)
      expect(bg, `${label} missing backing surface`).not.toBeNull()
      if (bg) {
        const ratio = minContrastRatio(layer.config.color, bg, null)
        expect(ratio, `${label} text contrast (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5)
      }
    }
    if (layer.config.type === 'music' && layer.config.show_title !== false) {
      const textColor = layer.config.text_color ?? layer.config.color
      if (textColor) {
        const hasMusicBg = Boolean(
          layer.config.background && !isTransparentColor(layer.config.background),
        )
        const backing = surfaceUnder(layer, scene)
        const bg: string | Rgba = hasMusicBg ? layer.config.background! : (backing ?? 'transparent')
        const backdrop: Rgba | null = hasMusicBg ? backing : null
        const ratio = minContrastRatio(textColor, bg, backdrop)
        expect(ratio, `${label} music contrast (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5)
      }
    }
  } else {
    const style = styleOfWidget(layer)
    if (style) {
      const backing = surfaceUnder(layer, scene)
      assertWidgetStyleContrast(style, label, scene.background, backing)
    }
  }
}

function surfaceUnder(layer: Widget, scene: Scene): Rgba | null {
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
    if (candidate.kind !== 'layer') continue
    if (candidate.config.type !== 'shape') continue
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
    const parsedFill = parseHex(fill)
    if (!parsedFill) return null
    const layerRgba: Rgba = { ...parsedFill, a: parsedFill.a * opacity }
    if (layerRgba.a > 0) acc = over(layerRgba, acc)
  }
  return acc.a > 0 ? acc : null
}

function coversOpaqueWebcam(layer: Widget, cam: Widget): boolean {
  if (layer.kind !== 'layer' || !isVisibleLayer(layer)) return false
  if (layer.config.type !== 'shape' && layer.config.type !== 'fx') return false
  if (layer.config.type === 'shape') {
    if (isTransparentColor(layer.config.fill) && isTransparentColor(layer.config.fill2)) {
      return false
    }
  }
  const overlapsX = layer.x < cam.x + cam.w && layer.x + layer.w > cam.x
  const overlapsY = layer.y < cam.y + cam.h && layer.y + layer.h > cam.y
  return overlapsX && overlapsY
}

function collectLayerFontsAndFx(cfg: LayerConfig, fonts: string[], fxPresets: string[]): void {
  if (cfg.type === 'fx') fxPresets.push(cfg.preset)
  if ((cfg.type === 'text' || cfg.type === 'music') && cfg.font) fonts.push(cfg.font)
}

function checkLookMotion(look: AlertLook, label: string): void {
  const inOk = KNOWN_ANIM_IN.has(look.anim.in) || isMotionIn(look.anim.in)
  const outOk = KNOWN_ANIM_OUT.has(look.anim.out) || isMotionOut(look.anim.out)
  const textOk = KNOWN_TEXT_ANIM.has(look.anim.text) || isMotionText(look.anim.text)
  expect(inOk, `${label} unknown anim.in: ${look.anim.in}`).toBe(true)
  expect(outOk, `${label} unknown anim.out: ${look.anim.out}`).toBe(true)
  expect(textOk, `${label} unknown anim.text: ${look.anim.text}`).toBe(true)
  expect(look.anim.in_ms + look.anim.out_ms, `${label} timings exceed duration`).toBeLessThan(
    look.duration_ms,
  )
}

function checkAlertDesign(alert: AlertDesign): void {
  for (const key of BASE_EVENT_KEYS) {
    const group = alert.content.events[key]
    expect(group, `${alert.id} missing event "${key}"`).toBeDefined()
    const variations = group?.variations ?? []
    expect(variations.length, `${alert.id}.${key} variations empty`).toBeGreaterThan(0)
    expect(
      variations.filter((v) => v.condition === null),
      `${alert.id}.${key} needs one default look`,
    ).toHaveLength(1)

    for (const v of variations) {
      checkLookMotion(v.look, `${alert.id}.${key}.${v.id}`)
      expect(v.look.css).not.toMatch(/backdrop-filter/i)
      expect(v.look.css).not.toMatch(/https?:\/\//i)
      for (const decl of extractCssColorDecls(v.look.css)) {
        expect(
          isValidAlertColorTokenDecl(decl),
          `${alert.id}.${key}.${v.id} invalid CSS color token "${decl}"`,
        ).toBe(true)
      }
      const rendered = previewAlert(alert, key, { variationId: v.id })
      expect(rendered, `${alert.id}.${key}.${v.id} preview failed`).not.toBeNull()
    }
  }
}

describe('theme store-packs (Neon Grid Night & Paper Cut Spring)', () => {
  it('exports both packs with unique store ids and never registers them in BUILTINS', () => {
    const ids = THEME_STORE_PACKS.map((p) => p.id)
    expect(new Set(ids).size, 'THEME_STORE_PACKS pack ids must be unique').toBe(ids.length)
    for (const expected of EXPECTED_PACK_IDS) expect(ids).toContain(expected)

    const builtinIds = new Set(BUILTINS.map((b) => b.id))
    const designIds = THEME_STORE_DESIGNS.map((d) => d.id)
    expect(new Set(designIds).size).toBe(designIds.length)

    for (const pack of THEME_STORE_PACKS) {
      expect(pack.description.length).toBeLessThanOrEqual(200)
      expect(pack.description).not.toMatch(/[—–]/)
      for (const design of pack.designs) {
        expect(builtinIds.has(design.id), `${design.id} must not be in BUILTINS`).toBe(false)
        expect(design.id.startsWith('builtin.'), `${design.id} cannot use builtin. prefix`).toBe(
          false,
        )
        expect(design.built_in).toBe(false)
        expect(design.branded).toBe(false)
        expect(design.pro).toBe(false)
        expect(design.origin.type).toBe('import')
        expect(design.origin.from).toBe(`store:${pack.id}`)
      }
    }
  })

  it('passes the packages/api validateDesign check for landscape, vertical, alert, and widgets', () => {
    for (const pack of THEME_STORE_PACKS) {
      expect(validateDesign(pack.layouts.landscape), pack.layouts.landscape.id).toBeNull()
      expect(validateDesign(pack.layouts.vertical), pack.layouts.vertical.id).toBeNull()
      expect(validateDesign(pack.alert), pack.alert.id).toBeNull()
      for (const widget of pack.widgets) {
        expect(validateDesign(widget), widget.id).toBeNull()
      }
    }
  })

  it('provides complete landscape (1920x1080) and vertical (1080x1920) themes linked to matching alerts and widgets', () => {
    for (const pack of THEME_STORE_PACKS) {
      const { landscape, vertical } = pack.layouts
      expect(landscape.content.alert_design).toBe(pack.alert.id)
      expect(vertical.content.alert_design).toBe(pack.alert.id)

      const landscapeKeys = landscape.content.scenes.map((s) => s.key)
      const verticalKeys = vertical.content.scenes.map((s) => s.key)
      for (const req of REQUIRED_SCENES) {
        expect(landscapeKeys, `${pack.id} landscape missing ${req}`).toContain(req)
        expect(verticalKeys, `${pack.id} vertical missing ${req}`).toContain(req)
      }

      for (const scene of landscape.content.scenes) {
        expect(scene.width).toBe(1920)
        expect(scene.height).toBe(1080)
        expect(scene.layers.some(isBrandLayer)).toBe(false)
        expect(scene.layers.some((l) => l.kind !== 'layer')).toBe(true)
      }
      for (const scene of vertical.content.scenes) {
        expect(scene.width).toBe(1080)
        expect(scene.height).toBe(1920)
        expect(scene.height).toBeGreaterThan(scene.width)
        expect(scene.layers.some(isBrandLayer)).toBe(false)
        expect(scene.layers.some((l) => l.kind !== 'layer')).toBe(true)
      }

      const justChattingScenes = [
        ...landscape.content.scenes.filter((s) => s.key === 'just_chatting'),
        ...vertical.content.scenes.filter((s) => s.key === 'just_chatting'),
      ]
      for (const jc of justChattingScenes) {
        const cams = visibleWebcams(jc)
        expect(
          cams.length,
          `${pack.id}/${jc.width}x${jc.height} just_chatting needs visible webcam`,
        ).toBeGreaterThan(0)
        for (const cam of cams) {
          // Nothing opaque may cover the webcam opening.
          for (const l of jc.layers) {
            expect(
              coversOpaqueWebcam(l, cam),
              `${pack.id} layer "${l.id}" covers webcam cutout in ${jc.width}x${jc.height}`,
            ).toBe(false)
          }
        }
      }

      checkAlertDesign(pack.alert)

      const widgetKinds = new Set(pack.widgets.map((w) => w.content.widget))
      for (const expectedKind of ['goal', 'label', 'events', 'chat'] as const) {
        expect(widgetKinds, `${pack.id} missing widget kind ${expectedKind}`).toContain(
          expectedKind,
        )
      }
      for (const w of pack.widgets) {
        expect(w.content.style.brand, `${w.id} should not set brand`).toBeUndefined()
      }
    }
  })

  it('gives every Events widget enough height for its rows, so the list never spills onto text below it', () => {
    // Measured in the real overlay renderer (rows are fixed CSS px, not scaled to the box):
    // a full list is `pad + rows * row` tall; a shorter box lets the last rows overflow.
    const ROWS: Record<string, { pad: number; row: number }> = {
      stickers: { pad: 12, row: 65 },
      hud: { pad: 0, row: 43 },
    }
    for (const pack of THEME_STORE_PACKS) {
      for (const theme of [pack.layouts.landscape, pack.layouts.vertical]) {
        for (const scene of theme.content.scenes) {
          for (const l of scene.layers) {
            if (l.kind !== 'events') continue
            const cfg = l.config as { max_items?: number; style?: { variant?: string } }
            const variant = cfg.style?.variant ?? ''
            const m = ROWS[variant]
            expect(
              m,
              `${pack.id}/${scene.key} events variant "${variant}" has no row height`,
            ).toBeDefined()
            if (!m) continue
            const need = m.pad + (cfg.max_items ?? 6) * m.row
            expect(
              l.h,
              `${pack.id} ${scene.width}x${scene.height} ${scene.key}: ${cfg.max_items} events need ${need}px, box is ${l.h}px`,
            ).toBeGreaterThanOrEqual(need)
          }
        }
      }
    }
  })

  it('keeps text widgets a safe margin inside the canvas edges, so a title never sits on the edge', () => {
    const SAFE = 16
    const tight: string[] = []
    const TEXT_LAYERS = new Set(['music', 'rotator', 'text', 'countdown'])
    for (const pack of THEME_STORE_PACKS) {
      for (const theme of [pack.layouts.landscape, pack.layouts.vertical]) {
        for (const scene of theme.content.scenes) {
          for (const l of scene.layers) {
            const isText =
              l.kind === 'layer'
                ? TEXT_LAYERS.has(String((l.config as { type?: unknown }).type))
                : l.kind !== 'alerts'
            if (!isText) continue
            const where = `${pack.id} ${scene.width}x${scene.height} ${scene.key} "${l.id}"`
            const gaps = {
              left: l.x,
              top: l.y,
              right: scene.width - (l.x + l.w),
              bottom: scene.height - (l.y + l.h),
            }
            for (const [edge, gap] of Object.entries(gaps))
              if (gap < SAFE) tight.push(`${where} ${edge} edge is ${gap}px from the canvas`)
          }
        }
      }
    }
    expect(tight).toEqual([])
  })

  it('uses only known FX presets, scene motion presets, and shipped or system fonts', () => {
    for (const pack of THEME_STORE_PACKS) {
      const fonts: string[] = []
      const fxPresets: string[] = []

      for (const theme of [pack.layouts.landscape, pack.layouts.vertical]) {
        for (const scene of theme.content.scenes) {
          for (const layer of scene.layers) {
            if (layer.kind === 'layer') {
              collectLayerFontsAndFx(layer.config, fonts, fxPresets)
              if (layer.config.anim) {
                expect(KNOWN_ANIM_IN.has(layer.config.anim.in)).toBe(true)
                expect(KNOWN_LOOPS.has(layer.config.anim.loop)).toBe(true)
              }
            } else {
              const style = styleOfWidget(layer)
              if (style?.font) fonts.push(style.font)
            }
          }
        }
      }

      for (const vars of Object.values(pack.alert.content.events)) {
        for (const v of vars?.variations ?? []) {
          fonts.push(v.look.font.family)
          fonts.push(...extractCssFontFamilies(v.look.css))
        }
      }

      for (const w of pack.widgets) {
        if (w.content.style.font) fonts.push(w.content.style.font)
      }

      for (const family of fonts) {
        if (CSS_GENERIC_FAMILIES.has(family)) continue
        expect(KNOWN_FONTS.has(family), `${pack.id} uses unknown font "${family}"`).toBe(true)
      }
      for (const preset of fxPresets) {
        expect(KNOWN_FX_SET.has(preset), `${pack.id} uses unknown FX preset "${preset}"`).toBe(true)
      }
    }
  })

  it('enforces >= 4.5:1 WCAG contrast on scene text, alerts, and widgets via pack tokens', () => {
    for (const pack of THEME_STORE_PACKS) {
      for (const theme of [pack.layouts.landscape, pack.layouts.vertical]) {
        for (const scene of theme.content.scenes) {
          for (const layer of scene.layers) {
            assertSceneLayerContrast(layer, scene, `${theme.id}:${scene.key}:${layer.id}`)
          }
        }
      }

      for (const [key, group] of Object.entries(pack.alert.content.events)) {
        for (const v of group?.variations ?? []) {
          const { text, highlight, plate } = v.look.colors
          const textRatio = minContrastRatio(text, plate)
          const hlRatio = minContrastRatio(highlight, plate)
          expect(
            textRatio,
            `${pack.alert.id}:${key}:${v.id} text/plate (${textRatio.toFixed(2)})`,
          ).toBeGreaterThanOrEqual(4.5)
          expect(
            hlRatio,
            `${pack.alert.id}:${key}:${v.id} highlight/plate (${hlRatio.toFixed(2)})`,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }

      for (const w of pack.widgets) {
        assertWidgetStyleContrast(w.content.style, w.id)
      }
    }
  })

  it('validates contrast, transparency, webcam overlap, and layering helpers accurately', () => {
    // Reject malformed hex digits instead of letting NaN leave worst at Infinity.
    expect(minContrastRatio('#gg0000', '#000000')).toBe(0)
    expect(minContrastRatio('#0g0000', '#000000')).toBe(0)

    // Opaque pairs are measured directly; transparent scenes use default samples; bad backdrops fail.
    expect(minContrastRatio('#000000', '#000000', 'transparent')).toBe(1)
    expect(minContrastRatio('#ffffff', '#000000', 'transparent')).toBe(21)
    expect(minContrastRatio('#000000', '#00000080', 'transparent')).toBeLessThan(4.5)
    expect(minContrastRatio('#ffffff', '#00000080', 'not-a-color')).toBe(0)

    // Transparent and omitted embedded widget backgrounds must check against backing or default samples.
    expect(() =>
      assertWidgetStyleContrast({ text: '#000000', background: 'transparent' }, 'w', '#000000'),
    ).toThrow()
    expect(() => assertWidgetStyleContrast({ text: '#000000' }, 'w', null, null)).toThrow()
    expect(() =>
      assertWidgetStyleContrast({ text: '#000000', background: '#ffffff' }, 'w', '#000000'),
    ).not.toThrow()

    // Hidden or zero-opacity webcams do not count as a visible webcam in Just Chatting.
    const camHidden: Widget = {
      id: 'cam-hidden',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 300,
      hidden: true,
      config: { type: 'webcam' },
    }
    const camZeroOpacity: Widget = {
      id: 'cam-zero',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 300,
      opacity: 0,
      config: { type: 'webcam' },
    }
    expect(
      visibleWebcams({
        key: 'just_chatting',
        name: 'Just chatting',
        width: 1920,
        height: 1080,
        background: null,
        layers: [camHidden, camZeroOpacity],
      }),
    ).toEqual([])

    // Webcam overlap check allows transparent fills and still blocks opaque ones.
    const cam: Widget = {
      id: 'cam',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 300,
      config: { type: 'webcam' },
    }
    const transparentRect: Widget = {
      id: 'mat',
      kind: 'layer',
      x: 80,
      y: 80,
      w: 440,
      h: 340,
      config: {
        type: 'shape',
        shape: 'rect',
        fill: 'transparent',
        stroke: '#ffffff',
        stroke_width: 2,
      },
    }
    const zeroAlphaRect: Widget = {
      id: 'mat-rgba',
      kind: 'layer',
      x: 80,
      y: 80,
      w: 440,
      h: 340,
      config: { type: 'shape', shape: 'rect', fill: '#ffffff00' },
    }
    const opaqueRect: Widget = {
      id: 'blocker',
      kind: 'layer',
      x: 120,
      y: 120,
      w: 200,
      h: 200,
      config: { type: 'shape', shape: 'rect', fill: '#000000' },
    }
    expect(coversOpaqueWebcam(transparentRect, cam)).toBe(false)
    expect(coversOpaqueWebcam(zeroAlphaRect, cam)).toBe(false)
    expect(coversOpaqueWebcam(opaqueRect, cam)).toBe(true)

    // Translucent shape over opaque plate composites in layer order (#ffffff33 over #000000 => #333333).
    const textLayer: Widget = {
      id: 't',
      kind: 'layer',
      x: 20,
      y: 20,
      w: 300,
      h: 60,
      config: { type: 'text', text: 'Hello', color: '#000000' },
    }
    const layeredScene: Scene = {
      key: 'starting_soon',
      name: 'Layered',
      width: 1920,
      height: 1080,
      background: '#ffffff',
      layers: [
        {
          id: 'black-plate',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 400,
          h: 120,
          config: { type: 'shape', shape: 'rect', fill: '#000000' },
        },
        {
          id: 'white-wash',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 400,
          h: 120,
          config: { type: 'shape', shape: 'rect', fill: '#ffffff33' },
        },
        textLayer,
      ],
    }
    const backing = surfaceUnder(textLayer, layeredScene)
    expect(backing).not.toBeNull()
    const ratio = minContrastRatio('#000000', backing!, null)
    expect(ratio).toBeLessThan(1.7)

    // Translucent scene background (#00000066) must not be composited twice under white text (~3.07:1 on light sample).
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
          w: 300,
          h: 60,
          config: { type: 'text', text: 'Hello', color: '#ffffff' },
        },
        {
          id: 'white-music',
          kind: 'layer',
          x: 20,
          y: 100,
          w: 400,
          h: 80,
          config: { type: 'music', text_color: '#ffffff', background: 'transparent' },
        },
        {
          id: 'white-label',
          kind: 'label',
          x: 20,
          y: 200,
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
    for (const l of translucentScene.layers) {
      expect(() => assertSceneLayerContrast(l, translucentScene, l.id)).toThrow()
    }

    // Transparent music / omitted-background widgets without any backing surface must check default backdrops.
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
          w: 400,
          h: 80,
          config: { type: 'music', text_color: '#000000', background: 'transparent' },
        },
        {
          id: 'black-label',
          kind: 'label',
          x: 20,
          y: 120,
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
          id: 'opaque-music',
          kind: 'layer',
          x: 20,
          y: 220,
          w: 400,
          h: 80,
          config: { type: 'music', text_color: '#000000', background: '#ffffff' },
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
      assertSceneLayerContrast(unbackedScene.layers[2]!, unbackedScene, 'opaque-music'),
    ).not.toThrow()
  })
})
