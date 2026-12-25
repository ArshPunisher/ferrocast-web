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
  INK_EVENT_PRESETS,
  INK_JEWELS_TAG,
  MINIMAL_INK_TOKENS,
  inkColors,
  type InkEventPreset,
  type InkPolarity,
} from './tokens'

export type PackFormFactor = 'landscape' | 'vertical'

const FRAME = 'none' as const

function buildInkCss(form: PackFormFactor, indexTag: string, polarity: InkPolarity): string {
  const isVertical = form === 'vertical'
  // The emblem is Ferrocast's mark in the light colour of the pair (the text on ink, the plate on
  // paper), with no painted tile, so it shows on a dark stream.
  const emblem = polarity === 'ink' ? 'color: var(--c);' : 'color: var(--plate);'
  const raw = css(`
    @keyframes fc-mi-rule {
      from {
        opacity: 0;
        transform: ${isVertical ? 'scaleX(0)' : 'scaleY(0)'};
      }
      to {
        opacity: 1;
        transform: ${isVertical ? 'scaleX(1)' : 'scaleY(1)'};
      }
    }
    .fa {
      max-width: ${isVertical ? '600px' : '620px'};
    }
    ${isVertical ? '.fa-text { min-width: 510px; }' : ''}
    .f-none .fa-text {
      position: relative;
      background: var(--plate);
      color: var(--c);
      border: 2px solid var(--c);
      border-radius: 2px;
      padding: ${isVertical ? '38px 22px 16px' : '34px 26px 18px 28px'};
      text-align: ${isVertical ? 'center' : 'left'};
      box-shadow: none;
    }
    .f-none .fa-text::before {
      content: '';
      position: absolute;
      ${isVertical ? 'top: 0; left: 0; right: 0; height: 5px; transform-origin: left center;' : 'top: 0; bottom: 0; left: 0; width: 6px; transform-origin: top center;'}
      background: var(--c);
      animation: fc-mi-rule 0.36s cubic-bezier(0.22, 1, 0.36, 1) 0.08s 1 both;
    }
    .f-none .fa-text::after {
      content: '${indexTag}';
      position: absolute;
      top: 10px;
      ${isVertical ? 'left: 50%; transform: translateX(-50%);' : 'left: 28px;'}
      background: var(--c);
      color: var(--plate);
      padding: 2px 7px;
      font-family: '${MINIMAL_INK_TOKENS.fonts.mono}', monospace;
      font-size: ${isVertical ? '17px' : '10px'};
      font-weight: 700;
      line-height: 1.2;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }
    .fa-title {
      color: var(--c);
      line-height: 1.08;
    }
    .fa-title .hl {
      color: var(--hl);
      text-decoration: underline;
      text-decoration-color: var(--c);
      text-decoration-thickness: 2px;
      text-underline-offset: 0.14em;
    }
    .fa-body {
      color: var(--c);
      font-family: '${MINIMAL_INK_TOKENS.fonts.display}', sans-serif;
      font-size: ${isVertical ? '20px' : '16px'};
      font-weight: 500;
      letter-spacing: 0.08em;
      margin-top: 6px;
    }
    .f-none .fa-media {
      border: none;
      background: none;
      box-shadow: none;
      overflow: visible;
    }
    .fa-emblem {
      ${emblem}
    }
    .fa-emblem svg {
      width: 62%;
      height: 62%;
      filter: none;
    }
  `)
  return scopeCss(raw, FRAME)
}

function makeMotion(
  preset: InkEventPreset,
  form: PackFormFactor,
  polarity: InkPolarity,
  zoomPunch?: boolean,
): Motion {
  const isVertical = form === 'vertical'
  return {
    ...DEFAULT_MOTION,
    idle: preset.idleAnim,
    particles: 'none',
    colors: 'white',
    custom_color: MINIMAL_INK_TOKENS[polarity].text,
    bounce: 10,
    speed: 90,
    stagger: 24,
    shake: false,
    flash: false,
    vignette: false,
    zoom_punch: zoomPunch ?? false,
    by_amount: true,
    position: isVertical ? 'tc' : 'bl',
    direction: isVertical ? 'top' : 'left',
    impact_sounds: false,
    beat: false,
    bpm: 100,
    recipe: preset.recipe,
  }
}

function makeLook(
  preset: InkEventPreset,
  form: PackFormFactor,
  options?: {
    readonly polarity?: InkPolarity
    readonly title?: string
    readonly body?: string
    readonly indexTag?: string
    readonly sound?: InkEventPreset['sound']
    readonly zoomPunch?: boolean
  },
): AlertLook {
  const isVertical = form === 'vertical'
  const polarity = options?.polarity ?? preset.polarity
  const base = baseLook()
  const motionCfg = makeMotion(preset, form, polarity, options?.zoomPunch)
  return withMotionTiming({
    ...base,
    layout: isVertical ? 'above' : 'left',
    frame: FRAME,
    // The Ferrocast bot stands beside the card (no box round it).
    media: { kind: 'graphic', ref: null, graphic: 'sparky-reacts' },
    media_size: isVertical ? 132 : 140,
    title: options?.title ?? preset.title,
    body: options?.body ?? preset.body,
    font: font(MINIMAL_INK_TOKENS.fonts.display, isVertical ? 32 : 34, 700, {
      letter_spacing: -0.025,
    }),
    colors: inkColors(polarity),
    plate: true,
    outline: 0,
    shadow: 'none',
    anim: motion(preset.inAnim, preset.outAnim, preset.textAnim, 420, 360, 100),
    motion: motionCfg,
    duration_ms: isVertical ? 4500 : 4800,
    sound: { ref: null, builtin: options?.sound ?? preset.sound, volume: 60 },
    css: buildInkCss(form, options?.indexTag ?? preset.indexTag, polarity),
  })
}

export function buildMinimalInkDesign(form: PackFormFactor): AlertDesign {
  const isVertical = form === 'vertical'
  const events: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}

  for (const key of BASE_EVENT_KEYS) {
    const preset = INK_EVENT_PRESETS[key as keyof typeof INK_EVENT_PRESETS]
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
          polarity: 'ink',
          title: '{name} sent {value}',
          body: '{message}',
          indexTag: INK_JEWELS_TAG,
          sound: 'glint',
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
          polarity: up.polarity,
          indexTag: up.indexTag,
          sound: up.sound,
          ...(up.zoomPunch !== undefined ? { zoomPunch: up.zoomPunch } : {}),
        }),
      })
    }

    events[key] = { variations }
  }

  return {
    schema: 4, // draws a Ferrocast character (design format 4, app 4.2)
    id: isVertical ? 'minimal-ink-vertical' : 'minimal-ink',
    name: isVertical ? 'Minimal Ink (Vertical)' : 'Minimal Ink',
    description: isVertical
      ? 'Monochrome black-and-white editorial typography for vertical streams.'
      : 'Monochrome black-and-white editorial typography with clean architectural motion.',
    kind: 'alert',
    built_in: false,
    branded: false,
    pro: false,
    tags: { style: 'minimal', motion: 'smooth' },
    origin: { type: 'import', from: 'store:minimal-ink' },
    created_at: 0,
    updated_at: 0,
    content: { events },
  }
}
