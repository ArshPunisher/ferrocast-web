import { describe, expect, it } from 'vitest'
import {
  DEFAULT_THEME,
  MAX_OVERLAY_WIDGETS,
  WIDGET_KINDS,
  isMediaRef,
  validateLayout,
  type Media,
  type SceneDesign,
  type Theme,
  type ThemeDesign,
  type Widget,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { WIDGET_THEME_STYLE_OPTIONS } from '@ferrocast/designs/widget-themes'
import {
  ADD_CATEGORIES,
  ADD_ITEMS,
  WIDGET_LIMIT,
  WIDGET_LIMIT_HINT,
  WIDGET_LIMIT_MESSAGE,
  buildThemedWidget,
  clampWidget,
  contrastRatio,
  countByCategory,
  extractThemeTokens,
  filterAddItems,
  isLimitReached,
  isVisibleColor,
  placeCentered,
  scoreSearchItem,
  type AddItemSpec,
} from './add-items'

function byId(id: string): AddItemSpec {
  const item = ADD_ITEMS.find((entry) => entry.id === id)
  if (!item) throw new Error(`Missing catalog item ${id}`)
  return item
}

function getDesign(id: string) {
  const d = BUILTINS.find((entry) => entry.id === id)
  if (!d) throw new Error(`Missing built-in design ${id}`)
  return d
}

describe('add-items catalog and kind mapping', () => {
  it('only exposes filter chips whose kinds exist in the Widget union', () => {
    const ids = ADD_CATEGORIES.map((c) => c.id as string)
    expect(ids).not.toContain('counter')

    const counts = countByCategory(ADD_ITEMS)
    for (const cat of ADD_CATEGORIES) {
      if (cat.id !== 'all') {
        expect(counts[cat.id]).toBeGreaterThan(0)
      }
    }

    const mediaItems = ADD_ITEMS.filter((i) => i.category === 'media')
    expect(mediaItems.map((i) => i.layerType)).toEqual(['image', 'video'])

    const coveredKinds = new Set(ADD_ITEMS.map((i) => i.widgetKind))
    for (const kind of WIDGET_KINDS) {
      expect(coveredKinds.has(kind)).toBe(true)
    }

    const coveredLayers = new Set(ADD_ITEMS.flatMap((i) => (i.layerType ? [i.layerType] : [])))
    expect(coveredLayers).toEqual(
      new Set(['text', 'image', 'video', 'shape', 'frame', 'webcam', 'fx', 'music', 'sound']),
    )
  })
})

describe('add-items search scoring and category filtering', () => {
  it('ranks exact and prefix name matches before keyword matches', () => {
    const exactScore = scoreSearchItem(byId('chat'), 'chat')
    const secondaryScore = scoreSearchItem(byId('chat_highlight'), 'chat')
    expect(exactScore).toBeGreaterThan(secondaryScore)

    const ranked = filterAddItems(ADD_ITEMS, 'chat')
    expect(ranked[0]?.id).toBe('chat')
    expect(ranked.some((i) => i.id === 'chat_highlight')).toBe(true)
  })

  it('matches multi-word queries and returns empty on non-matching input', () => {
    const timerMatches = filterAddItems(ADD_ITEMS, 'ring timer')
    expect(timerMatches.map((i) => i.id)).toContain('timer_ring')

    const fxMatches = filterAddItems(ADD_ITEMS, 'shader')
    expect(fxMatches.map((i) => i.id)).toContain('fx')

    expect(filterAddItems(ADD_ITEMS, 'zzzz_nonexistent_widget')).toEqual([])
  })

  it('combines category chip filtering with search filtering', () => {
    const onlyTimers = filterAddItems(ADD_ITEMS, '', 'timers')
    expect(onlyTimers.length).toBeGreaterThanOrEqual(3)
    expect(onlyTimers.every((i) => i.category === 'timers')).toBe(true)

    expect(filterAddItems(ADD_ITEMS, 'goal', 'alerts')).toEqual([])
    expect(filterAddItems(ADD_ITEMS, 'goal', 'goals').map((i) => i.id)).toEqual(['goal'])
  })
})

describe('add-items centred placement and layout limits', () => {
  it('places widgets centred on the 8px grid within 1920x1080 bounds', () => {
    const overlay = { width: 1920, height: 1080, widgets: [] }
    const goal = buildThemedWidget(byId('goal'), overlay)

    expect(goal.w).toBe(440)
    expect(goal.h).toBe(112)
    expect(goal.x).toBe(744)
    expect(goal.y).toBe(488)
    expect(goal.x + goal.w).toBeLessThanOrEqual(overlay.width)
    expect(goal.y + goal.h).toBeLessThanOrEqual(overlay.height)
  })

  it('styles a goal with a scene widget style but keeps the alert box on its own look', () => {
    const overlay = { width: 1920, height: 1080, widgets: [] }
    const cleanGlass = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.clean-glass')!
    const goal = buildThemedWidget(byId('goal'), overlay, cleanGlass)
    const alerts = buildThemedWidget(byId('alerts'), overlay, cleanGlass)
    expect(goal.kind === 'goal' && goal.config.theme).toBe('daylight')
    expect(goal.kind === 'goal' && goal.config.style?.variant).toBe('clean_glass')
    expect(alerts.kind === 'alerts' && alerts.config.theme).toBe(DEFAULT_THEME)
    expect(alerts.kind === 'alerts' && alerts.config.style).toBeUndefined()
  })

  it('clamps oversized defaults cleanly into portrait and small overlays', () => {
    const narrow = { width: 375, height: 667, widgets: [] }
    const box = placeCentered(800, 360, narrow)
    expect(box.w).toBe(375)
    expect(box.h).toBe(360)
    expect(box.x).toBe(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.h).toBeLessThanOrEqual(narrow.height)

    const tiny = { width: 320, height: 180, widgets: [] }
    const credits = buildThemedWidget(byId('end_credits'), tiny)
    expect(credits.w).toBe(320)
    expect(credits.h).toBe(180)
    expect(credits.x).toBe(0)
    expect(credits.y).toBe(0)

    const sound = buildThemedWidget(byId('sound'), { width: 1920, height: 1080, widgets: [] })
    expect(sound.w).toBeGreaterThanOrEqual(20)
    expect(sound.h).toBeGreaterThanOrEqual(20)

    const nanBox = placeCentered(Number.NaN, -10, {
      width: Number.NaN,
      height: Number.POSITIVE_INFINITY,
    })
    expect([nanBox.x, nanBox.y, nanBox.w, nanBox.h].every(Number.isInteger)).toBe(true)
    expect(nanBox.w).toBeGreaterThanOrEqual(20)
    expect(nanBox.h).toBeGreaterThanOrEqual(20)
    expect(nanBox.x + nanBox.w).toBeLessThanOrEqual(1920)
    expect(nanBox.y + nanBox.h).toBeLessThanOrEqual(1080)

    const clampedNan = clampWidget(
      { ...credits, x: Number.NaN, y: Number.NaN, w: Number.NaN, h: 12 },
      { width: Number.NaN, height: 667 },
    )
    expect([clampedNan.x, clampedNan.y, clampedNan.w, clampedNan.h].every(Number.isInteger)).toBe(
      true,
    )
    expect(clampedNan.w).toBeGreaterThanOrEqual(20)
    expect(clampedNan.h).toBeGreaterThanOrEqual(20)
    expect(clampedNan.x + clampedNan.w).toBeLessThanOrEqual(1920)
    expect(clampedNan.y + clampedNan.h).toBeLessThanOrEqual(667)
  })

  it('generates collision-free ids against existing overlay widgets', () => {
    const first = buildThemedWidget(byId('goal'), { width: 1920, height: 1080, widgets: [] })
    const second = buildThemedWidget(byId('goal'), {
      width: 1920,
      height: 1080,
      widgets: [first],
    })
    expect(first.id).not.toBe(second.id)
  })

  it('tracks the 40-layer editor limit', () => {
    expect(WIDGET_LIMIT).toBe(MAX_OVERLAY_WIDGETS)
    expect(WIDGET_LIMIT_MESSAGE).toBe('A layout can hold up to 40 layers.')
    expect(WIDGET_LIMIT_HINT).toBe('Remove one first.')

    const mkWidgets = (n: number): Widget[] =>
      Array.from({ length: n }, (_, idx) => ({
        id: `w-${idx}`,
        kind: 'goal',
        x: 0,
        y: 0,
        w: 400,
        h: 100,
        config: { goal_id: '', theme: DEFAULT_THEME },
      }))

    expect(isLimitReached({ widgets: mkWidgets(39) })).toBe(false)
    expect(isLimitReached({ widgets: mkWidgets(40) })).toBe(true)
  })
})

describe('add-items theme styling and API validation', () => {
  it('styles inserted widgets using dark and light ThemeDesign tokens', () => {
    const forge = getDesign('builtin.forge')
    const overlay = { width: 1920, height: 1080, widgets: [] }

    const chat = buildThemedWidget(byId('chat'), overlay, forge)
    expect(chat.kind).toBe('chat')
    if (chat.kind === 'chat') {
      expect(chat.config.theme).toBe('molten')
      expect(chat.config.style?.accent).toBe('#ffa424')
      expect(chat.config.style?.text).toBe('#eef0f4')
    }

    const cleanStudio = getDesign('builtin.clean-studio')
    const studioGoal = buildThemedWidget(byId('goal'), overlay, cleanStudio)
    expect(studioGoal.kind).toBe('goal')
    if (studioGoal.kind === 'goal') {
      expect(studioGoal.config.theme).toBe('daylight')
      expect(studioGoal.config.style?.text).toBe('#1c1d20')
      expect(studioGoal.config.style?.variant).toBe('ticks')
    }

    const studioHeadline = buildThemedWidget(byId('text'), overlay, cleanStudio)
    expect(studioHeadline.kind).toBe('layer')
    if (studioHeadline.kind === 'layer' && studioHeadline.config.type === 'text') {
      expect(studioHeadline.config.color).toBe('#1c1d20')
      expect(studioHeadline.config.font).toBe('Hanken Grotesk')
    }
  })

  it('extracts tokens from SceneDesign, WidgetDesign, AlertDesign and legacy Theme objects', () => {
    const ringScene = getDesign('builtin.timer-ring')
    const goalWidget = getDesign('builtin.goal-molten')
    const moltenAlert = getDesign('builtin.sparky-peeks')
    const legacyDaylight: Theme = {
      id: 'daylight',
      name: 'Daylight',
      description: 'Light card look',
      pro: false,
    }

    expect(extractThemeTokens(ringScene).accent).toBe('#1fd1c1')
    expect(extractThemeTokens(goalWidget).byKind.goal?.variant).toBe('bar')
    expect(extractThemeTokens(moltenAlert).accent).toBe('#ffa424')
    expect(extractThemeTokens(moltenAlert).accent2).toBe('#33d4ff')
    expect(extractThemeTokens(legacyDaylight).widgetTheme).toBe('daylight')
  })

  it('maintains >= 4.5:1 text/muted contrast across built-ins and ignores low-alpha washes', () => {
    const sakura = getDesign('builtin.sakura-bloom')
    const mochi = getDesign('builtin.mochi-pop')
    const neonRotator = getDesign('builtin.rotator-neon')

    const sakuraTokens = extractThemeTokens(sakura)
    expect(sakuraTokens.accent).toBe('#d6457a')
    expect(
      contrastRatio(sakuraTokens.text, sakuraTokens.background, sakuraTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrastRatio(sakuraTokens.muted, sakuraTokens.background, sakuraTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)

    const mochiTokens = extractThemeTokens(mochi)
    expect(mochiTokens.accent).toBe('#ff5fa8')
    expect(
      contrastRatio(mochiTokens.text, mochiTokens.background, mochiTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrastRatio(mochiTokens.muted, mochiTokens.background, mochiTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)

    const neonTokens = extractThemeTokens(neonRotator)
    expect(
      contrastRatio(neonTokens.text, neonTokens.background, neonTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrastRatio(neonTokens.muted, neonTokens.background, neonTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)

    for (const design of BUILTINS) {
      const tokens = extractThemeTokens(design)
      expect(
        contrastRatio(tokens.text, tokens.background, tokens.sceneBackground),
        `${design.id} text contrast on background`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(tokens.muted, tokens.background, tokens.sceneBackground),
        `${design.id} muted contrast on background`,
      ).toBeGreaterThanOrEqual(4.5)
    }

    const ring = getDesign('builtin.timer-ring')
    if (ring.kind !== 'scene') throw new Error('Expected builtin.timer-ring scene')
    const faintWashScene: SceneDesign = {
      ...ring,
      id: 'test.faint-wash',
      built_in: false,
      content: {
        ...ring.content,
        background: '#0a0b0d',
        layers: [
          {
            id: 'wash',
            kind: 'layer',
            x: 0,
            y: 0,
            w: 1920,
            h: 1080,
            config: { type: 'shape', shape: 'rect', fill: '#ffffff0d' },
          },
        ],
      },
    }
    const faintTokens = extractThemeTokens(faintWashScene)
    expect(faintTokens.isLight).toBe(false)
    expect(faintTokens.sceneBackground).toBe('#0a0b0d')
    expect(
      contrastRatio(faintTokens.text, faintTokens.background, faintTokens.sceneBackground),
    ).toBeGreaterThanOrEqual(4.5)
  })

  it('distinguishes opaque hex colours ending in 00 from transparent colours', () => {
    expect(isVisibleColor('#ff0000')).toBe(true)
    expect(isVisibleColor('#000000')).toBe(true)
    expect(isVisibleColor('#101216e6')).toBe(true)
    expect(isVisibleColor('#ff000000')).toBe(false)
    expect(isVisibleColor('#0000')).toBe(false)
    expect(isVisibleColor('transparent')).toBe(false)
  })

  it('chooses readable countdown text against sceneBackground while preserving contrasting accents', () => {
    const baseTheme = getDesign('builtin.clean-studio')
    if (baseTheme.kind !== 'theme') throw new Error('Expected builtin.clean-studio theme')

    const makeSceneTheme = (id: string, accent: string): ThemeDesign => ({
      ...baseTheme,
      id,
      built_in: false,
      branded: false,
      content: {
        alert_design: null,
        scenes: [
          {
            key: 'starting_soon',
            name: 'Starting soon',
            width: 1920,
            height: 1080,
            background: '#ffffff',
            layers: [
              {
                id: 'g1',
                kind: 'goal',
                x: 40,
                y: 40,
                w: 440,
                h: 112,
                config: {
                  goal_id: '',
                  theme: 'molten',
                  style: { background: '#000000', text: '#ffffff', accent },
                },
              },
            ],
          },
        ],
      },
    })

    const whiteAccentTheme = makeSceneTheme('test.white-scene-white-accent', '#ffffff')
    const whiteTokens = extractThemeTokens(whiteAccentTheme)
    expect(whiteTokens.sceneBackground).toBe('#ffffff')
    expect(whiteTokens.accent).toBe('#ffffff')

    const overlay = { width: 1920, height: 1080, widgets: [] }
    for (const timerId of ['countdown', 'timer_ring', 'timer_bar'] as const) {
      const w = buildThemedWidget(byId(timerId), overlay, whiteAccentTheme)
      expect(w.kind).toBe('layer')
      if (w.kind === 'layer' && w.config.type === 'text') {
        expect(w.config.color).toBeDefined()
        expect(w.config.color).not.toBe('#ffffff')
        expect(contrastRatio(w.config.color!, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      }
    }

    const contrastingAccentTheme = makeSceneTheme('test.white-scene-blue-accent', '#1d4ed8')
    for (const timerId of ['countdown', 'timer_ring', 'timer_bar'] as const) {
      const w = buildThemedWidget(byId(timerId), overlay, contrastingAccentTheme)
      expect(w.kind).toBe('layer')
      if (w.kind === 'layer' && w.config.type === 'text') {
        expect(w.config.color).toBe('#1d4ed8')
      }
    }
  })

  it('prefers uploaded image media when present and falls back to valid ref', () => {
    const overlay = { width: 1920, height: 1080, widgets: [] }
    const soundOnly: Media[] = [
      { id: 'm-chime', kind: 'sound', name: 'Chime.wav', bytes: 100, url: '' },
    ]
    const withImage: Media[] = [
      ...soundOnly,
      { id: 'm99logo', kind: 'image', name: 'Logo.png', bytes: 2048, url: '' },
    ]

    const fallbackImg = buildThemedWidget(byId('image'), overlay, undefined, { media: soundOnly })
    expect(fallbackImg.kind).toBe('layer')
    if (fallbackImg.kind === 'layer' && fallbackImg.config.type === 'image') {
      expect(isMediaRef(fallbackImg.config.media)).toBe(true)
    }
    expect(validateLayout('Overlay', 1920, 1080, [fallbackImg])).toBeNull()

    const pickedImg = buildThemedWidget(byId('image'), overlay, undefined, { media: withImage })
    expect(pickedImg.kind).toBe('layer')
    if (pickedImg.kind === 'layer' && pickedImg.config.type === 'image') {
      expect(pickedImg.config.media).toBe('m99logo')
    }
    expect(validateLayout('Overlay', 1920, 1080, [pickedImg])).toBeNull()
  })

  it('passes validateLayout and >= 20x20 size on 1920x1080, 1080x1920, 375x667', () => {
    const forge = getDesign('builtin.forge')
    const lofi = getDesign('builtin.lofi-loft')
    const studio = getDesign('builtin.clean-studio')
    const sakura = getDesign('builtin.sakura-bloom')

    const themes = [undefined, forge, lofi, studio, sakura] as const
    const canvases = [
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920 },
      { width: 375, height: 667 },
    ]

    for (const canvas of canvases) {
      for (const theme of themes) {
        for (const item of ADD_ITEMS) {
          const widget = buildThemedWidget(item, { ...canvas, widgets: [] }, theme, {
            media: [
              {
                id: '01m8y4vmkjjsq4zpnae5v876bs',
                kind: 'video',
                name: 'clip.mp4',
                bytes: 1,
                url: '',
              },
            ],
          })
          expect(Number.isInteger(widget.x)).toBe(true)
          expect(Number.isInteger(widget.y)).toBe(true)
          expect(Number.isInteger(widget.w)).toBe(true)
          expect(Number.isInteger(widget.h)).toBe(true)
          expect(widget.x).toBeGreaterThanOrEqual(0)
          expect(widget.y).toBeGreaterThanOrEqual(0)
          expect(widget.w).toBeGreaterThanOrEqual(20)
          expect(widget.h).toBeGreaterThanOrEqual(20)
          expect(widget.x + widget.w).toBeLessThanOrEqual(canvas.width)
          expect(widget.y + widget.h).toBeLessThanOrEqual(canvas.height)

          const err = validateLayout('Overlay', canvas.width, canvas.height, [widget])
          expect(
            err,
            `validateLayout failed for ${item.id} (${canvas.width}x${canvas.height}): ${err}`,
          ).toBeNull()
        }
      }
    }
  })

  it('extracts widget style presets without requiring full ThemeDesign objects', () => {
    const cleanGlassOption = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.clean-glass')!
    const tokens = extractThemeTokens(cleanGlassOption)
    expect(tokens.widgetTheme).toBe('daylight')
    expect(tokens.isLight).toBe(true)
    expect(tokens.accent).toBe('#0369a1')
    expect(tokens.background).toBe('#f8fafce6')
    expect(tokens.byKind.goal?.variant).toBe('clean_glass')
    expect(tokens.byKind.label?.radius).toBe(14)

    const goalSpec = ADD_ITEMS.find((i) => i.widgetKind === 'goal')!
    const widget = buildThemedWidget(
      goalSpec,
      { width: 1920, height: 1080, widgets: [] },
      cleanGlassOption,
    )
    const fullCleanGlass = getDesign('builtin.clean-glass')
    const fullGoal = buildThemedWidget(
      goalSpec,
      { width: 1920, height: 1080, widgets: [] },
      fullCleanGlass,
    )
    expect(widget.kind).toBe('goal')
    if (widget.kind === 'goal' && fullGoal.kind === 'goal') {
      expect(widget.config.theme).toBe('daylight')
      expect(widget.config.style?.variant).toBe('clean_glass')
      expect(widget.config.style?.accent).toBe('#0369a1')
      expect(widget.config.style?.track).toBe(tokens.track)
      expect(widget.config.style?.track).toBe(fullGoal.config.style?.track)
    }

    for (const option of WIDGET_THEME_STYLE_OPTIONS) {
      for (const item of ADD_ITEMS) {
        const built = buildThemedWidget(item, { width: 1920, height: 1080, widgets: [] }, option, {
          media: [
            {
              id: '01m8y4vmkjjsq4zpnae5v876bs',
              kind: 'video',
              name: 'clip.mp4',
              bytes: 1,
              url: '',
            },
          ],
        })
        expect(validateLayout('Main', 1920, 1080, [built]), `${option.id}/${item.id}`).toBeNull()
      }
    }

    const boldOption = WIDGET_THEME_STYLE_OPTIONS.find((o) => o.id === 'builtin.bold-streamer')!
    const boldTokens = extractThemeTokens(boldOption)
    expect(boldTokens.widgetTheme).toBe('molten')
    expect(boldTokens.isLight).toBe(false)
    expect(boldTokens.displayFont).toBe('Bricolage Grotesque')
    expect(boldTokens.bodyFont).toBe('Hanken Grotesk')
  })
})
