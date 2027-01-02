import { describe, expect, it, vi, afterEach } from 'vitest'
import { PLAIN_TEXT, addTitleAt } from '../editor/ops'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { AudioItem, ReelDoc } from '@ferrocast/api'
import { createClock } from './clock'
import { paneSource, quad, spriteRect, zoomRect } from './geometry'
import { bakeLut, isNeutral, LUT_SIZE, parseCube, sampleCube } from './lut'
import { assignSlots, videoNeeds, type Need } from './media'
import { frameAt, type Picture } from './scene'
import {
  audioPlan,
  cueOffset,
  duckGain,
  followPower,
  gainAt,
  Mixer,
  soundsSame,
  trackMixGain,
  voiceNeeds,
} from './sound'
import {
  baseline,
  blurRadiusPx,
  cssSize,
  graphemes,
  isAllRtl,
  isJoined,
  parseFontMetrics,
  textLines,
  textMotion,
  wipeXBounds,
  typewriterCount,
  wordLefts,
} from './textlayout'
import { TextLayer } from './text'
import type { Fonts } from './fonts'

const fixturePath = resolve(
  __dirname,
  '../../../../../../packages/api/test/reels-fixtures/full.json',
)
const hasFixture = existsSync(fixturePath)
const doc = (hasFixture ? JSON.parse(readFileSync(fixturePath, 'utf8')) : null) as ReelDoc
const font = (name: string) => {
  const b = readFileSync(join(import.meta.dirname, 'fonts', `${name}.ttf`))
  return parseFontMetrics(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))!
}

describe('pane geometry', () => {
  it('trims what does not fit the pane evenly, never stretching', () => {
    const src = paneSource({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 100, h: 100 }, 1920, 1080)
    expect(src).toEqual({ x: 420, y: 0, w: 1080, h: 1080 })
    const tall = paneSource(
      { x: 0.5, y: 0, w: 0.5, h: 1 },
      { x: 0, y: 0, w: 200, h: 100 },
      400,
      400,
    )
    expect(tall).toEqual({ x: 200, y: 150, w: 200, h: 100 })
  })
  it('zooms as scale then crop: the chosen point stays put', () => {
    expect(zoomRect(2, 0.5, 0.5, 1080, 1920)).toEqual({ x: 270, y: 480, w: 540, h: 960 })
    expect(zoomRect(2, 0, 1, 1080, 1920)).toEqual({ x: 0, y: 960, w: 540, h: 960 })
    expect(zoomRect(2, 0.25, 0.5, 1080, 1920).x).toBe(135)
    expect(zoomRect(1, 0.9, 0.1, 1080, 1920)).toEqual({ x: 0, y: 0, w: 1080, h: 1920 })
  })
  it('finds sprite frames and turns rectangles clockwise', () => {
    expect(spriteRect(7, 24, 6)).toEqual({ x: 1 / 6, y: 0.25, w: 1 / 6, h: 0.25 })
    const [tl] = quad(0, 0, 2, 4, 90)
    expect(tl![0]).toBeCloseTo(2)
    expect(tl![1]).toBeCloseTo(-1)
  })
})

describe('text', () => {
  it('starts a line at its right end only when it begins with a right-to-left letter', () => {
    expect(['שלום', 'مرحبا 123'].map(isAllRtl)).toEqual([true, true])
    expect(['123 שלום', '!שלום', 'שלום hi', 'hi'].map(isAllRtl)).toEqual([
      false,
      false,
      false,
      false,
    ])
  })

  it('sizes fonts from their Windows metrics (D6)', () => {
    expect(font('Anton')).toEqual({ upm: 2048, ascent: 2876, descent: 674 })
    expect(font('Mukta')).toEqual({ upm: 1000, ascent: 1130, descent: 532 })
    expect(cssSize(150, font('Anton'))).toBeCloseTo((150 * 2048) / 3550)
    expect(baseline(130, font('Mukta'))).toBeCloseTo((130 * 1130) / 1662)
  })
  it('anchors the block as ASS does', () => {
    const m = { upm: 1000, ascent: 800, descent: 200 }
    const [a, b] = textLines('left', 500, 300, 100, m, [400, 200])
    expect(a).toMatchObject({ x: 500, left: 500, y: 280, top: 200 })
    expect(b).toMatchObject({ x: 500, left: 500, y: 380 })
    expect(textLines('right', 500, 300, 100, m, [400])[0]).toMatchObject({ x: 500, left: 100 })
    expect(textLines('center', 500, 300, 100, m, [400])[0]).toMatchObject({ x: 500, left: 300 })
  })
  it('knows joined scripts and places words', () => {
    expect(isJoined('भाई')).toBe(true)
    expect(isJoined('مرحبا')).toBe(true)
    expect(isJoined('insane {shot}')).toBe(false)
    expect(wordLefts(100, [20, 40], 10, false)).toEqual([65, 95])
    expect(wordLefts(100, [20, 40], 10, true)).toEqual([115, 65])
  })
  it.skipIf(!hasFixture)('animates as the export writes it', () => {
    const item = doc.texts[0]!
    const at = (ms: number, over = {}) => textMotion({ ...item, ...over }, ms, doc.canvas)
    expect(at(0)).toMatchObject({ alpha: 0, scale: 0.6 })
    expect(at(210).scale).toBeCloseTo(1.08)
    expect(at(1000)).toEqual({
      alpha: 1,
      dx: 0,
      dy: 0,
      scale: 1,
      scaleX: 1,
      drot: 0,
      blur: 0,
      wipe: null,
      revealed: null,
    })
    expect(at(2100).alpha).toBeCloseTo(0.5)
    expect(at(150, { enter: 'rise' }).dy).toBeCloseTo(38.4)
    expect(at(2100, { exit: 'slide_left' }).dx).toBeCloseTo(-54)
  })
  it('a wipe runs over all lines of a turned title', () => {
    const base = addTitleAt(doc, PLAIN_TEXT, 0)
    if (!base.res.ok) throw new Error(base.res.reason)
    const t = structuredClone(base.res.doc.texts.find((x) => x.id === base.addedId)!)
    t.style = { ...t.style, size: 100, outline: 3, shadow: 0, plate: null, spacing: 0 }
    t.place = { x: 540, y: 960, scale: 1, rotation: 90 }
    const lines = ['I', 'I', 'I', 'I', 'I']
    const { x0, x1 } = wipeXBounds(t, lines, { w: 1080, h: 1920 })
    expect(x0).toBeLessThanOrEqual(290)
    expect(x1).toBeGreaterThanOrEqual(790)
    const flat = wipeXBounds({ ...t, place: { ...t.place, rotation: 0 } }, lines, {
      w: 1080,
      h: 1920,
    })
    expect(flat.x1 - flat.x0).toBeLessThan(200)
  })

  it('computes D35 zoom, bounce, blur, typewriter, spin, flip, wipe curves and clamps limits', () => {
    const baseItem = {
      id: 'd35',
      lane: 0,
      at: 0,
      dur: 2000,
      text: 'नमस्ते',
      style: {
        font: { kind: 'builtin' as const, ref: 'Mukta' },
        size: 80,
        colour: '#ffffff',
        outline: 6,
        outline_colour: '#000000',
        shadow: 0,
        shadow_colour: '#000000',
        plate: null,
        spacing: 0,
        upper: false,
      },
      place: { x: 540, y: 960, scale: 1, rotation: 0 },
      align: 'center' as const,
      enter: 'zoom' as const,
      enter_dur: 400,
      exit: 'zoom' as const,
      exit_dur: 400,
    }
    const c = { w: 1080, h: 1920 }

    // Zoom: 0.2 -> 1.0 -> 0.2
    expect(textMotion(baseItem, 0, c)).toMatchObject({ alpha: 0, scale: 0.2 })
    expect(textMotion(baseItem, 200, c).scale).toBeCloseTo(0.6)
    expect(textMotion(baseItem, 1800, c).scale).toBeCloseTo(0.6)
    expect(textMotion(baseItem, 2000, c).scale).toBeCloseTo(0.2)

    // Bounce: 0.35 -> 1.22 peak at 13/20 * 400 = 260ms -> 1.0 -> 1.14 exit peak -> 0.35
    expect(textMotion({ ...baseItem, enter: 'bounce', exit: 'bounce' }, 260, c).scale).toBeCloseTo(
      1.22,
    )
    expect(textMotion({ ...baseItem, enter: 'bounce', exit: 'bounce' }, 1720, c).scale).toBeCloseTo(
      1.14,
    )

    // Blur: clamped in [4, 24] canvas px
    expect(blurRadiusPx({ ...baseItem, style: { ...baseItem.style, size: 10 } })).toBe(4)
    expect(blurRadiusPx({ ...baseItem, style: { ...baseItem.style, size: 400 } })).toBe(24)
    expect(textMotion({ ...baseItem, enter: 'blur', exit: 'blur' }, 200, c).blur).toBeCloseTo(6.4)
    expect(textMotion({ ...baseItem, enter: 'blur', exit: 'blur' }, 1000, c).blur).toBe(0)

    // Typewriter: whole graphemes (Devanagari conjuncts + short text + empty text)
    expect(graphemes('नमस्ते')).toEqual(['न', 'म', 'स्ते'])
    expect(graphemes('प्रणाम')).toEqual(['प्र', 'णा', 'म'])
    expect(graphemes('कैसे हो?')).toEqual(['कै', 'से', ' ', 'हो', '?'])
    const tw = { ...baseItem, enter: 'typewriter' as const, exit: 'typewriter' as const }
    expect(typewriterCount(tw, 50)).toBe(0)
    expect(typewriterCount(tw, 100)).toBe(1)
    expect(typewriterCount(tw, 300)).toBe(3)
    expect(typewriterCount(tw, 1000)).toBe(3)
    expect(typewriterCount(tw, 1750)).toBe(2)
    expect(typewriterCount(tw, 1950)).toBe(0)
    expect(typewriterCount({ ...tw, text: 'A' }, 200)).toBe(1)
    expect(typewriterCount({ ...tw, text: '' }, 200)).toBe(0)

    // Spin & Flip: clamped degrees & cos(deg) scaleX
    expect(textMotion({ ...baseItem, enter: 'spin', exit: 'spin' }, 0, c).drot).toBe(-180)
    expect(textMotion({ ...baseItem, enter: 'spin', exit: 'spin' }, 1800, c).drot).toBe(90)
    expect(textMotion({ ...baseItem, enter: 'flip', exit: 'flip' }, 0, c).scaleX).toBeCloseTo(0, 4)
    expect(textMotion({ ...baseItem, enter: 'flip', exit: 'flip' }, 200, c).scaleX).toBeCloseTo(
      Math.SQRT1_2,
      4,
    )

    // Wipe: left-to-right enter and exit bounds
    const w0 = textMotion({ ...baseItem, enter: 'wipe', exit: 'wipe' }, 0, c).wipe!
    const wMid = textMotion({ ...baseItem, enter: 'wipe', exit: 'wipe' }, 200, c).wipe!
    const wOut = textMotion({ ...baseItem, enter: 'wipe', exit: 'wipe' }, 1800, c).wipe!
    expect(w0.right).toBeCloseTo(w0.left)
    expect(wMid.right).toBeGreaterThan(wMid.left)
    expect(wOut.left).toBeGreaterThan(w0.left)
    expect(wOut.right).toBeGreaterThan(wOut.left)
  })
  it('a title changed to a wipe or typed from the right is drawn where it is', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const fonts = {
      version: 1,
      get: () => ({ family: 'Mukta', metrics: font('Mukta') }),
    } as unknown as Fonts
    const layer = new TextLayer(svg, fonts)
    const added = addTitleAt({ ...doc, texts: [] }, PLAIN_TEXT, 0)
    if (!added.res.ok) throw new Error(added.res.reason)
    const reel = added.res.doc
    const item = { ...reel.texts[0]!, enter: 'pop' as const, enter_dur: 250 }
    const show = (over: object, localMs: number) =>
      layer.update(
        reel,
        {
          main: [],
          overlays: [],
          texts: [{ item: { ...item, ...over }, localMs }],
          captionLine: null,
        } as never,
        localMs,
      )
    show({}, 0)
    const g = svg.children[0]!
    expect(g.getAttribute('opacity')).toBe('0')
    show({ enter: 'wipe' }, 1000)
    expect(svg.children[0]!.getAttribute('opacity')).toBeNull()
    expect(svg.children[0]!.getAttribute('transform')).toBeNull()

    const plate = { colour: '#000000', opacity: 90, pad: 0 }
    const typed = {
      text: 'مرحبا بكم',
      enter: 'typewriter',
      enter_dur: 600,
      style: { ...item.style, plate },
    }
    show(typed, 5000)
    const whole = svg.querySelector('rect')!
    const right = Number(whole.getAttribute('x')) + Number(whole.getAttribute('width'))
    show(typed, 300)
    const part = svg.querySelector('rect')!
    expect(Number(part.getAttribute('width'))).toBeLessThan(Number(whole.getAttribute('width')))
    expect(Number(part.getAttribute('x')) + Number(part.getAttribute('width'))).toBeCloseTo(
      right,
      1,
    )

    // English first: that part stands on the left.
    show({ ...typed, text: 'Hello مرحبا' }, 5000)
    const mixed = Number(svg.querySelector('rect')!.getAttribute('x'))
    show({ ...typed, text: 'Hello مرحبا' }, 200)
    expect(Number(svg.querySelector('rect')!.getAttribute('x'))).toBeCloseTo(mixed, 1)
  })

  it('renders D35 typewriter tspans, blur filter and wipe clipPath in SVG TextLayer', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const mukta = font('Mukta')
    const fonts = {
      version: 1,
      get: () => ({ family: 'Mukta', metrics: mukta }),
    } as unknown as Fonts
    const layer = new TextLayer(svg, fonts)
    const testDoc = {
      v: 1 as const,
      title: 't',
      hashtags: [],
      canvas: { w: 1080, h: 1920, fps: 30 as const },
      style: null,
      media: {},
      main: [],
      overlays: [],
      texts: [
        {
          id: 'tw1',
          lane: 0,
          at: 0,
          dur: 2000,
          text: 'नमस्ते',
          style: {
            font: { kind: 'builtin' as const, ref: 'Mukta' },
            size: 80,
            colour: '#ffffff',
            outline: 4,
            outline_colour: '#000000',
            shadow: 0,
            shadow_colour: '#000000',
            plate: { colour: '#000000', opacity: 80, pad: 12 },
            spacing: 0,
            upper: false,
          },
          place: { x: 540, y: 960, scale: 1, rotation: 0 },
          align: 'center' as const,
          enter: 'typewriter' as const,
          enter_dur: 400,
          exit: 'none' as const,
          exit_dur: 0,
        },
        {
          id: 'fx1',
          lane: 1,
          at: 0,
          dur: 2000,
          text: 'CLUTCH',
          style: {
            font: { kind: 'builtin' as const, ref: 'Anton' },
            size: 90,
            colour: '#ffffff',
            outline: 4,
            outline_colour: '#000000',
            shadow: 0,
            shadow_colour: '#000000',
            plate: null,
            spacing: 0,
            upper: true,
          },
          place: { x: 540, y: 500, scale: 1, rotation: 0 },
          align: 'center' as const,
          enter: 'blur' as const,
          enter_dur: 400,
          exit: 'wipe' as const,
          exit_dur: 400,
        },
      ],
      captions: null,
      audio: [],
      loudness: false,
    }
    const visible = {
      main: [],
      overlays: [],
      audio: [],
      texts: testDoc.texts.map((item) => ({ item, localMs: 100 })),
      captionLine: null,
      litWord: null,
    }
    layer.update(testDoc, visible, 100)
    const tspans = svg.querySelectorAll('tspan')
    expect(tspans.length).toBeGreaterThanOrEqual(2)
    expect(tspans[0]!.textContent).toBe('न')
    expect(tspans[1]!.textContent).toBe('मस्ते')
    expect(tspans[1]!.getAttribute('fill-opacity')).toBe('0')
    expect(svg.querySelector('feGaussianBlur')!.getAttribute('stdDeviation')).not.toBe('0')

    layer.update(
      testDoc,
      {
        main: [],
        overlays: [],
        audio: [],
        texts: testDoc.texts.map((item) => ({ item, localMs: 1800 })),
        captionLine: null,
        litWord: null,
      },
      1800,
    )
    expect(svg.querySelector('clipPath rect')!.getAttribute('x')).not.toBe('0')
  })
})

describe('LUT', () => {
  const cube = () => {
    const rows = ['TITLE "swap"', '# red and blue swapped', 'LUT_3D_SIZE 2']
    for (let b = 0; b < 2; b++)
      for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) rows.push(`${b} ${g} ${r}`)
    return parseCube(rows.join('\r\n'))
  }
  it('reads red fastest and samples between points', () => {
    expect(sampleCube(cube(), 1, 0.5, 0.25)).toEqual([0.25, 0.5, 1])
  })
  it('reads the range as where the input lies, as the engine does', () => {
    const rows = ['DOMAIN_MAX 2 2 2 # wide', 'LUT_3D_SIZE 2']
    for (let i = 0; i < 8; i++) rows.push(`${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}`)
    expect(sampleCube(parseCube(rows.join('\n')), 1, 0.5, 2)).toEqual([0.5, 0.25, 1])
  })
  it('refuses broken files', () => {
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0')).toThrow()
    expect(() => parseCube('LUT_1D_SIZE 2')).toThrow()
    expect(() => parseCube('DOMAIN_MAX 0 1 1\nLUT_3D_SIZE 2')).toThrow()
    expect(() => parseCube('LUT_3D_SIZE 2000')).toThrow()
    expect(() => parseCube('0 0 0')).toThrow()
  })
  it('bakes the look by amount into 33 points', () => {
    const none = { look: null, amount: 0, brightness: 0, contrast: 0, saturation: 0, warmth: 0 }
    expect(isNeutral(none)).toBe(true)
    const at = (d: Float32Array, r: number, g: number, b: number) =>
      [...d.subarray((r + g * LUT_SIZE + b * LUT_SIZE ** 2) * 3).subarray(0, 3)].map((v) =>
        Number(v.toFixed(3)),
      )
    expect(at(bakeLut(none, null), 32, 16, 0)).toEqual([1, 0.5, 0])
    const half = bakeLut({ ...none, amount: 50, look: { kind: 'pack', ref: 'a/b' } }, cube())
    expect(at(half, 32, 0, 0)).toEqual([0.5, 0, 0.5])
    expect(at(bakeLut({ ...none, saturation: -100 }, null), 32, 32, 32)).toEqual([1, 1, 1])
    // lut.rs: warmth multiplies, and comes before saturation.
    expect(at(bakeLut({ ...none, warmth: 100 }, null), 16, 16, 16)).toEqual([0.6, 0.51, 0.4])
  })
})

describe.skipIf(!hasFixture)('the frame of the fixture reel', () => {
  const picture = (key: string): Picture => ({
    key,
    el: {} as TexImageSource,
    w: 1280,
    h: 720,
    live: true,
  })
  const pictures = {
    segment: (_: unknown, from: string) => picture(from),
    overlay: (media: string) => picture(media),
    lut: () => null,
  }
  it('stacks panes, zoom and overlays by lane', () => {
    const f = frameAt(doc, 2600, pictures)
    expect(f.layers).toHaveLength(1)
    expect(f.layers[0]!.panes).toHaveLength(2)
    expect(f.layers[0]!.zoom.w).toBeCloseTo(1080 / 1.3)
    expect(f.overlays.map((o) => o.picture.key)).toEqual(['fire', 'logo'])
    expect(f.overlays[1]!.alpha).toBeCloseTo(0.8)
  })
  it("turns core's progress into ffmpeg's, which runs from 1 to 0", () => {
    expect(frameAt(doc, 5600, pictures).transition).toEqual({ kind: 'slide_left', p: 1 })
    expect(frameAt(doc, 5900, pictures).transition!.p).toBeCloseTo(0.25)
    expect(frameAt(doc, 6000, pictures).transition).toBeNull()
  })
  it('cuts a camera that is inside the main picture out of it (D21)', () => {
    const area = { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
    const main = [{ ...doc.main[0]!, cam: null, cam_area: area }]
    const cam = frameAt({ ...doc, main }, 0, pictures).layers[0]!.panes[1]!
    expect(cam.picture.key).toBe('main')
    expect(cam.src.x).toBeGreaterThanOrEqual(640)
    expect(cam.src.y).toBeGreaterThanOrEqual(360)
  })
  it('shows the back where the camera has no picture (D15)', () => {
    const f = frameAt(doc, 0, {
      ...pictures,
      segment: (_, from) => (from === 'cam' ? null : picture(from)),
    })
    expect(f.layers[0]!.panes).toHaveLength(1)
    expect(f.layers[0]!.back).toEqual({ color: '#0a0b0d' })
  })
})

describe.skipIf(!hasFixture)('videos', () => {
  it('asks for the segment, its camera and the next one early', () => {
    expect(videoNeeds(doc, 0).map((n) => [n.key, n.time, n.active])).toEqual([
      ['s1:main', 60000, true],
      ['s1:cam', 59880, true],
    ])
    expect(videoNeeds(doc, 4500).at(-1)).toMatchObject({
      key: 's2:main',
      time: 70000,
      active: false,
      volume: 0,
    })
  })
  it('cross-fades the sound over a transition', () => {
    const [a, , b] = videoNeeds(doc, 5700)
    expect(a!.volume).toBeCloseTo(0.75)
    expect(b!.volume).toBeCloseTo(0.2)
  })
  const need = (key: string, media = 'rec', time = 0): Need => ({
    key,
    media,
    time,
    active: true,
    speed: 1,
    volume: 1,
  })
  const slot = (id: number, key: string | null, media = 'rec', time = 0) => ({
    id,
    key,
    media,
    time,
  })
  it('keeps an element with its segment, then takes the closest free one', () => {
    const slots = [
      slot(0, 'a', 'rec', 1000),
      slot(1, null, 'rec', 9000),
      slot(2, null, 'rec', 5000),
    ]
    const got = assignSlots([need('b', 'rec', 5100), need('a')], slots)
    expect([got.get('a'), got.get('b')]).toEqual([0, 2])
  })
  it('makes a new element only up to the limit', () => {
    expect(assignSlots([need('a')], []).get('a')).toBeNull()
    expect(assignSlots([need('a', 'cam')], [slot(0, null)], 1).get('a')).toBe(0)
    expect(assignSlots([need('a'), need('b')], [], 1).has('b')).toBe(false)
  })
  it('uses an element with no file yet before making another', () => {
    expect(assignSlots([need('a')], [slot(4, null, '')]).get('a')).toBe(4)
  })
})

describe('sound', () => {
  const item: AudioItem = {
    id: 'a',
    media: 'm',
    lane: 0,
    at: 1000,
    in: 500,
    dur: 4000,
    volume: 100,
    fade_in: 1000,
    fade_out: 1000,
    loop: false,
    duck: false,
  }
  it('fades', () => {
    expect(gainAt(item, 500)).toBeCloseTo(0.5)
    expect(gainAt(item, 3500)).toBeCloseTo(0.5)
  })
  // Measured on ffmpeg 6.0's own sidechaincompress: a 200 Hz tone of this RMS from 0 to 1 s.
  it.each([
    [0.01, 0.997],
    [0.02, 0.781],
    [0.03, 0.572],
    [0.05, 0.374],
    [0.1, 0.21],
    [0.3, 0.084],
  ])('lowers music under a voice of %s as the export does', (rms, want) => {
    const tone = Float32Array.from(
      { length: 38_400 },
      (_, i) => rms * Math.SQRT2 * Math.sin((2 * Math.PI * 200 * i) / 48_000),
    )
    expect(Math.abs(duckGain(followPower(0, tone, 48_000)) - want)).toBeLessThan(0.02)
  })
  it('lets the music back up as fast as the export does', () => {
    const tone = Float32Array.from(
      { length: 48_000 },
      (_, i) => 0.1 * Math.SQRT2 * Math.sin((2 * Math.PI * 200 * i) / 48_000),
    )
    const power = followPower(0, tone, 48_000)
    for (const [ms, want] of [
      [50, 0.28],
      [100, 0.37],
      [200, 0.64],
      [300, 0.94],
    ] as const) {
      const quiet = new Float32Array((ms * 48_000) / 1000)
      expect(Math.abs(duckGain(followPower(power, quiet, 48_000)) - want)).toBeLessThan(0.03)
    }
  })
  it.skipIf(!hasFixture)('plans what is still to play, at the playing speed', () => {
    const d = { ...doc, audio: [item] }
    const [before] = audioPlan(d, 0, 2)
    expect(before).toMatchObject({ delay: 0.5, local: 0, stop: 2.5 })
    const [inside] = audioPlan(d, 3000, 1)
    expect(inside).toMatchObject({ delay: 0, local: 2000, stop: 2 })
    expect(inside!.points).toEqual([
      [0, 1],
      [1, 1],
      [2, 0],
    ])
    expect(audioPlan(d, 6000, 1)).toEqual([])
  })
  it('wraps a loop back to its start', () => {
    expect(cueOffset(item, 1000, 2)).toBe(1.5)
    expect(cueOffset(item, 2000, 2)).toBeNull()
    expect(cueOffset({ ...item, loop: true }, 2000, 2)).toBe(1)
    expect(cueOffset({ ...item, loop: true, loop_offset: 1000 }, 0, 2)).toBe(1.5)
    expect(cueOffset({ ...item, loop: true, loop_offset: 1000 }, 600, 2)).toBeCloseTo(0.6)
  })
})

describe.skipIf(!hasFixture)('sound while editing', () => {
  it('goes on when only the look changed, and starts again when a sound or the length did', () => {
    const [first, ...rest] = doc.main
    expect(soundsSame(doc, { ...doc, title: 'x', main: [...doc.main] })).toBe(true)
    expect(soundsSame(doc, { ...doc, audio: [...doc.audio] })).toBe(false)
    const shorter = { ...first!, out: first!.out - 500 }
    expect(soundsSame(doc, { ...doc, main: [shorter, ...rest] })).toBe(false)
  })
})

describe('clock', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('asks for frames only while playing and listened to', () => {
    let now = 0
    let queued: (() => void) | null = null
    vi.stubGlobal('performance', { now: () => now })
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      queued = cb
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {
      queued = null
    })
    const clock = createClock()
    const seen: number[] = []
    const off = clock.subscribe((ms) => seen.push(ms))
    expect(queued).toBeNull()
    clock.play()
    now = 100
    queued!()
    clock.rate(2)
    now = 200
    expect(clock.ms).toBe(300)
    clock.pause()
    expect(queued).toBeNull()
    clock.seek(-5)
    expect(clock.ms).toBe(0)
    expect(seen).toEqual([0, 100, 100, 300, 0])
    clock.play()
    off()
    expect(queued).toBeNull()
  })
})

describe.skipIf(!hasFixture)('D24-D30 preview sound, solo, meters, and track visibility', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('mutes detached segments, and keeps voice clips and other speeds out of AudioBuffer plans', () => {
    const d: ReelDoc = {
      ...doc,
      main: [{ ...doc.main[0]!, detached: true }, ...doc.main.slice(1)],
      audio: [
        {
          id: 'v1',
          media: doc.main[0]!.media,
          lane: 0,
          at: 0,
          in: 0,
          dur: 3000,
          speed: 1.5,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: false,
          voice: true,
          link: doc.main[0]!.id,
        },
        {
          id: 'bgm',
          media: doc.audio[0]!.media,
          lane: 0,
          at: 0,
          in: 0,
          dur: 4000,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: true,
        },
      ],
    }

    // Detached main segment is silent in videoNeeds
    const vNeeds = videoNeeds(d, 500)
    expect(vNeeds.find((n) => n.key === `${doc.main[0]!.id}:main`)!.volume).toBe(0)

    // Voice item maps time * speed in voiceNeeds and never enters audioPlan (no decodeAudioData on recordings)
    const voices = voiceNeeds(d, 1000)
    expect(voices).toEqual([
      expect.objectContaining({ id: 'v1', active: true, speed: 1.5, time: 1500 }),
    ])
    const cues = audioPlan(d, 500, 1)
    expect(cues.map((c) => c.item.id)).toEqual(['bgm'])

    // Another speed keeps the pitch, so it plays in an element too, on its own track.
    const fast: ReelDoc = { ...d, audio: [{ ...d.audio[1]!, speed: 1.5 }] }
    expect(audioPlan(fast, 500, 1)).toEqual([])
    expect(voiceNeeds(fast, 1000)[0]).toMatchObject({ track: 'audio:0', duck: true, speed: 1.5 })
  })

  it('calls createMediaElementSource at most once per element, updates track gains live, and reads AnalyserNode meters', () => {
    const createSourceSpy = vi.fn(() => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
    }))
    const decodeSpy = vi.fn()
    const createdGains: {
      gain: { value: number }
      connect: (t: unknown) => unknown
      disconnect: () => void
    }[] = []
    class FakeAudioContext {
      state: AudioContextState = 'running'
      currentTime = 0
      destination = {}
      resume = vi.fn(async () => {})
      close = vi.fn(async () => {})
      createGain = vi.fn(() => {
        const g = {
          gain: { value: 1 },
          connect: vi.fn((next: unknown) => next),
          disconnect: vi.fn(),
        }
        createdGains.push(g)
        return g
      })
      createAnalyser = vi.fn(() => ({
        fftSize: 256,
        connect: vi.fn((next: unknown) => next),
        disconnect: vi.fn(),
        getFloatTimeDomainData: vi.fn((buf: Float32Array) => {
          buf[0] = 0.42
        }),
      }))
      createMediaElementSource = createSourceSpy
      decodeAudioData = decodeSpy
    }
    vi.stubGlobal('AudioContext', FakeAudioContext)

    const mixer = new Mixer(() => {})
    mixer.unlock()
    const videoEl = document.createElement('video')
    mixer.volume(videoEl, 1, 'sound')
    mixer.release(videoEl)
    mixer.volume(videoEl, 1.5, 'sound')
    expect(createSourceSpy).toHaveBeenCalledTimes(1)

    // Voice sync uses pooled <audio> element with preservesPitch and never calls decodeAudioData
    const voiceDoc: ReelDoc = {
      ...doc,
      tracks: [{ id: 'sound', volume: 120 }],
      audio: [
        {
          id: 'v1',
          media: doc.main[0]!.media,
          lane: 0,
          at: 0,
          in: 1000,
          dur: 2000,
          speed: 1.25,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: false,
          voice: true,
        },
      ],
    }
    mixer.syncVoices(
      voiceDoc,
      500,
      () => ({ url: 'https://example.test/proxy.mp4', from: 0, to: 10_000 }),
      true,
      1,
    )
    expect(decodeSpy).not.toHaveBeenCalled()
    expect(trackMixGain(voiceDoc, 'sound', new Set())).toBeCloseTo(1.2)
    expect(trackMixGain(voiceDoc, 'sound', new Set(['audio:0']))).toBe(0)

    const meters = mixer.readMeters()
    expect(meters.sound).toBeCloseTo(0.42)
    expect(meters.master).toBeCloseTo(0.42)
    mixer.dispose()
  })

  it('hides video, overlay lanes, text lanes, and captions when track hidden is true', () => {
    const d: ReelDoc = {
      ...doc,
      tracks: [
        { id: 'video', hidden: true },
        { id: 'overlay:0', hidden: true },
      ],
    }
    const frame = frameAt(d, 2500, {
      segment: () => ({ key: 's', el: {} as HTMLImageElement, w: 100, h: 100, live: false }),
      overlay: () => ({ key: 'o', el: {} as HTMLImageElement, w: 50, h: 50, live: false }),
      lut: () => null,
    })
    expect(frame.layers[0]!.panes).toEqual([])
    // overlay:0 (o1, 220x220) is hidden while overlay:1 (o2, 160x90) remains visible
    expect(frame.overlays).toHaveLength(1)
    expect(frame.overlays[0]!.w).toBe(160)

    const dBoth = {
      ...d,
      tracks: [...d.tracks!, { id: 'overlay:1' as const, hidden: true }],
    }
    const frameBoth = frameAt(dBoth, 2500, {
      segment: () => ({ key: 's', el: {} as HTMLImageElement, w: 100, h: 100, live: false }),
      overlay: () => ({ key: 'o', el: {} as HTMLImageElement, w: 50, h: 50, live: false }),
      lut: () => null,
    })
    expect(frameBoth.overlays).toEqual([])
  })

  it('sizes build-mode style.plate over visible words only, skips plate when lit < 0, and scales pop plate height/clamps overlapping settle', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const mukta = font('Mukta')
    const fonts = {
      version: 1,
      get: () => ({ family: 'Mukta', metrics: mukta }),
    } as unknown as Fonts
    const layer = new TextLayer(svg, fonts)

    const words = [
      { at: 100, end: 300, text: 'one' },
      { at: 300, end: 500, text: 'two' },
      { at: 500, end: 900, text: 'three' },
    ]
    const buildDoc: ReelDoc = {
      ...minimalDocForTextTest(),
      captions: {
        on: true,
        mode: 'build',
        active: '#ffa424',
        key: '#33d4ff',
        x: 540,
        y: 1200,
        max_words: 5,
        style: {
          font: { kind: 'builtin', ref: 'Mukta' },
          size: 100,
          colour: '#ffffff',
          outline: 4,
          outline_colour: '#000000',
          shadow: 0,
          shadow_colour: '#000000',
          plate: { colour: '#0c1218', opacity: 80, pad: 10 },
          spacing: 0,
          upper: false,
        },
        words,
      },
    }
    const line0 = { words, startIndex: 0, at: 100, end: 900 }

    // Before word 0 starts (lit = -1): plate() must be skipped entirely.
    layer.update(
      buildDoc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: line0, litWord: null },
      50,
    )
    expect(svg.querySelectorAll('rect')).toHaveLength(0)

    // At t=100 (lit = 0, only "one" visible): plate width must be strictly narrower than full line at t=500.
    layer.update(
      buildDoc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: line0, litWord: null },
      100,
    )
    const wLit0 = Number(svg.querySelector('rect')!.getAttribute('width'))
    layer.update(
      buildDoc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: line0, litWord: null },
      500,
    )
    const wLit2 = Number(svg.querySelector('rect')!.getAttribute('width'))
    expect(wLit0).toBeGreaterThan(0)
    expect(wLit0).toBeLessThan(wLit2)

    // C-06: Pop mode + style.plate scales plate height when popping AND clamps settle against overlapping next line.
    const overlapWords = [
      { at: 0, end: 800, text: 'hello' }, // line 0 (max_words = 1)
      { at: 120, end: 500, text: 'next' }, // overlaps line 0 at 120ms -> effective lineUntil = 120, settle = 60ms!
    ]
    const popDoc: ReelDoc = {
      ...buildDoc,
      captions: { ...buildDoc.captions!, mode: 'pop', max_words: 1, words: overlapWords },
    }
    const overlapLine0 = { words: [overlapWords[0]!], startIndex: 0, at: 0, end: 800 }
    layer.update(
      popDoc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: overlapLine0, litWord: null },
      0,
    )
    const popRectH = Number(svg.querySelector('rect')!.getAttribute('height'))
    // At t=60ms, because next line overlaps at 120ms, settle = 60ms, so pop is already 1.00 (unclamped would still be popping!).
    layer.update(
      popDoc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: overlapLine0, litWord: null },
      60,
    )
    const settledRectH = Number(svg.querySelector('rect')!.getAttribute('height'))
    expect(popRectH).toBeGreaterThan(settledRectH)
    expect(svg.querySelector('g > g[transform*="scale("]')).toBeNull()
  })
})

function minimalDocForTextTest(): ReelDoc {
  return {
    v: 1,
    title: 't',
    hashtags: [],
    canvas: { w: 1080, h: 1920, fps: 30 },
    style: null,
    media: {},
    main: [],
    overlays: [],
    texts: [],
    captions: null,
    audio: [],
    loudness: false,
  }
}
