import {
  DEFAULT_MOTION,
  BASE_EVENT_KEYS,
  EVENT_LABEL,
  baseLook,
  withMotionTiming,
  type AlertDesign,
  type AlertLook,
  type DesignVariation,
  type EventKey,
  type Motion,
} from '@ferrocast/api'
import { css, font, motion, scopeCss } from '../../kit'
import {
  PIXEL_CREST_JEWEL,
  PIXEL_EVENT_PRESETS,
  PIXEL_POP_TOKENS,
  pixelColors,
  type PixelEventPreset,
} from './tokens'

export type PackFormFactor = 'landscape' | 'vertical'

const FRAME = 'pixel' as const

function buildPixelCss(form: PackFormFactor, crestClip: string, tagLabel: string): string {
  const isVertical = form === 'vertical'
  const raw = css(`
    @keyframes fc-px-pop {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    .fa {
      max-width: ${isVertical ? '600px' : '640px'};
    }
    ${isVertical ? '.fa-text { min-width: 510px; }' : ''}
    .f-pixel .fa-text {
      position: relative;
      background: var(--plate);
      color: var(--c);
      border: 3px solid var(--accent);
      border-radius: 0;
      padding: ${isVertical ? '42px 20px 14px' : '16px 22px 16px 64px'};
      text-align: ${isVertical ? 'center' : 'left'};
      box-shadow: 0 0 0 3px var(--olc), 6px 6px 0 0 var(--olc);
      animation: fc-px-pop 0.3s steps(6, end) 0.06s 1 both;
    }
    .f-pixel .fa-text::before {
      content: '';
      position: absolute;
      width: 24px;
      height: 24px;
      background: var(--hl);
      clip-path: ${crestClip};
      ${isVertical ? 'top: 10px; left: 50%; margin-left: -12px;' : 'top: 50%; left: 20px; margin-top: -12px;'}
    }
    .f-pixel .fa-text::after {
      content: '${tagLabel}';
      position: absolute;
      top: -12px;
      ${isVertical ? 'right: 14px;' : 'right: 16px;'}
      background: var(--accent);
      color: var(--plate);
      border: 2px solid var(--olc);
      padding: 3px 8px;
      font-family: '${PIXEL_POP_TOKENS.fonts.display}', monospace;
      font-size: ${isVertical ? '17px' : '11px'};
      line-height: 1;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .fa-title {
      color: var(--c);
      line-height: 1.15;
    }
    .fa-title .hl {
      color: var(--hl);
    }
    .fa-body {
      color: var(--c);
      font-family: '${PIXEL_POP_TOKENS.fonts.body}', monospace;
      font-size: ${isVertical ? '24px' : '26px'};
      letter-spacing: 0.05em;
      margin-top: 4px;
    }
    .f-pixel .fa-media {
      border: 3px solid var(--accent);
      border-radius: 0;
      box-shadow: 0 0 0 3px var(--olc), 4px 4px 0 0 var(--olc);
    }
    .fa-emblem {
      background: var(--plate);
      color: var(--hl);
    }
    .fa-emblem svg {
      filter: none;
    }
  `)
  return scopeCss(raw, FRAME)
}

function makeMotion(
  preset: PixelEventPreset,
  form: PackFormFactor,
  highlightKey: PixelEventPreset['highlight'],
  overrides?: {
    readonly particles?: PixelEventPreset['particles']
    readonly shake?: boolean
    readonly flash?: boolean
    readonly zoomPunch?: boolean
  },
): Motion {
  const isVertical = form === 'vertical'
  return {
    ...DEFAULT_MOTION,
    idle: preset.idleAnim,
    particles: overrides?.particles ?? preset.particles,
    colors: 'brand',
    custom_color: PIXEL_POP_TOKENS.highlights[highlightKey],
    bounce: isVertical ? 68 : 76,
    speed: 112,
    stagger: 35,
    shake: overrides?.shake ?? false,
    flash: overrides?.flash ?? false,
    vignette: false,
    zoom_punch: overrides?.zoomPunch ?? false,
    by_amount: true,
    position: isVertical ? 'tc' : 'bc',
    direction: isVertical ? 'top' : 'auto',
    impact_sounds: false,
    beat: false,
    bpm: 124,
    recipe: preset.recipe,
  }
}

function makeLook(
  preset: PixelEventPreset,
  form: PackFormFactor,
  options?: {
    readonly highlight?: PixelEventPreset['highlight']
    readonly accent?: PixelEventPreset['accent']
    readonly title?: string
    readonly body?: string
    readonly crestClip?: string
    readonly tagLabel?: string
    readonly sound?: PixelEventPreset['sound']
    readonly particles?: PixelEventPreset['particles']
    readonly shake?: boolean
    readonly flash?: boolean
    readonly zoomPunch?: boolean
  },
): AlertLook {
  const isVertical = form === 'vertical'
  const highlightKey = options?.highlight ?? preset.highlight
  const accentKey = options?.accent ?? preset.accent
  const base = baseLook()
  const motionCfg = makeMotion(preset, form, highlightKey, {
    ...(options?.particles !== undefined ? { particles: options.particles } : {}),
    ...(options?.shake !== undefined ? { shake: options.shake } : {}),
    ...(options?.flash !== undefined ? { flash: options.flash } : {}),
    ...(options?.zoomPunch !== undefined ? { zoomPunch: options.zoomPunch } : {}),
  })
  return withMotionTiming({
    ...base,
    layout: isVertical ? 'above' : 'left',
    frame: FRAME,
    media_size: isVertical ? 96 : 104,
    title: options?.title ?? preset.title,
    body: options?.body ?? preset.body,
    font: font(PIXEL_POP_TOKENS.fonts.display, isVertical ? 30 : 32, 400, {
      uppercase: true,
      letter_spacing: isVertical ? 0.03 : 0.04,
    }),
    colors: pixelColors(highlightKey, accentKey),
    plate: true,
    outline: 2,
    shadow: 'hard',
    anim: motion(preset.inAnim, preset.outAnim, preset.textAnim, 420, 340, 110),
    motion: motionCfg,
    duration_ms: isVertical ? 4500 : 4800,
    sound: { ref: null, builtin: options?.sound ?? preset.sound, volume: 72 },
    css: buildPixelCss(
      form,
      options?.crestClip ?? preset.crestClip,
      options?.tagLabel ?? preset.tagLabel,
    ),
  })
}

export function buildPixelPopDesign(form: PackFormFactor): AlertDesign {
  const isVertical = form === 'vertical'
  const events: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}

  for (const key of BASE_EVENT_KEYS) {
    const preset = PIXEL_EVENT_PRESETS[key as keyof typeof PIXEL_EVENT_PRESETS]
    const variations: DesignVariation[] = [
      {
        id: 'default',
        name: EVENT_LABEL[key],
        condition: null,
        priority: 0,
        look: makeLook(preset, form),
      },
    ]

    if (key === 'bits') {
      variations.push({
        id: 'jewels-yt',
        name: 'YouTube Jewels',
        condition: { type: 'platform_is', platform: 'youtube' },
        priority: 10,
        look: makeLook(preset, form, {
          highlight: 'cyan',
          accent: 'gold',
          title: '{name} sent {value}',
          body: '{message}',
          crestClip: PIXEL_CREST_JEWEL,
          tagLabel: 'JEWEL',
          sound: 'sparkle',
          particles: 'stars',
          flash: true,
        }),
      })
    }

    if (preset.upgraded) {
      const up = preset.upgraded
      variations.push({
        id: up.id,
        name: up.name,
        condition: up.condition,
        priority: 10,
        look: makeLook(preset, form, {
          highlight: up.highlight,
          accent: up.accent,
          particles: up.particles,
          sound: up.sound,
          ...(up.shake !== undefined ? { shake: up.shake } : {}),
          ...(up.flash !== undefined ? { flash: up.flash } : {}),
          ...(up.zoomPunch !== undefined ? { zoomPunch: up.zoomPunch } : {}),
        }),
      })
    }

    events[key] = { variations }
  }

  return {
    schema: 1,
    id: isVertical ? 'pixel-pop-vertical' : 'pixel-pop',
    name: isVertical ? 'Pixel Pop (Vertical)' : 'Pixel Pop',
    description: isVertical
      ? 'Chunky retro pixel alert shapes tuned for 9:16 vertical streams.'
      : 'Chunky retro pixel alert shapes with arcade motion and high-contrast palettes.',
    kind: 'alert',
    built_in: false,
    branded: false,
    pro: false,
    tags: { style: 'retro', motion: 'bouncy' },
    origin: { type: 'import', from: 'store:pixel-pop' },
    created_at: 0,
    updated_at: 0,
    content: { events },
  }
}
