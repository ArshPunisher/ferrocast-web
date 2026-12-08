import {
  DEFAULT_THEME,
  buildFerrodesignArchive,
  isColor,
  requiredDesignSchema,
  validateDesign,
  type ThemeDesign,
  type Widget,
} from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  BUILTINS,
  DEFAULT_ALERT_ID,
  MAIN_SCENE_STYLED_KINDS,
  WIDGET_THEME_STYLE_OPTIONS,
  applyWidgetThemeStyleOption,
  builtin,
  sceneWidgetThemeStyleId,
  widgetThemeStyleId,
} from '../src'

const EXPECTED = [
  { id: 'builtin.clean-glass', name: 'Clean glass', variant: 'clean_glass', baseTheme: 'molten' },
  {
    id: 'builtin.solid-minimal',
    name: 'Solid minimal',
    variant: 'solid_minimal',
    baseTheme: 'daylight',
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
          expect(w.config.style?.variant).toBe(item.variant)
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
})
