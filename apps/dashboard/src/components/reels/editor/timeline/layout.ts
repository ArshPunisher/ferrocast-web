import type { Ms, Word } from '@ferrocast/api'
import { CAPTION_PAUSE_MS, groupCaptionLines } from '../../core/time'
import { MAX_LANE } from '../../core/validate'

export const CAPTION_WORD_MIN_PX = 44
export const CHIP_GAP_PX = 3

export interface LaneItem {
  id: string
  lane: number
  at: Ms
  dur: Ms
}

export interface LaidOutItem<T extends LaneItem> {
  item: T
  lane: number
  row: number
  startMs: Ms
  endMs: Ms
}

export interface LaneBand {
  lane: number
  startRow: number
  rowCount: number
}

export interface LaneLayoutResult<T extends LaneItem> {
  items: LaidOutItem<T>[]
  laneBands: LaneBand[]
  rowCount: number
}

export interface ChipBox {
  index: number
  leftPx: number
  widthPx: number
}

export interface CaptionChunk {
  chunkIndex: number
  startWord: number
  endWord: number
  at: Ms
  end: Ms
  text: string
  hasKey: boolean
}

export type CaptionDisplayMode = 'phrases' | 'words'

/**
 * Packs track items into non-overlapping visual rows grouped by each item's `lane`.
 * Items in different `lane`s never share a row; items in the same `lane` with overlapping
 * `[at, at + dur)` spans stack into separate sub-rows so items never overlap on screen.
 */
export function layoutTrackLanes<T extends LaneItem>(items: readonly T[]): LaneLayoutResult<T> {
  if (items.length === 0) {
    return { items: [], laneBands: [], rowCount: 1 }
  }

  const byLane = new Map<number, T[]>()
  for (const item of items) {
    const lane = Number.isInteger(item.lane) && item.lane >= 0 ? item.lane : 0
    const bucket = byLane.get(lane)
    if (bucket) bucket.push(item)
    else byLane.set(lane, [item])
  }

  const sortedLanes = [...byLane.keys()].sort((a, b) => a - b)
  const laidOut: LaidOutItem<T>[] = []
  const laneBands: LaneBand[] = []
  let nextRow = 0

  for (const lane of sortedLanes) {
    const laneItems = [...byLane.get(lane)!].sort(
      (a, b) => a.at - b.at || b.dur - a.dur || a.id.localeCompare(b.id),
    )
    const rowEnds: Ms[] = []
    const startRow = nextRow

    for (const item of laneItems) {
      const startMs = Math.max(0, Math.round(item.at))
      const endMs = startMs + Math.max(1, Math.round(item.dur))
      let assignedSubRow = -1
      for (let r = 0; r < rowEnds.length; r++) {
        if (rowEnds[r]! <= startMs) {
          assignedSubRow = r
          break
        }
      }
      if (assignedSubRow === -1) {
        assignedSubRow = rowEnds.length
        rowEnds.push(endMs)
      } else {
        rowEnds[assignedSubRow] = endMs
      }

      laidOut.push({
        item,
        lane,
        row: startRow + assignedSubRow,
        startMs,
        endMs,
      })
    }

    const rowCount = Math.max(1, rowEnds.length)
    laneBands.push({ lane, startRow, rowCount })
    nextRow += rowCount
  }

  return {
    items: laidOut,
    laneBands,
    rowCount: Math.max(1, nextRow),
  }
}

/** Maps a local Y coordinate within a track to a target `lane` number (`0..MAX_LANE`). */
export function laneAtOffsetY(
  laneBands: readonly LaneBand[],
  localY: number,
  rowHeight: number,
  rowGap: number,
): number {
  const step = Math.max(1, rowHeight + rowGap)
  const rowIndex = Math.floor(localY / step)
  if (rowIndex < 0) return 0
  if (laneBands.length === 0) return Math.min(MAX_LANE, Math.max(0, rowIndex))

  for (const band of laneBands) {
    if (rowIndex >= band.startRow && rowIndex < band.startRow + band.rowCount) {
      return band.lane
    }
  }

  const last = laneBands[laneBands.length - 1]!
  const extraRows = rowIndex - (last.startRow + last.rowCount) + 1
  return Math.min(MAX_LANE, last.lane + Math.max(1, extraRows))
}

/** Computes a free `lane` for duplicating an item without overlapping existing items at `[at, at + dur)`. */
export function findNonOverlappingPlacement<T extends LaneItem>(
  items: readonly T[],
  source: T,
  totalMs: Ms,
): { at: Ms; lane: number } {
  const dur = Math.max(1, source.dur)
  const laneFree = (lane: number, at: Ms) =>
    !items.some((it) => it.lane === lane && it.at < at + dur && it.at + it.dur > at)

  const afterAt = source.at + dur
  if (afterAt + dur <= totalMs && laneFree(source.lane, afterAt)) {
    return { at: afterAt, lane: source.lane }
  }

  const startAt = Math.min(source.at, Math.max(0, totalMs - 1))
  for (let lane = source.lane + 1; lane <= MAX_LANE; lane++) {
    if (laneFree(lane, startAt)) return { at: startAt, lane }
  }
  for (let lane = source.lane - 1; lane >= 0; lane--) {
    if (laneFree(lane, startAt)) return { at: startAt, lane }
  }

  return { at: startAt, lane: Math.min(MAX_LANE, source.lane + 1) }
}

/** Computes median word duration (ms) for deciding phrase vs word caption density. */
export function medianWordDurationMs(words: readonly Word[]): number {
  if (words.length === 0) return 0
  const durs = words.map((w) => Math.max(1, w.end - w.at)).sort((a, b) => a - b)
  const mid = durs.length >> 1
  if (durs.length % 2 === 1) return durs[mid]!
  return Math.round((durs[mid - 1]! + durs[mid]!) / 2)
}

/** Chooses `phrases` when typical words are too narrow to read, and `words` when zoomed in. */
export function captionDisplayMode(words: readonly Word[], pxPerMs: number): CaptionDisplayMode {
  if (words.length === 0 || pxPerMs <= 0) return 'words'
  return medianWordDurationMs(words) * pxPerMs < CAPTION_WORD_MIN_PX ? 'phrases' : 'words'
}

/**
 * Computes non-overlapping screen coordinates `(leftPx, widthPx)` for sorted `[at, end]` spans.
 * Adjacent boxes keep at least `gapPx` of daylight between them so labels never run into each other.
 */
export function layoutTimeSpansToBoxes(
  spans: readonly { at: Ms; end: Ms }[],
  pxPerMs: number,
  gapPx = CHIP_GAP_PX,
  minWidthPx = 4,
): ChipBox[] {
  if (spans.length === 0 || pxPerMs <= 0) return []
  const out: ChipBox[] = []
  let prevRight = -Infinity

  for (let i = 0; i < spans.length; i++) {
    const s = spans[i]!
    const next = spans[i + 1]
    const rawLeft = s.at * pxPerMs
    const leftPx = prevRight > -Infinity ? Math.max(rawLeft, prevRight + gapPx) : rawLeft
    const rawRight = Math.max(leftPx + minWidthPx, s.end * pxPerMs)
    const nextLeft = next ? next.at * pxPerMs : Infinity
    const maxRight = Number.isFinite(nextLeft)
      ? Math.max(leftPx + minWidthPx, nextLeft - gapPx)
      : rawRight
    const rightPx = Math.min(rawRight, maxRight)
    const widthPx = Math.max(minWidthPx, rightPx - leftPx)
    out.push({ index: i, leftPx, widthPx })
    prevRight = leftPx + widthPx
  }

  return out
}

/**
 * Computes non-overlapping screen coordinates `(leftPx, widthPx)` for caption word chips.
 * Consecutive chips never overlap horizontally and preserve a clear visible gap.
 */
export function layoutCaptionChips(
  words: readonly Word[],
  pxPerMs: number,
  gapPx = CHIP_GAP_PX,
): ChipBox[] {
  return layoutTimeSpansToBoxes(words, pxPerMs, gapPx)
}

/** Builds caption chips as joined phrases (`max_words` / pause) or individual words based on zoom. */
export function buildCaptionChunks(
  words: readonly Word[],
  maxWords: number,
  pxPerMs: number,
  pauseMs: Ms = CAPTION_PAUSE_MS,
): { mode: CaptionDisplayMode; chunks: CaptionChunk[]; boxes: ChipBox[] } {
  const mode = captionDisplayMode(words, pxPerMs)
  if (words.length === 0) return { mode, chunks: [], boxes: [] }

  const chunks: CaptionChunk[] =
    mode === 'phrases'
      ? groupCaptionLines(words, maxWords, pauseMs).map((line, i) => ({
          chunkIndex: i,
          startWord: line.startIndex,
          endWord: line.startIndex + line.words.length - 1,
          at: line.at,
          end: Math.max(line.at + 1, line.end),
          text: line.words.map((w) => w.text).join(' '),
          hasKey: line.words.some((w) => Boolean(w.key)),
        }))
      : words.map((w, i) => ({
          chunkIndex: i,
          startWord: i,
          endWord: i,
          at: w.at,
          end: Math.max(w.at + 1, w.end),
          text: w.text,
          hasKey: Boolean(w.key),
        }))

  return {
    mode,
    chunks,
    boxes: layoutTimeSpansToBoxes(chunks, pxPerMs, CHIP_GAP_PX),
  }
}
