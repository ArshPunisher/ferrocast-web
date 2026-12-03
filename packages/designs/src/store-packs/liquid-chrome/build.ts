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
  CHROME_EVENT_PRESETS,
  CHROME_ORB_JEWEL,
  LIQUID_CHROME_TOKENS,
  chromeColors,
  type ChromeEventPreset,
} from './tokens'

export type PackFormFactor = 'landscape' | 'vertical'

const FRAME = 'plate' as const

function buildChromeCss(form: PackFormFactor, orbShape: string): string {
  const isVertical = form === 'vertical'
  const raw = css(`
    @keyframes fc-lc-orb {
      from {
        opacity: 0;
        transform: scale(0.76) rotate(-14deg);
      }
      to {
        opacity: 1;
        transform: scale(1) rotate(0deg);
      }
    }
    @keyframes fc-lc-sweep {
      from {
        opacity: 0;
        transform: translateX(-110%) skewX(-18deg);
      }
      45% {
        opacity: 0.2;
      }
      to {
        opacity: 0;
        transform: translateX(220%) skewX(-18deg);
      }
    }
    .fa {
      max-width: ${isVertical ? '600px' : '660px'};
    }
    ${isVertical ? '.fa-text { min-width: 510px; }' : ''}
    .f-plate .fa-text {
      position: relative;
      overflow: hidden;
      background: linear-gradient(
        155deg,
        color-mix(in srgb, var(--plate) 94%, var(--accent)) 0%,
        var(--plate) 56%,
        color-mix(in srgb, var(--plate) 96%, var(--olc)) 100%
      );
      color: var(--c);
      border: 1.5px solid color-mix(in srgb, var(--accent) 70%, var(--olc));
      border-radius: ${isVertical ? '22px' : '18px'};
      padding: ${isVertical ? '54px 24px 18px' : '18px 28px 18px 76px'};
      text-align: ${isVertical ? 'center' : 'left'};
      box-shadow:
        inset 0 1px 0 color-mix(in srgb, var(--c) 38%, transparent),
        inset 0 -1px 0 color-mix(in srgb, var(--hl) 24%, transparent),
        0 18px 42px -14px var(--olc);
    }
    .f-plate .fa-text::before {
      content: '';
      position: absolute;
      width: ${isVertical ? '34px' : '38px'};
      height: ${isVertical ? '34px' : '38px'};
      ${isVertical ? 'top: 12px; left: 50%; margin-left: -17px;' : 'top: 50%; left: 22px; margin-top: -19px;'}
      border-radius: ${orbShape};
      background: radial-gradient(
        circle at 32% 28%,
        var(--c) 0%,
        var(--hl) 42%,
        var(--accent) 72%,
        var(--plate) 100%
      );
      box-shadow:
        0 0 14px color-mix(in srgb, var(--hl) 42%, transparent),
        inset -3px -4px 8px var(--olc);
      animation: fc-lc-orb 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.08s 1 both;
    }
    .f-plate .fa-text::after {
      content: '';
      position: absolute;
      inset: 0 auto 0 -30%;
      width: 48%;
      opacity: 0;
      pointer-events: none;
      background: linear-gradient(
        90deg,
        transparent 0%,
        color-mix(in srgb, var(--c) 32%, transparent) 50%,
        transparent 100%
      );
      animation: fc-lc-sweep 1.05s cubic-bezier(0.22, 1, 0.36, 1) 0.16s 1 both;
    }
    .fa-title {
      color: var(--c);
      line-height: 1.16;
    }
    .fa-title .hl {
      color: var(--hl);
    }
    .fa-body {
      color: var(--c);
      font-family: '${LIQUID_CHROME_TOKENS.fonts.body}', sans-serif;
      font-size: ${isVertical ? '20px' : '18px'};
      font-weight: 500;
      letter-spacing: 0.08em;
      margin-top: 6px;
    }
    .f-plate .fa-media {
      border: 1.5px solid var(--accent);
      border-radius: 16px;
      box-shadow: 0 10px 26px -8px var(--olc);
    }
    .fa-emblem {
      background: radial-gradient(
        circle at 32% 28%,
        var(--c) 0%,
        var(--hl) 45%,
        var(--accent) 78%,
        var(--plate) 100%
      );
      color: var(--plate);
    }
    .fa-emblem svg {
      filter: none;
    }
  `)
  return scopeCss(raw, FRAME)
}

function makeMotion(
  preset: ChromeEventPreset,
  form: PackFormFactor,
  highlightKey: ChromeEventPreset['highlight'],
  overrides?: {
    readonly particles?: ChromeEventPreset['particles']
    readonly zoomPunch?: boolean
  },
): Motion {
  const isVertical = form === 'vertical'
  return {
    ...DEFAULT_MOTION,
    idle: preset.idleAnim,
    particles: overrides?.particles ?? preset.particles,
    colors: 'brand',
    custom_color: LIQUID_CHROME_TOKENS.highlights[highlightKey],
    bounce: isVertical ? 20 : 24,
    speed: 92,
    stagger: 30,
    shake: false,
    flash: false,
    vignette: false,
    zoom_punch: overrides?.zoomPunch ?? false,
    by_amount: true,
    position: isVertical ? 'tc' : 'bc',
    direction: isVertical ? 'top' : 'auto',
    impact_sounds: false,
    beat: false,
    bpm: 112,
    recipe: preset.recipe,
  }
}

function makeLook(
  preset: ChromeEventPreset,
  form: PackFormFactor,
  options?: {
    readonly highlight?: ChromeEventPreset['highlight']
    readonly accent?: ChromeEventPreset['accent']
    readonly title?: string
    readonly body?: string
    readonly orbShape?: string
    readonly sound?: ChromeEventPreset['sound']
    readonly particles?: ChromeEventPreset['particles']
    readonly zoomPunch?: boolean
  },
): AlertLook {
  const isVertical = form === 'vertical'
  const highlightKey = options?.highlight ?? preset.highlight
  const accentKey = options?.accent ?? preset.accent
  const base = baseLook()
  const motionCfg = makeMotion(preset, form, highlightKey, {
    ...(options?.particles !== undefined ? { particles: options.particles } : {}),
    ...(options?.zoomPunch !== undefined ? { zoomPunch: options.zoomPunch } : {}),
  })
  return withMotionTiming({
    ...base,
    layout: isVertical ? 'above' : 'left',
    frame: FRAME,
    media_size: isVertical ? 96 : 112,
    title: options?.title ?? preset.title,
    body: options?.body ?? preset.body,
    font: font(LIQUID_CHROME_TOKENS.fonts.display, isVertical ? 29 : 30, 700, {
      uppercase: true,
      letter_spacing: isVertical ? 0.05 : 0.06,
    }),
    colors: chromeColors(highlightKey, accentKey),
    plate: true,
    outline: 1,
    shadow: 'soft',
    anim: motion(preset.inAnim, preset.outAnim, preset.textAnim, 480, 420, 140),
    motion: motionCfg,
    duration_ms: isVertical ? 4700 : 5000,
    sound: { ref: null, builtin: options?.sound ?? preset.sound, volume: 68 },
    css: buildChromeCss(form, options?.orbShape ?? preset.orbShape),
  })
}

export function buildLiquidChromeDesign(form: PackFormFactor): AlertDesign {
  const isVertical = form === 'vertical'
  const events: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}

  for (const key of BASE_EVENT_KEYS) {
    const preset = CHROME_EVENT_PRESETS[key as keyof typeof CHROME_EVENT_PRESETS]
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
          accent: 'violet',
          title: '{name} sent {value}',
          body: '{message}',
          orbShape: CHROME_ORB_JEWEL,
          sound: 'sparkle',
          particles: 'stars',
          zoomPunch: true,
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
          ...(up.zoomPunch !== undefined ? { zoomPunch: up.zoomPunch } : {}),
        }),
      })
    }

    events[key] = { variations }
  }

  return {
    schema: 1,
    id: isVertical ? 'liquid-chrome-vertical' : 'liquid-chrome',
    name: isVertical ? 'Liquid Chrome (Vertical)' : 'Liquid Chrome',
    description: isVertical
      ? 'Metallic chrome gradients and fluid specular motion for vertical streams.'
      : 'Metallic chrome gradients with liquid specular sweeps and fluid motion.',
    kind: 'alert',
    built_in: false,
    branded: false,
    pro: false,
    tags: { style: 'tech', motion: 'smooth' },
    origin: { type: 'import', from: 'store:liquid-chrome' },
    created_at: 0,
    updated_at: 0,
    content: { events },
  }
}
