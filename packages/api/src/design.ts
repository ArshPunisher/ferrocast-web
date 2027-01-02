// TypeScript port of `core::design` and `core::layer` (API.md §4 Designs): which look an
// event gets, how its text renders with highlights, the branding rule, and every check the
// engine makes, with the same messages. The engine stays the source of truth; this lets the
// designer preview and validate before saving, and the demo engine answer like the real one.

import { TEXT_LOOPS } from './text-loops'
import { MAX_WEIGHT, amountOf, defaultRules, matches, render, select } from './alert'
import {
  COUNTER_LOOKS,
  COUNTER_MAX_GOAL,
  COUNTER_METRICS,
  COUNTER_MOTIONS,
  COUNTER_PLATFORMS,
  COUNTER_PRESETS,
} from './counter'
import { exponent } from './format'
import {
  DIRECTIONS,
  IDLES,
  MOTION_BOUNDS,
  PARTICLES,
  PARTICLE_COLORS,
  RECIPE_IDS,
  SPOTS,
  intensityOf,
  motionOf,
} from './motion'
import { anySample, sample } from './samples'
import { Template, eventVars, withPlurals } from './template'
import { MAX_CSS, canonicalizeCss, checkAndCanonicalizeCss, checkCss, isColor } from './css-check'
import {
  MAX_WIDGET_CONFIG_BYTES,
  MAX_WIDGET_CONTENT_BYTES,
  canonicalizeWidgetCustom,
  utf8ByteLength,
  validateWidgetCustom,
} from './custom-code'
import type {
  LayerLoop,
  AlertContent,
  AlertDesignView,
  AlertLook,
  AnimIn,
  AnimOut,
  BrandSpot,
  GraphicId,
  BuiltinSound,
  CountdownLook,
  FxPreset,
  LegacySound,
  PlayableSound,
  Condition,
  Design,
  DesignKind,
  DesignSchema,
  DesignVariation,
  EventKey,
  FerroEvent,
  Frame,
  FrameVariant,
  LabelSource,
  LookLayout,
  MotionTag,
  OriginKind,
  Platform,
  RenderedAlert,
  Scene,
  ShadowKind,
  ShadowStyle,
  ShapeClip,
  ShapePattern,
  SoundLoop,
  Stinger,
  StyleTag,
  TextAnim,
  TextEffect,
  TextLines,
  TextPart,
  TextWidth,
  Widget,
  WidgetAnim,
  WidgetKind,
  WidgetShadow,
} from './types'

export const DESIGN_SCHEMA = 1
export const MAX_DESIGN_SCHEMA = 6
export const MAX_DESIGN_NAME = 60
export const MAX_DESCRIPTION = 200
export const MAX_VARIATIONS = 10
export const MAX_SCENES = 8
export const MAX_TITLE = 300
export const MAX_BODY = 500
export const MAX_CSS_LEN = MAX_CSS
export { MAX_CSS }
export const MAX_LAYER_TEXT = 500
export const MAX_OVERLAY_WIDGETS = 40
/** The alert canvas the designer and the overlay share. */
export const ALERT_CANVAS = { w: 800, h: 450 } as const
export const BUILTIN_PREFIX = 'builtin.'

export const BASE_EVENT_KEYS: readonly EventKey[] = [
  'follow',
  'sub',
  'resub',
  'gift',
  'member',
  'bits',
  'kicks',
  'tip',
  'superchat',
  'raid',
  'redeem',
]

export const EVENT_KEYS: readonly EventKey[] = [
  'follow',
  'sub',
  'resub',
  'gift',
  'member',
  'bits',
  'kicks',
  'jewels',
  'tip',
  'superchat',
  'raid',
  'redeem',
]
export const SCENE_KEYS = [
  'in_game',
  'just_chatting',
  'starting_soon',
  'getting_ready',
  'brb',
  'paused',
  'offline',
  'ending',
] as const
/** core::design::BREAK_KEYS: screens shown while away from the game. */
export const BREAK_KEYS: readonly string[] = [
  'starting_soon',
  'getting_ready',
  'brb',
  'paused',
  'offline',
  'ending',
]
export const FRAMES: readonly Frame[] = [
  'plate',
  'neon',
  'comic',
  'glass',
  'pixel',
  'banner',
  'pill',
  'none',
]
export const LAYOUTS: readonly LookLayout[] = ['above', 'left', 'right', 'over', 'text', 'custom']
export const TEXT_WIDTHS: readonly TextWidth[] = ['narrow', 'normal', 'wide']
export const DEFAULT_TEXT_WIDTH: TextWidth = 'normal'
export const MIN_TEXT_LINES = 1
export const MAX_TEXT_LINES = 3
export const DEFAULT_TEXT_LINES: TextLines = 2
export const TEXT_LINES: readonly TextLines[] = [1, 2, 3]
/** Default small readable shadow used for new alert designs and outline-0 safety fallback. */
export const DEFAULT_READABLE_SHADOW: Readonly<ShadowStyle> = {
  color: '#000000',
  opacity: 100,
  blur: 5,
  distance: 1.5,
  angle: 90,
}

/** Preset slider values for each built-in shadow style (when `shadow_style` is absent). */
export function presetShadowStyle(
  kind: Exclude<ShadowKind, 'none'>,
  highlight: string,
): ShadowStyle {
  switch (kind) {
    case 'soft':
      return { color: '#000000', opacity: 55, blur: 14, distance: 2, angle: 90 }
    case 'hard':
      return { color: '#000000', opacity: 90, blur: 0, distance: 4.2, angle: 45 }
    case 'glow':
      return {
        color: isColor(highlight) ? highlight : '#ffa424',
        opacity: 100,
        blur: 16,
        distance: 0,
        angle: 90,
      }
  }
}
export const ANIM_IN: readonly AnimIn[] = [
  'none',
  'fade',
  'rise',
  'drop',
  'slide_left',
  'slide_right',
  'zoom',
  'pop',
  'bounce',
  'flip',
  'wipe',
  'magnet',
]
export const ANIM_OUT: readonly AnimOut[] = [
  'none',
  'fade',
  'sink',
  'lift',
  'slide_left',
  'slide_right',
  'zoom',
  'shrink',
  'flip',
  'wipe',
]
export const TEXT_ANIMS: readonly TextAnim[] = [
  'none',
  'wave',
  'wiggle',
  'bounce',
  'pop',
  'type',
  'glow',
  'cascade',
  'pop_wave',
  'decode',
  'shine',
  'neon',
  'rgb',
  'stretch',
  'spin',
  'slice',
  'flow',
  'liquid',
  'fade_up',
  'zoom_in',
  'flip_in',
  'slide_in',
  'word_rise',
]
export { TEXT_LOOPS }
/** The sound groups the picker shows, in order (Crystal, Felt, then Sparkle classic). */
export const SOUND_GROUPS: readonly { label: string; sounds: readonly PlayableSound[] }[] = [
  {
    label: 'Crystal',
    sounds: ['sparkle', 'glint', 'cascade', 'bloom', 'lift', 'tally', 'halo', 'droplet'],
  },
  {
    label: 'Felt',
    sounds: ['kalimba', 'marimba', 'glow', 'ember', 'pebble', 'feather', 'hearth', 'wink'],
  },
  { label: 'Classic', sounds: ['sparkle_classic'] },
]
/** Every sound a design can pick (old ids still load, see `LEGACY_SOUND`). */
export const BUILTIN_SOUNDS: readonly BuiltinSound[] = [
  'none',
  ...SOUND_GROUPS.flatMap((g) => g.sounds),
]
/**
 * Chime, Coin, Whoosh, Boing and Bass hit retired in 1.1. A design that still names one plays
 * the closest new sound, so saved alerts never go quiet: Chime's two-note ping → Glint,
 * Coin's B-to-E → Tally (the same interval on glass), Whoosh → Lift (air rising into a
 * chord), Boing → Droplet (the playful one), Bass hit → Ember (weight without the boom).
 */
export const LEGACY_SOUND: Record<LegacySound, PlayableSound> = {
  chime: 'glint',
  coin: 'tally',
  whoosh: 'lift',
  boing: 'droplet',
  bass: 'ember',
}
/** The sound that actually plays for a saved id. */
export function resolveSound(s: BuiltinSound): PlayableSound | 'none' {
  return s in LEGACY_SOUND ? LEGACY_SOUND[s as LegacySound] : (s as PlayableSound | 'none')
}
/** Any id a saved design may carry (current or retired). */
export function isBuiltinSound(v: unknown): v is BuiltinSound {
  return typeof v === 'string' && (BUILTIN_SOUNDS.includes(v as BuiltinSound) || v in LEGACY_SOUND)
}
export const BRAND_SPOTS: readonly BrandSpot[] = [
  'corner',
  'divider',
  'watermark',
  'notch',
  'badge',
  'edge',
]
/** core::design::GRAPHIC_IDS: the characters a built-in look may name in `media.graphic`. */
export const GRAPHIC_IDS: readonly GraphicId[] = [
  'spark-buddy',
  'spark-burst',
  'spark-glow',
  'spark-snap',
  'sparky-cheers',
  'sparky-reacts',
  'sparky-peeks',
  'sparky-presents',
]
export const isGraphicId = (v: unknown): v is GraphicId =>
  typeof v === 'string' && (GRAPHIC_IDS as readonly string[]).includes(v)
export const STYLE_TAGS: readonly StyleTag[] = [
  'minimal',
  'bold',
  'retro',
  'playful',
  'tech',
  'cozy',
]
export const MOTION_TAGS: readonly MotionTag[] = ['still', 'smooth', 'lively', 'bouncy']
export const DESIGN_KINDS: readonly DesignKind[] = ['alert', 'theme', 'scene', 'widget']
export const LAYER_TYPES = [
  'image',
  'video',
  'text',
  'shape',
  'frame',
  'webcam',
  'brand',
  'fx',
  'music',
  'sound',
] as const
/** core::layer::FX_PRESETS: the motion backgrounds an `fx` layer draws. */
export const FX_PRESETS: readonly FxPreset[] = [
  'hex',
  'nightdrive',
  'wasteland',
  'circuit',
  'tunnel',
  'dunes',
  'forge',
  'arena',
  'coderain',
  'orbit',
  'sonar',
  'confetti',
  'embers',
  'snow',
  'sparkles',
]
export const FX_LABEL: Record<FxPreset, string> = {
  hex: 'Hex pulse',
  nightdrive: 'Night drive',
  wasteland: 'Wasteland',
  circuit: 'Circuit',
  tunnel: 'Neon tunnel',
  dunes: 'Night dunes',
  forge: 'Lava forge',
  arena: 'Arena lights',
  coderain: 'Code rain city',
  orbit: 'Orbit',
  sonar: 'Deep sonar',
  confetti: 'Confetti',
  embers: 'Embers',
  snow: 'Snow',
  sparkles: 'Sparkles',
}
/** core::layer::STINGERS and SOUND_LOOPS: sounds the overlay page makes itself. */
export const STINGERS: readonly Stinger[] = ['whoosh', 'riser', 'impact', 'tick', 'chime', 'glitch']
export const SOUND_LOOPS: readonly SoundLoop[] = ['rain', 'wind', 'pad', 'hum']
export const SCREEN_SOUND_LABEL: Record<Stinger | SoundLoop, string> = {
  whoosh: 'Whoosh',
  riser: 'Riser',
  impact: 'Impact',
  tick: 'Tick',
  chime: 'Chime',
  glitch: 'Glitch',
  rain: 'Rain',
  wind: 'Wind',
  pad: 'Soft pad',
  hum: 'City at night',
}
/** core::layer::COUNTDOWN_LOOKS */
export const COUNTDOWN_LOOKS: readonly CountdownLook[] = [
  'digital',
  'thin',
  'ring',
  'bar',
  'flip',
  'roll',
  'words',
]
export const COUNTDOWN_LOOK_LABEL: Record<CountdownLook, string> = {
  digital: 'Digital',
  thin: 'Thin',
  ring: 'Ring',
  bar: 'Bar',
  flip: 'Flip',
  roll: 'Roll',
  words: 'Words',
}
const SHADOWS = ['none', 'soft', 'hard', 'glow'] as const
/** Drop-shadow presets a widget style (`config.style.shadow`) accepts. */
export const WIDGET_SHADOWS: readonly WidgetShadow[] = ['none', 'soft', 'strong']
/** Entrance and exit presets a widget style (`config.style.enter` / `exit`) accepts. */
export const WIDGET_ANIMS: readonly WidgetAnim[] = [
  'none',
  'fade',
  'slide_up',
  'slide_down',
  'slide_left',
  'slide_right',
  'pop',
  'zoom',
]
const LOOPS = ['none', 'float', 'pulse', 'shimmer', 'drift'] as const
/** Richer layer options (API-REQUESTS R20). The engine passes them through untouched. */
export const SHAPE_CLIPS: readonly ShapeClip[] = [
  'chevron',
  'arrow',
  'hexagon',
  'octagon',
  'diamond',
  'star',
  'burst',
  'ticket',
  'ribbon',
  'tag',
  'parallelogram',
  'cut',
  'shield',
  'wave',
  'torn',
  'cloud',
  'blob',
  'heart',
  'drop',
  'leaf',
  'moon',
  'bolt',
  'pennant',
  'trapezoid',
  'steps',
  'sparkle',
  'cross',
  'bat',
]
/** Tiled patterns (CSS backgrounds). */
export const TILE_PATTERNS = [
  'dots',
  'grid',
  'lines',
  'scanlines',
  'stripes',
  'checker',
  'halftone',
  'waves',
  'zigzag',
  'rays',
  'rings',
  'paper',
  'perspective',
  'blinds',
] as const satisfies readonly ShapePattern[]
/** Particle patterns (a few dozen small shapes that drift when the layer loops). */
export const PARTICLE_PATTERNS = [
  'stars',
  'sparkles',
  'confetti',
  'bokeh',
  'snow',
  'embers',
  'rain',
  'petals',
  'leaves',
  'lights',
  'bubbles',
  'fireflies',
  'pixels',
  'eq',
  'shimmer',
] as const satisfies readonly ShapePattern[]
export const SHAPE_PATTERNS: readonly ShapePattern[] = [...TILE_PATTERNS, ...PARTICLE_PATTERNS]
/**
 * Light sweeps are retired: these ids still load and validate (saved designs), render as a still
 * soft glow, and are not offered when picking a pattern.
 */
export const RETIRED_PATTERNS: readonly ShapePattern[] = ['shimmer']
/** Layer loops: `shimmer` (a brightness sweep) is retired and renders as a calm pulse. */
export const RETIRED_LAYER_LOOPS: readonly LayerLoop[] = ['shimmer']
export const FRAME_VARIANTS: readonly FrameVariant[] = [
  'hud',
  'sketch',
  'tube',
  'pixel',
  'film',
  'polaroid',
  'gold',
  'tape',
  'chevron',
  'holo',
  'vhs',
  'circle',
  'bulbs',
  'stitch',
  'brush',
  'deco',
]
/**
 * The gold bevel and holographic rings are retired (owner rule, 4 Dec). Their ids still load and
 * render, so a saved look keeps its ring, but they are not offered when picking a frame look and
 * no built-in design or store pack uses them.
 */
export const RETIRED_FRAME_VARIANTS: readonly FrameVariant[] = ['gold', 'holo']
/** The frame looks a person can pick: every variant except the retired ones. */
export const FRAME_VARIANTS_PICK: readonly FrameVariant[] = FRAME_VARIANTS.filter(
  (v) => !RETIRED_FRAME_VARIANTS.includes(v),
)
export const TEXT_EFFECTS: readonly TextEffect[] = [
  'gradient',
  'chrome',
  'neon',
  'extrude',
  'outline',
  'glitch',
  'sticker',
  'marker',
  'long_shadow',
  'stamp',
]
export const MAX_ROTATE_ITEMS = 8
export const MAX_ROTATE_TEXT = 80

// ---------------------------------------------------------------------- labels (UI copy)

export const EVENT_LABEL: Record<EventKey, string> = {
  follow: 'Follow',
  sub: 'Sub',
  resub: 'Resub',
  gift: 'Gift',
  member: 'Member',
  bits: 'Bits',
  kicks: 'KICKs',
  jewels: 'Jewels',
  tip: 'Tip',
  superchat: 'Super Chat',
  raid: 'Raid',
  redeem: 'Redeem',
}
/** The engine event kind (and a platform) each look key is tested with. */
export const EVENT_SAMPLE: Record<
  EventKey,
  { kind: string; platform?: 'twitch' | 'youtube' | 'kick'; months?: number }
> = {
  follow: { kind: 'follow' },
  sub: { kind: 'subscription', platform: 'twitch', months: 1 },
  resub: { kind: 'subscription', platform: 'twitch' },
  gift: { kind: 'gift_batch' },
  member: { kind: 'subscription', platform: 'youtube' },
  bits: { kind: 'platform_gift', platform: 'twitch' },
  kicks: { kind: 'platform_gift', platform: 'kick' },
  jewels: { kind: 'platform_gift', platform: 'youtube' },
  tip: { kind: 'tip' },
  superchat: { kind: 'paid_message' },
  raid: { kind: 'raid' },
  redeem: { kind: 'reward_redemption' },
}
export const FRAME_LABEL: Record<Frame, string> = {
  plate: 'Molten plate',
  neon: 'Neon sign',
  comic: 'Comic burst',
  glass: 'Glass card',
  pixel: 'Pixel arcade',
  banner: 'Esports banner',
  pill: 'Slim pill',
  none: 'Text only',
}
export const LAYOUT_LABEL: Record<LookLayout, string> = {
  above: 'Image above',
  left: 'Image left',
  right: 'Image right',
  over: 'Text over',
  text: 'Text only',
  custom: 'Custom',
}
export const ANIM_IN_LABEL: Record<AnimIn, string> = {
  none: 'None',
  fade: 'Fade',
  rise: 'Rise',
  drop: 'Drop',
  slide_left: 'Slide from left',
  slide_right: 'Slide from right',
  zoom: 'Zoom',
  pop: 'Pop',
  bounce: 'Bounce',
  flip: 'Flip',
  wipe: 'Wipe',
  magnet: 'Magnet',
}
export const ANIM_OUT_LABEL: Record<AnimOut, string> = {
  none: 'None',
  fade: 'Fade',
  sink: 'Sink',
  lift: 'Lift',
  slide_left: 'Slide to left',
  slide_right: 'Slide to right',
  zoom: 'Zoom out',
  shrink: 'Pop away',
  flip: 'Flip',
  wipe: 'Wipe',
}
export const TEXT_ANIM_LABEL: Record<TextAnim, string> = {
  none: 'None',
  wave: 'Wave',
  wiggle: 'Wiggle',
  bounce: 'Bounce in',
  pop: 'Pop letters',
  type: 'Typewriter',
  glow: 'Glow pulse',
  cascade: 'Cascade',
  pop_wave: 'Pop wave',
  decode: 'Decode',
  shine: 'Soft glow (old Shine)',
  neon: 'Neon letters',
  rgb: 'RGB glitch',
  stretch: 'Rubber stretch',
  spin: 'Spin in',
  slice: 'Slice in',
  flow: 'Colour flow',
  liquid: 'Liquid form-in',
  fade_up: 'Fade up',
  zoom_in: 'Zoom in',
  flip_in: 'Flip in',
  slide_in: 'Slide in',
  word_rise: 'Words rise',
}
/** Headline motions new in 4.0: an alert that uses one is schema 2 (3.8.x refuses them). */
export const NEW_TEXT_ANIMS: readonly TextAnim[] = ['slice', 'flow', 'liquid']
/**
 * Text entrances new in 4.1 (4.0.x refuses them on alert looks and on scene layers). Using one,
 * or a `text_loop`, makes the design schema 3.
 */
export const NEW_TEXT_ANIMS_4_1: readonly TextAnim[] = [
  'fade_up',
  'zoom_in',
  'flip_in',
  'slide_in',
  'word_rise',
]
const PLAYABLE_LABEL: Record<PlayableSound | 'none', string> = {
  none: 'No sound',
  sparkle: 'Sparkle',
  glint: 'Glint',
  cascade: 'Cascade',
  bloom: 'Bloom',
  lift: 'Lift',
  tally: 'Tally',
  halo: 'Halo',
  droplet: 'Droplet',
  kalimba: 'Kalimba',
  marimba: 'Marimba',
  glow: 'Glow',
  ember: 'Ember',
  pebble: 'Pebble',
  feather: 'Feather',
  hearth: 'Hearth',
  wink: 'Wink',
  sparkle_classic: 'Sparkle classic',
}
/** A sound's name; a retired id is named by the sound it plays now. */
export const SOUND_LABEL: Record<BuiltinSound, string> = {
  ...PLAYABLE_LABEL,
  ...(Object.fromEntries(
    Object.entries(LEGACY_SOUND).map(([k, v]) => [k, PLAYABLE_LABEL[v]]),
  ) as Record<LegacySound, string>),
}
/** What each sound suits, as the picker's second line. */
export const SOUND_USE: Record<PlayableSound, string> = {
  sparkle: 'Any alert',
  glint: 'Follow',
  cascade: 'Sub, membership',
  bloom: 'Big tip, gift bomb',
  lift: 'Raid, host',
  tally: 'Tip, Bits, Super Chat',
  halo: 'Milestone, hype train',
  droplet: 'Playful alerts, redeems',
  kalimba: 'Follow',
  marimba: 'Sub, membership',
  glow: 'Tip, Super Chat',
  ember: 'Big tip',
  pebble: 'Chat highlight, redeem',
  feather: 'Before a message is read',
  hearth: 'Raid, gift bomb',
  wink: 'Frequent events',
  sparkle_classic: 'Sparkle before 1.1',
}
/**
 * The pre-matched sound for each event (the sound board's option C). Offered as one click,
 * "Use suggested sounds"; it never changes what a new design starts with.
 */
export const SUGGESTED_SOUND: Record<EventKey, PlayableSound> = {
  follow: 'glint',
  sub: 'cascade',
  resub: 'cascade',
  member: 'cascade',
  gift: 'bloom',
  bits: 'tally',
  kicks: 'tally',
  jewels: 'tally',
  tip: 'tally',
  superchat: 'tally',
  raid: 'lift',
  redeem: 'pebble',
}
/** A variation for big amounts (an amount condition on a paid event) gets Bloom. */
export function suggestedSound(
  key: EventKey,
  v: Pick<DesignVariation, 'condition'>,
): PlayableSound {
  const paid =
    key === 'tip' || key === 'superchat' || key === 'bits' || key === 'kicks' || key === 'jewels'
  return paid && v.condition?.type === 'amount_at_least' ? 'bloom' : SUGGESTED_SOUND[key]
}
/**
 * The design with every event's suggested sound. Events without their own look get one (a
 * copy of the look they used), so each can sound different. Own sound files stay; volume,
 * and everything else, stays.
 */
export function withSuggestedSounds<D extends Design>(d: D): D {
  if (d.kind !== 'alert') return d
  const mapSound = (key: EventKey, vs: DesignVariation[]) => ({
    variations: vs.map((v) =>
      v.look.sound.ref
        ? v
        : {
            ...v,
            look: { ...v.look, sound: { ...v.look.sound, builtin: suggestedSound(key, v) } },
          },
    ),
  })
  const events: AlertContent['events'] = { ...d.content.events }
  for (const key of BASE_EVENT_KEYS) {
    const own = d.content.events[key]?.variations
    const vs = own ?? structuredClone(looksFor(d, key)).map((v, i) => ({ ...v, id: `${key}-${i}` }))
    if (vs.length > 0) events[key] = mapSound(key, vs)
  }
  if (d.content.events.jewels?.variations?.length) {
    events.jewels = mapSound('jewels', d.content.events.jewels.variations)
  }
  const platform_events: AlertContent['platform_events'] | undefined = d.content.platform_events
    ? structuredClone(d.content.platform_events)
    : undefined
  if (platform_events) {
    for (const map of Object.values(platform_events)) {
      if (!map) continue
      for (const [key, looks] of Object.entries(map) as [
        EventKey,
        { variations: DesignVariation[] } | undefined,
      ][]) {
        if (looks?.variations?.length) map[key] = mapSound(key, looks.variations)
      }
    }
  }
  const content: AlertContent = platform_events ? { events, platform_events } : { events }
  return { ...d, content } as D
}
export const STYLE_LABEL: Record<StyleTag, string> = {
  minimal: 'Minimal',
  bold: 'Bold',
  retro: 'Retro',
  playful: 'Playful',
  tech: 'Tech',
  cozy: 'Cozy',
}
export const MOTION_LABEL: Record<MotionTag, string> = {
  still: 'Still',
  smooth: 'Smooth',
  lively: 'Lively',
  bouncy: 'Bouncy',
}
export const KIND_LABEL_DESIGN: Record<DesignKind, string> = {
  alert: 'Alerts',
  theme: 'Themes',
  scene: 'Scenes',
  widget: 'Widgets',
}
export const CLIP_LABEL: Record<ShapeClip, string> = {
  chevron: 'Chevron',
  arrow: 'Arrow',
  hexagon: 'Hexagon',
  octagon: 'Octagon',
  diamond: 'Diamond',
  star: 'Star',
  burst: 'Burst',
  ticket: 'Ticket',
  ribbon: 'Ribbon',
  tag: 'Tag',
  parallelogram: 'Slanted bar',
  cut: 'Cut corners',
  shield: 'Shield',
  wave: 'Wavy top',
  torn: 'Torn paper',
  cloud: 'Cloud',
  blob: 'Blob',
  heart: 'Heart',
  drop: 'Flame',
  leaf: 'Leaf',
  moon: 'Moon',
  bolt: 'Bolt',
  pennant: 'Pennant',
  trapezoid: 'Trapezoid',
  steps: 'Pixel steps',
  sparkle: 'Sparkle',
  cross: 'Plus',
  bat: 'Bat',
}
export const PATTERN_LABEL: Record<ShapePattern, string> = {
  dots: 'Dots',
  grid: 'Grid',
  lines: 'Lines',
  scanlines: 'Scan lines',
  stripes: 'Stripes',
  checker: 'Checker',
  halftone: 'Halftone',
  waves: 'Waves',
  zigzag: 'Zigzag',
  rays: 'Sun rays',
  rings: 'Rings',
  paper: 'Paper',
  perspective: 'Horizon grid',
  blinds: 'Sunset bands',
  stars: 'Stars',
  sparkles: 'Sparkles',
  confetti: 'Confetti',
  bokeh: 'Bokeh',
  snow: 'Snow',
  embers: 'Embers',
  rain: 'Rain',
  petals: 'Petals',
  leaves: 'Leaves',
  lights: 'String lights',
  bubbles: 'Bubbles',
  fireflies: 'Fireflies',
  pixels: 'Pixels',
  eq: 'Music bars',
  shimmer: 'Soft glow (old Shimmer)',
}
export const FRAME_VARIANT_LABEL: Record<FrameVariant, string> = {
  hud: 'HUD brackets',
  sketch: 'Sketch',
  tube: 'Neon tube',
  pixel: 'Pixel',
  film: 'Film strip',
  polaroid: 'Instant photo',
  gold: 'Gold bevel',
  tape: 'Taped',
  chevron: 'Chevrons',
  holo: 'Holographic',
  vhs: 'VHS',
  circle: 'Circle',
  bulbs: 'Light bulbs',
  stitch: 'Stitched',
  brush: 'Brush stroke',
  deco: 'Art deco',
}
export const TEXT_EFFECT_LABEL: Record<TextEffect, string> = {
  gradient: 'Gradient',
  chrome: 'Chrome',
  neon: 'Neon',
  extrude: '3D extrude',
  outline: 'Outline only',
  glitch: 'Glitch',
  sticker: 'Sticker',
  marker: 'Highlighter',
  long_shadow: 'Long shadow',
  stamp: 'Stamp',
}
export const SCENE_LABEL: Record<string, string> = {
  in_game: 'In game',
  just_chatting: 'Just chatting',
  starting_soon: 'Starting soon',
  getting_ready: 'Getting ready',
  brb: 'Be right back',
  paused: 'Paused',
  offline: 'Offline',
  ending: 'Ending',
}

// ---------------------------------------------------------------------- picking

/** core::design::event_key */
export function eventKey(e: FerroEvent): EventKey | null {
  const k = e.kind
  switch (k.type) {
    case 'follow':
      return 'follow'
    case 'subscription':
      if (e.platform === 'youtube') return 'member'
      return k.months >= 2 ? 'resub' : 'sub'
    case 'gift_batch':
      return 'gift'
    case 'platform_gift':
      if (k.value.unit === 'kicks') return 'kicks'
      if (k.value.unit === 'jewels') return 'jewels'
      return 'bits'
    case 'paid_message':
      return 'superchat'
    case 'tip':
      return 'tip'
    case 'raid':
      return 'raid'
    case 'reward_redemption':
      return 'redeem'
    default:
      return null
  }
}

/** Looks tried in order: its own, then the plainer one it resembles. */
export function fallbacks(key: EventKey): EventKey[] {
  switch (key) {
    case 'resub':
    case 'member':
    case 'gift':
      return [key, 'sub']
    case 'kicks':
      return [key, 'bits']
    case 'jewels':
      return [key, 'bits']
    case 'superchat':
      return [key, 'tip']
    default:
      return [key]
  }
}

/** core::design::pick: checks `platform_events[platform][key]` before `events[key]`, first match wins on ties. */
export function pickLook(
  d: Design,
  e: FerroEvent,
  rand: () => number = Math.random,
): { key: EventKey; variation: DesignVariation } | null {
  if (d.kind !== 'alert') return null
  const key = eventKey(e)
  if (!key) return null
  const plat = d.content.platform_events?.[e.platform]
  let looks: { variations: DesignVariation[] } | undefined
  for (const k of fallbacks(key)) {
    looks = plat?.[k]
    if (looks) break
  }
  if (!looks) {
    for (const k of fallbacks(key)) {
      looks = d.content.events[k]
      if (looks) break
    }
  }
  if (!looks) return null
  const matching = looks.variations.filter((v) => v.condition && matches(v.condition, e))
  const top = Math.max(...matching.map((v) => v.priority))
  const tied = matching.filter((v) => v.priority === top)
  // The first of the highest priority; looks given a chance share the alerts by it (every
  // weight at the default: the first, so existing designs play as they did).
  const best: DesignVariation | null =
    tied.length <= 1 || tied.every((v) => (v.weight ?? 1) === 1)
      ? (tied[0] ?? null)
      : pickByWeight(tied, rand)
  const v = best ?? looks.variations.find((x) => x.condition === null) ?? null
  return v ? { key, variation: v } : null
}

/** core::design::pick_by_weight: a zero weight never wins beside a weighted look; all zero are equal. */
function pickByWeight(tied: DesignVariation[], rand: () => number): DesignVariation {
  const w = (v: DesignVariation) => Math.max(0, Math.trunc(v.weight ?? 1))
  const total = tied.reduce((n, v) => n + w(v), 0)
  if (total === 0) return tied[Math.min(tied.length - 1, Math.floor(rand() * tied.length))]!
  let roll = Math.floor(rand() * total)
  for (const v of tied) {
    if (roll < w(v)) return v
    roll -= w(v)
  }
  return tied[tied.length - 1]!
}

/** The variation for a design event key directly (the designer's or platform editor's preview). */
export function looksFor(d: Design, key: EventKey, platform?: Platform): DesignVariation[] {
  if (d.kind !== 'alert') return []
  const plat = platform ? d.content.platform_events?.[platform] : undefined
  if (plat) {
    for (const k of fallbacks(key)) {
      const l = plat[k]
      if (l) return l.variations
    }
  }
  for (const k of fallbacks(key)) {
    const l = d.content.events[k]
    if (l) return l.variations
  }
  return []
}

/** core::design::allows_tts: the minimum applies to paid amounts only (money, Bits/KICKs). */
export function allowsTts(look: AlertLook, e: FerroEvent): boolean {
  const paid =
    e.kind.type === 'tip' || e.kind.type === 'paid_message' || e.kind.type === 'platform_gift'
  const a = paid ? amountOf(e, null) : null
  return look.tts.enabled && (a === null || a >= look.tts.min_amount)
}

export const HIGHLIGHT_VARS = [
  'name',
  'amount',
  'value',
  'count',
  'count_text',
  'viewers',
  'viewers_text',
  'reward',
] as const

/** Renders a look's template into highlighted runs for an event. */
export function textParts(src: string, e: FerroEvent): TextPart[] {
  try {
    return Template.parse(withPlurals(src)).renderParts(eventVars(e), HIGHLIGHT_VARS)
  } catch {
    return [{ text: src, hl: false }]
  }
}

const joinParts = (p: TextPart[]) => p.map((x) => x.text).join('')

/** Removes default `text_width` / `text_lines` so saved/wire looks match the engine's skip_serializing_if. */
export function omitDefaultTextBox(look: AlertLook): AlertLook {
  const copy = structuredClone(look)
  if (copy.text_width === DEFAULT_TEXT_WIDTH || copy.text_width === undefined) {
    delete copy.text_width
  }
  if (copy.text_lines === DEFAULT_TEXT_LINES || copy.text_lines === undefined) {
    delete copy.text_lines
  }
  if (copy.shadow_style === undefined) {
    delete copy.shadow_style
  }
  return copy
}

/** Strips default `text_width` / `text_lines` from every look inside an alert design clone. */
export function stripDefaultTextBox<T extends Design>(d: T): T {
  const copy = structuredClone(d)
  if (copy.kind !== 'alert') return copy
  for (const looks of alertLooksList(copy.content)) {
    for (const v of looks?.variations ?? []) {
      v.look = omitDefaultTextBox(v.look)
    }
  }
  return copy
}

/** core::design::render_onto */
export function renderOnto(
  alert: RenderedAlert,
  d: Design,
  key: EventKey,
  v: DesignVariation,
  e: FerroEvent,
): RenderedAlert {
  if (alert.custom) return alert
  const look = v.look
  const safeCss = checkAndCanonicalizeCss('css', look.css).css ?? ''
  const title_parts = textParts(look.title, e)
  const body_parts = textParts(look.body, e)
  const user = (r: string | null) => (r && !r.startsWith('asset:') ? r : null)
  const view: AlertDesignView = {
    design_id: d.id,
    variation_id: v.id,
    event_key: key,
    branded: d.branded,
    look: omitDefaultTextBox({ ...look, css: safeCss }),
    title_parts,
    body_parts,
    intensity: intensityOf(e),
  }
  return {
    ...alert,
    title: joinParts(title_parts),
    body: joinParts(body_parts),
    image: look.media.kind === 'image' || look.media.kind === 'video' ? user(look.media.ref) : null,
    sound: user(look.sound.ref),
    volume: Math.min(Math.max(look.sound.volume, 0), 100),
    duration_ms: Math.min(Math.max(look.duration_ms, 1000), 60_000),
    layout: 'design',
    css: safeCss,
    design: view,
  }
}

// ---------------------------------------------------------------------- branding

export const isBrandLayer = (l: Widget) => l.kind === 'layer' && l.config.type === 'brand'

/** Removes the Spark mark layers (and a widget design's mark) from a copy; a character stays. */
export function stripBrand<T extends Design>(d: T): T {
  const c = structuredClone(d)
  if (c.kind === 'theme')
    for (const s of c.content.scenes) s.layers = s.layers.filter((l) => !isBrandLayer(l))
  if (c.kind === 'scene') c.content.layers = c.content.layers.filter((l) => !isBrandLayer(l))
  if (c.kind === 'widget') delete c.content.style.brand
  // The characters stay (6 Dec): Duplicate & customise on Sparky keeps Sparky, editable.
  return c
}

function conditionUsesV2(c: Condition): boolean {
  if (c.type === 'tier_is') return true
  if (c.type === 'all' || c.type === 'any') return c.of.some(conditionUsesV2)
  return false
}

/** True when a design uses 4.0-only fields (`platform_events`, `jewels`, `tier_is`). */
/** Scene layers use a 4.0-only value 3.8.x validation refuses (`roll`, `drift`). */
function layersUseV2(layers: readonly Widget[]): boolean {
  return layers.some((w) => {
    if (w.kind !== 'layer') return false
    const c = w.config as { countdown_look?: unknown; anim?: { loop?: unknown } }
    return c.countdown_look === 'roll' || c.anim?.loop === 'drift'
  })
}

/**
 * core::design::Design::uses_v2_features: 4.0-only fields, so a 3.x engine says "made by a newer
 * Ferrocast". An alert's `slice`, `flow` or `liquid` headline motion, and on a scene layer the `roll` countdown look
 * or the `drift` loop (3.8.x refuses them). A layer's `slice` text motion stays schema 1: 3.8.x
 * ignores it.
 */
export function usesV2DesignFeatures(d: Design): boolean {
  if (d.kind === 'theme') return d.content.scenes.some((s) => layersUseV2(s.layers))
  if (d.kind === 'scene') return layersUseV2(d.content.layers)
  if (d.kind !== 'alert') return false
  const platKeys = Object.keys(d.content.platform_events ?? {})
  if (platKeys.length > 0 || d.content.events.jewels !== undefined) return true
  for (const looks of Object.values(d.content.events)) {
    for (const v of looks?.variations ?? []) {
      if (NEW_TEXT_ANIMS.includes(v.look.anim.text)) return true
      if (v.condition && conditionUsesV2(v.condition)) return true
    }
  }
  return false
}

/** A widget config that names a 4.1-only text entrance or a `text_loop`. */
const configUsesNewTextAnim = (config: unknown): boolean => {
  const c = config as { text_anim?: unknown; text_loop?: unknown } | null
  return (
    NEW_TEXT_ANIMS_4_1.includes(c?.text_anim as TextAnim) ||
    (typeof c?.text_loop === 'string' && c.text_loop !== 'none')
  )
}

/**
 * A scene's layers use a 4.1-only entrance that 4.0.x refuses: a text layer's `text_anim`, or a
 * live label's (core::design::layers_use_v3).
 */
function layersUseV3(layers: readonly Widget[]): boolean {
  return layers.some((w) => {
    if (w.kind === 'layer')
      return (w.config as { type?: unknown }).type === 'text' && configUsesNewTextAnim(w.config)
    return w.kind === 'label' && configUsesNewTextAnim(w.config)
  })
}

/**
 * core::design::Design::uses_v3_features: 4.1-only fields, so a 4.0.x engine says "made by a newer
 * Ferrocast" instead of refusing the entrance or silently dropping the loop: an alert look's
 * `fade_up`, `zoom_in`, `flip_in`, `slide_in` or `word_rise` headline, or any `text_loop`; and a
 * scene layer's text or live label with one of those entrances, and a label widget design with one.
 */
export function usesV3DesignFeatures(d: Design): boolean {
  if (d.kind === 'theme') return d.content.scenes.some((s) => layersUseV3(s.layers))
  if (d.kind === 'scene') return layersUseV3(d.content.layers)
  if (d.kind === 'widget')
    return d.content.widget === 'label' && configUsesNewTextAnim(d.content.config)
  if (d.kind !== 'alert') return false
  for (const looks of alertLooksList(d.content))
    for (const v of looks?.variations ?? []) {
      if (NEW_TEXT_ANIMS_4_1.includes(v.look.anim.text)) return true
      const loop = v.look.anim.text_loop
      if (loop !== undefined && loop !== 'none') return true
    }
  return false
}

/**
 * core::design::Design::uses_v5_features: 4.2 alert text box width / lines (non-default `text_width`
 * or `text_lines`; absent or `'normal'` / `2` keeps earlier formats).
 */
export function usesV5DesignFeatures(d: Design): boolean {
  if (d.kind !== 'alert') return false
  for (const looks of alertLooksList(d.content)) {
    for (const v of looks?.variations ?? []) {
      const w = v.look.text_width
      const n = v.look.text_lines
      if (
        (w !== undefined && w !== DEFAULT_TEXT_WIDTH) ||
        (n !== undefined && n !== DEFAULT_TEXT_LINES)
      )
        return true
    }
  }
  return false
}

/**
 * core::design::Design::uses_v6_features: format 6 (`shadow_style` present on an alert look).
 */
export function usesV6DesignFeatures(d: Design): boolean {
  if (d.kind !== 'alert') return false
  for (const looks of alertLooksList(d.content)) {
    for (const v of looks?.variations ?? []) {
      if (v.look.shadow_style !== undefined) return true
    }
  }
  return false
}

/**
 * Minimum design schema: `1` compatible with 3.x, `2` when 4.0-only fields are used, `3` when
 * 4.1-only fields are used, `4` when a streamer's own alert draws one of the app's characters,
 * `5` when an alert look sets a non-default `text_width` or `text_lines`, `6` when an alert look
 * sets `shadow_style`.
 */
export function requiredDesignSchema(d: Design): DesignSchema {
  if (usesV6DesignFeatures(d)) return 6
  if (usesV5DesignFeatures(d)) return 5
  if (usesV4DesignFeatures(d)) return 4
  if (usesV3DesignFeatures(d)) return 3
  return usesV2DesignFeatures(d) ? 2 : 1
}

/** core::design::Design::into_user: never built-in, branded or Pro; fresh id and times. */
export function intoUser<T extends Design>(
  d: T,
  id: string,
  origin: { type: OriginKind; from: string | null; source?: string | null },
  now: number,
): T {
  const c = stripDefaultTextBox(stripBrand(d))
  return {
    ...c,
    id,
    built_in: false,
    branded: false,
    pro: false,
    origin,
    created_at: now,
    updated_at: now,
    // Not built-in any more, so a character makes it format 4 (as the engine's into_user does).
    schema: requiredDesignSchema({ ...c, built_in: false }),
  }
}

const LAYER_MEDIA_KEYS = ['media', 'alt_media', 'poster', 'on_show_media', 'loop_media'] as const

function alertLooksList(c: AlertContent): ({ variations: DesignVariation[] } | undefined)[] {
  const out = [...Object.values(c.events)]
  for (const map of Object.values(c.platform_events ?? {})) {
    if (map) out.push(...Object.values(map))
  }
  return out
}

const usesGraphic = (v: DesignVariation) => v?.look?.media?.kind === 'graphic'

/** core::design::Design::uses_v4_features: a streamer's alert with a character (a built-in never leaves the catalogue). */
function usesV4DesignFeatures(d: Design): boolean {
  return (
    !d.built_in &&
    d.kind === 'alert' &&
    alertLooksList(d.content).some((l) => l?.variations?.some(usesGraphic))
  )
}

/** Library media ids a design uses (not bundled `asset:` files). */
export function designMediaIds(d: Design): string[] {
  const out: string[] = []
  const push = (r: unknown) => {
    if (typeof r === 'string' && r && !r.startsWith('asset:') && !out.includes(r)) out.push(r)
  }
  if (d.kind === 'alert')
    for (const l of alertLooksList(d.content))
      for (const v of l?.variations ?? []) {
        push(v.look.media.ref)
        push(v.look.media.alt_ref)
        push(v.look.sound.ref)
      }
  const layers =
    d.kind === 'theme'
      ? d.content.scenes.flatMap((s) => s.layers)
      : d.kind === 'scene'
        ? d.content.layers
        : []
  for (const l of layers) {
    if (l.kind !== 'layer') continue
    const cfg = l.config as unknown as Record<string, unknown>
    for (const k of LAYER_MEDIA_KEYS) push(cfg[k])
  }
  return out
}

export function remapMedia<T extends Design>(d: T, map: Record<string, string>): T {
  const c = structuredClone(d)
  const swap = (r: string | null) => (r && map[r] ? map[r] : r)
  if (c.kind === 'alert')
    for (const l of alertLooksList(c.content))
      for (const v of l?.variations ?? []) {
        v.look.media.ref = swap(v.look.media.ref)
        if (v.look.media.alt_ref) v.look.media.alt_ref = swap(v.look.media.alt_ref)
        v.look.sound.ref = swap(v.look.sound.ref)
      }
  const layers =
    c.kind === 'theme'
      ? c.content.scenes.flatMap((s) => s.layers)
      : c.kind === 'scene'
        ? c.content.layers
        : []
  for (const l of layers) {
    if (l.kind !== 'layer') continue
    const cfg = l.config as unknown as Record<string, unknown>
    for (const k of LAYER_MEDIA_KEYS) {
      if (typeof cfg[k] === 'string') cfg[k] = swap(cfg[k] as string) ?? cfg[k]
    }
  }
  return c
}

// ---------------------------------------------------------------------- value checks

export { canonicalizeCss, checkAndCanonicalizeCss, checkCss, isColor }

function canonicalizeWidgetEntry(w: Widget): Widget {
  if (!isObj(w.config)) return w
  const cfg = { ...w.config } as Record<string, unknown>
  let changed = false
  if (w.kind === 'layer' && typeof cfg.css === 'string') {
    const checked = checkAndCanonicalizeCss('config.css', cfg.css)
    if (checked.css !== null && checked.css !== cfg.css) {
      cfg.css = checked.css
      changed = true
    }
  }
  if ('custom' in cfg && cfg.custom !== undefined && cfg.custom !== null) {
    const res = canonicalizeWidgetCustom(w.kind, cfg.custom)
    if (res.custom !== null) {
      cfg.custom = res.custom
      changed = true
    }
  }
  return changed ? ({ ...w, config: cfg } as unknown as Widget) : w
}

/** Rewrites valid custom CSS and HTML inside widgets/layers to their canonical output for storage. */
export function canonicalizeLayout(widgets: Widget[]): Widget[] {
  return widgets.map(canonicalizeWidgetEntry)
}

function canonicalizeAlertLooksMap(
  map: Partial<Record<EventKey, { variations: DesignVariation[] }>> | undefined,
): Partial<Record<EventKey, { variations: DesignVariation[] }>> | undefined {
  if (!map) return map
  const out: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}
  for (const [k, entry] of Object.entries(map) as [EventKey, { variations: DesignVariation[] }][]) {
    if (!entry) continue
    out[k] = {
      variations: entry.variations.map((v) => {
        const checked = checkAndCanonicalizeCss('look.css', v.look.css)
        if (checked.css === null || checked.css === v.look.css) return v
        return { ...v, look: { ...v.look, css: checked.css } }
      }),
    }
  }
  return out
}

/** Rewrites valid custom CSS and HTML inside a design to canonical output for storage. */
export function canonicalizeDesign(d: Design): Design {
  switch (d.kind) {
    case 'alert':
      return {
        ...d,
        content: {
          ...d.content,
          events: canonicalizeAlertLooksMap(d.content.events) ?? {},
          ...(d.content.platform_events
            ? {
                platform_events: Object.fromEntries(
                  Object.entries(d.content.platform_events).map(([plat, m]) => [
                    plat,
                    canonicalizeAlertLooksMap(m),
                  ]),
                ) as typeof d.content.platform_events,
              }
            : {}),
        },
      }
    case 'theme':
      return {
        ...d,
        content: {
          ...d.content,
          scenes: d.content.scenes.map((s) => ({ ...s, layers: canonicalizeLayout(s.layers) })),
        },
      }
    case 'scene':
      return {
        ...d,
        content: { ...d.content, layers: canonicalizeLayout(d.content.layers) },
      }
    case 'widget': {
      const cfg = d.content.config as Record<string, unknown> | undefined
      if (!cfg || !('custom' in cfg) || cfg.custom === undefined || cfg.custom === null) return d
      const res = canonicalizeWidgetCustom(d.content.widget, cfg.custom)
      if (res.custom === null) return d
      return {
        ...d,
        content: { ...d.content, config: { ...cfg, custom: res.custom } },
      }
    }
  }
}

export function isMediaRef(s: unknown): boolean {
  if (typeof s !== 'string') return false
  if (s.startsWith('asset:')) {
    const p = s.slice(6)
    return (
      p.length > 0 &&
      p.length <= 200 &&
      /^[a-z0-9/_.-]+$/.test(p) &&
      !p.includes('..') &&
      !p.includes('//') &&
      !p.startsWith('/')
    )
  }
  return s.length > 0 && s.length <= 64 && /^[A-Za-z0-9]+$/.test(s)
}

export function isFontFamily(s: unknown): boolean {
  if (typeof s !== 'string') return false
  const n = Array.from(s).length
  return n >= 1 && n <= 60 && s.trim() === s && /^[\p{L}\p{N} -]+$/u.test(s) && !s.includes('  ')
}

const clip = (s: string) => Array.from(s).slice(0, 40).join('')

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const present = (o: Obj, k: string) => o[k] !== undefined && o[k] !== null

function optStr(o: Obj, path: string, key: string): string | null | { err: string } {
  if (!present(o, key)) return null
  return typeof o[key] === 'string' ? (o[key] as string) : { err: `${path}.${key}: must be text.` }
}
function numIn(o: Obj, path: string, key: string, lo: number, hi: number): string | null {
  if (!present(o, key)) return null
  const n = o[key]
  return typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
    ? null
    : `${path}.${key}: must be a number from ${lo} to ${hi}.`
}
function oneOf(o: Obj, path: string, key: string, allowed: readonly string[]): string | null {
  const v = optStr(o, path, key)
  if (v === null) return null
  if (typeof v !== 'string') return v.err
  return allowed.includes(v)
    ? null
    : `${path}.${key}: "${clip(v)}" isn't one of ${allowed.join(', ')}.`
}
function optColor(o: Obj, path: string, key: string): string | null {
  const v = optStr(o, path, key)
  if (v === null) return null
  if (typeof v !== 'string') return v.err
  return isColor(v) ? null : `${path}.${key}: "${clip(v)}" isn't a colour; use #rrggbb.`
}
function optBool(o: Obj, path: string, key: string): string | null {
  return !present(o, key) || typeof o[key] === 'boolean'
    ? null
    : `${path}.${key}: must be true or false.`
}
function textLen(o: Obj, path: string, key: string, max: number): string | null {
  const v = optStr(o, path, key)
  if (v === null) return null
  if (typeof v !== 'string') return v.err
  return Array.from(v).length > max ? `${path}.${key}: can be up to ${max} characters.` : null
}
const first = (...checks: (string | null)[]) => checks.find((c) => c !== null) ?? null

/** A text layer's extra rotator lines: up to 8 lines of up to 80 characters. */
function rotateItems(o: Obj, path: string): string | null {
  if (!present(o, 'rotate')) return null
  const v = o.rotate
  if (!Array.isArray(v) || v.length > MAX_ROTATE_ITEMS)
    return `${path}.rotate: give up to ${MAX_ROTATE_ITEMS} lines to show in turn.`
  for (const [i, s] of v.entries())
    if (typeof s !== 'string' || Array.from(s).length > MAX_ROTATE_TEXT)
      return `${path}.rotate[${i}]: each line is text of up to ${MAX_ROTATE_TEXT} characters.`
  return null
}

/** core::layer::validate */
export function validateLayer(config: unknown): string | null {
  const path = 'config'
  if (!isObj(config)) return 'config: must be an object.'
  const t = optStr(config, path, 'type')
  if (t === null) return 'config.type: say which kind of layer this is.'
  if (typeof t !== 'string') return t.err
  if (!(LAYER_TYPES as readonly string[]).includes(t))
    return `config.type: "${clip(t)}" isn't one of ${LAYER_TYPES.join(', ')}.`
  let e: string | null
  switch (t) {
    case 'image': {
      const m = optStr(config, path, 'media')
      if (m === null) return 'config.media: pick a picture for this layer.'
      if (typeof m !== 'string') return m.err
      if (!isMediaRef(m)) return `config.media: "${clip(m)}" isn't a file from your media library.`
      e = first(
        oneOf(config, path, 'fit', ['cover', 'contain', 'fill']),
        numIn(config, path, 'radius', 0, 2000),
      )
      break
    }
    case 'video': {
      const m = optStr(config, path, 'media')
      if (m === null) return 'config.media: pick a video for this layer.'
      if (typeof m !== 'string') return m.err
      if (!isMediaRef(m)) return `config.media: "${clip(m)}" isn't a file from your media library.`
      e = first(
        ...(['alt_media', 'poster'] as const).map((k) => {
          const v = optStr(config, path, k)
          if (v === null) return null
          if (typeof v !== 'string') return v.err
          return isMediaRef(v)
            ? null
            : `config.${k}: "${clip(v)}" isn't a file from your media library.`
        }),
        oneOf(config, path, 'fit', ['contain', 'cover', 'fill']),
        numIn(config, path, 'radius', 0, 400),
        optBool(config, path, 'loop'),
        optBool(config, path, 'muted'),
        numIn(config, path, 'volume', 0, 1),
        numIn(config, path, 'playback_rate', 0.25, 4),
        numIn(config, path, 'hue', -180, 180),
      )
      break
    }
    case 'text': {
      const f = optStr(config, path, 'font')
      if (f !== null && typeof f !== 'string') return f.err
      if (typeof f === 'string' && !isFontFamily(f))
        return `config.font: "${clip(f)}" isn't a font name (letters, digits, spaces and hyphens).`
      e = first(
        textLen(config, path, 'text', MAX_LAYER_TEXT),
        numIn(config, path, 'size', 6, 400),
        numIn(config, path, 'weight', 100, 900),
        optColor(config, path, 'color'),
        oneOf(config, path, 'align', ['left', 'center', 'right']),
        optBool(config, path, 'uppercase'),
        optBool(config, path, 'italic'),
        numIn(config, path, 'letter_spacing', -0.2, 1),
        oneOf(config, path, 'shadow', SHADOWS),
        numIn(config, path, 'outline', 0, 20),
        optColor(config, path, 'outline_color'),
        oneOf(config, path, 'effect', TEXT_EFFECTS),
        optColor(config, path, 'color2'),
        oneOf(config, path, 'text_anim', TEXT_ANIMS),
        oneOf(config, path, 'text_loop', TEXT_LOOPS),
        oneOf(config, path, 'split', ['letters', 'words']),
        rotateItems(config, path),
        numIn(config, path, 'rotate_s', 2, 60),
        numIn(config, path, 'countdown', 1, 86_400),
        textLen(config, path, 'countdown_done', MAX_ROTATE_TEXT),
        optBool(config, path, 'countdown_restart'),
        optBool(config, path, 'countdown_show'),
        optBool(config, path, 'countdown_up'),
        oneOf(config, path, 'countdown_look', COUNTDOWN_LOOKS),
      )
      break
    }
    case 'fx': {
      const p = optStr(config, path, 'preset')
      if (p === null) return 'config.preset: pick a motion background.'
      if (typeof p !== 'string') return p.err
      e = first(
        oneOf(config, path, 'preset', FX_PRESETS),
        ...['color', 'color2', 'background'].map((c) => optColor(config, path, c)),
        numIn(config, path, 'speed', 0.25, 3),
        numIn(config, path, 'density', 0.5, 2),
        optBool(config, path, 'reactive'),
      )
      break
    }
    case 'music': {
      const f = optStr(config, path, 'font')
      if (f !== null && typeof f !== 'string') return f.err
      if (typeof f === 'string' && !isFontFamily(f))
        return `config.font: "${clip(f)}" isn't a font name (letters, digits, spaces and hyphens).`
      e = first(
        oneOf(config, path, 'look', ['wave', 'pulse']),
        ...['color', 'color2', 'text_color', 'background'].map((c) => optColor(config, path, c)),
        numIn(config, path, 'title_size', 8, 160),
        optBool(config, path, 'show_title'),
        optBool(config, path, 'only_playing'),
      )
      break
    }
    case 'sound': {
      e = first(
        oneOf(config, path, 'on_show', STINGERS),
        oneOf(config, path, 'at_zero', STINGERS),
        oneOf(config, path, 'loop', SOUND_LOOPS),
        ...['on_show_media', 'loop_media'].map((k) => {
          const m = optStr(config, path, k)
          if (m === null) return null
          if (typeof m !== 'string') return m.err
          return isMediaRef(m)
            ? null
            : `config.${k}: "${clip(m)}" isn't a file from your media library.`
        }),
        optBool(config, path, 'last_ticks'),
        optBool(config, path, 'duck'),
        numIn(config, path, 'volume', 0, 1),
      )
      break
    }
    case 'shape':
      e = first(
        oneOf(config, path, 'shape', ['rect', 'ellipse', 'line', 'slant', 'triangle']),
        optColor(config, path, 'fill'),
        optColor(config, path, 'fill2'),
        numIn(config, path, 'angle', 0, 360),
        optColor(config, path, 'stroke'),
        numIn(config, path, 'stroke_width', 0, 50),
        numIn(config, path, 'radius', 0, 2000),
        oneOf(config, path, 'clip', SHAPE_CLIPS),
        oneOf(config, path, 'pattern', SHAPE_PATTERNS),
        numIn(config, path, 'pattern_scale', 0.25, 4),
        oneOf(config, path, 'shadow', SHADOWS),
      )
      break
    case 'frame':
    case 'webcam':
      e = first(
        oneOf(config, path, 'style', ['line', 'double', 'corners', 'notch', 'glow']),
        optColor(config, path, 'color'),
        optColor(config, path, 'accent'),
        numIn(config, path, 'thickness', 1, 40),
        numIn(config, path, 'radius', 0, 400),
        textLen(config, path, 'label', 40),
        oneOf(config, path, 'variant', FRAME_VARIANTS),
      )
      break
    default:
      e = first(
        oneOf(config, path, 'variant', ['mark', 'badge', 'watermark']),
        optColor(config, path, 'color'),
      )
  }
  if (e) return e
  if (present(config, 'anim')) {
    const a = config.anim
    if (!isObj(a)) return 'config.anim: must be an object.'
    e = first(
      oneOf(a, 'config.anim', 'in', ANIM_IN),
      numIn(a, 'config.anim', 'delay_ms', 0, 10_000),
      oneOf(a, 'config.anim', 'loop', LOOPS),
    )
    if (e) return e
  }
  const css = optStr(config, path, 'css')
  if (css !== null) {
    if (typeof css !== 'string') return css.err
    const cssErr = checkCss('config.css', css)
    if (cssErr) return cssErr
  }
  if ('custom' in config && config.custom !== undefined && config.custom !== null) {
    const customErr = validateWidgetCustom('layer', config.custom)
    if (customErr) return customErr
  }
  return null
}

export const LABEL_SOURCES: ReadonlyArray<{
  value: LabelSource
  label: string
  group: 'Latest' | 'This stream' | 'This month' | 'All time' | 'Hype train'
}> = [
  { value: 'latest_follower', label: 'Latest follower', group: 'Latest' },
  { value: 'latest_sub', label: 'Latest subscriber', group: 'Latest' },
  { value: 'latest_gifter', label: 'Latest gifter', group: 'Latest' },
  { value: 'latest_tip', label: 'Latest tip', group: 'Latest' },
  { value: 'latest_bits', label: 'Latest bits', group: 'Latest' },
  { value: 'latest_raid', label: 'Latest raid', group: 'Latest' },
  { value: 'session_follows', label: 'Follows this stream', group: 'This stream' },
  { value: 'session_subs', label: 'Subs this stream', group: 'This stream' },
  { value: 'session_bits', label: 'Bits this stream', group: 'This stream' },
  { value: 'session_tips', label: 'Tips this stream', group: 'This stream' },
  { value: 'session_raids', label: 'Raids this stream', group: 'This stream' },
  { value: 'top_tip_session', label: 'Top tip this stream', group: 'This stream' },
  { value: 'top_supporter_session', label: 'Top supporter this stream', group: 'This stream' },
  { value: 'monthly_follows', label: 'Follows this month', group: 'This month' },
  { value: 'monthly_subs', label: 'Subs this month', group: 'This month' },
  { value: 'monthly_bits', label: 'Bits this month', group: 'This month' },
  { value: 'monthly_tips', label: 'Tips this month', group: 'This month' },
  { value: 'monthly_raids', label: 'Raids this month', group: 'This month' },
  { value: 'top_tip_monthly', label: 'Top tip this month', group: 'This month' },
  { value: 'top_supporter_monthly', label: 'Top supporter this month', group: 'This month' },
  { value: 'alltime_follows', label: 'All-time follows', group: 'All time' },
  { value: 'alltime_subs', label: 'All-time subs', group: 'All time' },
  { value: 'alltime_bits', label: 'All-time bits', group: 'All time' },
  { value: 'alltime_tips', label: 'All-time tips', group: 'All time' },
  { value: 'alltime_raids', label: 'All-time raids', group: 'All time' },
  { value: 'top_tip_alltime', label: 'All-time top tip', group: 'All time' },
  { value: 'top_supporter_alltime', label: 'All-time top supporter', group: 'All time' },
  { value: 'hype_train', label: 'Hype / combo train timer', group: 'Hype train' },
]

const LABEL_SOURCE_SET = new Set<string>(LABEL_SOURCES.map((s) => s.value))

export const SUPPORTED_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
] as const

const SUPPORTED_TIMEZONE_SET = new Set<string>(SUPPORTED_TIMEZONES)

/** core::overlay::validate_label */
export function validateLabelConfig(config: unknown): string | null {
  if (!isObj(config)) return 'config: must be an object.'
  const src = typeof config.source === 'string' ? config.source : null
  if (!src || !LABEL_SOURCE_SET.has(src)) return 'config.source: pick a valid label source.'
  if (config.template !== undefined) {
    if (typeof config.template !== 'string') return 'config.template: must be text.'
    const err = checkTemplate('config.template', config.template, 240)
    if (err) return err
  }
  if (config.theme !== undefined) {
    if (
      typeof config.theme !== 'string' ||
      config.theme.length === 0 ||
      config.theme.length > 40 ||
      !/^[A-Za-z0-9_-]+$/.test(config.theme)
    )
      return 'config.theme: use a valid theme id.'
  }
  if (config.timezone !== undefined) {
    if (typeof config.timezone !== 'string' || !SUPPORTED_TIMEZONE_SET.has(config.timezone))
      return `config.timezone: unsupported timezone '${String(config.timezone)}'.`
  }
  if (config.timezone_offset_min !== undefined) {
    if (
      typeof config.timezone_offset_min !== 'number' ||
      !Number.isInteger(config.timezone_offset_min) ||
      config.timezone_offset_min < -720 ||
      config.timezone_offset_min > 840
    )
      return 'config.timezone_offset_min: must be -720 to 840 minutes.'
  }
  const win = config.train_window_s ?? 120
  if (typeof win !== 'number' || !Number.isInteger(win) || win < 10 || win > 3600)
    return 'config.train_window_s: must be 10 to 3600 seconds.'
  if (config.train_step_s !== undefined) {
    const step = config.train_step_s
    if (typeof step !== 'number' || !Number.isInteger(step) || step < 1 || step > 600)
      return 'config.train_step_s: must be 1 to 600 seconds.'
  }
  const maxS = config.train_max_s ?? 300
  if (typeof maxS !== 'number' || !Number.isInteger(maxS) || maxS < 10 || maxS > 7200)
    return 'config.train_max_s: must be 10 to 7200 seconds.'
  if (maxS < win) return 'config.train_max_s: must be at least train_window_s.'
  if (config.train_threshold !== undefined) {
    const th = config.train_threshold
    if (typeof th !== 'number' || !Number.isInteger(th) || th < 1 || th > 50)
      return 'config.train_threshold: must be 1 to 50 events.'
  }
  const ta = oneOf(config, 'config', 'text_anim', TEXT_ANIMS)
  if (ta) return ta
  const tl = oneOf(config, 'config', 'text_loop', TEXT_LOOPS)
  if (tl) return tl
  return null
}

function optFont(o: Obj, path: string, key: string): string | null {
  const f = optStr(o, path, key)
  if (f === null) return null
  if (typeof f !== 'string') return f.err
  return isFontFamily(f)
    ? null
    : `${path}.${key}: "${clip(f)}" isn't a font name (letters, digits, spaces and hyphens).`
}

/** core::layer::validate_widget_style */
export function validateWidgetStyle(style: unknown, path = 'config.style'): string | null {
  if (!isObj(style)) return `${path}: must be an object.`
  const v = optStr(style, path, 'variant')
  if (v !== null) {
    if (typeof v !== 'string') return v.err
    if (v.length === 0 || v.length > 24 || !/^[a-z_]+$/.test(v))
      return `${path}.variant: use a short name in lowercase letters.`
  }
  return first(
    ...['font', 'title_font', 'value_font'].map((k) => optFont(style, path, k)),
    ...[
      'text',
      'accent',
      'background',
      'track',
      'muted',
      'border',
      'shadow_color',
      'outline',
      'title_color',
      'value_color',
    ].map((c) => optColor(style, path, c)),
    numIn(style, path, 'radius', 0, 64),
    numIn(style, path, 'font_size', 8, 120),
    numIn(style, path, 'bar_height', 2, 40),
    numIn(style, path, 'border_width', 0, 8),
    numIn(style, path, 'outline_width', 0, 4),
    numIn(style, path, 'title_size', 8, 120),
    numIn(style, path, 'value_size', 8, 120),
    numIn(style, path, 'anim_ms', 100, 2000),
    optBool(style, path, 'uppercase'),
    oneOf(style, path, 'brand', BRAND_SPOTS),
    oneOf(style, path, 'shadow', WIDGET_SHADOWS),
    oneOf(style, path, 'enter', WIDGET_ANIMS),
    oneOf(style, path, 'exit', WIDGET_ANIMS),
  )
}

/** core::overlay::Overlay::validate, for a layout of widgets (a scene or an overlay). */
export function validateLayout(
  name: string,
  width: number,
  height: number,
  widgets: Widget[],
): string | null {
  const n = Array.from(name.trim()).length
  if (n === 0 || n > 60) return "the name can't be empty or longer than 60 characters"
  if (!(width >= 320 && width <= 7680 && height >= 180 && height <= 4320))
    return 'the canvas must be between 320×180 and 7680×4320'
  if (widgets.length > MAX_OVERLAY_WIDGETS)
    return `an overlay can hold at most ${MAX_OVERLAY_WIDGETS} widgets`
  const ids = new Set<string>()
  for (const w of widgets) {
    if (ids.has(w.id)) return `two widgets share the id '${w.id}'`
    ids.add(w.id)
    const fits =
      [w.x, w.y, w.w, w.h].every(Number.isInteger) &&
      w.w > 0 &&
      w.h > 0 &&
      w.x >= 0 &&
      w.y >= 0 &&
      w.x + w.w <= width &&
      w.y + w.h <= height
    if (!fits) return `widget '${w.id}' is outside the canvas or has no size`
    if (!isObj(w.config) || utf8ByteLength(JSON.stringify(w.config)) > MAX_WIDGET_CONFIG_BYTES)
      return `widget '${w.id}': settings must be an object under 64 KB`
    const rot = w.rotation ?? 0
    const op = w.opacity ?? 1
    if (!(
      Number.isFinite(rot) &&
      rot >= -360 &&
      rot <= 360 &&
      Number.isFinite(op) &&
      op >= 0 &&
      op <= 1
    ))
      return `widget '${w.id}': rotation must be -360 to 360 degrees and opacity 0 to 1`
    if (w.kind === 'layer') {
      const e = validateLayer(w.config)
      if (e) return `layer '${w.id}': ${e}`
    } else {
      if (w.kind === 'label') {
        const e = validateLabelConfig(w.config)
        if (e) return `label '${w.id}': ${e}`
      }
      const ce = validateWidgetConfig(w.kind, w.config)
      if (ce) return `widget '${w.id}': ${ce}`
      if (isObj(w.config) && 'style' in w.config && w.config.style !== undefined) {
        const e = validateWidgetStyle(w.config.style)
        if (e) return `widget '${w.id}': ${e}`
      }
    }
  }
  return null
}

/** Hostnames Ferrocast already uses for Twitch, Kick, YouTube, 7TV, BTTV, and FFZ emotes. */
export const EMOTE_CDN_HOSTS = [
  'static-cdn.jtvnw.net',
  'files.kick.com',
  'images.kick.com',
  'cdn.7tv.app',
  'cdn.betterttv.net',
  'cdn.frankerfacez.com',
  'yt3.ggpht.com',
] as const

const EMOTE_CDN_SET = new Set<string>(EMOTE_CDN_HOSTS)
export const CREDITS_SECTIONS = [
  'followers',
  'subs',
  'gifters',
  'tippers',
  'raiders',
  'mods',
] as const
export const EMOTE_WALL_PHYSICS = ['bounce', 'rain', 'fountain'] as const
export const EMOTE_WALL_MAX_CAP = 120
const WIDGET_THEMES = new Set(['molten', 'daylight', 'arcade', 'minimal', 'sticker'])
const CHAT_PLATFORMS = new Set(['twitch', 'youtube', 'kick'])

/** Accepts only HTTPS URLs without userinfo/port/control chars whose host is an allowlisted emote CDN. */
export function isTrustedEmoteUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 512) return false
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code <= 32 || code === 127) return false
  }
  if (!raw.startsWith('https://')) return false
  const rest = raw.slice(8)
  const sep = rest.search(/[/?#\\]/)
  const authority = sep === -1 ? rest : rest.slice(0, sep)
  if (
    !authority ||
    authority.includes('@') ||
    authority.includes(':') ||
    !/^[A-Za-z0-9.-]+$/.test(authority) ||
    rest[authority.length] !== '/' ||
    rest.length <= authority.length + 1
  )
    return false
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
    return EMOTE_CDN_SET.has(u.hostname.toLowerCase())
  } catch {
    return false
  }
}

/** One of `allowed`, or left out (the engine's `check_counter_choice`). */
function counterChoice(
  config: Record<string, unknown>,
  key: string,
  allowed: readonly string[],
): string | null {
  const v = config[key]
  if (v === undefined || v === null) return null
  if (typeof v !== 'string') return `config.${key}: must be text.`
  return allowed.includes(v) ? null : `config.${key}: choose ${allowed.join(', ')}.`
}

/** A list of distinct names from `allowed`, 1 to all of them (`check_counter_list`). */
function counterList(
  config: Record<string, unknown>,
  key: string,
  allowed: readonly string[],
): string | null {
  const v = config[key]
  if (v === undefined || v === null) return null
  if (!Array.isArray(v)) return `config.${key}: must be a list.`
  if (v.length === 0 || v.length > allowed.length)
    return `config.${key}: choose at least one of ${allowed.join(', ')}.`
  const seen = new Set<string>()
  for (const item of v) {
    if (typeof item !== 'string') return `config.${key}: each entry must be text.`
    if (!allowed.includes(item)) return `config.${key}: choose from ${allowed.join(', ')}.`
    if (seen.has(item)) return `config.${key}: '${item}' is listed twice.`
    seen.add(item)
  }
  return null
}

/** The engine's `check_counter`, word for word. */
function validateCounterConfig(config: Record<string, unknown>): string | null {
  const bad =
    counterChoice(config, 'preset', COUNTER_PRESETS) ??
    counterChoice(config, 'look', COUNTER_LOOKS) ??
    counterChoice(config, 'motion', COUNTER_MOTIONS) ??
    counterList(config, 'platforms', COUNTER_PLATFORMS) ??
    counterList(config, 'metrics', COUNTER_METRICS)
  if (bad) return bad
  const label = config.label
  if (label !== undefined && label !== null) {
    if (typeof label !== 'string') return 'config.label: must be text.'
    // eslint-disable-next-line no-control-regex
    if ([...label].length > 40 || /[\x00-\x1f\x7f]/.test(label))
      return 'config.label: keep the label on one line up to 40 characters.'
  }
  const goal = config.goal
  if (goal !== undefined && goal !== null) {
    if (typeof goal !== 'number' || !Number.isInteger(goal) || goal < 0)
      return 'config.goal: must be a whole number, or empty for none.'
    if (goal < 1 || goal > COUNTER_MAX_GOAL)
      return `config.goal: must be between 1 and ${COUNTER_MAX_GOAL}, or empty for none.`
  }
  return null
}

export function validateWidgetConfig(kind: WidgetKind, config: unknown): string | null {
  if (!isObj(config)) {
    if (
      kind !== 'end_credits' &&
      kind !== 'emote_wall' &&
      kind !== 'chat_highlight' &&
      kind !== 'counter' &&
      kind !== 'subtitles'
    )
      return null
    return 'config: must be an object.'
  }
  if ('custom' in config && config.custom !== undefined && config.custom !== null) {
    const customErr = validateWidgetCustom(kind, config.custom)
    if (customErr) return customErr
  }
  if (
    kind !== 'end_credits' &&
    kind !== 'emote_wall' &&
    kind !== 'chat_highlight' &&
    kind !== 'counter' &&
    kind !== 'subtitles'
  )
    return null
  if (config.theme !== undefined && config.theme !== null) {
    if (typeof config.theme !== 'string' || !WIDGET_THEMES.has(config.theme))
      return 'config.theme: choose molten, daylight, arcade, minimal or sticker.'
  }
  if (kind === 'end_credits') {
    if (config.title !== undefined && config.title !== null) {
      if (typeof config.title !== 'string') return 'config.title: must be text.'
      // eslint-disable-next-line no-control-regex
      if ([...config.title].length > 80 || /[\x00-\x1f\x7f]/.test(config.title))
        return 'config.title: keep the heading on one line up to 80 characters.'
    }
    if (config.sections !== undefined) {
      if (
        !Array.isArray(config.sections) ||
        config.sections.length === 0 ||
        config.sections.length > 6
      )
        return 'config.sections: choose 1 to 6 credits sections.'
      const seen = new Set<string>()
      for (const item of config.sections) {
        if (typeof item !== 'string' || !(CREDITS_SECTIONS as readonly string[]).includes(item))
          return `config.sections: unknown section '${String(item)}'.`
        if (seen.has(item)) return `config.sections: '${item}' is listed twice.`
        seen.add(item)
      }
    }
    if (config.speed !== undefined) {
      if (
        typeof config.speed !== 'number' ||
        !Number.isFinite(config.speed) ||
        config.speed < 20 ||
        config.speed > 300
      )
        return 'config.speed: scroll speed must be between 20 and 300.'
    }
    if (config.font !== undefined && config.font !== null && !isFontFamily(config.font))
      return 'config.font: choose one of the built-in fonts or "system".'
    for (const k of ['text_color', 'accent_color', 'background'] as const) {
      const v = config[k]
      if (v !== undefined && v !== null) {
        if (typeof v !== 'string') return `config.${k}: must be a hex colour like #eef0f5.`
        if (v !== '' && !isColor(v))
          return `config.${k}: use a hex colour like #eef0f5 or clear it for the theme default.`
      }
    }
    if (config.loop !== undefined && config.loop !== null && typeof config.loop !== 'boolean')
      return 'config.loop: must be true or false.'
  } else if (kind === 'emote_wall') {
    if (config.platforms !== undefined) {
      if (!Array.isArray(config.platforms) || config.platforms.length > 3)
        return 'config.platforms: choose from twitch, youtube and kick.'
      const seen = new Set<string>()
      for (const item of config.platforms) {
        if (typeof item !== 'string' || !CHAT_PLATFORMS.has(item))
          return 'config.platforms: choose from twitch, youtube and kick.'
        if (seen.has(item)) return `config.platforms: '${item}' is listed twice.`
        seen.add(item)
      }
    }
    if (config.max_emotes !== undefined) {
      if (
        typeof config.max_emotes !== 'number' ||
        !Number.isInteger(config.max_emotes) ||
        config.max_emotes < 5 ||
        config.max_emotes > EMOTE_WALL_MAX_CAP
      )
        return 'config.max_emotes: must be a whole number from 5 to 120.'
    }
    if (config.size !== undefined) {
      if (
        typeof config.size !== 'number' ||
        !Number.isInteger(config.size) ||
        config.size < 24 ||
        config.size > 128
      )
        return 'config.size: must be between 24 and 128 px.'
    }
    if (config.lifetime_s !== undefined) {
      if (
        typeof config.lifetime_s !== 'number' ||
        !Number.isFinite(config.lifetime_s) ||
        config.lifetime_s < 1 ||
        config.lifetime_s > 20
      )
        return 'config.lifetime_s: must be between 1 and 20 seconds.'
    }
    if (config.physics !== undefined) {
      if (
        typeof config.physics !== 'string' ||
        !(EMOTE_WALL_PHYSICS as readonly string[]).includes(config.physics)
      )
        return 'config.physics: choose bounce, rain or fountain.'
    }
  } else if (kind === 'counter') {
    return validateCounterConfig(config)
  } else if (kind === 'chat_highlight') {
    if (config.duration_s !== undefined && config.duration_s !== null) {
      if (
        typeof config.duration_s !== 'number' ||
        !Number.isInteger(config.duration_s) ||
        config.duration_s < 5 ||
        config.duration_s > 3600
      )
        return 'config.duration_s: leave empty to stay until dismissed, or pick 5 to 3600 seconds.'
    }
    if (config.font_size !== undefined) {
      if (
        typeof config.font_size !== 'number' ||
        !Number.isInteger(config.font_size) ||
        config.font_size < 14 ||
        config.font_size > 48
      )
        return 'config.font_size: must be between 14 and 48 px.'
    }
    for (const k of ['show_badges', 'show_platform'] as const) {
      if (config[k] !== undefined && config[k] !== null && typeof config[k] !== 'boolean')
        return `config.${k}: must be true or false.`
    }
  } else if (kind === 'subtitles') {
    if (config.font_size !== undefined) {
      if (
        typeof config.font_size !== 'number' ||
        !Number.isInteger(config.font_size) ||
        config.font_size < 16 ||
        config.font_size > 72
      )
        return 'config.font_size: must be between 16 and 72 px.'
    }
    if (config.max_lines !== undefined) {
      if (
        typeof config.max_lines !== 'number' ||
        !Number.isInteger(config.max_lines) ||
        config.max_lines < 1 ||
        config.max_lines > 4
      )
        return 'config.max_lines: must be between 1 and 4.'
    }
    if (config.hide_after_s !== undefined) {
      if (
        typeof config.hide_after_s !== 'number' ||
        !Number.isInteger(config.hide_after_s) ||
        config.hide_after_s < 2 ||
        config.hide_after_s > 30
      )
        return 'config.hide_after_s: must be between 2 and 30 seconds.'
    }
    if (config.bg_opacity !== undefined) {
      if (
        typeof config.bg_opacity !== 'number' ||
        !Number.isFinite(config.bg_opacity) ||
        config.bg_opacity < 0 ||
        config.bg_opacity > 1
      )
        return 'config.bg_opacity: must be between 0 and 1.'
    }
    if (config.align !== undefined && config.align !== null) {
      if (
        typeof config.align !== 'string' ||
        (config.align !== 'left' && config.align !== 'center' && config.align !== 'right')
      )
        return 'config.align: choose left, center or right.'
    }
    for (const k of ['color', 'bg_color'] as const) {
      const v = config[k]
      if (v !== undefined && v !== null) {
        if (typeof v !== 'string' || (v !== '' && !isColor(v)))
          return `config.${k}: use a hex colour like #eef0f5 or clear it for the theme default.`
      }
    }
    if (config.font !== undefined && config.font !== null) {
      if (typeof config.font !== 'string' || (config.font !== '' && !isFontFamily(config.font)))
        return 'config.font: choose a valid font family.'
    }
  }
  return null
}

// ---------------------------------------------------------------------- design checks

const slug = (s: unknown, max: number): s is string =>
  typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9._-]+$/.test(s)

function within(path: string, v: number, lo: number, hi: number, unit = ''): string | null {
  return Number.isFinite(v) && v >= lo && v <= hi ? null : `${path}: must be ${lo} to ${hi}${unit}.`
}

function checkTemplate(path: string, src: string, max: number): string | null {
  if (Array.from(src).length > max) return `${path}: can be up to ${max} characters.`
  try {
    Template.parse(src)
    return null
  } catch (e) {
    return `${path}: ${e instanceof Error ? e.message : String(e)}.`
  }
}

function checkCondition(path: string, c: Condition, depth: number): string | null {
  if (depth > 4) return `${path}: conditions can be nested at most 4 deep.`
  switch (c.type) {
    case 'amount_at_least':
    case 'amount_below':
      if (!Number.isFinite(c.value) || c.value < 0 || c.value > 1e12)
        return `${path}.value: must be a number from 0 up.`
      if (c.currency !== null && !/^[A-Za-z]{3}$/.test(c.currency))
        return `${path}.currency: use a 3-letter currency code like INR.`
      return null
    case 'tier_at_least':
    case 'tier_is':
      return within(`${path}.tier`, c.tier, 1, 3)
    case 'months_at_least':
      return within(`${path}.months`, c.months, 0, 1200, ' months')
    case 'message_contains':
      return Array.from(c.text).length > 100 ? `${path}.text: can be up to 100 characters.` : null
    case 'all':
    case 'any':
      if (c.of.length === 0 || c.of.length > 10) return `${path}.of: combine 1 to 10 conditions.`
      for (const [i, x] of c.of.entries()) {
        const e = checkCondition(`${path}.of[${i}]`, x, depth + 1)
        if (e) return e
      }
      return null
    default:
      return null
  }
}

export function validateLook(path: string, l: AlertLook): string | null {
  const e = first(
    within(`${path}.media_size`, l.media_size, 24, 480, ' px'),
    (l.media.kind === 'image' || l.media.kind === 'video') && !l.media.ref
      ? `${path}.media.ref: pick the picture or video to show.`
      : null,
    // Presence, not truthiness: the engine's `Option<String>` makes "" a value (`Some("")`).
    l.media.kind === 'graphic' && l.media.graphic == null
      ? `${path}.media.graphic: pick the character to show.`
      : null,
    l.media.kind === 'graphic' && l.media.graphic != null && !isGraphicId(l.media.graphic)
      ? `${path}.media.graphic: "${clip(String(l.media.graphic))}" isn't one of Ferrocast's characters.`
      : null,
    l.media.kind !== 'graphic' && l.media.graphic != null
      ? `${path}.media.graphic: only the Character picture takes one.`
      : null,
    l.media.ref !== null && !isMediaRef(l.media.ref)
      ? `${path}.media.ref: "${clip(l.media.ref)}" isn't a file from your media library.`
      : null,
    l.media.alt_ref && l.media.kind !== 'video'
      ? `${path}.media.alt_ref: a Mac copy is only for a video.`
      : null,
    l.media.alt_ref && !isMediaRef(l.media.alt_ref)
      ? `${path}.media.alt_ref: "${clip(l.media.alt_ref)}" isn't a file from your media library.`
      : null,
    ...(['text_x', 'text_y', 'media_x', 'media_y'] as const).map((k) =>
      within(`${path}.offsets.${k}`, l.offsets[k], -400, 400, ' px'),
    ),
    checkTemplate(`${path}.title`, l.title, MAX_TITLE),
    checkTemplate(`${path}.body`, l.body, MAX_BODY),
    l.text_width === undefined || (TEXT_WIDTHS as readonly unknown[]).includes(l.text_width)
      ? null
      : `${path}.text_width: "${clip(String(l.text_width))}" isn't one of ${TEXT_WIDTHS.join(', ')}.`,
    l.text_lines === undefined ||
      (typeof l.text_lines === 'number' &&
        Number.isInteger(l.text_lines) &&
        l.text_lines >= MIN_TEXT_LINES &&
        l.text_lines <= MAX_TEXT_LINES)
      ? null
      : `${path}.text_lines: must be ${MIN_TEXT_LINES} to ${MAX_TEXT_LINES}.`,
    isFontFamily(l.font.family)
      ? null
      : `${path}.font.family: "${clip(l.font.family)}" isn't a font name (letters, digits, spaces and hyphens).`,
    within(`${path}.font.size`, l.font.size, 10, 160, ' px'),
    within(`${path}.font.weight`, l.font.weight, 100, 900),
    within(`${path}.font.letter_spacing`, l.font.letter_spacing, -0.2, 0.5),
    ...(['text', 'highlight', 'plate', 'accent', 'outline'] as const).map((k) =>
      isColor(l.colors[k])
        ? null
        : `${path}.colors.${k}: "${clip(String(l.colors[k]))}" isn't a colour; use #rrggbb.`,
    ),
    within(`${path}.outline`, l.outline, 0, 12),
    validateShadowStyle(`${path}.shadow_style`, l),
    within(`${path}.anim.in_ms`, l.anim.in_ms, 0, 3000, ' ms'),
    within(`${path}.anim.out_ms`, l.anim.out_ms, 0, 3000, ' ms'),
    within(`${path}.anim.text_delay_ms`, l.anim.text_delay_ms, 0, 10_000, ' ms'),
    l.anim.text_loop === undefined || (TEXT_LOOPS as readonly unknown[]).includes(l.anim.text_loop)
      ? null
      : `${path}.anim.text_loop: "${clip(String(l.anim.text_loop))}" isn't one of ${TEXT_LOOPS.join(', ')}.`,
    validateMotion(`${path}.motion`, l),
    l.sound.ref !== null && !isMediaRef(l.sound.ref)
      ? `${path}.sound.ref: "${clip(l.sound.ref)}" isn't a file from your media library.`
      : null,
    within(`${path}.sound.volume`, l.sound.volume, 0, 100),
    l.duration_ms < 1000 || l.duration_ms > 60_000
      ? `${path}.duration_ms: an alert stays 1 to 60 seconds.`
      : null,
    l.anim.in_ms + l.anim.out_ms >= l.duration_ms
      ? `${path}.duration_ms: leave time to read it between coming in and going out.`
      : null,
    !Number.isFinite(l.tts.min_amount) || l.tts.min_amount < 0 || l.tts.min_amount > 1e9
      ? `${path}.tts.min_amount: must be a number from 0 up.`
      : null,
    checkCss(`${path}.css`, l.css),
  )
  return e
}

/** core::design::ShadowStyle::validate */
function validateShadowStyle(path: string, l: AlertLook): string | null {
  if (l.shadow_style === undefined) return null
  if (
    l.shadow_style === null ||
    typeof l.shadow_style !== 'object' ||
    Array.isArray(l.shadow_style)
  )
    return `${path}: must be an object of shadow settings.`
  const s = l.shadow_style
  return first(
    isColor(s.color)
      ? null
      : `${path}.color: "${clip(String(s.color))}" isn't a colour; use #rrggbb.`,
    typeof s.opacity === 'number' &&
      Number.isInteger(s.opacity) &&
      s.opacity >= 0 &&
      s.opacity <= 100
      ? null
      : `${path}.opacity: must be 0 to 100.`,
    within(`${path}.blur`, s.blur, 0, 40, ' px'),
    within(`${path}.distance`, s.distance, 0, 40, ' px'),
    typeof s.angle === 'number' && Number.isInteger(s.angle) && s.angle >= 0 && s.angle <= 359
      ? null
      : `${path}.angle: must be 0 to 359 degrees.`,
  )
}

/** core::design::Motion::validate (a look without motion reads as the defaults). */
function validateMotion(path: string, l: AlertLook): string | null {
  if (l.motion === undefined) return null
  if (l.motion === null || typeof l.motion !== 'object' || Array.isArray(l.motion))
    return `${path}: must be an object of motion settings.`
  const m = motionOf(l)
  const b = MOTION_BOUNDS
  const pick = (k: string, v: unknown, ok: readonly unknown[]) =>
    ok.includes(v) ? null : `${path}.${k}: "${clip(String(v))}" isn't one of ${ok.join(', ')}.`
  const bool = (k: keyof typeof m) =>
    typeof m[k] === 'boolean' ? null : `${path}.${k}: must be true or false.`
  return first(
    pick('idle', m.idle, IDLES),
    pick('particles', m.particles, PARTICLES),
    pick('colors', m.colors, PARTICLE_COLORS),
    pick('position', m.position, SPOTS),
    pick('direction', m.direction, DIRECTIONS),
    m.recipe === null ? null : pick('recipe', m.recipe, RECIPE_IDS),
    ...(
      ['shake', 'flash', 'vignette', 'zoom_punch', 'by_amount', 'impact_sounds', 'beat'] as const
    ).map(bool),
    isColor(m.custom_color)
      ? null
      : `${path}.custom_color: "${clip(String(m.custom_color))}" isn't a colour; use #rrggbb.`,
    within(`${path}.bounce`, m.bounce, 0, b.bounce),
    within(`${path}.speed`, m.speed, b.speed[0], b.speed[1], '%'),
    within(`${path}.stagger`, m.stagger, 0, b.stagger, ' ms'),
    within(`${path}.bpm`, m.bpm, b.bpm[0], b.bpm[1], ' BPM'),
  )
}

function validateScene(path: string, s: Scene): string | null {
  const custom = /^custom_\d{1,3}$/.test(s.key)
  if (!(SCENE_KEYS as readonly string[]).includes(s.key) && !custom)
    return `${path}.key: use one of ${SCENE_KEYS.join(', ')} (or custom_1 to custom_999).`
  const n = Array.from(s.name.trim()).length
  if (n === 0 || n > 40) return `${path}.name: give the scene a name of 1 to 40 characters.`
  if (s.background !== null && !isColor(s.background))
    return `${path}.background: "${clip(s.background)}" isn't a colour; use #rrggbb.`
  const e = validateLayout(s.name, s.width, s.height, s.layers)
  return e ? `${path}.layers: ${e}.` : null
}

function validateAlertLooksMap(
  entries: [EventKey, { variations: DesignVariation[] }][],
  prefix: string,
): string | null {
  for (const [key, looks] of entries) {
    const base = `${prefix}.${key}`
    if (!EVENT_KEYS.includes(key)) return `${base}: that isn't an event Ferrocast alerts on.`
    if (looks.variations.length === 0 || looks.variations.length > MAX_VARIATIONS)
      return `${base}: needs 1 to ${MAX_VARIATIONS} looks.`
    if (looks.variations.filter((v) => v.condition === null).length !== 1)
      return `${base}: needs exactly one default look (a look without a condition).`
    const ids = new Set<string>()
    for (const [i, v] of looks.variations.entries()) {
      const p = `${base}.variations[${i}]`
      if (!slug(v.id, 64)) return `${p}.id: use letters, digits, dots, dashes or underscores.`
      if (ids.has(v.id)) return `${p}.id: two looks share the id "${v.id}".`
      ids.add(v.id)
      const vn = Array.from(v.name.trim()).length
      if (vn === 0 || vn > 40) return `${p}.name: give the look a name of 1 to 40 characters.`
      if (
        v.weight !== undefined &&
        (!Number.isInteger(v.weight) || v.weight < 0 || v.weight > MAX_WEIGHT)
      )
        return `${p}.weight: use 0 to ${MAX_WEIGHT}.`
      if (v.condition) {
        const e = checkCondition(`${p}.condition`, v.condition, 0)
        if (e) return e
      }
      const e = validateLook(`${p}.look`, v.look)
      if (e) return e
    }
  }
  return null
}

/** core::design::Design::validate: the message (naming the field) or null when fine. */
export function validateDesign(d: Design): string | null {
  if (d.schema > MAX_DESIGN_SCHEMA)
    return `This design was made by a newer Ferrocast (design format ${d.schema}). Update Ferrocast, then try again.`
  if (!slug(d.id, 80)) return 'id: use letters, digits, dots, dashes or underscores (up to 80).'
  const n = Array.from(d.name.trim()).length
  if (n === 0 || n > MAX_DESIGN_NAME)
    return `name: give the design a name of 1 to ${MAX_DESIGN_NAME} characters.`
  if (Array.from(d.description).length > MAX_DESCRIPTION)
    return `description: can be up to ${MAX_DESCRIPTION} characters.`
  if (d.branded && !d.built_in) return 'branded: only built-in designs carry the Ferrocast mark.'
  const layers =
    d.kind === 'theme'
      ? d.content.scenes.flatMap((s) => s.layers)
      : d.kind === 'scene'
        ? d.content.layers
        : []
  if (!d.branded && layers.some(isBrandLayer))
    return 'content: the Ferrocast mark layer is only in built-in designs; remove it.'
  switch (d.kind) {
    case 'alert': {
      const entries = Object.entries(d.content.events) as [
        EventKey,
        { variations: DesignVariation[] },
      ][]
      const platEntries = Object.entries(d.content.platform_events ?? {}) as [
        Platform,
        Partial<Record<EventKey, { variations: DesignVariation[] }>>,
      ][]
      // Platform-only content needs a look in some platform's map: `platform_events: { twitch: {} }`
      // has nothing to pick (the engine checks the same).
      if (
        entries.length === 0 &&
        platEntries.every(([, map]) => Object.keys(map ?? {}).length === 0)
      )
        return 'content.events: add a look for at least one event.'
      const baseErr = validateAlertLooksMap(entries, 'content.events')
      if (baseErr) return baseErr
      for (const [plat, map] of platEntries) {
        if (plat === 'facebook' || plat === 'ferrocast')
          return `content.platform_events.${plat}: that platform doesn't have stream alerts.`
        const platMapEntries = Object.entries(map ?? {}) as [
          EventKey,
          { variations: DesignVariation[] },
        ][]
        const err = validateAlertLooksMap(platMapEntries, `content.platform_events.${plat}`)
        if (err) return err
      }
      return null
    }
    case 'theme': {
      const t = d.content
      if (t.scenes.length === 0 || t.scenes.length > MAX_SCENES)
        return `content.scenes: a theme has 1 to ${MAX_SCENES} scenes.`
      const keys = new Set<string>()
      for (const [i, s] of t.scenes.entries()) {
        if (keys.has(s.key)) return `content.scenes[${i}].key: two scenes are both "${s.key}".`
        keys.add(s.key)
        const e = validateScene(`content.scenes[${i}]`, s)
        if (e) return e
      }
      if (t.alert_design !== null && !slug(t.alert_design, 80))
        return "content.alert_design: that isn't a design id."
      return null
    }
    case 'scene':
      return validateScene('content', d.content)
    case 'widget': {
      const w = d.content
      if ((w.widget as string) === 'layer')
        return 'content.widget: a widget design styles a live widget, not a layer.'
      return first(
        within('content.w', w.w, 40, 1920, ' px'),
        within('content.h', w.h, 20, 1080, ' px'),
        !isObj(w.config) || 'style' in w.config
          ? "content.config: must be the widget's settings, without its style."
          : null,
        isObj(w.config) && utf8ByteLength(JSON.stringify(w.config)) > MAX_WIDGET_CONTENT_BYTES
          ? 'content.config: widget settings must be under 16 KB.'
          : null,
        validateWidgetConfig(w.widget, w.config)?.replace(/^config\./, 'content.config.') ?? null,
        validateWidgetStyle(w.style, 'content.style'),
      )
    }
  }
}

// ---------------------------------------------------------------------- builders

/** A plain look to start a design from (the designer's "Start from scratch"). */
export function baseLook(over: Partial<AlertLook> = {}): AlertLook {
  return {
    frame: 'plate',
    layout: 'above',
    media: { kind: 'emblem', ref: null },
    media_size: 150,
    offsets: { text_x: 0, text_y: 0, media_x: 0, media_y: 0 },
    title: '{name} did something',
    body: '{message}',
    font: {
      family: 'Bricolage Grotesque',
      source: 'bundled',
      size: 42,
      weight: 800,
      uppercase: false,
      italic: false,
      letter_spacing: 0,
    },
    colors: {
      text: '#eef0f4',
      highlight: '#ffa424',
      plate: '#101216',
      accent: '#33d4ff',
      outline: '#07080a',
    },
    plate: true,
    shadow: 'soft',
    outline: 0,
    anim: { in: 'magnet', out: 'sink', text: 'wave', in_ms: 650, out_ms: 450, text_delay_ms: 300 },
    sound: { ref: null, builtin: 'chime', volume: 70 },
    duration_ms: 6000,
    tts: { enabled: false, min_amount: 0 },
    brand: 'corner',
    css: '',
    ...over,
  }
}

/** Default headline and message for each event, in the designer's words. */
export const EVENT_TEXT: Record<EventKey, { title: string; body: string }> = {
  follow: { title: '{name} just followed', body: 'Welcome in!' },
  sub: { title: '{name} subscribed', body: '{message}' },
  resub: { title: '{name} subscribed for {months_text}', body: '{message}' },
  gift: { title: '{name} gifted {count_text}', body: 'Thank you!' },
  member: { title: '{name} became a member', body: '{message}' },
  bits: { title: '{name} cheered {value}', body: '{message}' },
  kicks: { title: '{name} sent {value}', body: '{message}' },
  jewels: { title: '{name} sent {value}', body: '{message}' },
  tip: { title: '{name} tipped {amount}', body: '{message}' },
  superchat: { title: '{name} sent {amount}', body: '{message}' },
  raid: { title: '{name} is raiding with {viewers_text}', body: 'Say hi to the raiders' },
  redeem: { title: '{name} redeemed {reward}', body: '{message}' },
}

/** Every event's default look from one base look (per-event text filled in). */
export function eventsFrom(
  base: AlertLook,
  perEvent: Partial<Record<EventKey, Partial<AlertLook>>> = {},
) {
  const events: Partial<Record<EventKey, { variations: DesignVariation[] }>> = {}
  const keys = perEvent.jewels ? EVENT_KEYS : BASE_EVENT_KEYS
  for (const key of keys) {
    const look: AlertLook = {
      ...structuredClone(base),
      ...EVENT_TEXT[key],
      ...(perEvent[key] ?? {}),
    }
    events[key] = {
      variations: [
        {
          id: `${key}-0`,
          name: `Every ${EVENT_LABEL[key].toLowerCase()}`,
          condition: null,
          priority: 0,
          look,
        },
      ],
    }
  }
  return events
}

/** Default look for a brand-new alert design: 3 px outline + small readable shadow. */
export function newAlertDefaultLook(over: Partial<AlertLook> = {}): AlertLook {
  return baseLook({
    shadow: 'soft',
    shadow_style: { ...DEFAULT_READABLE_SHADOW },
    outline: 3,
    ...over,
  })
}

/** A new design from scratch; each event starts with its suggested sound (owner, 20 Oct). */
export function newAlertDesign(name: string, base: AlertLook = newAlertDefaultLook()): Design {
  const d: Design = withSuggestedSounds({
    schema: 1,
    id: 'new',
    kind: 'alert',
    name,
    description: '',
    tags: { style: 'bold', motion: 'smooth' },
    pro: false,
    built_in: false,
    branded: false,
    origin: { type: 'scratch', from: null },
    content: { events: eventsFrom(base) },
    created_at: 0,
    updated_at: 0,
  })
  d.schema = requiredDesignSchema(d)
  return d
}

// ---------------------------------------------------------------------- previews

/** A worst-case viewer name for "Long name" previews. */
export const LONG_NAME = 'TheLegendaryChaiDrinker_9000xX'

/** core engine `set_amount`: puts an amount (major units) into a sample event. */
export function withAmount(e: FerroEvent, amount: number): FerroEvent {
  const c = structuredClone(e)
  const whole = Math.max(1, Math.round(amount))
  const k = c.kind
  switch (k.type) {
    case 'tip':
    case 'paid_message':
      k.money = {
        minor: Math.max(1, Math.round(amount * 10 ** exponent(k.money.currency))),
        currency: k.money.currency,
      }
      break
    case 'platform_gift':
      k.value = { ...k.value, amount: whole }
      break
    case 'gift_batch':
      k.count = whole
      break
    case 'raid':
      k.viewers = whole
      break
    case 'subscription':
      k.months = Math.min(whole, 1200)
      break
    default:
      break
  }
  return c
}

/** Whether a look key's events carry an amount the test bar can change. */
export function hasAmount(key: EventKey): boolean {
  return key !== 'follow' && key !== 'redeem' && key !== 'member' && key !== 'sub'
}

/** A sample event for a look key, as the designer previews and tests it. */
export function designSample(
  key: EventKey,
  opts: { amount?: number | null; longName?: boolean; platform?: Platform } = {},
): FerroEvent | null {
  const s = EVENT_SAMPLE[key]
  const plat =
    opts.platform && opts.platform !== 'facebook' && opts.platform !== 'ferrocast'
      ? opts.platform
      : s.platform
  let e = plat ? (sample(s.kind, plat) ?? anySample(s.kind)) : anySample(s.kind)
  if (!e && s.platform) e = sample(s.kind, s.platform)
  if (!e) return null
  if (s.months !== undefined && e.kind.type === 'subscription') e.kind.months = s.months
  if (opts.amount !== undefined && opts.amount !== null && opts.amount > 0)
    e = withAmount(e, opts.amount)
  if (opts.longName) {
    const k = e.kind as {
      actor?: { display_name: string }
      gifter?: { display_name: string }
      from?: { display_name: string }
    }
    const who = k.actor ?? k.gifter ?? k.from
    if (who) who.display_name = LONG_NAME
  }
  return e
}

/**
 * The alert a design shows for a look key, like the engine would render it. `variationId`
 * forces one look (the designer's variation tabs) instead of letting conditions pick.
 */
export function previewAlert(
  d: Design,
  key: EventKey,
  opts: {
    amount?: number | null
    longName?: boolean
    variationId?: string | null
    id?: string
    platform?: Platform
  } = {},
): RenderedAlert | null {
  const e = designSample(key, opts)
  if (!e) return null
  const rules = defaultRules()
  const sel = select(rules, { ...e, origin: 'test' })
  const rule = sel?.rule ?? rules[0]
  const variation = sel?.variation ?? rule?.variations[0]
  if (!rule || !variation) return null
  const base = render(opts.id ?? `preview-${key}`, rule, variation, e)
  const forced = opts.variationId
    ? looksFor(d, key, opts.platform).find((v) => v.id === opts.variationId)
    : undefined
  if (forced) return renderOnto(base, d, key, forced, e)
  const picked = pickLook(d, e)
  return picked ? renderOnto(base, d, picked.key, picked.variation, e) : base
}
