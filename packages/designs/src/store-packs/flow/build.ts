import {
  baseLook,
  requiredDesignSchema,
  type AlertDesign,
  type AlertLook,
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
import { area, biggestSide, last, parseGrid, subtract, type Grid } from './grid'
import type { FlowAlertOnlySpec, FlowPackSpec, FlowSceneName, MediaFile, MediaVideo } from './types'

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

const SOCIALS = ['{socials}'] as const
const W = 1920
const H = 1080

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

/** Every file the pack bundles, once each. */
export function packMedia(
  spec: FlowAlertOnlySpec & { media: { scenes?: FlowPackSpec['media']['scenes'] } },
): MediaFile[] {
  const out = new Map<string, MediaFile>()
  const add = (v: MediaVideo | undefined): void => {
    if (!v) return
    for (const f of [v.webm, v.mp4, v.poster]) if (f) out.set(f.sha256, f)
  }
  add(spec.media.loop)
  for (const v of Object.values(spec.media.scenes ?? {})) add(v)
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

/** Text and live labels stay this far inside the 1920x1080 frame (TV overscan, crop, and taste). */
export const SAFE_MARGIN = 48

/** `b` pulled inside the safe margin; a box wholly outside collapses to the nearest edge strip. */
export function safeBox(b: Box): Box {
  const x0 = Math.min(Math.max(b[0], SAFE_MARGIN), W - SAFE_MARGIN - 1)
  const y0 = Math.min(Math.max(b[1], SAFE_MARGIN), H - SAFE_MARGIN - 1)
  const x1 = Math.max(Math.min(b[0] + b[2], W - SAFE_MARGIN), x0 + 1)
  const y1 = Math.max(Math.min(b[1] + b[3], H - SAFE_MARGIN), y0 + 1)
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

const safeOf = (b: Box | undefined): Box | undefined => (b ? safeBox(b) : undefined)

function titleLayer(spec: FlowPackSpec, g: Grid, name: FlowSceneName): Widget[] {
  const [title, sub] = spec.copy[name]
  const t = safeOf(last(g, 'T'))
  const s = safeOf(last(g, 't'))
  const upper = spec.title.uppercase ?? true
  const out: Widget[] = []
  if (t) {
    out.push(
      text('title', t, {
        text: title,
        font: spec.fonts.display,
        size: fitSize(title, t, 200, upper, spec.title.wide),
        weight: spec.title.weight,
        color: spec.palette.text,
        align: t[0] + t[2] / 2 > 1100 && t[0] > 900 ? 'right' : t[0] < 400 ? 'left' : 'center',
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
        align: s[0] + s[2] / 2 > 1100 && s[0] > 900 ? 'right' : s[0] < 400 ? 'left' : 'center',
        letter_spacing: 0.06,
        shadow: 'soft',
        ...enter('fade', 400),
      }),
    )
  }
  return out
}

/** A soft dark plate under the title block, for art too busy for bare text (`spec.titlePlate`). */
function titlePlate(spec: FlowPackSpec, g: Grid): Widget[] {
  if (!spec.titlePlate) return []
  const t = safeOf(last(g, 'T'))
  const s = safeOf(last(g, 't'))
  const parts = [t, s].filter((b): b is Box => Boolean(b))
  if (!parts.length) return []
  const x0 = Math.min(...parts.map((b) => b[0]))
  const y0 = Math.min(...parts.map((b) => b[1]))
  const x1 = Math.max(...parts.map((b) => b[0] + b[2]))
  const y1 = Math.max(...parts.map((b) => b[1] + b[3]))
  const pad = 24
  const b = safeBox([x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad])
  return [
    box('title-plate', b, {
      shape: 'rect',
      fill: `${spec.palette.bg.slice(0, 7)}b3`,
      radius: 28,
    }),
  ]
}

function socials(spec: FlowPackSpec, g: Grid): Widget[] {
  const s = safeOf(last(g, 'S'))
  if (!s) return []
  return [
    rotator('socials', inset(s, 6, 8), SOCIALS, {
      font: spec.fonts.body,
      size: Math.round(Math.min(34, s[3] * 0.5)),
      weight: 700,
      color: spec.palette.text,
      align: s[0] + s[2] / 2 < 640 ? 'left' : s[0] + s[2] / 2 > 1280 ? 'right' : 'center',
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
): Scene {
  const v = spec.media.scenes?.[key] ?? spec.media.loop
  const layers: Widget[] = [
    videoLayer('bg', [0, 0, W, H], v),
    shade(spec, [0, 0, W, H], spec.shade[key]),
    ...titlePlate(spec, g),
    ...titleLayer(spec, g, key),
    ...extra,
    ...socials(spec, g),
  ]
  return { key, name, width: W, height: H, background: spec.palette.bg, layers }
}

/** `mat` that stays inside the canvas (a camera by the edge gets a thinner border there). */
function safeMat(id: string, hole: Box, color: string, width: number, radius: number): Widget {
  const [x, y, w, h] = hole
  const x0 = Math.max(0, x - width)
  const y0 = Math.max(0, y - width)
  const x1 = Math.min(W, x + w + width)
  const y1 = Math.min(H, y + h + width)
  return box(id, [x0, y0, x1 - x0, y1 - y0], {
    shape: 'rect',
    stroke: color,
    stroke_width: width,
    radius,
  })
}

function camLayers(spec: FlowPackSpec, hole: Box, label: string): Widget[] {
  return [
    safeMat('cam-mat', hole, spec.palette.bg, 14, 6),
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

function chatScene(spec: FlowPackSpec, g: Grid): Scene {
  const hole = last(g, 'C') ?? ([60, 120, 1200, 840] as Box)
  // The art goes where the layout map says (G); else in the largest free side of the camera.
  const side = last(g, 'G') ?? biggestSide(hole)
  const chat = last(g, 'H') ?? ([1332, 44, 552, 780] as Box)
  // Plain colour round the camera (the overlay sits above it in OBS: the hole stays clear).
  const [hx, hy, hw, hh] = hole
  const around: [string, Box][] = [
    ['gt', [0, 0, W, hy]],
    ['gb', [0, hy + hh, W, H - hy - hh]],
    ['gl', [0, hy, hx, hh]],
    ['gr', [hx + hw, hy, W - hx - hw, hh]],
  ]
  const layers: Widget[] = around
    .filter(([, b]) => b[2] > 0 && b[3] > 0)
    .map(([id, b]) => box(id, b, { shape: 'rect', fill: spec.palette.bg }))
  // The clip plays in the largest free side, and never over the camera.
  if (area(side) > 0) {
    layers.push(videoLayer('side-art', side, spec.media.scenes?.just_chatting ?? spec.media.loop))
    layers.push(shade(spec, side, spec.shade.just_chatting))
  }
  layers.push(...camLayers(spec, hole, 'Chat'))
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
  layers.push(...socials(spec, g))
  return {
    key: 'just_chatting',
    name: 'Just chatting',
    width: W,
    height: H,
    background: null,
    layers,
  }
}

function gameScene(spec: FlowPackSpec, g: Grid, alertGrid: Grid): Scene {
  const layers: Widget[] = []
  const camHole = last(g, 'C')
  for (const [i, b] of g.B.entries()) {
    // A band never runs over the camera: it stops at the camera's edge.
    for (const [j, part] of (camHole ? subtract(b, inset(camHole, -16)) : [b]).entries()) {
      layers.push(
        box(`band-${i}-${j}`, part, {
          shape: 'rect',
          fill: spec.palette.panel,
          stroke: spec.palette.accent,
          stroke_width: 2,
          radius: 10,
        }),
      )
    }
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
  if (c) layers.push(...camLayers(spec, c, 'Live'))
  const e = safeOf(last(g, 'E'))
  if (e) {
    layers.push(
      widget('latest', 'label', inset(e, 4, Math.max(4, (e[3] - 64) / 2)), {
        ...live.label('latest_follower', 'Latest follower: {value}', {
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
  if (s) layers.push(...socials(spec, g))
  const r = safeOf(last(g, 'R'))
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
  const ab: Box = a
    ? [
        Math.max(0, Math.min(W - 800, a[0] + a[2] / 2 - 400)),
        Math.max(0, Math.min(H - 420, a[1] + a[3] / 2 - 210)),
        800,
        420,
      ]
    : [560, 48, 800, 420]
  layers.push(widget('alerts', 'alerts', ab, live.alerts))
  return { key: 'in_game', name: 'In game', width: W, height: H, background: null, layers }
}

export function buildFlowTheme(spec: FlowPackSpec): ThemeDesign {
  const start = parseGrid(spec.layout.start)
  const brb = parseGrid(spec.layout.brb)
  const end = parseGrid(spec.layout.end)
  const chat = parseGrid(spec.layout.chat)
  const game = parseGrid(spec.layout.game)
  const alert = parseGrid(spec.layout.alert)

  const timer = safeOf(last(start, 'R'))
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

  const scenes: Scene[] = [
    openingScene(spec, 'starting_soon', 'Starting soon', start, startExtra),
    gameScene(spec, game, alert),
    chatScene(spec, chat),
    openingScene(spec, 'brb', 'Be right back', brb),
    openingScene(spec, 'ending', 'Ending', end),
  ]
  const design: ThemeDesign = {
    schema: 1,
    id: designId(spec.id, 'theme'),
    name: spec.name,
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

export function buildFlowAlert(spec: FlowAlertOnlySpec): AlertDesign {
  const a = spec.alert
  const look: Partial<AlertLook> = {
    frame: a.frame,
    layout: a.layout,
    media: spec.media.alert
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
    plate: true,
    shadow: a.shadow ?? 'soft',
    anim: a.anim,
    sound: { ref: null, builtin: a.sound ?? 'chime', volume: 65 },
    duration_ms: 6500,
    css: a.css ?? '',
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

export function flowPack(spec: FlowPackSpec) {
  const landscape = buildFlowTheme(spec)
  const alert = buildFlowAlert(spec)
  const { bg, accent, accent2 } = spec.palette
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    tags: spec.tags,
    tokens: { ...spec.palette, palette: [bg, accent, accent2] as const },
    fonts: spec.fonts,
    layouts: { landscape } as { landscape: ThemeDesign; vertical?: undefined },
    alert,
    designs: [landscape, alert] as const,
    media: packMedia(spec),
    minAppVersion: minAppFor(spec),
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
