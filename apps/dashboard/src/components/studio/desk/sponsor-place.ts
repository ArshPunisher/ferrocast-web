import {
  sponsorDisclosureText,
  type SponsorInput,
  type SponsorLabel,
  type SponsorLanguage,
  type SponsorPlace,
  type SponsorPosition,
  type SponsorSize,
} from '@ferrocast/api'
import { ACTION_SAFE } from './preview-guides'
import { guidesFor, rectOf, type Guide } from './snap'
import { drag, type Box, type Frame, type Grip, type Pt } from './stage-edit'

export const SPONSOR_CANVAS = { width: 1920, height: 1080 } as const
export const SPONSOR_SAFE_MARGIN = 27 // 0.025 * 1080 in crates/ferrocore/src/sponsor.rs
export const SPONSOR_PLACE_W_MAX = 0.6

const CARD_PAD = 8
const CARD_GAP = 6
const PILL_PAD_X = 10
const PILL_MIN_W = 40
const PILL_MIN_H = 28

/** Legacy preset image bounds in 1920 x 1080 pixels (`ferrocore/src/sponsor.rs`). */
export const SPONSOR_PICTURE_BOX: Record<SponsorSize, [number, number]> = {
  small: [340, 190],
  medium: [460, 260],
  large: [620, 350],
}

const LEGACY_CARD_WIDTHS: Record<SponsorSize, number> = {
  small: SPONSOR_PICTURE_BOX.small[0] + CARD_PAD * 2,
  medium: SPONSOR_PICTURE_BOX.medium[0] + CARD_PAD * 2,
  large: SPONSOR_PICTURE_BOX.large[0] + CARD_PAD * 2,
}

const CORNER_TARGETS: readonly {
  position: SponsorPosition
  col: 0 | 2
  row: 0 | 2
}[] = [
  { position: 'top_left', col: 0, row: 0 },
  { position: 'top_right', col: 2, row: 0 },
  { position: 'bottom_left', col: 0, row: 2 },
  { position: 'bottom_right', col: 2, row: 2 },
]

/** Safe-area frames so Studio `drag` and `guidesFor` snap to EBU action safe and sponsor margin. */
function safeAreaFrames(): Frame[] {
  const { width: W, height: H } = SPONSOR_CANVAS
  const actionX = ((1 - ACTION_SAFE) / 2) * W
  const actionY = ((1 - ACTION_SAFE) / 2) * H
  const m = SPONSOR_SAFE_MARGIN
  return [
    [W - 2 * m, 0, 0, H - 2 * m, m, m],
    [W - 2 * actionX, 0, 0, H - 2 * actionY, actionX, actionY],
  ]
}

const SAFE_SNAP_FRAMES = safeAreaFrames()

let measureCtx: CanvasRenderingContext2D | null | undefined

function textWidthAt18Px(text: string): number {
  if (typeof document !== 'undefined' && typeof Path2D !== 'undefined') {
    if (measureCtx === undefined) {
      try {
        measureCtx = document.createElement('canvas').getContext('2d')
      } catch {
        measureCtx = null
      }
    }
    if (measureCtx) {
      measureCtx.font = '700 18px system-ui, -apple-system, sans-serif'
      const measured = measureCtx.measureText(text).width
      if (measured > 0) return measured + 4 // TextStyle padding: 2 per side in sponsor.rs
    }
  }
  return Math.max(24, Array.from(text).length * 10.5 + 4)
}

/**
 * Smallest card width in 1920 x 1080 pixels where the S6 disclosure pill keeps its
 * minimum allowed size (`font_px = 18` at 1080p, `pill_pad_x = 10`, `pad = 8` in `sponsor.rs`).
 */
export function minSponsorCardWidthPx(language: SponsorLanguage, label: SponsorLabel): number {
  const disclosure = sponsorDisclosureText(language, label)
  const pillW = Math.max(Math.ceil(textWidthAt18Px(disclosure)) + PILL_PAD_X * 2, PILL_MIN_W)
  return pillW + CARD_PAD * 2
}

export function clampAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 16 / 9
  // Wide word marks and tall banners keep their shape, as on the stream.
  return Math.max(0.02, Math.min(50, aspect))
}

/** Card height in 1920 x 1080 pixels following picture aspect ratio + S6 pill chrome. */
export function cardHeightForWidthPx(cardW: number, imageAspect: number): number {
  const imgW = Math.max(1, cardW - CARD_PAD * 2)
  const imgH = Math.max(1, Math.round(imgW / clampAspect(imageAspect)))
  return CARD_PAD + imgH + CARD_GAP + PILL_MIN_H + CARD_PAD
}

/** Card width and height for a legacy preset (`small` | `medium` | `large`) in 1920 x 1080 px. */
export function legacyBoxDimensionsPx(
  size: SponsorSize,
  imageAspect: number,
  language: SponsorLanguage,
  label: SponsorLabel,
): { w: number; h: number } {
  const [maxW, maxH] = SPONSOR_PICTURE_BOX[size]
  const ar = clampAspect(imageAspect)
  const fit = Math.min(maxW / ar, maxH)
  const imgH = Math.max(1, Math.round(fit))
  const imgW = Math.max(1, Math.round(fit * ar))
  const minW = minSponsorCardWidthPx(language, label)
  const w = Math.min(
    SPONSOR_CANVAS.width * SPONSOR_PLACE_W_MAX,
    Math.max(minW, imgW + CARD_PAD * 2),
  )
  const h = Math.min(SPONSOR_CANVAS.height, CARD_PAD + imgH + CARD_GAP + PILL_MIN_H + CARD_PAD)
  return { w, h }
}

/** The widest card; a picture too tall for it is centred in it, as on the stream. */
export const MAX_SPONSOR_CARD_WIDTH_PX = SPONSOR_CANVAS.width * SPONSOR_PLACE_W_MAX

/** Clamps a card box inside the 1920 x 1080 picture and enforces S6 min and 0.6 max widths. */
export function clampSponsorBox(
  box: Box,
  imageAspect: number,
  language: SponsorLanguage,
  label: SponsorLabel,
  anchorGrip?: Grip,
): Box {
  const minW = minSponsorCardWidthPx(language, label)
  const maxW = MAX_SPONSOR_CARD_WIDTH_PX
  const w = Math.round(Math.max(minW, Math.min(maxW, box.w)))
  const h = Math.min(SPONSOR_CANVAS.height, cardHeightForWidthPx(w, imageAspect))

  let x = box.x
  let y = box.y
  if (anchorGrip && anchorGrip.u >= 0) {
    if (anchorGrip.u === 0) x = box.x + box.w - w
    if (anchorGrip.v === 0) y = box.y + box.h - h
  }
  x = Math.max(0, Math.min(SPONSOR_CANVAS.width - w, Math.round(x)))
  y = Math.max(0, Math.min(SPONSOR_CANVAS.height - h, Math.round(y)))
  return { x, y, w, h }
}

/** Resolves current card pixel box on the 1920 x 1080 canvas from `Sponsor.place` or legacy corner/size. */
export function cardBoxFromSponsor(
  sponsor: Pick<SponsorInput, 'position' | 'size' | 'place' | 'language' | 'label'>,
  imageAspect: number,
): Box {
  if (sponsor.place) {
    const rawW = sponsor.place.w * SPONSOR_CANVAS.width
    const rawH = cardHeightForWidthPx(rawW, imageAspect)
    return clampSponsorBox(
      {
        x: sponsor.place.x * SPONSOR_CANVAS.width,
        y: sponsor.place.y * SPONSOR_CANVAS.height,
        w: rawW,
        h: rawH,
      },
      imageAspect,
      sponsor.language,
      sponsor.label,
    )
  }

  const { w, h } = legacyBoxDimensionsPx(sponsor.size, imageAspect, sponsor.language, sponsor.label)
  const m = SPONSOR_SAFE_MARGIN
  const rightX = Math.max(0, SPONSOR_CANVAS.width - w - m)
  const bottomY = Math.max(0, SPONSOR_CANVAS.height - h - m)
  const pos: Record<SponsorPosition, { x: number; y: number }> = {
    top_left: { x: Math.min(m, rightX), y: Math.min(m, bottomY) },
    top_right: { x: rightX, y: Math.min(m, bottomY) },
    bottom_left: { x: Math.min(m, rightX), y: bottomY },
    bottom_right: { x: rightX, y: bottomY },
  }
  return { ...pos[sponsor.position], w, h }
}

export function frameFromBox(b: Box): Frame {
  return [b.w, 0, 0, b.h, b.x, b.y]
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000

export function placeFromBox(b: Box): SponsorPlace {
  const x = round4(Math.max(0, Math.min(1, b.x / SPONSOR_CANVAS.width)))
  const y = round4(Math.max(0, Math.min(1, b.y / SPONSOR_CANVAS.height)))
  const w = round4(Math.max(0.01, Math.min(SPONSOR_PLACE_W_MAX, b.w / SPONSOR_CANVAS.width)))
  return { x: Math.min(x, round4(1 - w)), y, w }
}

/** Maps a free box to the nearest 4 corners and 3 legacy sizes (older server compatibility). */
export function fallbackLegacyPlacement(box: Box): {
  position: SponsorPosition
  size: SponsorSize
} {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const position: SponsorPosition =
    cy < SPONSOR_CANVAS.height / 2
      ? cx < SPONSOR_CANVAS.width / 2
        ? 'top_left'
        : 'top_right'
      : cx < SPONSOR_CANVAS.width / 2
        ? 'bottom_left'
        : 'bottom_right'

  let size: SponsorSize = 'medium'
  let best = Infinity
  for (const s of ['small', 'medium', 'large'] as const) {
    const d = Math.abs(box.w - LEGACY_CARD_WIDTHS[s])
    if (d < best) {
      best = d
      size = s
    }
  }
  return { position, size }
}

/** Runs Studio canvas drag/resize (`stage-edit.ts` + `snap.ts`) with sponsor constraints and safe guides. */
export function dragSponsorBox(opts: {
  startFrame: Frame
  grip: Grip
  delta: Pt
  snapPx: number
  imageAspect: number
  language: SponsorLanguage
  label: SponsorLabel
}): { box: Box; guides: Guide[] } {
  const moved = drag(opts.startFrame, opts.grip, opts.delta, {
    keep: true,
    canvas: SPONSOR_CANVAS,
    snap: opts.snapPx,
    to: { screen: true, center: true, others: SAFE_SNAP_FRAMES },
  })
  const clamped = clampSponsorBox(
    moved,
    opts.imageAspect,
    opts.language,
    opts.label,
    opts.grip.u < 0 ? undefined : opts.grip,
  )
  const guides =
    opts.snapPx > 0
      ? guidesFor(rectOf(frameFromBox(clamped)), SAFE_SNAP_FRAMES, SPONSOR_CANVAS, {
          screen: true,
          centre: true,
          others: true,
        })
      : []
  return { box: clamped, guides }
}

export function isPresetSizeUntouched(
  sponsor: Pick<SponsorInput, 'size' | 'place' | 'language' | 'label'>,
  imageAspect: number,
): boolean {
  if (!sponsor.place) return true
  const preset = legacyBoxDimensionsPx(sponsor.size, imageAspect, sponsor.language, sponsor.label)
  return Math.abs(sponsor.place.w * SPONSOR_CANVAS.width - preset.w) <= 3
}

/**
 * Applies a cell from the 3x3 placement grid:
 * - Picking one of the 4 corners while size is untouched writes `position` and `place: null`.
 * - Picking any non-corner cell (or a corner after custom resize) writes `place`.
 */
export function applyGridPlacement(
  col: 0 | 1 | 2,
  row: 0 | 1 | 2,
  sponsor: Pick<SponsorInput, 'position' | 'size' | 'place' | 'language' | 'label'>,
  imageAspect: number,
): Pick<SponsorInput, 'position' | 'place'> {
  const corner = CORNER_TARGETS.find((c) => c.col === col && c.row === row)
  if (corner && isPresetSizeUntouched(sponsor, imageAspect)) {
    return { position: corner.position, place: null }
  }
  const current = cardBoxFromSponsor(sponsor, imageAspect)
  const m = SPONSOR_SAFE_MARGIN
  const x =
    col === 0
      ? m
      : col === 1
        ? (SPONSOR_CANVAS.width - current.w) / 2
        : SPONSOR_CANVAS.width - m - current.w
  const y =
    row === 0
      ? m
      : row === 1
        ? (SPONSOR_CANVAS.height - current.h) / 2
        : SPONSOR_CANVAS.height - m - current.h
  const box = clampSponsorBox(
    { x, y, w: current.w, h: current.h },
    imageAspect,
    sponsor.language,
    sponsor.label,
  )
  return {
    position: corner ? corner.position : fallbackLegacyPlacement(box).position,
    place: placeFromBox(box),
  }
}

export function activeGridCell(
  sponsor: Pick<SponsorInput, 'position' | 'size' | 'place' | 'language' | 'label'>,
  imageAspect: number,
): { col: 0 | 1 | 2; row: 0 | 1 | 2 } | null {
  if (!sponsor.place) {
    const match = CORNER_TARGETS.find((c) => c.position === sponsor.position)
    return match ? { col: match.col, row: match.row } : null
  }
  const b = cardBoxFromSponsor(sponsor, imageAspect)
  const m = SPONSOR_SAFE_MARGIN
  const targetsX = [m, (SPONSOR_CANVAS.width - b.w) / 2, SPONSOR_CANVAS.width - m - b.w] as const
  const targetsY = [m, (SPONSOR_CANVAS.height - b.h) / 2, SPONSOR_CANVAS.height - m - b.h] as const
  const tol = 18
  const col = targetsX.findIndex((tx) => Math.abs(b.x - tx) <= tol)
  const row = targetsY.findIndex((ty) => Math.abs(b.y - ty) <= tol)
  if (col >= 0 && row >= 0) return { col: col as 0 | 1 | 2, row: row as 0 | 1 | 2 }
  return null
}
