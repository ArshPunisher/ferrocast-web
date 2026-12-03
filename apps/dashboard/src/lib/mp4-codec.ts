/**
 * What an MP4 holds, from its sample entries. Only HEVC can carry see-through video that Safari
 * and the Mac app draw; a plain H.264 MP4 plays with a solid back. The engine keeps no codec
 * for a file, so this reads the one the streamer just uploaded. It walks the box headers to
 * `moov` (at the start of a "fast start" file and at the end of most others, with any amount of
 * `free`/`mdat` before it), reads only that box, and looks at the four-letter code of the first
 * sample entry of each video track: text elsewhere in the file (a title, a comment) never counts.
 */
export type Mp4Codec = 'hevc' | 'h264' | 'unknown'

/** Largest `moov` read into memory. Real ones are well under a megabyte, even for hours of video. */
const MAX_MOOV = 64 * 1024 * 1024
/** Maximum top-level boxes walked before giving up on a crafted or non-MP4 input. */
const MAX_TOP_BOXES = 4096
/** Maximum child boxes visited across the `moov` tree so crafted inputs cannot stall parsing. */
const MAX_MOOV_BOXES = 16_384

const HEVC = new Set(['hvc1', 'hev1', 'dvh1', 'dvhe'])
const H264 = new Set(['avc1', 'avc3'])

interface Box {
  type: string
  /** Where the payload starts and ends in the buffer (or file) being walked. */
  start: number
  end: number
  /** Next box offset in the containing slice, or `to` when `size === 0` (to container end). */
  next: number
}

const fourcc = (b: Uint8Array, at: number): string =>
  String.fromCharCode(b[at] ?? 0, b[at + 1] ?? 0, b[at + 2] ?? 0, b[at + 3] ?? 0)

const u32 = (b: Uint8Array, at: number): number =>
  (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>>
  0

/** Reads one ISO-BMFF box header within `b[at, min(to, b.length))`, returning null on short/invalid headers. */
function readBox(b: Uint8Array, at: number, to: number): Box | null {
  const limit = Math.min(to, b.length)
  if (at < 0 || at + 8 > limit) return null
  let size = u32(b, at)
  let header = 8
  const eof = size === 0
  if (size === 1) {
    if (at + 16 > limit) return null
    size = u32(b, at + 8) * 2 ** 32 + u32(b, at + 12)
    header = 16
  } else if (eof) {
    size = limit - at
  }
  if (!Number.isSafeInteger(size) || size < header || size > limit - at) return null
  const end = at + size
  return {
    type: fourcc(b, at + 4),
    start: at + header,
    end,
    next: eof ? limit : end,
  }
}

/** Scans direct children of `parent` for `type` without allocating a box array. */
function findChild(b: Uint8Array, parent: Box, type: string, budget: { left: number }): Box | null {
  let at = parent.start
  while (budget.left > 0) {
    const childBox = readBox(b, at, parent.end)
    if (!childBox) return null
    budget.left -= 1
    if (childBox.type === type) return childBox
    if (childBox.next <= at) return null
    at = childBox.next
  }
  return null
}

/** The first sample entry's code of a `trak`, when it is a video track. */
function videoEntry(b: Uint8Array, trak: Box, budget: { left: number }): string | null {
  const mdia = findChild(b, trak, 'mdia', budget)
  if (!mdia) return null
  const hdlr = findChild(b, mdia, 'hdlr', budget)
  // hdlr: version and flags (4), predefined (4), then the handler type (4).
  if (!hdlr || hdlr.end - hdlr.start < 12 || fourcc(b, hdlr.start + 8) !== 'vide') return null
  const minf = findChild(b, mdia, 'minf', budget)
  const stbl = minf && findChild(b, minf, 'stbl', budget)
  const stsd = stbl && findChild(b, stbl, 'stsd', budget)
  // stsd: version and flags (4), entry count (4), then sample entry boxes.
  if (!stsd || stsd.end - stsd.start < 8 || u32(b, stsd.start + 4) < 1) return null
  if (budget.left <= 0) return null
  budget.left -= 1
  const entry = readBox(b, stsd.start + 8, stsd.end)
  return entry ? entry.type : null
}

export async function mp4Codec(file: Blob): Promise<Mp4Codec> {
  try {
    if (!Number.isFinite(file.size) || file.size < 8) return 'unknown'
    // Walk the top-level headers, reading up to 16 bytes at a time, until `moov`.
    let at = 0
    let boxesRead = 0
    let headerBytes = 0
    let moov: Uint8Array | null = null
    while (at + 8 <= file.size && boxesRead < MAX_TOP_BOXES) {
      boxesRead += 1
      const sliceEnd = Math.min(at + 16, file.size)
      const head = new Uint8Array(await file.slice(at, sliceEnd).arrayBuffer())
      headerBytes += head.length
      if (head.length < 8 || headerBytes > MAX_TOP_BOXES * 16) return 'unknown'
      let size = u32(head, 0)
      let header = 8
      const eof = size === 0
      if (size === 1) {
        if (head.length < 16) return 'unknown'
        size = u32(head, 8) * 2 ** 32 + u32(head, 12)
        header = 16
      } else if (eof) {
        size = file.size - at
      }
      if (!Number.isSafeInteger(size) || size < header) return 'unknown'
      const remaining = file.size - at
      if (fourcc(head, 4) === 'moov') {
        const length = Math.min(size, remaining) - header
        if (length <= 0 || length > MAX_MOOV) return 'unknown'
        moov = new Uint8Array(await file.slice(at + header, at + header + length).arrayBuffer())
        break
      }
      if (eof || size > remaining) return 'unknown'
      at += size
    }
    if (!moov) return 'unknown'
    const budget = { left: MAX_MOOV_BOXES }
    let h264 = false
    let pos = 0
    while (budget.left > 0) {
      const box = readBox(moov, pos, moov.length)
      if (!box) break
      budget.left -= 1
      if (box.type === 'trak') {
        const entry = videoEntry(moov, box, budget)
        if (entry) {
          if (HEVC.has(entry)) return 'hevc'
          if (H264.has(entry)) h264 = true
        }
      }
      if (box.next <= pos) break
      pos = box.next
    }
    return h264 ? 'h264' : 'unknown'
  } catch {
    return 'unknown'
  }
}
