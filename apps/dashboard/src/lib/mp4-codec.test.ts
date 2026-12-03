import { afterEach, describe, expect, it, vi } from 'vitest'
import { mp4Codec } from './mp4-codec'

import { blob, box, cat, ftyp, moov, text, trak, u32 } from './mp4-test-utils'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('mp4Codec (a plain H.264 MP4 cannot be see-through; the Mac copy needs HEVC with alpha)', () => {
  it('knows HEVC by its hvc1 or hev1 sample entry', async () => {
    expect(await mp4Codec(blob(ftyp, moov(trak('vide', 'hvc1'))))).toBe('hevc')
    expect(await mp4Codec(blob(ftyp, moov(trak('vide', 'hev1'))))).toBe('hevc')
  })

  it('knows H.264 by avc1', async () => {
    expect(await mp4Codec(blob(ftyp, moov(trak('vide', 'avc1'))))).toBe('h264')
  })

  it('reads the sample entry, not words elsewhere in the file (an H.264 clip titled "hvc1")', async () => {
    const title = box('udta', box('meta', text('title: hvc1 hev1 test clip')))
    expect(await mp4Codec(blob(ftyp, moov(trak('vide', 'avc1'), title)))).toBe('h264')
    // ...nor words in the media data.
    expect(await mp4Codec(blob(ftyp, box('mdat', text('hvc1')), moov(trak('vide', 'avc1'))))).toBe(
      'h264',
    )
  })

  it('finds moov behind a big free or mdat box, at any offset', async () => {
    const gap = box('free', new Uint8Array(6 * 1024 * 1024))
    expect(await mp4Codec(blob(ftyp, gap, moov(trak('vide', 'hvc1'))))).toBe('hevc')
    const tail = box('mdat', new Uint8Array(20 * 1024 * 1024))
    expect(await mp4Codec(blob(ftyp, tail, moov(trak('vide', 'hvc1'))))).toBe('hevc')
  })

  it('finds moov in the middle of a big file, where neither end of the file reaches', async () => {
    const gap = box('free', new Uint8Array(6 * 1024 * 1024))
    const tail = box('mdat', new Uint8Array(10 * 1024 * 1024))
    expect(await mp4Codec(blob(ftyp, gap, moov(trak('vide', 'hvc1')), tail))).toBe('hevc')
  })

  it('follows a 64-bit box size', async () => {
    const big = cat(u32(1), text('mdat'), u32(0), u32(16 + 100), new Uint8Array(100))
    expect(await mp4Codec(blob(ftyp, big, moov(trak('vide', 'hvc1'))))).toBe('hevc')
  })

  it('ignores audio tracks and takes the video one', async () => {
    expect(await mp4Codec(blob(ftyp, moov(trak('soun', 'mp4a'), trak('vide', 'hvc1'))))).toBe(
      'hevc',
    )
    expect(await mp4Codec(blob(ftyp, moov(trak('soun', 'hvc1'), trak('vide', 'avc1'))))).toBe(
      'h264',
    )
  })

  it('is unknown when it cannot tell (not an MP4, no moov, or another codec)', async () => {
    expect(await mp4Codec(blob(text('hello')))).toBe('unknown')
    expect(await mp4Codec(blob(ftyp))).toBe('unknown')
    expect(await mp4Codec(blob(ftyp, moov(trak('vide', 'av01'))))).toBe('unknown')
    expect(await mp4Codec(blob(ftyp, box('moov', u32(99999))))).toBe('unknown')
  })

  it('ignores truncated hdlr and stsd payloads instead of reading into adjacent boxes', async () => {
    // 8-byte hdlr (0 payload) followed by sibling `free` whose payload starts at hdlr.start + 8.
    const shortHdlrTrak = box(
      'trak',
      box(
        'mdia',
        box('hdlr'),
        box('free', text('vide')),
        box('minf', box('stbl', box('stsd', u32(0), u32(1), box('hvc1', new Uint8Array(78))))),
      ),
    )
    expect(await mp4Codec(blob(ftyp, moov(shortHdlrTrak)))).toBe('unknown')

    // 8-byte stsd (0 payload) followed by sibling `stts` placing `hvc1` at stsd.start + 12.
    const shortStsdTrak = box(
      'trak',
      box(
        'mdia',
        box('hdlr', u32(0), u32(0), text('vide'), new Uint8Array(12)),
        box('minf', box('stbl', box('stsd'), box('stts', u32(0), text('hvc1')))),
      ),
    )
    expect(await mp4Codec(blob(ftyp, moov(shortStsdTrak)))).toBe('unknown')

    // stsd with entry_count = 1 whose sample entry box header claims size past stsd.end.
    const truncatedEntryTrak = box(
      'trak',
      box(
        'mdia',
        box('hdlr', u32(0), u32(0), text('vide'), new Uint8Array(12)),
        box('minf', box('stbl', box('stsd', u32(0), u32(1), u32(999), text('hvc1')))),
      ),
    )
    expect(await mp4Codec(blob(ftyp, moov(truncatedEntryTrak)))).toBe('unknown')
  })

  it('caps top-level box slices and moov child box visits on hostile 8-byte box streams', async () => {
    const freeBox = box('free')
    const manyFree = new Uint8Array(5000 * freeBox.length)
    for (let i = 0; i < 5000; i += 1) manyFree.set(freeBox, i * freeBox.length)
    const hostileTop = blob(ftyp, manyFree, moov(trak('vide', 'hvc1')))
    const sliceSpy = vi.spyOn(hostileTop, 'slice')
    expect(await mp4Codec(hostileTop)).toBe('unknown')
    expect(sliceSpy.mock.calls.length).toBeLessThanOrEqual(4096)

    const manyMoovChildren = new Uint8Array(17_000 * freeBox.length)
    for (let i = 0; i < 17_000; i += 1) manyMoovChildren.set(freeBox, i * freeBox.length)
    const hostileMoov = blob(ftyp, box('moov', manyMoovChildren, trak('vide', 'hvc1')))
    expect(await mp4Codec(hostileMoov)).toBe('unknown')
  })

  it('stops cleanly on truncated 64-bit box headers and top-level size-0 boxes', async () => {
    // 15-byte truncated 64-bit `moov` header where byte 14 = 1 would fake size = 256 if zero-padded.
    const short64Moov = blob(cat(u32(1), text('moov'), u32(0), new Uint8Array([0, 0, 1])))
    const sliceSpy = vi.spyOn(short64Moov, 'slice')
    expect(await mp4Codec(short64Moov)).toBe('unknown')
    expect(sliceSpy).toHaveBeenCalledTimes(1)
    for (const [start, end] of sliceSpy.mock.calls) {
      expect(start ?? 0).toBeLessThanOrEqual(short64Moov.size)
      expect(end ?? 0).toBeLessThanOrEqual(short64Moov.size)
      expect(end ?? 0).toBeGreaterThanOrEqual(start ?? 0)
    }

    // Top-level size = 0 means "to EOF": non-moov stops immediately; moov at EOF still parses.
    const sizeZeroFree = blob(ftyp, u32(0), text('free'), moov(trak('vide', 'hvc1')))
    const zeroFreeSpy = vi.spyOn(sizeZeroFree, 'slice')
    expect(await mp4Codec(sizeZeroFree)).toBe('unknown')
    expect(zeroFreeSpy).toHaveBeenCalledTimes(2)

    const sizeZeroMoov = blob(ftyp, u32(0), text('moov'), trak('vide', 'hvc1'))
    expect(await mp4Codec(sizeZeroMoov)).toBe('hevc')
  })
})
