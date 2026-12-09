import {
  DEFAULT_THEME,
  buildFerrodesignArchive,
  isBrandLayer,
  isColor,
  requiredDesignSchema,
  validateDesign,
  validateWidgetStyle,
  type Scene,
  type ThemeDesign,
  type Widget,
  type WidgetDesign,
} from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  BUILTINS,
  DEFAULT_ALERT_ID,
  MAIN_SCENE_STYLED_KINDS,
  WIDGET_THEME_STYLE_OPTIONS,
  applyUserWidgetDesign,
  applyWidgetStylePatch,
  applyWidgetStyleToAll,
  applyWidgetThemeStyleOption,
  buildWidgetThemeDesign,
  builtin,
  formatWidgetStyleColor,
  inspectWidgetStyle,
  normalizeWidgetThemeId,
  parseWidgetStyleColor,
  resetWidgetStyleToTheme,
  resolveWidgetStyle,
  resolveWidgetStyleValues,
  sanitizeWidgetStyle,
  sceneWidgetThemeStyleId,
  widgetStyleSupportsGoalBar,
  widgetStyleSupportsTitleValue,
  widgetStyleSupportsUppercase,
  widgetStyleUsesAccent,
  widgetStyleUsesMuted,
  widgetThemeStyleId,
} from '../src'
import type { MainSceneStyledKind, WidgetThemeId } from '../src/widget-themes'

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const TEST_BACKDROPS: readonly { name: string; rgba: Rgba }[] = [
  { name: 'dark-night', rgba: { r: 5, g: 8, b: 17, a: 1 } },
  { name: 'mixed-arena', rgba: { r: 58, g: 73, b: 109, a: 1 } },
  { name: 'bright-snow', rgba: { r: 244, g: 248, b: 252, a: 1 } },
  { name: 'pure-white', rgba: { r: 255, g: 255, b: 255, a: 1 } },
]

function parseHex(hex: string): Rgba {
  const clean = hex.trim().toLowerCase().slice(1)
  const full =
    clean.length === 3 || clean.length === 4
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
    a: full.length === 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1,
  }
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
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b)
}

function contrastRatio(fgHex: string, bgHex: string, backdrop: Rgba): number {
  const bg = over(parseHex(bgHex), backdrop)
  const fg = over(parseHex(fgHex), bg)
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function surfaceUnder(layer: Widget, scene: Scene, backdrop: Rgba): Rgba {
  const cx = layer.x + layer.w / 2
  const cy = layer.y + layer.h / 2
  let acc: Rgba =
    scene.background && scene.background !== 'transparent'
      ? over(parseHex(scene.background), backdrop)
      : backdrop
  for (const candidate of scene.layers) {
    if (candidate === layer) break
    if (candidate.hidden || candidate.kind !== 'layer' || candidate.config.type !== 'shape') {
      continue
    }
    const inside =
      cx >= candidate.x &&
      cx <= candidate.x + candidate.w &&
      cy >= candidate.y &&
      cy <= candidate.y + candidate.h
    if (!inside) continue
    const fill = candidate.config.pattern ? candidate.config.fill2 : candidate.config.fill
    if (!fill || fill === 'transparent') continue
    acc = over(parseHex(fill), acc)
  }
  return acc
}

const EXPECTED = [
  { id: 'builtin.clean-glass', name: 'Clean glass', variant: 'clean_glass', baseTheme: 'daylight' },
  {
    id: 'builtin.solid-minimal',
    name: 'Solid minimal',
    variant: 'solid_minimal',
    baseTheme: 'molten',
  },
  {
    id: 'builtin.bold-streamer',
    name: 'Bold streamer',
    variant: 'bold_streamer',
    baseTheme: 'molten',
  },
] as const

describe('Main-scene built-in widget theme styles (Clean glass, Solid minimal, Bold streamer)', () => {
  it('registers all three themes in BUILTINS matching cloud-store builtins-export format', () => {
    for (const item of EXPECTED) {
      const design = BUILTINS.find((d): d is ThemeDesign => d.id === item.id && d.kind === 'theme')
      expect(design, item.id).toBeDefined()
      expect(design!.name).toBe(item.name)
      expect(design!.built_in).toBe(true)
      expect(design!.branded).toBe(true)
      expect(design!.pro).toBe(false)
      expect(design!.origin.type).toBe('built_in')
      expect(design!.description.length).toBeLessThanOrEqual(200)
      expect(design!.description).not.toMatch(/[<>—–]/)
      expect(design!.content.alert_design).toBe(DEFAULT_ALERT_ID)
      expect(validateDesign(design!)).toBeNull()

      // Every main-scene widget kind is present with a valid styled variant on In game & Just chatting
      const inGame = design!.content.scenes.find((s) => s.key === 'in_game')!
      expect(inGame).toBeDefined()
      for (const kind of MAIN_SCENE_STYLED_KINDS) {
        const w = inGame.layers.find((l) => l.kind === kind)
        expect(w, `${item.id}/in_game:${kind}`).toBeDefined()
        if (w && w.kind !== 'layer') {
          expect(w.config.style?.variant).toBe(item.variant)
          if (w.config.style?.background) {
            expect(isColor(w.config.style.background)).toBe(true)
          }
          if (w.config.style?.accent) {
            expect(isColor(w.config.style.accent)).toBe(true)
          }
        }
      }

      // Export to .ferrodesign archive matches builtins-export.ts requirements cleanly
      const exportedLike = { ...design!, built_in: false }
      const minSchema = requiredDesignSchema(exportedLike)
      expect(minSchema).toBeGreaterThanOrEqual(1)
      const archive = buildFerrodesignArchive({
        name: design!.name,
        kind: design!.kind,
        designs: [design!],
        appVersion: '4.1.2',
        createdAt: 0,
        preserveIds: true,
        media: [],
      })
      const archivedDesign = archive.designs[0]!
      expect(archivedDesign.id).toBe(design!.id)
      expect(archivedDesign.built_in).toBe(false)
      expect(archivedDesign.branded).toBe(false)
      expect(validateDesign(archivedDesign)).toBeNull()
    }
    expect(builtin('builtin.clean-glass')?.name).toBe('Clean glass')
  })

  it('matches approved mockup polarity and clears >= 4.5:1 contrast over bright and dark backdrops', () => {
    const cleanGlass = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.clean-glass')!
    const solidMinimal = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.solid-minimal')!
    const boldStreamer = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.bold-streamer')!

    // Clean glass is light frosted glass (#f8fafc card, dark #0f172a ink, daylight baseTheme)
    expect(cleanGlass.baseTheme).toBe('daylight')
    expect(luminance(parseHex(cleanGlass.styles.goal.background!))).toBeGreaterThan(0.8)
    expect(luminance(parseHex(cleanGlass.styles.goal.text!))).toBeLessThan(0.05)

    // Solid minimal is flat matte dark (#11141a card, light ink, molten baseTheme)
    expect(solidMinimal.baseTheme).toBe('molten')
    expect(luminance(parseHex(solidMinimal.styles.goal.background!))).toBeLessThan(0.05)
    expect(luminance(parseHex(solidMinimal.styles.goal.text!))).toBeGreaterThan(0.8)

    // Bold streamer is obsidian dark with orange accent and hairline borders (not bold borders)
    expect(boldStreamer.baseTheme).toBe('molten')
    expect(luminance(parseHex(boldStreamer.styles.goal.background!))).toBeLessThan(0.05)
    const boldDesc = builtin('builtin.bold-streamer')?.description ?? ''
    expect(boldDesc.toLowerCase()).not.toContain('bold borders')
    expect(boldDesc.toLowerCase()).toContain('hairline borders')

    for (const opt of WIDGET_THEME_STYLE_OPTIONS) {
      for (const kind of MAIN_SCENE_STYLED_KINDS as ReadonlySet<MainSceneStyledKind>) {
        const s = opt.styles[kind]
        for (const backdrop of TEST_BACKDROPS) {
          const textRatio = contrastRatio(s.text!, s.background!, backdrop.rgba)
          expect(
            textRatio,
            `${opt.id}/${kind} text contrast over ${backdrop.name} (${textRatio.toFixed(2)})`,
          ).toBeGreaterThanOrEqual(4.5)
          if (s.muted) {
            const mutedRatio = contrastRatio(s.muted, s.background!, backdrop.rgba)
            expect(
              mutedRatio,
              `${opt.id}/${kind} muted contrast over ${backdrop.name} (${mutedRatio.toFixed(2)})`,
            ).toBeGreaterThanOrEqual(4.5)
          }
          if (s.accent) {
            const accentRatio = contrastRatio(s.accent, s.background!, backdrop.rgba)
            expect(
              accentRatio,
              `${opt.id}/${kind} accent contrast over ${backdrop.name} (${accentRatio.toFixed(2)})`,
            ).toBeGreaterThanOrEqual(4.5)
          }
        }
      }
    }

    // Check every scene's text/rotator/brand layers across all three built-in themes against bright + dark backdrops
    for (const item of EXPECTED) {
      const design = BUILTINS.find((d): d is ThemeDesign => d.id === item.id && d.kind === 'theme')!
      for (const scene of design.content.scenes) {
        for (const layer of scene.layers) {
          if (layer.kind !== 'layer') continue
          if (layer.config.type === 'text' && layer.config.color) {
            for (const backdrop of TEST_BACKDROPS) {
              const bg = surfaceUnder(layer, scene, backdrop.rgba)
              const fg = over(parseHex(layer.config.color), bg)
              const l1 = luminance(fg)
              const l2 = luminance(bg)
              const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
              expect(
                ratio,
                `${item.id}/${scene.key}/${layer.id} text over ${backdrop.name} (${ratio.toFixed(2)})`,
              ).toBeGreaterThanOrEqual(4.5)
            }
          }
          if (isBrandLayer(layer) && 'color' in layer.config && layer.config.color) {
            for (const backdrop of TEST_BACKDROPS) {
              const bg = surfaceUnder(layer, scene, backdrop.rgba)
              const fg = over(parseHex(layer.config.color), bg)
              const l1 = luminance(fg)
              const l2 = luminance(bg)
              const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
              expect(
                ratio,
                `${item.id}/${scene.key}/${layer.id} brand over ${backdrop.name} (${ratio.toFixed(2)})`,
              ).toBeGreaterThanOrEqual(3)
            }
          }
        }
      }
    }
  })

  it('applies Clean glass, Solid minimal, Bold streamer and resets back to default molten cleanly', () => {
    expect(WIDGET_THEME_STYLE_OPTIONS.map((o) => o.name)).toEqual([
      'Clean glass',
      'Solid minimal',
      'Bold streamer',
    ])

    const sampleWidgets: Widget[] = [
      {
        id: 'v1',
        kind: 'viewers',
        x: 40,
        y: 40,
        w: 240,
        h: 48,
        config: { platforms: ['twitch', 'youtube'], theme: DEFAULT_THEME },
      },
      {
        id: 'g1',
        kind: 'goal',
        x: 40,
        y: 100,
        w: 460,
        h: 108,
        config: { goal_id: 'g-main', theme: DEFAULT_THEME },
      },
      {
        id: 'l1',
        kind: 'label',
        x: 40,
        y: 220,
        w: 420,
        h: 56,
        config: { source: 'latest_follower', template: 'Latest: {value}', theme: DEFAULT_THEME },
      },
      {
        id: 'c1',
        kind: 'chat',
        x: 40,
        y: 300,
        w: 400,
        h: 400,
        config: {
          platforms: [],
          max_messages: 20,
          fade_after_s: null,
          show_badges: true,
          show_platform: true,
          hide_commands: true,
          hide_bots: true,
          font_size: 20,
          theme: DEFAULT_THEME,
        },
      },
      {
        id: 'e1',
        kind: 'events',
        x: 40,
        y: 720,
        w: 400,
        h: 240,
        config: { kinds: ['follow', 'subscription'], max_items: 5, theme: DEFAULT_THEME },
      },
    ]

    expect(sceneWidgetThemeStyleId(sampleWidgets)).toBe('')

    for (const item of EXPECTED) {
      const themed = sampleWidgets.map((w) => applyWidgetThemeStyleOption(w, item.id))
      expect(sceneWidgetThemeStyleId(themed)).toBe(item.id)
      for (const w of themed) {
        expect(widgetThemeStyleId(w)).toBe(item.id)
        if (w.kind !== 'layer') {
          expect(w.config.theme).toBe(item.baseTheme)
          expect(w.config.style).toEqual({ variant: item.variant })
        }
      }
      // Preserves existing widget configuration values
      expect((themed[1] as Extract<Widget, { kind: 'goal' }>).config.goal_id).toBe('g-main')
      expect((themed[2] as Extract<Widget, { kind: 'label' }>).config.source).toBe(
        'latest_follower',
      )

      const reset = themed.map((w) => applyWidgetThemeStyleOption(w, ''))
      expect(sceneWidgetThemeStyleId(reset)).toBe('')
      for (const w of reset) {
        if (w.kind !== 'layer') {
          expect(w.config.theme).toBe('molten')
          expect(w.config.style).toBeUndefined()
        }
      }
    }
  })

  it('returns "mixed" when styleable widgets disagree and strips design_id/branded metadata when restyling', () => {
    const goal: Widget = {
      id: 'g1',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: {
        goal_id: 'g1',
        theme: 'molten',
        design_id: 'builtin.some-widget',
        branded: true,
        style: { variant: 'segments', accent: '#ffa424', background: '#101216' },
      } as never,
    }
    const label: Widget = {
      id: 'l1',
      kind: 'label',
      x: 40,
      y: 160,
      w: 420,
      h: 56,
      config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
    }

    const oneStyled = [applyWidgetThemeStyleOption(goal, 'builtin.clean-glass'), label]
    expect(sceneWidgetThemeStyleId(oneStyled)).toBe('mixed')

    const twoDiffering = [
      applyWidgetThemeStyleOption(goal, 'builtin.clean-glass'),
      applyWidgetThemeStyleOption(label, 'builtin.solid-minimal'),
    ]
    expect(sceneWidgetThemeStyleId(twoDiffering)).toBe('mixed')

    const strippedOnApply = applyWidgetThemeStyleOption(goal, 'builtin.clean-glass')
    expect((strippedOnApply.config as unknown as Record<string, unknown>).design_id).toBeUndefined()
    expect((strippedOnApply.config as unknown as Record<string, unknown>).branded).toBeUndefined()

    const strippedOnReset = applyWidgetThemeStyleOption(goal, '')
    expect((strippedOnReset.config as unknown as Record<string, unknown>).design_id).toBeUndefined()
    expect((strippedOnReset.config as unknown as Record<string, unknown>).branded).toBeUndefined()
    expect((strippedOnReset.config as { style?: unknown }).style).toBeUndefined()
  })

  it('parses and formats engine-valid hex colours with alpha and clamps invalid fields', () => {
    expect(formatWidgetStyleColor('#33D4FF', 100)).toBe('#33d4ff')
    expect(formatWidgetStyleColor('0369a1', 50)).toBe('#0369a180')
    expect(formatWidgetStyleColor('#fff', 0)).toBe('#ffffff00')
    expect(formatWidgetStyleColor('not-a-color', 100)).toBeNull()

    expect(parseWidgetStyleColor('#f8fafce6')).toEqual({
      hex: '#f8fafc',
      opacity: 90,
      isTransparent: false,
    })
    expect(parseWidgetStyleColor('transparent')).toEqual({
      hex: '#000000',
      opacity: 0,
      isTransparent: true,
    })

    const sanitized = sanitizeWidgetStyle({
      variant: 'clean_glass',
      font: '  Hanken Grotesk  ',
      text: '#0F172A',
      accent: 'rgb(1, 2, 3)' as unknown as string,
      background: '#11141aed',
      radius: 99,
      font_size: 4,
      uppercase: true,
      brand: 'corner',
    })
    expect(sanitized).toEqual({
      variant: 'clean_glass',
      font: 'Hanken Grotesk',
      text: '#0f172a',
      background: '#11141aed',
      radius: 64,
      font_size: 8,
      uppercase: true,
      brand: 'corner',
    })
    expect(validateWidgetStyle(sanitized)).toBeNull()
  })

  it('detects Custom edits while keeping variant, resets cleanly, matches user themes, and skips locked widgets on apply-to-all', () => {
    const goal: Widget = {
      id: 'g1',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 460,
      h: 108,
      config: { goal_id: 'g1', theme: 'molten' },
    }
    const labelLocked: Widget = {
      id: 'l1',
      kind: 'label',
      locked: true,
      x: 40,
      y: 160,
      w: 420,
      h: 56,
      config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
    }
    const chat: Widget = {
      id: 'c1',
      kind: 'chat',
      x: 40,
      y: 230,
      w: 420,
      h: 220,
      config: {
        platforms: ['twitch'],
        max_messages: 6,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: false,
        hide_bots: false,
        font_size: 22,
        theme: 'molten',
      },
    }
    const alerts: Widget = {
      id: 'a1',
      kind: 'alerts',
      x: 500,
      y: 40,
      w: 400,
      h: 220,
      config: { rule_ids: null, theme: 'molten' },
    }

    const glassGoal = applyWidgetThemeStyleOption(goal, 'builtin.clean-glass')
    expect(inspectWidgetStyle(glassGoal).selection).toBe('builtin.clean-glass')
    expect(inspectWidgetStyle(glassGoal).customized).toBe(false)

    const customGoal = applyWidgetStylePatch(glassGoal, {
      accent: '#f26b1d',
      font_size: 28,
      uppercase: true,
      radius: 24,
    })
    expect((customGoal.config as { style?: { variant?: string } }).style?.variant).toBe(
      'clean_glass',
    )
    expect(inspectWidgetStyle(customGoal)).toMatchObject({
      selection: 'custom',
      customized: true,
    })
    expect(resolveWidgetStyleValues(customGoal)).toMatchObject({
      accent: '#f26b1d',
      font_size: 28,
      uppercase: true,
      radius: 24,
    })

    // Untouched customGoal without design_id stays Custom (never inferred by comparing overrides)
    const savedTheme: WidgetDesign = {
      ...buildWidgetThemeDesign('Warm glass', customGoal),
      id: 'user.warm-glass',
      content: {
        ...buildWidgetThemeDesign('Warm glass', customGoal).content,
        style: structuredClone((customGoal.config as { style?: unknown }).style) as never,
      },
    }
    expect(validateDesign(buildWidgetThemeDesign('Warm glass', customGoal))).toBeNull()
    expect(inspectWidgetStyle(customGoal, [savedTheme]).selection).toBe('custom')
    expect(inspectWidgetStyle(customGoal, [savedTheme]).customized).toBe(true)

    // Applying a saved theme sets config.design_id and selects it ONLY on that widget
    const revertedUserGoal = applyUserWidgetDesign(goal, savedTheme)
    expect((revertedUserGoal.config as { design_id?: string }).design_id).toBe('user.warm-glass')
    expect(inspectWidgetStyle(revertedUserGoal, [savedTheme]).selection).toBe(
      'design:user.warm-glass',
    )
    expect(inspectWidgetStyle(revertedUserGoal, [savedTheme]).customized).toBe(false)

    // Untouched widgets of any kind are never hijacked by saved themes (even with Goal-only or empty overrides)
    const goalOnlySaved: WidgetDesign = {
      ...buildWidgetThemeDesign(
        'Green goal',
        applyWidgetStylePatch(goal, { bar_height: 24, accent: '#10b981' }),
      ),
      id: 'user.green-goal',
    }
    const emptySaved: WidgetDesign = {
      ...buildWidgetThemeDesign('Plain molten', goal),
      id: 'user.plain-molten',
    }
    expect(inspectWidgetStyle(goal, [goalOnlySaved, emptySaved]).selection).toBe('')
    expect(inspectWidgetStyle(chat, [goalOnlySaved, emptySaved]).selection).toBe('')
    expect(inspectWidgetStyle(labelLocked, [goalOnlySaved, emptySaved]).selection).toBe('')

    // Editing a user-themed widget clears design_id and reverts to Custom
    const editedUserGoal = applyWidgetStylePatch(revertedUserGoal, { border_width: 3 })
    expect((editedUserGoal.config as { design_id?: string }).design_id).toBeUndefined()
    expect(inspectWidgetStyle(editedUserGoal, [savedTheme]).selection).toBe('custom')
    expect(inspectWidgetStyle(editedUserGoal, [savedTheme]).customized).toBe(true)

    const resetGoal = resetWidgetStyleToTheme(customGoal)
    expect(inspectWidgetStyle(resetGoal).selection).toBe('builtin.clean-glass')
    expect(inspectWidgetStyle(resetGoal).customized).toBe(false)

    // Apply to all copies style onto unlocked styleable widgets, skips locked & non-styleable
    const allApplied = applyWidgetStyleToAll([customGoal, labelLocked, chat, alerts], customGoal)
    expect(allApplied[1]).toBe(labelLocked)
    expect(allApplied[3]).toBe(alerts)
    const styledChat = allApplied[2]!
    expect(
      (styledChat.config as { theme?: string; style?: { accent?: string; brand?: unknown } }).theme,
    ).toBe('daylight')
    expect((styledChat.config as { style?: { accent?: string } }).style?.accent).toBe('#f26b1d')
    expect(validateWidgetStyle((styledChat.config as { style?: unknown }).style)).toBeNull()
  })

  it('keeps overrides sparse, keeps Text & Muted independent, preserves Look on reset, and restores Look + variant + overrides from My themes', () => {
    const arcadeGoal: Widget = {
      id: 'g-arc',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 440,
      h: 112,
      config: {
        goal_id: 'g1',
        theme: 'arcade',
        design_id: 'builtin.some',
        branded: true,
        style: { brand: 'corner' },
      } as never,
    }

    // 1. Changing Text writes ONLY text; Muted stays Look's muted; stale brand stripped
    const textEdited = applyWidgetStylePatch(arcadeGoal, { text: '#10b981' })
    expect((textEdited.config as { style?: unknown }).style).toEqual({ text: '#10b981' })
    expect((textEdited.config as { design_id?: unknown }).design_id).toBeUndefined()
    expect((textEdited.config as { branded?: unknown }).branded).toBeUndefined()
    expect(resolveWidgetStyleValues(textEdited)).toMatchObject({
      text: '#10b981',
      title_color: '#10b981',
      muted: '#c3c9d4',
      value_color: '#c3c9d4',
      accent: '#ffa424',
      uppercase: true,
    })

    // 2. Toggling ALL CAPS off -> on on Arcade removes uppercase override and clears Custom
    const capsOff = applyWidgetStylePatch(arcadeGoal, { uppercase: false })
    expect((capsOff.config as { style?: unknown }).style).toEqual({ uppercase: false })
    expect(inspectWidgetStyle(capsOff).customized).toBe(true)
    const capsBackOn = applyWidgetStylePatch(capsOff, { uppercase: true })
    expect((capsBackOn.config as { style?: unknown }).style).toBeUndefined()
    expect(inspectWidgetStyle(capsBackOn).customized).toBe(false)

    // 3. Reset deletes override keys ONLY, preserving Look ('arcade') and variant
    const customArcadeGlass = applyWidgetStylePatch(
      {
        ...arcadeGoal,
        config: { goal_id: 'g1', theme: 'arcade', style: { variant: 'clean_glass' } },
      },
      { accent: '#f26b1d', bar_height: 22 },
    )
    const resetGlass = resetWidgetStyleToTheme(customArcadeGlass)
    expect((resetGlass.config as { theme?: string }).theme).toBe('arcade')
    expect((resetGlass.config as { style?: unknown }).style).toEqual({ variant: 'clean_glass' })
    expect(inspectWidgetStyle(resetGlass)).toMatchObject({
      selection: 'builtin.clean-glass',
      customized: false,
      hasOverrides: false,
    })

    const resetDefaultArcade = resetWidgetStyleToTheme(textEdited)
    expect((resetDefaultArcade.config as { theme?: string }).theme).toBe('arcade')
    expect((resetDefaultArcade.config as { style?: unknown }).style).toBeUndefined()

    // 4. Save as my theme stores Look + variant + sparse overrides (and emoji-safe 60-char trim)
    const emojiName = `${'🔥'.repeat(59)}🎉🚀`
    const saved = buildWidgetThemeDesign(emojiName, customArcadeGlass)
    expect(Array.from(saved.name).length).toBe(60)
    expect(saved.content.config).toEqual({ goal_id: 'g1', theme: 'arcade' })
    expect(saved.content.style).toEqual({
      variant: 'clean_glass',
      accent: '#f26b1d',
      bar_height: 22,
    })
    expect(validateDesign(saved)).toBeNull()

    // Applying saved theme to a Molten Chat restores Look ('arcade'), variant ('clean_glass'),
    // and applicable overrides (accent '#f26b1d'), stripping Goal-only bar_height
    const moltenChat: Widget = {
      id: 'c-molten',
      kind: 'chat',
      x: 40,
      y: 200,
      w: 400,
      h: 320,
      config: {
        platforms: ['twitch'],
        max_messages: 20,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: true,
        hide_bots: true,
        font_size: 26,
        theme: 'molten',
      },
    }
    const restoredChat = applyUserWidgetDesign(moltenChat, { ...saved, id: 'user.arcade-glass' })
    expect((restoredChat.config as { theme?: string }).theme).toBe('arcade')
    expect((restoredChat.config as { style?: unknown }).style).toEqual({
      variant: 'clean_glass',
      accent: '#f26b1d',
    })
    expect(inspectWidgetStyle(restoredChat, [{ ...saved, id: 'user.arcade-glass' }])).toMatchObject(
      {
        selection: 'design:user.arcade-glass',
        customized: false,
      },
    )

    // 5. Apply to all from unmodified Clean glass never marks untouched widgets Custom and keeps per-kind radii
    const cleanGlassGoal = applyWidgetThemeStyleOption(arcadeGoal, 'builtin.clean-glass')
    const plainViewers: Widget = {
      id: 'v1',
      kind: 'viewers',
      x: 40,
      y: 40,
      w: 220,
      h: 52,
      config: { platforms: ['twitch'], theme: 'molten' },
    }
    const appliedFromPreset = applyWidgetStyleToAll([cleanGlassGoal, plainViewers], cleanGlassGoal)
    expect((appliedFromPreset[1]!.config as { style?: unknown }).style).toEqual({
      variant: 'clean_glass',
    })
    expect(inspectWidgetStyle(appliedFromPreset[1]!).customized).toBe(false)
    expect(resolveWidgetStyleValues(appliedFromPreset[1]!).radius).toBe(32)

    // Apply to all with Goal-only overrides does NOT mark Viewers Custom
    const goalOnlyBar = applyWidgetStylePatch(cleanGlassGoal, { bar_height: 24, track: '#112233' })
    const appliedGoalOnly = applyWidgetStyleToAll([goalOnlyBar, plainViewers], goalOnlyBar)
    expect((appliedGoalOnly[1]!.config as { style?: unknown }).style).toEqual({
      variant: 'clean_glass',
    })
    expect(inspectWidgetStyle(appliedGoalOnly[1]!).customized).toBe(false)
  })

  it('sanitizes and resolves all new extended fields within engine bounds and enforces per-kind visibility rules', () => {
    const sanitized = sanitizeWidgetStyle({
      bar_height: 99,
      border_width: -3,
      border: '#33D4FF',
      shadow: 'strong',
      shadow_color: '#00000080',
      outline_width: 9,
      outline: '#ffffff',
      title_font: 'Space Grotesk',
      title_color: '#EEF0F4',
      title_size: 4,
      value_font: 'JetBrains Mono',
      value_color: '#FFA424',
      value_size: 200,
      enter: 'slide_up',
      exit: 'pop',
      anim_ms: 50,
    })
    expect(sanitized).toEqual({
      bar_height: 40,
      border_width: 0,
      border: '#33d4ff',
      shadow: 'strong',
      shadow_color: '#00000080',
      outline_width: 4,
      outline: '#ffffff',
      title_font: 'Space Grotesk',
      title_color: '#eef0f4',
      title_size: 8,
      value_font: 'JetBrains Mono',
      value_color: '#ffa424',
      value_size: 120,
      enter: 'slide_up',
      exit: 'pop',
      anim_ms: 100,
    })
    expect(validateWidgetStyle(sanitized)).toBeNull()

    // Resolver Goal bar fills per Look on Default
    const looks: readonly WidgetThemeId[] = ['molten', 'daylight', 'arcade', 'minimal', 'sticker']
    const expectedGoalFill: Record<WidgetThemeId, string> = {
      molten: '#ffa424',
      daylight: '#b86600',
      arcade: '#ffa424',
      minimal: '#ffffff',
      sticker: '#b86600',
    }
    for (const look of looks) {
      expect(resolveWidgetStyle('goal', look).accent).toBe(expectedGoalFill[look])
      expect(resolveWidgetStyle('goal', look).font_size).toBe(22)
    }

    // Per-kind visibility helpers
    expect(widgetStyleSupportsGoalBar('goal')).toBe(true)
    expect(widgetStyleSupportsGoalBar('chat')).toBe(false)
    expect(widgetStyleSupportsTitleValue('goal')).toBe(true)
    expect(widgetStyleSupportsTitleValue('label')).toBe(false)
    expect(widgetStyleSupportsUppercase('viewers')).toBe(false)
    expect(widgetStyleSupportsUppercase('goal')).toBe(true)
    expect(widgetStyleUsesMuted('goal')).toBe(true)
    expect(widgetStyleUsesMuted('events')).toBe(true)
    expect(widgetStyleUsesMuted('label')).toBe(false)
    expect(widgetStyleUsesMuted('viewers')).toBe(false)
    expect(widgetStyleUsesMuted('chat')).toBe(false)
    expect(widgetStyleUsesMuted('chat', 'terminal')).toBe(true)
    expect(widgetStyleUsesAccent('goal')).toBe(true)
    expect(widgetStyleUsesAccent('chat')).toBe(true)
    expect(widgetStyleUsesAccent('label')).toBe(false)
    expect(widgetStyleUsesAccent('label', 'bold_streamer')).toBe(true)
    expect(widgetStyleUsesAccent('events')).toBe(false)
    expect(widgetStyleUsesAccent('events', 'clean_glass')).toBe(true)
    expect(widgetStyleUsesAccent('events', 'bold_streamer')).toBe(true)
    expect(widgetStyleUsesAccent('viewers')).toBe(false)
    expect(widgetStyleUsesAccent('viewers', 'solid_minimal')).toBe(true)
  })

  it('handles legacy untouched presets, inherited look keys, variant+radius merges, and dependent color/size retention', () => {
    // Inherited property names like "constructor" fall back cleanly to DEFAULT_THEME
    expect(normalizeWidgetThemeId('constructor')).toBe(DEFAULT_THEME)
    expect(resolveWidgetStyle('goal', 'constructor').text).toBe('#eef0f4')

    // Legacy pre-palette untouched Bold streamer goal (muted: #cbd5e1) is NOT marked Custom
    const legacyBoldGoal: Widget = {
      id: 'g-legacy-bold',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 420,
      h: 110,
      config: {
        goal_id: 'g1',
        theme: 'molten',
        style: {
          variant: 'bold_streamer',
          accent: '#ff9a1f',
          text: '#ffffff',
          muted: '#cbd5e1',
          background: '#0d0f14f0',
          track: '#ffffff1f',
          radius: 10,
          font: 'Bricolage Grotesque',
        },
      },
    }
    const legacyInspect = inspectWidgetStyle(legacyBoldGoal)
    expect(legacyInspect.selection).toBe('builtin.bold-streamer')
    expect(legacyInspect.customized).toBe(false)
    expect(legacyInspect.hasOverrides).toBe(false)

    // Deliberately setting muted to #cbd5e1 on sparse bold_streamer IS still an explicit override
    const sparseBoldMutedEdit: Widget = {
      ...legacyBoldGoal,
      config: {
        goal_id: 'g1',
        theme: 'molten',
        style: { variant: 'bold_streamer', muted: '#cbd5e1' },
      },
    }
    expect(inspectWidgetStyle(sparseBoldMutedEdit).selection).toBe('custom')
    expect(inspectWidgetStyle(sparseBoldMutedEdit).customized).toBe(true)

    // Merging variant + radius retains radius 14 against Clean glass baseline (16), not old Molten (14)
    const plainGoal: Widget = {
      id: 'g-plain',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 420,
      h: 110,
      config: { goal_id: 'g1', theme: 'molten' },
    }
    const mergedCleanGlass = applyWidgetStylePatch(plainGoal, {
      variant: 'clean_glass',
      radius: 14,
    }) as Extract<Widget, { kind: 'goal' }>
    expect(mergedCleanGlass.config.style).toEqual({ variant: 'clean_glass', radius: 14 })

    // Returning Goal's Text size back to default 22 prunes font_size cleanly and clears Custom
    const goalFont30 = applyWidgetStylePatch(plainGoal, { font_size: 30 })
    expect(resolveWidgetStyleValues(goalFont30).value_size).toBe(26)
    const goalFontBackTo22 = applyWidgetStylePatch(goalFont30, { font_size: 22 }) as Extract<
      Widget,
      { kind: 'goal' }
    >
    expect(goalFontBackTo22.config.style).toBeUndefined()
    expect(inspectWidgetStyle(goalFontBackTo22).customized).toBe(false)
    expect(resolveWidgetStyleValues(goalFontBackTo22).value_size).toBe(18)

    // Explicit font_size: 22 alongside another edit also prunes redundant font_size: 22
    const goalFont22 = applyWidgetStylePatch(plainGoal, { font_size: 22 })
    expect((goalFont22 as Extract<Widget, { kind: 'goal' }>).config.style).toBeUndefined()

    // Clean glass Goal with text: red and explicit title_color: preset ink (#0f172a) keeps title_color
    // across subsequent patches, save round-trip, and Apply to all
    const cleanGlassGoal: Widget = {
      id: 'g-cg',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 420,
      h: 110,
      config: { goal_id: 'g1', theme: 'daylight', style: { variant: 'clean_glass' } },
    }
    const withRedText = applyWidgetStylePatch(cleanGlassGoal, { text: '#ff0000' })
    const withExplicitInkTitle = applyWidgetStylePatch(withRedText, {
      title_color: '#0f172a',
    }) as Extract<Widget, { kind: 'goal' }>
    expect(withExplicitInkTitle.config.style).toEqual({
      variant: 'clean_glass',
      text: '#ff0000',
      title_color: '#0f172a',
    })
    const withBorderAfter = applyWidgetStylePatch(withExplicitInkTitle, {
      border_width: 2,
    }) as Extract<Widget, { kind: 'goal' }>
    expect(withBorderAfter.config.style?.title_color).toBe('#0f172a')
    expect(buildWidgetThemeDesign('Ink title', withBorderAfter).content.style).toEqual({
      variant: 'clean_glass',
      text: '#ff0000',
      border_width: 2,
      title_color: '#0f172a',
    })
    const otherGoal: Widget = {
      ...plainGoal,
      id: 'g-other',
    }
    const copied = applyWidgetStyleToAll([withBorderAfter, otherGoal], withBorderAfter)
    expect((copied[1] as Extract<Widget, { kind: 'goal' }>).config.style?.title_color).toBe(
      '#0f172a',
    )
  })

  it('buildWidgetThemeDesign strips config.custom so custom code never leaks or breaks 16 KB widget theme validation', () => {
    const goalWithSmallCustom: Widget = {
      id: 'g-custom-small',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 420,
      h: 110,
      config: {
        goal_id: 'g1',
        theme: 'molten',
        style: { accent: '#ffa424' },
        custom: {
          enabled: true,
          html: '<div>{title}: {current}</div>',
          css: 'div{color:#fff}',
        },
      } as never,
    }
    const savedSmall = buildWidgetThemeDesign('No custom leak', goalWithSmallCustom)
    expect((savedSmall.content.config as Record<string, unknown>).custom).toBeUndefined()
    expect(validateDesign(savedSmall)).toBeNull()

    const goalWithLargeCustom: Widget = {
      id: 'g-custom-large',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 420,
      h: 110,
      config: {
        goal_id: 'g1',
        theme: 'molten',
        style: { accent: '#33d4ff' },
        custom: {
          enabled: true,
          html: `<div>${'x'.repeat(18_000)}</div>`,
          css: '',
        },
      } as never,
    }
    const savedLarge = buildWidgetThemeDesign('Large custom stripped', goalWithLargeCustom)
    expect((savedLarge.content.config as Record<string, unknown>).custom).toBeUndefined()
    expect(validateDesign(savedLarge)).toBeNull()
  })

  it('inspectWidgetStyle leaves hasOverrides false on untouched gallery-variant widgets where Reset is a no-op', () => {
    const untouchedHud: Widget = {
      id: 'ev-hud',
      kind: 'events',
      x: 40,
      y: 40,
      w: 420,
      h: 240,
      config: {
        theme: 'molten',
        kinds: ['follow', 'subscribe'],
        max_items: 5,
        style: { variant: 'hud' },
      },
    }
    expect(inspectWidgetStyle(untouchedHud)).toMatchObject({
      selection: 'custom',
      customized: true,
      hasOverrides: false,
    })
    expect(resetWidgetStyleToTheme(untouchedHud)).toEqual(untouchedHud)

    const customizedHud = applyWidgetStylePatch(untouchedHud, { text: '#10b981' })
    expect(inspectWidgetStyle(customizedHud)).toMatchObject({
      selection: 'custom',
      customized: true,
      hasOverrides: true,
    })

    const resetHud = resetWidgetStyleToTheme(customizedHud)
    expect(inspectWidgetStyle(resetHud)).toMatchObject({
      selection: 'custom',
      customized: true,
      hasOverrides: false,
    })
    expect((resetHud as Extract<Widget, { kind: 'events' }>).config.style).toEqual({
      variant: 'hud',
    })
  })
})
