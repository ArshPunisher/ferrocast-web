// Test-only: builds small but structurally real MP4 files (boxes, not loose bytes).

export const u32 = (n: number): Uint8Array =>
  new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])
export const text = (s: string): Uint8Array => new Uint8Array([...s].map((c) => c.charCodeAt(0)))
export const cat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
export const box = (type: string, ...payload: Uint8Array[]): Uint8Array => {
  const body = cat(...payload)
  return cat(u32(8 + body.length), text(type), body)
}
/** A `trak` whose handler is `handler` and whose first sample entry is `entry`. */
export const trak = (handler: string, entry: string): Uint8Array =>
  box(
    'trak',
    box(
      'mdia',
      box('hdlr', u32(0), u32(0), text(handler), new Uint8Array(12)),
      box('minf', box('stbl', box('stsd', u32(0), u32(1), box(entry, new Uint8Array(78))))),
    ),
  )
export const moov = (...traks: Uint8Array[]): Uint8Array => box('moov', ...traks)
export const ftyp = box('ftyp', text('isom'), u32(0), text('isom'))
export const blob = (...parts: Uint8Array[]): Blob => new Blob(parts as BlobPart[])

/** A tiny MP4 whose one video track holds `entry` ('hvc1' for HEVC, 'avc1' for H.264). */
export const mp4Bytes = (entry: string): Uint8Array => cat(ftyp, moov(trak('vide', entry)))
