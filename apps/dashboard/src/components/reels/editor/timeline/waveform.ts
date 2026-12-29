import type { Ms } from '@ferrocast/api'
import type { MediaPeaks } from '../../core/silence'

export const WAVE_BAR_WIDTH_PX = 2
export const WAVE_BAR_GAP_PX = 2
export const WAVE_BAR_STEP_PX = WAVE_BAR_WIDTH_PX + WAVE_BAR_GAP_PX
export const SLICE_BLOCK_PX = 256
export const MAX_CANVAS_SLICE_PX = 2048

export interface CanvasSlice {
  sliceStartPx: number
  sliceWidthPx: number
}

/** Splits `[visLeftPx, visRightPx]` into quantized slices up to `MAX_CANVAS_SLICE_PX` wide. */
export function computeVirtualSlices(
  widthPx: number,
  visLeftPx: number,
  visRightPx: number,
  stepPx = WAVE_BAR_STEP_PX,
): CanvasSlice[] {
  const safeW = Math.max(0, Math.ceil(widthPx))
  if (safeW === 0) return []
  const clampedL = Math.max(0, Math.floor(visLeftPx))
  const clampedR = Math.min(safeW, Math.ceil(visRightPx))
  if (clampedR <= clampedL) return []

  const step = Math.max(1, stepPx)
  const bucketStart = Math.max(
    0,
    Math.floor((clampedL - SLICE_BLOCK_PX) / SLICE_BLOCK_PX) * SLICE_BLOCK_PX,
  )
  const firstStartPx = Math.floor(bucketStart / step) * step
  const wantedEnd = Math.min(
    safeW,
    Math.ceil((clampedR + SLICE_BLOCK_PX) / SLICE_BLOCK_PX) * SLICE_BLOCK_PX,
  )
  const slices: CanvasSlice[] = []
  for (let start = firstStartPx; start < wantedEnd;) {
    const width = Math.min(MAX_CANVAS_SLICE_PX, Math.max(1, wantedEnd - start))
    slices.push({ sliceStartPx: start, sliceWidthPx: width })
    start += width
  }
  return slices
}

/** Computes a quantized visible canvas slice covering `[visLeftPx, visRightPx]`. */
export function computeVirtualSlice(
  widthPx: number,
  visLeftPx: number,
  visRightPx: number,
): CanvasSlice | null {
  return computeVirtualSlices(widthPx, visLeftPx, visRightPx)[0] ?? null
}

/** Samples peak amplitudes `[0..1]` per bar column for a main-track segment slice. */
export function sampleSegmentBars(opts: {
  peaks: MediaPeaks
  inMs: Ms
  outMs: Ms
  speed: number
  sliceStartPx: number
  sliceWidthPx: number
  pxPerMs: number
  barStepPx?: number
}): number[] {
  const {
    peaks: mp,
    inMs,
    outMs,
    speed,
    sliceStartPx,
    sliceWidthPx,
    pxPerMs,
    barStepPx = WAVE_BAR_STEP_PX,
  } = opts
  if (sliceWidthPx <= 0 || pxPerMs <= 0 || mp.rate <= 0 || mp.peaks.length === 0) return []

  const binMs = 1000 / mp.rate
  const baseSrc = mp.startMs ?? 0
  const maxIdx = mp.peaks.length - 1
  const out: number[] = []
  const firstCol = Math.floor(sliceStartPx / barStepPx)
  const endPx = sliceStartPx + sliceWidthPx

  for (let col = firstCol; ; col++) {
    const x = col * barStepPx
    if (x >= endPx) break
    if (x + barStepPx <= sliceStartPx) continue
    const localMs0 = Math.max(0, x / pxPerMs)
    const localMs1 = Math.max(localMs0, (x + barStepPx) / pxPerMs)
    const src0 = Math.min(outMs, inMs + localMs0 * speed)
    const src1 = Math.min(outMs, inMs + localMs1 * speed)
    const k0 = Math.max(0, Math.min(maxIdx, Math.floor((src0 - baseSrc) / binMs)))
    const k1 = Math.max(k0, Math.min(maxIdx, Math.floor((src1 - baseSrc) / binMs)))
    let peak = 0
    for (let k = k0; k <= k1; k++) {
      const v = mp.peaks[k] ?? 0
      if (v > peak) peak = v
    }
    out.push(Math.max(0, Math.min(1, peak)))
  }
  return out
}

/** Samples peak amplitudes `[0..1]` per bar column for an audio track item slice. */
export function sampleAudioBars(opts: {
  peaks: MediaPeaks
  inMs: Ms
  durMs: Ms
  loop: boolean
  loopOffsetMs?: Ms
  volume: number
  sliceStartPx: number
  sliceWidthPx: number
  pxPerMs: number
  barStepPx?: number
}): number[] {
  const {
    peaks: mp,
    inMs,
    durMs,
    loop,
    loopOffsetMs = 0,
    volume,
    sliceStartPx,
    sliceWidthPx,
    pxPerMs,
    barStepPx = WAVE_BAR_STEP_PX,
  } = opts
  if (sliceWidthPx <= 0 || pxPerMs <= 0 || mp.rate <= 0 || mp.peaks.length === 0) return []

  const binMs = 1000 / mp.rate
  const baseSrc = mp.startMs ?? 0
  const totalSrcEnd = baseSrc + mp.peaks.length * binMs
  const loopSpan = Math.max(1, totalSrcEnd - inMs)
  const gain = Math.max(0, Math.min(1.5, volume / 100))
  const maxIdx = mp.peaks.length - 1
  const out: number[] = []
  const firstCol = Math.floor(sliceStartPx / barStepPx)
  const endPx = sliceStartPx + sliceWidthPx

  for (let col = firstCol; ; col++) {
    const x = col * barStepPx
    if (x >= endPx) break
    if (x + barStepPx <= sliceStartPx) continue
    const localMs0 = Math.max(0, x / pxPerMs)
    const localMs1 = Math.min(durMs, Math.max(localMs0, (x + barStepPx) / pxPerMs))
    let peak = 0
    if (localMs0 < durMs) {
      let src0 = inMs + localMs0
      let src1 = inMs + localMs1
      if (loop && totalSrcEnd > inMs) {
        const into = (src0 - inMs + loopOffsetMs) % loopSpan
        src0 = inMs + (into < 0 ? into + loopSpan : into)
        src1 = src0 + (localMs1 - localMs0)
        if (src1 > totalSrcEnd) src1 = totalSrcEnd
      }
      if (src0 < totalSrcEnd) {
        const k0 = Math.max(0, Math.min(maxIdx, Math.floor((src0 - baseSrc) / binMs)))
        const k1 = Math.max(k0, Math.min(maxIdx, Math.floor((src1 - baseSrc) / binMs)))
        for (let k = k0; k <= k1; k++) {
          const v = mp.peaks[k] ?? 0
          if (v > peak) peak = v
        }
      }
    }
    out.push(Math.max(0, Math.min(1, peak * gain)))
  }
  return out
}

/** Draws normalized peak bars onto a 2D canvas slice using the element's resolved foreground color. */
export function drawWaveformCanvas(
  canvas: HTMLCanvasElement,
  bars: readonly number[],
  opts: {
    sliceStartPx: number
    widthPx: number
    heightPx: number
    color: string
    dpr?: number
    barWidthPx?: number
    barStepPx?: number
  },
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = Math.max(
    1,
    opts.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
  )
  const w = Math.max(1, Math.round(opts.widthPx))
  const h = Math.max(1, Math.round(opts.heightPx))
  const targetW = Math.round(w * dpr)
  const targetH = Math.round(h * dpr)
  if (canvas.width !== targetW) canvas.width = targetW
  if (canvas.height !== targetH) canvas.height = targetH

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = opts.color

  const barW = opts.barWidthPx ?? WAVE_BAR_WIDTH_PX
  const step = opts.barStepPx ?? WAVE_BAR_STEP_PX
  const firstCol = Math.floor(opts.sliceStartPx / step)
  const maxBarH = Math.max(2, h - 4)

  if (bars.length === 0) {
    ctx.fillRect(0, Math.floor(h / 2) - 0.5, w, 1)
    return
  }

  let idx = 0
  for (let col = firstCol; idx < bars.length; col++) {
    const absX = col * step
    if (absX + step <= opts.sliceStartPx) continue
    if (absX >= opts.sliceStartPx + w) break
    const localX = absX - opts.sliceStartPx
    const amp = bars[idx++]!
    const barH = Math.max(2, Math.round(amp * maxBarH))
    const y = Math.round((h - barH) / 2)
    ctx.fillRect(localX, y, barW, barH)
  }
}
