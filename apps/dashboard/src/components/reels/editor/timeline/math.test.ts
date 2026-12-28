import { describe, expect, it, vi } from 'vitest'
import type { AudioItem, ReelDoc, ReelOverlay, Word } from '@ferrocast/api'
import {
  buildCaptionChunks,
  captionDisplayMode,
  CHIP_GAP_PX,
  layoutTrackLanes,
  laneAtOffsetY,
  layoutCaptionChips,
  findNonOverlappingPlacement,
} from './layout'
import { createThumbCache } from './thumbs'
import {
  adjacentCut,
  computeCutPoints,
  computeRulerTicks,
  findWordUnderPlayhead,
  fitPxPerMs,
  formatDuration,
  formatTimecode,
  msToPx,
  pxToMs,
  sliderFromZoom,
  visibleTimeWindow,
  visibleWordIndices,
  zoomAroundPoint,
  zoomFromSlider,
} from './math'
import { sampleAudioBars, sampleSegmentBars } from './waveform'
import { deleteSelected, mediaShortName } from './ops-helpers'

describe('timeline math: time to pixel, zoom, ruler, and virtual window', () => {
  it('maps time to pixels and back cleanly at any zoom', () => {
    expect(msToPx(2000, 0.048)).toBeCloseTo(96)
    expect(pxToMs(96, 0.048)).toBe(2000)
    expect(pxToMs(-50, 0.048)).toBe(0)
    expect(msToPx(1500, 0.2)).toBe(300)
    expect(pxToMs(300, 0.2)).toBe(1500)
  })

  it('fits duration into viewport and anchors pointer during zoom', () => {
    const fit = fitPxPerMs(60_000, 1000, 48)
    expect(fit).toBeCloseTo(952 / 60_000)

    const s = sliderFromZoom(0.12)
    expect(zoomFromSlider(s)).toBeCloseTo(0.12, 2)

    // Pointer at 300px over scrollLeft=100, padLeft=24 -> t = (100+300-24)/0.05 = 7520ms
    const nextScroll = zoomAroundPoint({
      oldPxPerMs: 0.05,
      newPxPerMs: 0.1,
      pointerX: 300,
      scrollLeft: 100,
      padLeft: 24,
    })
    // At new zoom 0.1, 7520ms is at 24 + 752 = 776px, minus pointerX 300 = 476
    expect(nextScroll).toBeCloseTo(476)
  })

  it('computes adaptive ruler ticks and timecode labels', () => {
    expect(formatTimecode(6450)).toBe('0:06.4')
    expect(formatDuration(75_000)).toBe('1:15')

    const ticksZoomedOut = computeRulerTicks(0, 20_000, 0.02)
    const majorOut = ticksZoomedOut.filter((t) => t.major)
    expect(majorOut.length).toBeGreaterThanOrEqual(4)
    expect(majorOut[0]!.label).toBe('0:00')
    expect(majorOut[1]!.ms - majorOut[0]!.ms).toBe(5000)

    const ticksZoomedIn = computeRulerTicks(0, 2000, 0.5)
    expect(ticksZoomedIn.some((t) => t.major && t.label === '0:00.2')).toBe(true)
  })

  it('computes virtual window and binary-searches 300 caption words', () => {
    const words: Word[] = Array.from({ length: 300 }, (_, i) => ({
      at: i * 200,
      end: i * 200 + 160,
      text: `w${i}`,
    }))

    const win = visibleTimeWindow({
      scrollLeft: 3000,
      viewportWidth: 800,
      pxPerMs: 0.1,
      padLeft: 24,
      totalMs: 60_000,
      overscanPx: 200,
    })
    // (3000 - 24 - 200)/0.1 = 27760, (3000 - 24 + 800 + 200)/0.1 = 39760
    expect(win.startMs).toBe(27760)
    expect(win.endMs).toBe(39760)

    const indices = visibleWordIndices(words, win.startMs, win.endMs, new Set([2]))
    expect(indices[0]).toBe(2)
    expect(indices.length).toBeLessThan(70)
    expect(words[indices[1]!]!.end).toBeGreaterThanOrEqual(win.startMs)
    expect(words[indices[indices.length - 1]!]!.at).toBeLessThanOrEqual(win.endMs)

    expect(findWordUnderPlayhead(words, 450)).toBe(2)
    expect(findWordUnderPlayhead(words, 580)).toBe(-1)
  })

  it('finds cuts and jumps prev/next cleanly', () => {
    const doc = {
      v: 1,
      title: 't',
      hashtags: [],
      canvas: { w: 1080, h: 1920, fps: 60 },
      style: null,
      media: { rec: { kind: 'clip', ref: 'a.mp4' } },
      main: [
        {
          id: 's1',
          media: 'rec',
          cam: null,
          in: 0,
          out: 4000,
          speed: 1,
          volume: 100,
          layout: { kind: 'full', back: { kind: 'blur' }, panes: [] },
          zooms: [],
          colour: null,
          transition: null,
        },
        {
          id: 's2',
          media: 'rec',
          cam: null,
          in: 4000,
          out: 8000,
          speed: 1,
          volume: 100,
          layout: { kind: 'full', back: { kind: 'blur' }, panes: [] },
          zooms: [],
          colour: null,
          transition: { kind: 'fade', dur: 400 },
        },
      ],
      overlays: [],
      texts: [],
      captions: null,
      audio: [],
      loudness: false,
    } as unknown as ReelDoc

    const cuts = computeCutPoints(doc)
    expect(cuts).toEqual([0, 3600, 4000, 7600])
    expect(adjacentCut(cuts, 3600, 'next')).toBe(4000)
    expect(adjacentCut(cuts, 4000, 'prev')).toBe(3600)
  })
})

describe('lane layout and non-overlap', () => {
  const mkOverlay = (id: string, lane: number, at: number, dur: number): ReelOverlay => ({
    id,
    media: 'm',
    lane,
    at,
    dur,
    w: 100,
    h: 100,
    place: { x: 0, y: 0, scale: 1, rotation: 0 },
    opacity: 100,
    sprite: null,
    keys: [],
    fade_in: 0,
    fade_out: 0,
  })

  it('groups by lane and packs overlapping items into separate visual rows without overlap', () => {
    const items = [
      mkOverlay('a', 0, 1000, 2000),
      mkOverlay('b', 0, 1500, 1500),
      mkOverlay('c', 0, 3000, 1000), // starts right as a ends -> reuses row 0!
      mkOverlay('d', 2, 500, 1000),
    ]
    const layout = layoutTrackLanes(items)
    expect(layout.laneBands).toEqual([
      { lane: 0, startRow: 0, rowCount: 2 },
      { lane: 2, startRow: 2, rowCount: 1 },
    ])
    expect(layout.rowCount).toBe(3)

    const byId = Object.fromEntries(layout.items.map((x) => [x.item.id, x]))
    expect(byId.a!.row).toBe(0)
    expect(byId.b!.row).toBe(1)
    expect(byId.c!.row).toBe(0)
    expect(byId.d!.row).toBe(2)

    // Verify no pair in the same visual row overlaps in time
    for (let i = 0; i < layout.items.length; i++) {
      for (let j = i + 1; j < layout.items.length; j++) {
        const x = layout.items[i]!
        const y = layout.items[j]!
        if (x.row === y.row) {
          expect(x.endMs <= y.startMs || y.endMs <= x.startMs).toBe(true)
        }
      }
    }

    expect(laneAtOffsetY(layout.laneBands, 10, 28, 4)).toBe(0)
    expect(laneAtOffsetY(layout.laneBands, 70, 28, 4)).toBe(2)
    expect(laneAtOffsetY(layout.laneBands, 110, 28, 4)).toBe(3)
  })

  it('places duplicates without overlapping and keeps caption chips separated on screen', () => {
    const audio: AudioItem[] = [
      {
        id: 'a1',
        media: 'boom',
        lane: 0,
        at: 1000,
        in: 0,
        dur: 2000,
        volume: 100,
        fade_in: 0,
        fade_out: 0,
        loop: false,
        duck: false,
      },
      {
        id: 'a2',
        media: 'boom',
        lane: 0,
        at: 3000,
        in: 0,
        dur: 1500,
        volume: 100,
        fade_in: 0,
        fade_out: 0,
        loop: false,
        duck: false,
      },
    ]
    // a1 ends at 3000 where a2 sits, so duplicate moves to lane 1 at 1000
    expect(findNonOverlappingPlacement(audio, audio[0]!, 8000)).toEqual({ at: 1000, lane: 1 })

    // #15: does not duplicate past totalMs even when afterAt < totalMs
    const nearEnd: AudioItem = { ...audio[0]!, id: 'a_end', lane: 0, at: 6000, dur: 3000 }
    expect(findNonOverlappingPlacement([nearEnd], nearEnd, 10_000)).toEqual({ at: 6000, lane: 1 })

    // #14: searches lower lanes when source is already on MAX_LANE (20)
    const maxLane: AudioItem[] = [
      { ...audio[0]!, id: 'a_max', lane: 20, at: 1000, dur: 2000 },
      { ...audio[0]!, id: 'a_blk', lane: 20, at: 3000, dur: 2000 },
    ]
    const maxPlacement = findNonOverlappingPlacement(maxLane, maxLane[0]!, 8000)
    expect(maxPlacement.lane).toBeLessThan(20)
    expect(maxPlacement.at).toBe(1000)

    const chips = layoutCaptionChips(
      [
        { at: 100, end: 400, text: 'hello' },
        { at: 390, end: 600, text: 'world' },
      ],
      0.1,
    )
    expect(chips[1]!.leftPx - (chips[0]!.leftPx + chips[0]!.widthPx)).toBeGreaterThanOrEqual(
      CHIP_GAP_PX,
    )

    // Switches between phrase mode and single-word mode at 44px a word
    const fastWords: Word[] = [
      { at: 0, end: 250, text: 'way' },
      { at: 250, end: 500, text: 'he' },
      { at: 500, end: 750, text: 'hit' },
      { at: 1600, end: 1850, text: 'that' },
    ]
    expect(captionDisplayMode(fastWords, 0.048)).toBe('phrases')
    expect(captionDisplayMode(fastWords, 0.2)).toBe('words')
    const phrases = buildCaptionChunks(fastWords, 3, 0.048)
    expect(phrases.mode).toBe('phrases')
    expect(phrases.chunks.map((c) => c.text)).toEqual(['way he hit', 'that'])
    const wordsBuilt = buildCaptionChunks(fastWords, 3, 0.2)
    expect(wordsBuilt.mode).toBe('words')
    expect(wordsBuilt.chunks).toHaveLength(4)
  })
})

describe('thumbnail cache policy', () => {
  it('never fetches proxy or decodes thumbnails while playback is active', async () => {
    let playing = true
    let proxyCalls = 0
    const fakeApi = {
      proxy: async () => {
        proxyCalls++
        return { media: { rec: { from: 0, to: 10000, w: 1280, h: 720 } } }
      },
      proxyUrl: () => '/api/v1/reels/r1/proxy/rec',
    }
    const cache = createThumbCache(fakeApi as never, 'r1', () => playing)
    cache.ensureRange('rec', 0, 4000)
    await Promise.resolve()
    expect(proxyCalls).toBe(0)

    playing = false
    cache.setPlaying(false)
    await Promise.resolve()
    expect(proxyCalls).toBe(1)
    cache.dispose()
  })

  it('looks again once the preview copies are made', async () => {
    let view: object = { media: {} }
    const asked: string[] = []
    const cache = createThumbCache(
      {
        proxy: async () => view,
        proxyUrl: (_: string, m: string) => (asked.push(m), ''),
      } as never,
      'r1',
      () => false,
    )
    const settle = () => new Promise((done) => setTimeout(done))
    cache.subscribe('rec', () => cache.ensureRange('rec', 0, 1000))
    cache.ensureRange('rec', 0, 1000)
    await settle()
    expect(asked).toEqual([]) // A new reel has no copy yet.
    view = { media: { rec: { from: 0, to: 10000, w: 1280, h: 720 } } }
    cache.renew()
    await settle()
    expect(asked).toEqual(['rec'])
    cache.dispose()
  })
})

describe('thumbnail pictures', () => {
  it('draws the picture the video is already standing on (the very first one)', async () => {
    const seen: number[] = []
    const real = document.createElement.bind(document)
    const spy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = real(tag)
      if (tag === 'video') {
        let at = 0
        Object.defineProperties(el, {
          src: {
            set: () => queueMicrotask(() => (el as HTMLVideoElement).onloadeddata?.({} as Event)),
          },
          videoWidth: { value: 1920 },
          videoHeight: { value: 1080 },
          duration: { value: 60 },
          readyState: { value: 4 },
          currentTime: {
            get: () => at,
            set: (v: number) => {
              at = v
              queueMicrotask(() => (el as HTMLVideoElement).onseeked?.({} as Event))
            },
          },
          pause: { value: () => {} },
          load: { value: () => {} },
        })
      }
      if (tag === 'canvas')
        Object.defineProperty(el, 'getContext', {
          value: () => ({ drawImage: (v: HTMLVideoElement) => seen.push(v.currentTime) }),
        })
      return el
    }) as typeof document.createElement)
    const api = {
      proxy: () => Promise.resolve({ media: { rec: { from: 0, to: 60_000 } } }),
      proxyUrl: () => '/proxy.mp4',
    }
    const cache = createThumbCache(api as never, 'r1', () => false)
    cache.ensureRange('rec', 0, 3000)
    await new Promise((r) => setTimeout(r, 60))
    expect(seen[0]).toBe(0)
    expect(seen.length).toBeGreaterThan(1)
    expect(cache.getFrame('rec', 0)).not.toBeNull()
    cache.dispose()
    spy.mockRestore()
  })
})

describe('waveform sampling at segment source time and speed', () => {
  it('samples segment peaks from ctx.peaks respecting startMs, in/out, and speed', () => {
    const peaks = {
      rate: 10, // 100 ms per bin
      startMs: 1000,
      peaks: [0.1, 0.2, 0.9, 0.4, 0.5, 0.8], // 1000..1600ms
    }
    // Segment plays [1200..1600) at 2x speed -> 200ms timeline; at 0.05px/ms -> 10px wide
    // First column [0..4px] = timeline [0..80ms] -> source [1200..1360) -> bins 2..3 (0.9, 0.4) -> 0.9
    const bars = sampleSegmentBars({
      peaks,
      inMs: 1200,
      outMs: 1600,
      speed: 2,
      sliceStartPx: 0,
      sliceWidthPx: 8,
      pxPerMs: 0.05,
      barStepPx: 4,
    })
    expect(bars).toHaveLength(2)
    expect(bars[0]).toBeCloseTo(0.9)
    expect(bars[1]).toBeCloseTo(0.8)
  })

  it('samples audio peaks with loop wrap and volume gain', () => {
    const bars = sampleAudioBars({
      peaks: { rate: 10, peaks: [0.2, 0.5] }, // 200ms total
      inMs: 0,
      durMs: 400,
      loop: true,
      volume: 100,
      sliceStartPx: 0,
      sliceWidthPx: 8,
      pxPerMs: 0.05, // 4px = 80ms
      barStepPx: 4,
    })
    expect(bars).toHaveLength(2)
    expect(bars[0]).toBeCloseTo(0.2)
    expect(bars[1]).toBeCloseTo(0.5)

    const splitRightBars = sampleAudioBars({
      peaks: { rate: 10, peaks: [0.1, 0.3, 0.7] }, // 300ms total; in=100 -> [0.3, 0.7] loopSpan=200ms
      inMs: 100,
      durMs: 200,
      loop: true,
      loopOffsetMs: 100,
      volume: 100,
      sliceStartPx: 0,
      sliceWidthPx: 8,
      pxPerMs: 0.05, // 4px = 80ms -> local 0ms wraps to 200ms (0.7), local 80ms -> 180ms wrapping back to 100ms
      barStepPx: 4,
    })
    expect(splitRightBars).toHaveLength(2)
    expect(splitRightBars[0]).toBeCloseTo(0.7)
    // A start pulled 100 ms earlier: the same place in a 200 ms loop.
    const earlier = sampleAudioBars({
      peaks: { rate: 10, peaks: [0.1, 0.3, 0.7] },
      inMs: 100,
      durMs: 200,
      loop: true,
      loopOffsetMs: -100,
      volume: 100,
      sliceStartPx: 0,
      sliceWidthPx: 8,
      pxPerMs: 0.05,
      barStepPx: 4,
    })
    expect(earlier).toEqual(splitRightBars)
  })
})

describe('deleteSelected mixed selection ordering (#17)', () => {
  it('deletes selected caption words by original index when also deleting an earlier segment', () => {
    const seg = {
      id: 's1',
      media: 'rec',
      cam: null,
      in: 0,
      out: 5000,
      speed: 1,
      volume: 100,
      layout: {
        kind: 'full' as const,
        back: { kind: 'color' as const, color: '#000000' },
        panes: [
          {
            from: 'main' as const,
            crop: { x: 0, y: 0, w: 1, h: 1 },
            dst: { x: 0, y: 0, w: 1080, h: 1920 },
            radius: 0,
          },
        ],
      },
      zooms: [],
      colour: null,
      transition: null,
    }
    const doc: ReelDoc = {
      v: 1,
      title: 'Mixed delete',
      hashtags: [],
      canvas: { w: 1080, h: 1920, fps: 30 },
      style: null,
      media: { rec: { kind: 'clip', ref: 'c.mp4' }, ov: { kind: 'pack', ref: 'p/s.png' } },
      main: [seg, { ...structuredClone(seg), id: 's2', in: 10_000, out: 15_000 }],
      overlays: [
        {
          id: 'o1',
          media: 'ov',
          lane: 0,
          at: 500,
          dur: 500,
          place: { x: 540, y: 960, scale: 1, rotation: 0 },
          w: 100,
          h: 100,
          opacity: 100,
          fade_in: 0,
          fade_out: 0,
          sprite: null,
          keys: [],
        } satisfies ReelOverlay,
      ],
      texts: [],
      captions: {
        on: true,
        mode: 'colour',
        active: '#ffffff',
        key: '#ffffff',
        x: 540,
        y: 1200,
        max_words: 3,
        style: {
          font: { kind: 'builtin', ref: 'Anton' },
          size: 80,
          colour: '#ffffff',
          outline: 4,
          outline_colour: '#000000',
          shadow: 0,
          shadow_colour: '#000000',
          plate: null,
          spacing: 0,
          upper: false,
        },
        words: [
          { at: 500, end: 900, text: 'A' },
          { at: 6000, end: 6400, text: 'B' },
          { at: 7000, end: 7400, text: 'C' },
        ],
      },
      audio: [],
      loudness: true,
    }

    const res = deleteSelected(
      doc,
      [
        { kind: 'segment', id: 's1' },
        { kind: 'overlay', id: 'o1' },
        { kind: 'word', index: 1 },
      ],
      true,
    )
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.doc.captions!.words.map((w) => w.text)).toEqual(['C'])
    expect(res.doc.overlays).toEqual([])
  })
})

describe('names of files the streamer added', () => {
  const doc = {
    media: {
      a: { kind: 'import', ref: '01mayfq5gay3sfjpj1b7vm06fc.wav' },
      b: { kind: 'clip', ref: 'Boss fight.mp4' },
    },
  } as unknown as ReelDoc

  it('shows the name they gave it, never the file id', () => {
    const names = { '01mayfq5gay3sfjpj1b7vm06fc.wav': 'Victory song' }
    expect(mediaShortName(doc, 'a', names)).toBe('Victory song')
    expect(mediaShortName(doc, 'a', {})).toBe('Your file')
    expect(mediaShortName(doc, 'b', names)).toBe('Boss fight')
  })

  it('zooms down to >= 40 px per frame, switches ruler to frame ticks, and converts dB cleanly', async () => {
    const math = await import('./math')
    const maxZoom60 = math.maxPxPerMsForFps(60)
    expect(maxZoom60 * (1000 / 60)).toBeGreaterThanOrEqual(40)

    const frameTicks = math.computeRulerTicks(0, 300, maxZoom60, 60)
    expect(frameTicks.some((t) => t.label?.includes('+') && t.label.includes('f'))).toBe(true)

    expect(math.volToDb(100)).toBeCloseTo(0)
    expect(math.formatVolDb(100)).toBe('0.0 dB')
    expect(math.formatVolDb(200)).toBe('+6.0 dB')
    expect(math.formatVolDb(0)).toBe('-∞ dB')
    expect(math.lineYToVol(math.volToLineY(100, 60), 60)).toBe(100)
    expect(math.lineYToVol(math.volToLineY(0, 60), 60)).toBe(0)
    expect(math.lineYToVol(math.volToLineY(200, 60), 60)).toBe(200)
  })
})
