import {
  baseLook,
  requiredDesignSchema,
  type AlertDesign,
  type AlertLook,
  type GraphicId,
  type Scene,
  type ThemeDesign,
  type Widget,
} from '@ferrocast/api'
import {
  alertDesign,
  box,
  cam,
  countdown,
  enter,
  font as alertFont,
  colors,
  layer,
  live,
  rotator,
  text,
  widget,
  type Box,
} from '../../kit'
import {
  LANDSCAPE_DIMS,
  PORTRAIT_DIMS,
  area,
  biggestSide,
  last,
  parseGrid,
  subtract,
  type Grid,
  type GridDims,
} from './grid'
import type {
  FlowAlertOnlySpec,
  FlowPackSpec,
  FlowSceneName,
  FlowVerticalSpec,
  MediaFile,
  MediaVideo,
} from './types'
import { VERTICAL_SPECS } from './vertical'

/** Families Ferrocast ships (apps/overlays/src/design/fonts.ts): a pack using another needs 4.1. */
export const SHIPPED_FONTS: readonly string[] = [
  'Bricolage Grotesque',
  'Hanken Grotesk',
  'JetBrains Mono',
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
]

/** A see-through alert clip: no frame or clipping round it, and it keeps its 1000:720 shape. */
export const SEE_THROUGH_ALERT_CSS =
  '.fa .fa-media{width:calc(var(--ms) * 1.39);box-shadow:none;border-radius:0;overflow:visible;}.fa .fa-media video{object-fit:contain;}'

export const FLOW_PACK_MIN_APP = '4.0.0'
/** The first app with fonts bundled per pack and the alert Mac copy. */
export const FLOW_PACK_FONT_MIN_APP = '4.1.0'
/** Alert characters arrived in 4.2. */
export const FLOW_PACK_CHARACTER_MIN_APP = '4.2.0'

const SOCIALS = ['{socials}'] as const
/** What a scene is drawn on: the canvas, its grid, and (for 1080x1920) the vertical spec. */
interface Frame {
  readonly w: number
  readonly h: number
  readonly dims: GridDims
  readonly vertical?: FlowVerticalSpec
}
const LANDSCAPE: Frame = { w: 1920, h: 1080, dims: LANDSCAPE_DIMS }
const verticalFrame = (vertical: FlowVerticalSpec): Frame => ({
  w: PORTRAIT_DIMS.w,
  h: PORTRAIT_DIMS.h,
  dims: PORTRAIT_DIMS,
  vertical,
})

const ORIGIN = (id: string) => ({ type: 'import' as const, from: `store:${id}` })
const designId = (id: string, part: string) => `store.${id}.${part}`

/** The lowest app version a pack runs right on. */
export function minAppFor(spec: FlowAlertOnlySpec): string {
  if (spec.minAppVersion) return spec.minAppVersion
  const needsFont = [spec.fonts.display, spec.fonts.body].some((f) => !SHIPPED_FONTS.includes(f))
  // The alert's Mac copy (`alt_ref`) is read by 4.1 and newer; older apps would show a black box.
  const needsAltRef = Boolean(spec.media.alert?.mac)
  return needsFont || needsAltRef ? FLOW_PACK_FONT_MIN_APP : FLOW_PACK_MIN_APP
}

/** The later of two x.y.z versions. */
function laterVersion(a: string, b: string): string {
  const n = (v: string) => v.split('.').map(Number)
  const [x, y] = [n(a), n(b)]
  for (let k = 0; k < 3; k++)
    if ((x[k] ?? 0) !== (y[k] ?? 0)) return (x[k] ?? 0) > (y[k] ?? 0) ? a : b
  return a
}

/** Every file the pack bundles, once each. */
export function packMedia(
  spec: FlowAlertOnlySpec & { media: { scenes?: FlowPackSpec['media']['scenes'] } },
  withCharacter = false,
): MediaFile[] {
  const out = new Map<string, MediaFile>()
  const add = (v: MediaVideo | undefined): void => {
    if (!v) return
    for (const f of [v.webm, v.mp4, v.poster]) if (f) out.set(f.sha256, f)
  }
  add(spec.media.loop)
  for (const v of Object.values(spec.media.scenes ?? {})) add(v)
  // A theme pack whose alert shows a character no longer ships its alert clip.
  if (!withCharacter || spec.alert.keepPlate)
    for (const f of [spec.media.alert?.webm, spec.media.alert?.mac]) if (f) out.set(f.sha256, f)
  return [...out.values()]
}

/** A font size that fits `words` in a box (one line, or two when the box is tall). */
export function fitSize(words: string, b: Box, maxSize: number, upper: boolean, wide = 1): number {
  const [, , w, h] = b
  const chars = Math.max(1, Array.from(words).length)
  const perChar = (upper ? 0.66 : 0.56) * wide
  const lines = h >= 220 && chars > 14 ? 2 : 1
  const byWidth = (w * 0.94) / ((chars / lines) * perChar)
  const byHeight = (h * 0.86) / lines / 1.1
  return Math.round(Math.max(18, Math.min(maxSize, byWidth, byHeight)))
}

/** Text and live labels stay this far inside the frame (TV overscan, crop, and taste). */
export const SAFE_MARGIN = 48

/** `b` pulled inside the safe margin; a box wholly outside collapses to the nearest edge strip. */
export function safeBox(b: Box, f: Frame = LANDSCAPE): Box {
  const x0 = Math.min(Math.max(b[0], SAFE_MARGIN), f.w - SAFE_MARGIN - 1)
  const y0 = Math.min(Math.max(b[1], SAFE_MARGIN), f.h - SAFE_MARGIN - 1)
  const x1 = Math.max(Math.min(b[0] + b[2], f.w - SAFE_MARGIN), x0 + 1)
  const y1 = Math.max(Math.min(b[1] + b[3], f.h - SAFE_MARGIN), y0 + 1)
  return [x0, y0, x1 - x0, y1 - y0]
}

const inset = (b: Box, x: number, y = x): Box => [b[0] + x, b[1] + y, b[2] - 2 * x, b[3] - 2 * y]

function videoLayer(id: string, b: Box, v: MediaVideo): Widget {
  return layer(id, b, {
    type: 'video',
    media: v.webm.sha256,
    ...(v.mp4 ? { alt_media: v.mp4.sha256 } : {}),
    poster: v.poster.sha256,
    fit: 'cover',
    loop: true,
    muted: true,
  })
}

const safeOf = (b: Box | undefined, f: Frame): Box | undefined => (b ? safeBox(b, f) : undefined)

type Align = 'left' | 'center' | 'right'

/** The landscape rule keys on x; a vertical pack states its own alignment. */
function titleAlign(b: Box, f: Frame): Align {
  if (f.vertical) return f.vertical.align
  return b[0] + b[2] / 2 > 1100 && b[0] > 900 ? 'right' : b[0] < 400 ? 'left' : 'center'
}

function titleLayer(spec: FlowPackSpec, g: Grid, name: FlowSceneName, f: Frame): Widget[] {
  const [title, sub] = spec.copy[name]
  const t = safeOf(last(g, 'T'), f)
  const s = safeOf(last(g, 't'), f)
  const upper = spec.title.uppercase ?? true
  const out: Widget[] = []
  if (t) {
    out.push(
      text('title', t, {
        text: title,
        font: spec.fonts.display,
        // Narrower boxes wrap long titles sooner: leave room (the cap and width factor are for 1080).
        size: f.vertical
          ? fitSize(title, t, 160, upper, (spec.title.wide ?? 1) * 1.2)
          : fitSize(title, t, 200, upper, spec.title.wide),
        weight: spec.title.weight,
        color: spec.palette.text,
        align: titleAlign(t, f),
        uppercase: upper,
        letter_spacing: spec.title.letterSpacing ?? 0.02,
        ...(spec.title.effect ? { effect: spec.title.effect } : {}),
        color2: spec.title.color2 ?? spec.palette.accent,
        ...(spec.title.textAnim ? { text_anim: spec.title.textAnim } : {}),
        ...(spec.title.split ? { split: spec.title.split } : {}),
        shadow: spec.title.shadow ?? 'soft',
        ...(spec.title.outline
          ? {
              outline: spec.title.outline,
              outline_color: spec.title.outlineColor ?? spec.palette.bg,
            }
          : {}),
        ...enter('rise', 150),
      }),
    )
  }
  if (s) {
    out.push(
      text('sub', s, {
        text: sub,
        font: spec.fonts.body,
        size: fitSize(sub, s, 44, false),
        weight: 600,
        color: spec.palette.muted,
        align: titleAlign(s, f),
        letter_spacing: 0.06,
        shadow: 'soft',
        ...enter('fade', 400),
      }),
    )
  }
  return out
}

/** A soft dark plate under the title block, for art too busy for bare text (`spec.titlePlate`). */
function titlePlate(spec: FlowPackSpec, g: Grid, f: Frame): Widget[] {
  if (!spec.titlePlate) return []
  const t = safeOf(last(g, 'T'), f)
  const s = safeOf(last(g, 't'), f)
  const parts = [t, s].filter((b): b is Box => Boolean(b))
  if (!parts.length) return []
  const x0 = Math.min(...parts.map((b) => b[0]))
  const y0 = Math.min(...parts.map((b) => b[1]))
  const x1 = Math.max(...parts.map((b) => b[0] + b[2]))
  const y1 = Math.max(...parts.map((b) => b[1] + b[3]))
  const pad = 24
  const b = safeBox([x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], f)
  return [
    box('title-plate', b, {
      shape: 'rect',
      fill: `${spec.palette.bg.slice(0, 7)}b3`,
      radius: 28,
    }),
  ]
}

/**
 * The handle line. Over a game feed (`plate`) it sits on a plate in the pack's background colour, so
 * it reads over any picture, whatever the text colour: light text gets a dark plate, dark text a light one.
 */
function socials(spec: FlowPackSpec, g: Grid, f: Frame, plate = false): Widget[] {
  const s = safeOf(last(g, 'S'), f)
  if (!s) return []
  const padX = 20
  const base = Math.min(34, s[3] * 0.5)
  // On a plate in a narrow cell, shrink the type so a 19-character handle (twitch.tv/novaplays) still fits.
  const size = Math.round(plate ? Math.min(base, (s[2] - 2 * padX) / (19 * 0.84)) : base)
  const align: Align = f.vertical
    ? f.vertical.align
    : s[0] + s[2] / 2 < 640
      ? 'left'
      : s[0] + s[2] / 2 > 1280
        ? 'right'
        : 'center'
  // The plate hugs a handle of up to ~28 characters (the real text is unknown here), not the whole box.
  const pw = Math.min(s[2], Math.round(28 * size * 0.72) + 2 * padX)
  const ph = Math.min(s[3], Math.round(size * 1.9))
  const px = align === 'left' ? s[0] : align === 'right' ? s[0] + s[2] - pw : s[0] + (s[2] - pw) / 2
  const pb: Box = [px, s[1] + (s[3] - ph) / 2, pw, ph]
  return [
    ...(plate
      ? [
          box('socials-plate', pb, {
            shape: 'rect',
            fill: `${spec.palette.bg.slice(0, 7)}e6`,
            radius: 14,
          }),
        ]
      : []),
    rotator('socials', plate ? inset(pb, padX, 4) : inset(s, 6, 8), SOCIALS, {
      font: spec.fonts.body,
      size,
      weight: 700,
      color: spec.palette.text,
      align,
      letter_spacing: 0.08,
      uppercase: true,
      shadow: 'soft',
    }),
  ]
}

/** A wash of the pack's colour over the clip, darker toward the bottom, so text reads. */
function shade(spec: FlowPackSpec, b: Box, alpha: number): Widget {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')
  const lo = Math.round(Math.max(0, Math.min(1, alpha * 0.55)) * 255)
    .toString(16)
    .padStart(2, '0')
  return box('shade', b, {
    shape: 'rect',
    fill: `${spec.palette.bg.slice(0, 7)}${lo}`,
    fill2: `${spec.palette.bg.slice(0, 7)}${a}`,
    angle: 180,
  })
}

function openingScene(
  spec: FlowPackSpec,
  key: 'starting_soon' | 'brb' | 'ending',
  name: string,
  g: Grid,
  extra: Widget[] = [],
  f: Frame = LANDSCAPE,
): Scene {
  const v = f.vertical
    ? key === 'brb'
      ? (f.vertical.media.brb ?? f.vertical.media.loop)
      : f.vertical.media.loop
    : (spec.media.scenes?.[key] ?? spec.media.loop)
  const layers: Widget[] = [
    videoLayer('bg', [0, 0, f.w, f.h], v),
    shade(spec, [0, 0, f.w, f.h], spec.shade[key]),
    ...titlePlate(spec, g, f),
    ...titleLayer(spec, g, key, f),
    ...extra,
    ...socials(spec, g, f),
  ]
  return { key, name, width: f.w, height: f.h, background: spec.palette.bg, layers }
}

/** `mat` that stays inside the canvas (a camera by the edge gets a thinner border there). */
function safeMat(
  id: string,
  hole: Box,
  color: string,
  width: number,
  radius: number,
  f: Frame,
): Widget {
  const [x, y, w, h] = hole
  const x0 = Math.max(0, x - width)
  const y0 = Math.max(0, y - width)
  const x1 = Math.min(f.w, x + w + width)
  const y1 = Math.min(f.h, y + h + width)
  return box(id, [x0, y0, x1 - x0, y1 - y0], {
    shape: 'rect',
    stroke: color,
    stroke_width: width,
    radius,
  })
}

function camLayers(spec: FlowPackSpec, hole: Box, label: string, f: Frame): Widget[] {
  return [
    safeMat('cam-mat', hole, spec.palette.bg, 14, 6, f),
    cam('cam', hole, spec.camVariant ?? 'hud', {
      style: 'glow',
      color: spec.palette.accent,
      accent: spec.palette.accent2,
      thickness: 3,
      radius: 8,
      label,
    }),
  ]
}

function chatScene(spec: FlowPackSpec, g: Grid, f: Frame = LANDSCAPE): Scene {
  const v = f.vertical
  const hole = last(g, 'C') ?? ([60, 120, 1200, 840] as Box)
  // The art goes where the layout map says (G); else in the largest free side of the camera.
  const side = last(g, 'G') ?? biggestSide(hole, 24, f)
  const chat = last(g, 'H') ?? ([1332, 44, 552, 780] as Box)
  // Plain colour round the camera (the overlay sits above it in OBS: the hole stays clear).
  const [hx, hy, hw, hh] = hole
  const around: [string, Box][] = [
    ['gt', [0, 0, f.w, hy]],
    ['gb', [0, hy + hh, f.w, f.h - hy - hh]],
    ['gl', [0, hy, hx, hh]],
    ['gr', [hx + hw, hy, f.w - hx - hw, hh]],
  ]
  const layers: Widget[] = around
    .filter(([, b]) => b[2] > 0 && b[3] > 0)
    .map(([id, b]) => box(id, b, { shape: 'rect', fill: spec.palette.bg }))
  // The clip plays in the largest free side, and never over the camera.
  if (area(side) > 0) {
    layers.push(
      videoLayer(
        'side-art',
        side,
        v ? v.media.loop : (spec.media.scenes?.just_chatting ?? spec.media.loop),
      ),
    )
    layers.push(shade(spec, side, spec.shade.just_chatting))
  }
  layers.push(...camLayers(spec, hole, 'Chat', f))
  layers.push(
    box('chat-plate', chat, {
      shape: 'rect',
      fill: spec.chatDark ? `${spec.palette.text.slice(0, 7)}f2` : spec.palette.panel,
      stroke: spec.palette.accent,
      stroke_width: 2,
      radius: 14,
    }),
    widget('chat', 'chat', inset(chat, 10, 10), {
      ...live.chat({
        variant: 'neon',
        font: spec.fonts.body,
        text: spec.chatDark ? spec.palette.bg : spec.palette.text,
        accent: spec.palette.accent2,
        background: '#00000000',
        radius: 10,
      }),
      font_size: 24,
    }),
  )
  layers.push(...socials(spec, g, f))
  return {
    key: 'just_chatting',
    name: 'Just chatting',
    width: f.w,
    height: f.h,
    background: null,
    layers,
  }
}

/**
 * The follower card's box: the E cell's height-64 strip, widened toward the side with room (stopping
 * short of the camera, bands, goal and handle line) until a 19-character name fits.
 */
export function latestBox(e: Box, f: Frame, obstacles: Box[]): Box {
  const h = Math.min(64, Math.max(40, e[3]))
  const y = e[1] + Math.max(4, (e[3] - h) / 2)
  let x0 = e[0] + 4
  let x1 = e[0] + e[2] - 4
  const want = labelNeed(LABEL_FULL)
  const room = (side: 'right' | 'left'): number => {
    let edge = side === 'right' ? f.w - SAFE_MARGIN : SAFE_MARGIN
    for (const o of obstacles) {
      if (!(o[1] < y + h && y < o[1] + o[3])) continue
      if (side === 'right' && o[0] >= x1 - 1) edge = Math.min(edge, o[0] - 12)
      if (side === 'left' && o[0] + o[2] <= x0 + 1) edge = Math.max(edge, o[0] + o[2] + 12)
    }
    return side === 'right' ? edge - x0 : x1 - edge
  }
  const need = labelNeed(LABEL_SHORT)
  if (x1 - x0 < want) {
    const side = e[0] + e[2] / 2 < f.w / 2 ? 'right' : 'left'
    const other = side === 'right' ? 'left' : 'right'
    // Prefer the full wording when it fits on the roomier side; else at least the short one.
    for (const [sd, target] of [
      [side, want],
      [other, want],
      [side, need],
      [other, need],
    ] as const) {
      const w = Math.min(target, room(sd))
      if (w >= target) {
        if (sd === 'right') x1 = x0 + w
        else x0 = x1 - w
        break
      }
    }
  }
  if (x1 - x0 < need) {
    // No room for even the short wording: take what there is on the roomier side.
    const side = room('right') >= room('left') ? 'right' : 'left'
    const w = Math.min(need, room(side))
    if (w > x1 - x0) {
      if (side === 'right') x1 = x0 + w
      else x0 = x1 - w
    }
  }
  return [x0, y, x1 - x0, h]
}

const overlapsBox = (a: Box, b: Box): boolean =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

/** Room a "Latest follower" label needs for a 19-character name (about 16 px a character, 24 px type). */
const LABEL_CHAR = 16
const LABEL_PAD = 52
const LABEL_NAME = 19
const LABEL_FULL = 'Latest follower: {value}'
const LABEL_SHORT = 'Latest: {value}'
const labelNeed = (template: string): number =>
  (template.replace('{value}', '').length + LABEL_NAME) * LABEL_CHAR + LABEL_PAD

function gameScene(spec: FlowPackSpec, g0: Grid, alertGrid: Grid, f: Frame = LANDSCAPE): Scene {
  const layers: Widget[] = []
  const camHole = last(g0, 'C')
  const eBox = last(g0, 'E')
  const rBox = last(g0, 'R')
  const sBox = last(g0, 'S')
  const e = safeOf(eBox, f)
  // The follower card is placed first (it may grow sideways); bands and the handle line then give way.
  const lb = e
    ? latestBox(e, f, [
        ...(camHole ? [inset(camHole, -30)] : []),
        ...(rBox ? [safeBox(rBox, f)] : []),
      ])
    : undefined
  const clear = (b: Box): Box => {
    if (!lb) return b
    return subtract(b, inset(lb, -12)).reduce((x, y) => (area(y) > area(x) ? y : x))
  }
  // A band must carry something: the follower card, the goal, or the handle line. An empty one is
  // dropped, except the widest in the lower half, which (when the map has no S cell) hosts the handle line.
  const bandParts: Box[] = g0.B.flatMap((b) => (camHole ? subtract(b, inset(camHole, -16)) : [b]))
  const carries = (b: Box): boolean =>
    [eBox, rBox, sBox].some((o) => {
      if (!o || !overlapsBox(b, o)) return false
      const w = Math.min(b[0] + b[2], o[0] + o[2]) - Math.max(b[0], o[0])
      const h = Math.min(b[1] + b[3], o[1] + o[3]) - Math.max(b[1], o[1])
      return w * h >= 0.5 * area(o)
    })
  const host = sBox
    ? undefined
    : bandParts
        .filter((b) => b[2] >= 12 * (f.w / f.dims.cols) && !carries(b))
        .sort((x, y) => {
          const low = (b: Box): number => (b[1] + b[3] / 2 > f.h / 2 ? 1 : 0)
          return low(y) - low(x) || area(y) - area(x)
        })[0]
  const keep = bandParts.filter((b) => carries(b) || b === host).map(clear)
  const s0 = host ?? sBox
  const g: Grid = s0 ? { ...g0, S: [clear(s0)] } : g0
  for (const [i, part] of keep.entries()) {
    layers.push(
      box(`band-${i}`, part, {
        shape: 'rect',
        fill: spec.palette.panel,
        stroke: spec.palette.accent,
        stroke_width: 2,
        radius: 10,
      }),
    )
  }
  for (const [i, b] of g.F.entries()) {
    layers.push(
      box(`frame-${i}`, b, {
        shape: 'rect',
        stroke: spec.palette.accent,
        stroke_width: 4,
        radius: 8,
      }),
    )
  }
  const c = last(g, 'C')
  if (c) layers.push(...camLayers(spec, c, 'Live', f))
  if (lb) {
    const template = lb[2] >= labelNeed(LABEL_FULL) ? LABEL_FULL : LABEL_SHORT
    layers.push(
      widget('latest', 'label', lb, {
        ...live.label('latest_follower', template, {
          variant: 'neon',
          font: spec.fonts.body,
          text: spec.palette.text,
          accent: spec.palette.accent,
          background: spec.palette.panel,
          radius: 10,
        }),
      }),
    )
  }
  const s = last(g, 'S')
  if (s) layers.push(...socials(spec, g, f, true))
  const r = safeOf(last(g, 'R'), f)
  if (r) {
    layers.push(
      widget('goal', 'goal', inset(r, 4, Math.max(4, (r[3] - 80) / 2)), {
        ...live.goal({
          variant: 'tube',
          font: spec.fonts.body,
          text: spec.palette.text,
          accent: spec.palette.accent,
          background: spec.palette.panel,
          track: spec.palette.bg,
          radius: 10,
        }),
      }),
    )
  }
  // The alert box, centred where the alert map puts the banner (the middle stays the game's).
  const a = last(alertGrid, 'A')
  const [aw, ah] = f.vertical ? [984, 520] : [800, 420]
  const ab: Box = a
    ? [
        Math.max(0, Math.min(f.w - aw, a[0] + a[2] / 2 - aw / 2)),
        Math.max(0, Math.min(f.h - ah, a[1] + a[3] / 2 - ah / 2)),
        aw,
        ah,
      ]
    : [f.vertical ? 48 : 560, 48, aw, ah]
  layers.push(widget('alerts', 'alerts', ab, live.alerts))
  return { key: 'in_game', name: 'In game', width: f.w, height: f.h, background: null, layers }
}

/** The five scenes of a pack on one canvas; `maps` are that canvas's layout maps. */
function themeScenes(spec: FlowPackSpec, maps: FlowPackSpec['layout'], f: Frame): Scene[] {
  const start = parseGrid(maps.start, f.dims)
  const brb = parseGrid(maps.brb, f.dims)
  const end = parseGrid(maps.end, f.dims)
  const chat = parseGrid(maps.chat, f.dims)
  const game = parseGrid(maps.game, f.dims)
  const alert = parseGrid(maps.alert, f.dims)

  const timer = safeOf(last(start, 'R'), f)
  const startExtra: Widget[] = timer
    ? [
        countdown(
          'timer',
          timer,
          300,
          '{time}',
          {
            font: spec.fonts.display,
            size: Math.round(Math.min(120, timer[3] * 0.8)),
            weight: spec.title.weight,
            color: spec.timerColor ?? spec.palette.accent,
            align: 'center',
            shadow: 'glow',
            countdown_look: 'digital',
            countdown_up: true,
          },
          'Live now',
        ),
      ]
    : []

  return [
    openingScene(spec, 'starting_soon', 'Starting soon', start, startExtra, f),
    gameScene(spec, game, alert, f),
    chatScene(spec, chat, f),
    openingScene(spec, 'brb', 'Be right back', brb, [], f),
    openingScene(spec, 'ending', 'Ending', end, [], f),
  ]
}

function themeDesign(spec: FlowPackSpec, id: string, name: string, scenes: Scene[]): ThemeDesign {
  const design: ThemeDesign = {
    schema: 1,
    id,
    name,
    description: spec.description,
    tags: spec.tags,
    pro: false,
    built_in: false,
    branded: false,
    origin: ORIGIN(spec.id),
    created_at: 0,
    updated_at: 0,
    kind: 'theme',
    content: { scenes, alert_design: designId(spec.id, 'alert') },
  }
  return { ...design, schema: requiredDesignSchema(design) } as ThemeDesign
}

export function buildFlowTheme(spec: FlowPackSpec): ThemeDesign {
  return themeDesign(
    spec,
    designId(spec.id, 'theme'),
    spec.name,
    themeScenes(spec, spec.layout, LANDSCAPE),
  )
}

/** The 1080x1920 theme: 9:16 cuts of the art, the pack's own maps, the same type and colours. */
export function buildFlowVerticalTheme(spec: FlowPackSpec, v: FlowVerticalSpec): ThemeDesign {
  return themeDesign(
    spec,
    designId(spec.id, 'theme-vertical'),
    `${spec.name} Vertical`,
    themeScenes(spec, v.layout, verticalFrame(v)),
  )
}

/** The Ferrocast characters a theme pack's alert can show: the bot, in three moods. */
const PACK_CHARACTERS: readonly GraphicId[] = ['sparky-reacts', 'sparky-cheers', 'sparky-presents']

/** One character per pack, picked from its id so it never changes between exports. */
export function packCharacter(id: string): GraphicId {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PACK_CHARACTERS[h % PACK_CHARACTERS.length] as GraphicId
}

/**
 * A pack's alert. A theme pack (`withCharacter`) shows a Ferrocast character beside bare text with
 * no plate, unless its spec keeps the plate; an alert-only pack keeps its own clip.
 */
export function buildFlowAlert(spec: FlowAlertOnlySpec, withCharacter = false): AlertDesign {
  const a = spec.alert
  const bare = withCharacter && !a.keepPlate
  const look: Partial<AlertLook> = {
    frame: bare ? 'none' : a.frame,
    layout: a.layout,
    media: bare
      ? { kind: 'graphic', ref: null, graphic: packCharacter(spec.id) }
      : spec.media.alert
        ? {
            kind: 'video',
            ref: spec.media.alert.webm.sha256,
            ...(spec.media.alert.mac ? { alt_ref: spec.media.alert.mac.sha256 } : {}),
          }
        : { kind: 'none', ref: null },
    media_size: a.mediaSize ?? 220,
    font: alertFont(spec.fonts.display, a.fontSize, a.weight, {
      uppercase: a.uppercase ?? false,
      letter_spacing: a.letterSpacing ?? 0.02,
    }),
    colors: colors(
      spec.palette.text,
      spec.palette.accent,
      a.plate ?? spec.palette.panel,
      spec.palette.accent2,
      spec.palette.bg,
    ),
    plate: !bare,
    // Bare text sits right on the art, so it always gets a shadow to read on any picture.
    shadow: bare ? (a.shadow && a.shadow !== 'none' ? a.shadow : 'soft') : (a.shadow ?? 'soft'),
    anim: a.anim,
    sound: { ref: null, builtin: a.sound ?? 'chime', volume: 65 },
    duration_ms: 6500,
    // A pack's CSS styles its clip on the plate; with a character it has nothing to style.
    css: bare ? '' : (a.css ?? ''),
  }
  const built = alertDesign(
    {
      slug: spec.id,
      name: `${spec.name} Alerts`,
      description: `Alerts that match ${spec.name}.`,
      style: spec.tags.style,
      motion: spec.tags.motion,
    },
    baseLook(look),
    { follow: { title: a.followTitle, body: a.followBody } },
  )
  return {
    ...built,
    id: designId(spec.id, 'alert'),
    built_in: false,
    branded: false,
    origin: ORIGIN(spec.id),
  } as AlertDesign
}

function needVertical(id: string): FlowVerticalSpec {
  const v = VERTICAL_SPECS[id]
  if (!v) throw new Error(`flow pack "${id}" has no vertical spec (see flow/vertical.ts)`)
  return v
}

/** Every file of the vertical cuts, once each. */
function verticalMedia(v: FlowVerticalSpec): MediaFile[] {
  const out = new Map<string, MediaFile>()
  for (const m of [v.media.loop, v.media.brb])
    if (m) for (const f of [m.webm, m.mp4, m.poster]) if (f) out.set(f.sha256, f)
  return [...out.values()]
}

export function flowPack(spec: FlowPackSpec, vertical: FlowVerticalSpec = needVertical(spec.id)) {
  const landscape = buildFlowTheme(spec)
  const portrait = buildFlowVerticalTheme(spec, vertical)
  const alert = buildFlowAlert(spec, true)
  const { bg, accent, accent2 } = spec.palette
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    version: spec.version ?? '1.0.0',
    tags: spec.tags,
    tokens: { ...spec.palette, palette: [bg, accent, accent2] as const },
    fonts: spec.fonts,
    layouts: { landscape, vertical: portrait },
    alert,
    designs: [landscape, portrait, alert] as const,
    media: [
      ...new Map(
        [...packMedia(spec, true), ...verticalMedia(vertical)].map((m) => [m.sha256, m] as const),
      ).values(),
    ],
    minAppVersion: spec.alert.keepPlate
      ? minAppFor(spec)
      : laterVersion(minAppFor(spec), FLOW_PACK_CHARACTER_MIN_APP),
  }
}

export type FlowStorePack = ReturnType<typeof flowPack>

/** An alert-only store pack (a mascot and its clip): one design, no theme scenes. */
export function alertOnlyPack(spec: FlowAlertOnlySpec, categories: readonly string[]) {
  const alert = buildFlowAlert(spec)
  const { bg, accent, accent2 } = spec.palette
  return {
    id: spec.id,
    kind: 'alert' as const,
    name: spec.name,
    description: spec.description,
    version: '1.0.0' as const,
    tags: { ...spec.tags, categories },
    tokens: { ...spec.palette, palette: [bg, accent, accent2] as const },
    fonts: spec.fonts,
    layouts: { landscape: alert } as { landscape: typeof alert; vertical?: undefined },
    designs: [alert] as const,
    media: packMedia(spec),
    minAppVersion: minAppFor(spec),
  }
}

export type FlowAlertPack = ReturnType<typeof alertOnlyPack>
