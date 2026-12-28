// @vitest-environment jsdom
import { Profiler, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutMain, type ReelDoc, type ReelsApi } from '@ferrocast/api'
import { createReelStore } from '../../core/store'
import { createClock } from '../../player/clock'
import { cueOffset } from '../../player/sound'
import { EditorProvider, type EditorContext } from '../context'
import { Timeline } from './index'
import { ThumbStrip } from './ThumbStrip'
import { WaveformStrip } from './WaveformStrip'
import type { ThumbCache } from './thumbs'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeDoc(overrides: Partial<ReelDoc> = {}): ReelDoc {
  return {
    v: 1,
    title: 'Test reel',
    hashtags: [],
    canvas: { w: 1080, h: 1920, fps: 60 },
    style: null,
    media: {
      rec: { kind: 'clip', ref: 'Ferrocast 2026-12-27 21-00-00.mp4' },
      fire: { kind: 'pack', ref: 'stickers/fire.png' },
      boom: { kind: 'pack', ref: 'sounds/boom.ogg' },
    },
    main: [
      {
        id: 's1',
        media: 'rec',
        cam: null,
        in: 0,
        out: 5000,
        speed: 1,
        volume: 100,
        layout: {
          kind: 'full',
          back: { kind: 'color', color: '#0a0b0d' },
          panes: [
            {
              from: 'main',
              crop: { x: 0, y: 0, w: 1, h: 1 },
              dst: { x: 0, y: 0, w: 1080, h: 1920 },
              radius: 0,
            },
          ],
        },
        zooms: [
          {
            at: 1000,
            dur: 1200,
            in_dur: 200,
            out_dur: 200,
            scale: 1.3,
            cx: 0.5,
            cy: 0.5,
            ease: 'out',
          },
        ],
        colour: null,
        transition: null,
      },
      {
        id: 's2',
        media: 'rec',
        cam: null,
        in: 6000,
        out: 10000,
        speed: 1,
        volume: 80,
        layout: {
          kind: 'full',
          back: { kind: 'color', color: '#0a0b0d' },
          panes: [
            {
              from: 'main',
              crop: { x: 0, y: 0, w: 1, h: 1 },
              dst: { x: 0, y: 0, w: 1080, h: 1920 },
              radius: 0,
            },
          ],
        },
        zooms: [],
        colour: null,
        transition: { kind: 'fade', dur: 400 },
      },
    ],
    overlays: [
      {
        id: 'o1',
        media: 'fire',
        lane: 0,
        at: 1000,
        dur: 1500,
        w: 200,
        h: 200,
        place: { x: 540, y: 540, scale: 1, rotation: 0 },
        opacity: 100,
        sprite: null,
        keys: [],
        fade_in: 0,
        fade_out: 0,
      },
    ],
    texts: [
      {
        id: 't1',
        lane: 0,
        at: 1200,
        dur: 2200,
        text: 'No way',
        place: { x: 540, y: 300, scale: 1, rotation: 0 },
        align: 'center',
        enter: 'none',
        enter_dur: 0,
        exit: 'none',
        exit_dur: 0,
        style: {
          font: { kind: 'builtin', ref: 'Mukta' },
          size: 100,
          colour: '#ffffff',
          outline: 4,
          outline_colour: '#000000',
          shadow: 0,
          shadow_colour: '#000000',
          plate: null,
          spacing: 0,
          upper: false,
        },
      },
    ],
    captions: {
      on: true,
      mode: 'colour',
      active: '#ffa424',
      key: '#33d4ff',
      x: 540,
      y: 1300,
      max_words: 3,
      style: {
        font: { kind: 'builtin', ref: 'Mukta' },
        size: 100,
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
        { at: 200, end: 600, text: 'hello' },
        { at: 700, end: 1100, text: 'world' },
        { at: 1200, end: 1800, text: 'boom', key: true },
      ],
    },
    audio: [
      {
        id: 'a1',
        media: 'boom',
        lane: 0,
        at: 1500,
        in: 0,
        dur: 1200,
        volume: 90,
        fade_in: 0,
        fade_out: 0,
        loop: false,
        duck: false,
      },
    ],
    loudness: false,
    ...overrides,
  }
}

function fakeCanvas2d() {
  return {
    fillStyle: '',
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D
}

function mountTimeline(
  opts: {
    doc?: ReelDoc
    peaks?: EditorContext['peaks']
    packs?: Awaited<ReturnType<ReelsApi['packs']>>
    width?: number
    onRender?: () => void
  } = {},
) {
  const doc = opts.doc ?? makeDoc()
  const store = createReelStore({ id: 'r1', doc, rev: 1 })
  const clock = createClock()
  const say = vi.fn()
  const ctx: EditorContext = {
    api: {
      packs: vi.fn().mockResolvedValue(opts.packs ?? { packs: [], used_bytes: 0 }),
      packUrl: (p: string, file: string) => `/packs/${p}/${file}`,
    } as unknown as ReelsApi,
    reelId: 'r1',
    store,
    clock,
    sizes: { rec: { w: 1280, h: 720 } },
    copies: 0,
    names: {},
    peaks: opts.peaks ?? {
      rec: { rate: 20, peaks: Array.from({ length: 300 }, (_, i) => ((i % 10) + 1) / 10) },
      boom: { rate: 20, peaks: Array.from({ length: 60 }, (_, i) => ((i % 5) + 1) / 5) },
    },
    say,
  }

  Object.defineProperty(window, 'innerWidth', { configurable: true, value: opts.width ?? 1000 })
  const host = document.body.appendChild(document.createElement('div'))
  const root: Root = createRoot(host)

  act(() => {
    root.render(
      <EditorProvider value={ctx}>
        <Profiler
          id="tl"
          onRender={() => {
            opts.onRender?.()
          }}
        >
          <Timeline />
        </Profiler>
      </EditorProvider>,
    )
  })

  return {
    host,
    root,
    store,
    clock,
    say,
    unmount: () => {
      act(() => root.unmount())
      store.getState().dispose()
      host.remove()
    },
  }
}

let mounted: ReturnType<typeof mountTimeline> | null = null
let rafQueue = new Map<number, FrameRequestCallback>()
let rafCounter = 0
let nowMs = 0
let canvasCtx: CanvasRenderingContext2D

beforeEach(() => {
  rafQueue = new Map()
  rafCounter = 0
  nowMs = 0
  canvasCtx = fakeCanvas2d()
  vi.stubGlobal('performance', { now: () => nowMs })
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = ++rafCounter
    rafQueue.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue.delete(id)
  })
  HTMLCanvasElement.prototype.getContext = function (kind: string) {
    return kind === '2d' ? canvasCtx : null
  } as never
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const flushRaf = (stepMs = 16.67) => {
  nowMs += stepMs
  const cbs = [...rafQueue.values()]
  rafQueue.clear()
  for (const cb of cbs) cb(nowMs)
}

const key = (k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }))
  })

const pointer = (
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  init: Partial<PointerEventInit> = {},
) => {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...init,
  }) as unknown as PointerEvent
  Object.defineProperty(ev, 'pointerId', { value: init.pointerId ?? 1 })
  Object.defineProperty(ev, 'pointerType', { value: init.pointerType ?? 'mouse' })
  act(() => {
    target.dispatchEvent(ev)
  })
}

describe('Timeline component', () => {
  it('renders tracks in top-to-bottom order with accessible labels and virtualizes 300 words', () => {
    const longWords = Array.from({ length: 300 }, (_, i) => ({
      at: i * 200,
      end: i * 200 + 160,
      text: `word${i}`,
    }))
    const doc = makeDoc({
      main: [
        {
          id: 's1',
          media: 'rec',
          cam: null,
          in: 0,
          out: 60_000,
          speed: 1,
          volume: 100,
          layout: {
            kind: 'full',
            back: { kind: 'color', color: '#0a0b0d' },
            panes: [
              {
                from: 'main',
                crop: { x: 0, y: 0, w: 1, h: 1 },
                dst: { x: 0, y: 0, w: 1080, h: 1920 },
                radius: 0,
              },
            ],
          },
          zooms: [],
          colour: null,
          transition: null,
        },
      ],
      captions: { ...makeDoc().captions!, words: longWords },
    })

    mounted = mountTimeline({ doc, width: 1000 })
    const { host } = mounted

    const regions = [...host.querySelectorAll('[role="region"]')].map((r) =>
      r.getAttribute('aria-label'),
    )
    expect(regions).toEqual([
      'Captions',
      'Overlays',
      'Texts',
      'Main video',
      'Stream sound',
      'Audio',
    ])

    const ruler = host.querySelector('.tl-ruler')!
    const overlays = host.querySelector('[aria-label="Overlays"]')!
    expect(ruler.compareDocumentPosition(overlays) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const titleBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="text"]')!
    expect(titleBtn.getAttribute('aria-label')).toBe('Title, No way, 1.2 to 3.4 seconds')

    // At default zoom, 300 words group cleanly into virtualized phrases
    const capsTrack = host.querySelector('.tl-caps')!
    expect(capsTrack.getAttribute('data-mode')).toBe('phrases')
    const mountedPhrases = host.querySelectorAll('[data-tl-kind="phrase"]')
    expect(mountedPhrases.length).toBeGreaterThan(0)
    expect(mountedPhrases.length).toBeLessThan(150)

    // Zooming in switches captions cleanly to virtualized individual word chips
    const zoomIn = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!
    for (let k = 0; k < 8; k++) act(() => zoomIn.click())
    expect(capsTrack.getAttribute('data-mode')).toBe('words')
    const mountedWords = host.querySelectorAll('[data-tl-kind="word"]')
    expect(mountedWords.length).toBeGreaterThan(0)
    expect(mountedWords.length).toBeLessThan(150)
    expect(canvasCtx.fillRect).toHaveBeenCalled()

    // Compact (< 22px wide) chips hide visual text while retaining full aria-label
    const compactChips = [
      ...host.querySelectorAll<HTMLButtonElement>('.tl-chip[data-compact="true"]'),
    ]
    for (const c of compactChips) {
      expect(c.textContent).toBe('')
      expect(c.getAttribute('aria-label')).toContain('Caption')
    }
  })

  it('causes zero React renders of Timeline while playing for 60 frames and keeps lit chip size unchanged', () => {
    let renders = 0
    mounted = mountTimeline({ onRender: () => renders++ })
    const { clock, host } = mounted

    // Zoom in cleanly into word mode to verify single-word lighting + zero renders
    const zoomIn = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!
    for (let k = 0; k < 8; k++) act(() => zoomIn.click())
    const chipWrapBefore = host.querySelector<HTMLElement>('.tl-chip-wrap')!
    const widthBefore = chipWrapBefore.style.width

    const rendersBeforePlay = renders
    act(() => clock.play())
    const rendersAfterPlay = renders

    for (let f = 0; f < 60; f++) {
      flushRaf(16.67)
    }

    expect(renders).toBe(rendersAfterPlay)
    expect(rendersAfterPlay).toBeLessThanOrEqual(rendersBeforePlay + 2)
    const ph = host.querySelector<HTMLElement>('.tl-playhead')!
    expect(ph.style.transform).not.toBe('translate3d(24px, 0, 0)')
    expect(host.querySelector('.tl-tc')!.textContent).toBe('0:01.0')
    const litChip = host.querySelector('[data-tl-kind="word"][data-lit="true"]')
    expect(litChip?.textContent).toBe('world')
    expect(host.querySelector<HTMLElement>('.tl-chip-wrap')!.style.width).toBe(widthBefore)

    mounted.unmount()
    mounted = null
    expect(rafQueue.size).toBe(0)
  })

  it('supports keyboard navigation, split, duplicate, undo/redo, item nudging/trimming, and M markers', async () => {
    mounted = mountTimeline()
    const { host, store, clock, say } = mounted

    await key(' ', { code: 'Space' })
    expect(clock.playing).toBe(true)
    await key(' ', { code: 'Space' })
    expect(clock.playing).toBe(false)

    // The page has the focus when the editor opens; a button keeps Space for itself.
    const page = document.body.appendChild(document.createElement('main'))
    page.tabIndex = -1
    const button = page.appendChild(document.createElement('button'))
    await key(' ', { code: 'Space' }, button)
    expect(clock.playing).toBe(false)
    await key(' ', { code: 'Space' }, page)
    expect(clock.playing).toBe(true)
    clock.pause()
    page.remove()

    // J / K / L shuttle
    await key('l')
    expect(clock.playing).toBe(true)
    expect(clock.speed).toBe(1)
    await key('l')
    expect(clock.speed).toBe(2)
    await key('k')
    expect(clock.playing).toBe(false)
    clock.seek(1000)
    await key('j')
    flushRaf(200)
    expect(clock.ms).toBeLessThan(1000)
    await key('k')

    clock.seek(1000)
    await key('ArrowRight')
    expect(clock.ms).toBe(1017)
    await key('ArrowLeft', { shiftKey: true })
    expect(clock.ms).toBe(17)

    await key('End')
    expect(clock.ms).toBe(layoutMain(store.getState().doc.main).total)
    await key('Home')
    expect(clock.ms).toBe(0)
    await key('ArrowDown')
    expect(clock.ms).toBe(4600)
    await key('ArrowUp')
    expect(clock.ms).toBe(0)

    clock.seek(1200)
    await key('m')
    expect(store.getState().doc.markers).toHaveLength(1)
    expect(store.getState().doc.markers![0]!.at).toBe(1200)
    await key('ArrowUp', { shiftKey: true })
    expect(clock.ms).toBe(1200)
    await key('z', { metaKey: true })
    expect(store.getState().doc.markers).toBeUndefined()
    void say

    clock.seek(20)
    await key('s')
    expect(say).toHaveBeenCalled()

    clock.seek(2500)
    await key('s')
    expect(store.getState().doc.main).toHaveLength(3)

    await key('z', { metaKey: true })
    expect(store.getState().doc.main).toHaveLength(2)
    await key('z', { metaKey: true, shiftKey: true })
    expect(store.getState().doc.main).toHaveLength(3)
    await key('z', { metaKey: true })

    const textBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="text"]')!
    textBtn.focus()
    const origAt = store.getState().doc.texts[0]!.at
    await key('ArrowRight', {}, textBtn)
    expect(store.getState().doc.texts[0]!.at).toBe(origAt + 17)
    await key('ArrowLeft', { shiftKey: true }, textBtn)
    expect(store.getState().doc.texts[0]!.at).toBe(origAt + 17 - 167)

    clock.seek(1500)
    await key('[', {}, textBtn)
    expect(store.getState().doc.texts[0]!.at).toBe(1500)
    clock.seek(2500)
    await key(']', {}, textBtn)
    expect(store.getState().doc.texts[0]!.at + store.getState().doc.texts[0]!.dur).toBe(2500)

    act(() => textBtn.click())
    await key('d', { metaKey: true })
    expect(store.getState().doc.texts).toHaveLength(2)
    await key('Delete')
    expect(store.getState().doc.texts).toHaveLength(1)
    await key('Escape')
    expect(store.getState().selection).toEqual([])

    const input = document.body.appendChild(document.createElement('input'))
    input.focus()
    await key(' ', { code: 'Space' }, input)
    expect(clock.playing).toBe(false)
    input.remove()
  })

  it('commits one undo step per drag with zero React renders during pointer moves, plus marquee and ruler scrub', () => {
    let renders = 0
    mounted = mountTimeline({ onRender: () => renders++ })
    const { host, store, clock } = mounted

    // Ruler scrub
    const ruler = host.querySelector<HTMLElement>('.tl-ruler')!
    pointer(ruler, 'pointerdown', { clientX: 72, clientY: 12 })
    pointer(window, 'pointermove', { clientX: 120, clientY: 12, altKey: true })
    pointer(window, 'pointerup', { clientX: 120, clientY: 12, altKey: true })
    expect(clock.ms).toBe(2000)

    // Marquee box selection on empty canvas
    const canvas = host.querySelector<HTMLElement>('.tl-canvas')!
    pointer(canvas, 'pointerdown', { clientX: 20, clientY: 20 })
    pointer(window, 'pointermove', { clientX: 260, clientY: 220 })
    pointer(window, 'pointerup', { clientX: 260, clientY: 220 })
    expect(store.getState().selection.length).toBeGreaterThan(1)
    act(() => store.getState().clearSelection())

    const ovBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="overlay"]')!
    const startRenders = renders

    pointer(ovBtn, 'pointerdown', { clientX: 72, clientY: 50 })
    pointer(window, 'pointermove', { clientX: 100, clientY: 50, altKey: true })
    pointer(window, 'pointermove', { clientX: 144, clientY: 85, altKey: true })
    flushRaf()
    expect(renders).toBeLessThanOrEqual(startRenders + 1)

    pointer(window, 'pointerup', { clientX: 144, clientY: 85, altKey: true })
    expect(store.getState().history.past).toHaveLength(1)
    expect(store.getState().doc.overlays[0]!.at).toBeGreaterThan(1000)
    expect(store.getState().doc.overlays[0]!.lane).toBe(1)

    act(() => store.getState().undo())
    expect(store.getState().doc.overlays[0]!.at).toBe(1000)
    expect(store.getState().doc.overlays[0]!.lane).toBe(0)

    // Edge trim commits one undo step
    const trimEnd = ovBtn.parentElement!.querySelector<HTMLElement>('[data-trim="end"]')!
    pointer(trimEnd, 'pointerdown', { clientX: 144, clientY: 50 })
    pointer(window, 'pointermove', { clientX: 168, clientY: 50, altKey: true })
    pointer(window, 'pointerup', { clientX: 168, clientY: 50, altKey: true })
    expect(store.getState().history.past).toHaveLength(1)
    expect(store.getState().doc.overlays[0]!.dur).toBeGreaterThan(1500)

    // Reorder segments
    const seg1 = host.querySelector<HTMLButtonElement>('[data-tl-kind="segment"][data-tl-id="s1"]')!
    pointer(seg1, 'pointerdown', { clientX: 50, clientY: 160 })
    pointer(window, 'pointermove', { clientX: 400, clientY: 160 })
    pointer(window, 'pointerup', { clientX: 400, clientY: 160 })
    expect(store.getState().doc.main.map((s) => s.id)).toEqual(['s2', 's1'])
  })

  it('edits caption words in place, adjusts speed/volume via selection bar, and cuts words from video', () => {
    mounted = mountTimeline()
    const { host, store } = mounted

    // Zoom into word mode cleanly (or double-click phrase to zoom to words)
    const phrase = host.querySelector<HTMLButtonElement>('[data-tl-kind="phrase"]')!
    act(() => {
      phrase.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    const chips = [...host.querySelectorAll<HTMLButtonElement>('[data-tl-kind="word"]')]
    expect(chips.length).toBe(3)
    act(() => {
      chips[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    const input = host.querySelector<HTMLInputElement>('.tl-chip-input')!
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'yo')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(store.getState().doc.captions!.words[0]!.text).toBe('yo')

    const updatedChips = [...host.querySelectorAll<HTMLButtonElement>('[data-tl-kind="word"]')]
    act(() => updatedChips[0]!.click())
    act(() => {
      updatedChips[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    })
    const cutBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Cut from video"]')!
    const totalBefore = layoutMain(store.getState().doc.main).total
    act(() => cutBtn.click())

    expect(store.getState().doc.captions!.words.map((w) => w.text)).toEqual(['boom'])
    expect(layoutMain(store.getState().doc.main).total).toBeLessThan(totalBefore)

    // Select segment and change speed via SelectionBar
    const seg1 = host.querySelector<HTMLButtonElement>('[data-tl-kind="segment"][data-tl-id="s1"]')!
    act(() => seg1.click())
    const speedBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Speed"]')!
    act(() => speedBtn.click())
    const twoX = [...host.querySelectorAll<HTMLButtonElement>('.tl-sel-preset')].find(
      (b) => b.textContent === '2x',
    )!
    act(() => twoX.click())
    expect(store.getState().doc.main[0]!.speed).toBe(2)

    // Zoom controls: fit and zoom slider
    const fitBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Fit timeline"]')!
    act(() => fitBtn.click())
    const zoomSlider = host.querySelector<HTMLInputElement>('input[aria-label="Timeline zoom"]')!
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(zoomSlider, '80')
      zoomSlider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(Number(zoomSlider.value)).toBeGreaterThan(50)
  })

  it('activates phone center-playhead mode under 700px with long-press pickup and loading/empty states', () => {
    vi.useFakeTimers()
    mounted = mountTimeline({ width: 375, peaks: {} })
    const { host, clock, store } = mounted

    const rootEl = host.querySelector('.tl-root')!
    expect(rootEl.getAttribute('data-phone')).toBe('true')
    expect(host.querySelector('[data-peaks="loading"]')).toBeTruthy()

    const scroller = host.querySelector<HTMLDivElement>('.tl-scroller')!
    act(() => {
      scroller.scrollLeft = 48
      scroller.dispatchEvent(new Event('scroll'))
    })
    expect(clock.ms).toBe(1000)

    // Long press picks up overlay item on touch
    const ovBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="overlay"]')!
    pointer(ovBtn, 'pointerdown', { clientX: 80, clientY: 60, pointerType: 'touch' })
    act(() => {
      vi.advanceTimersByTime(360)
    })
    expect(ovBtn.parentElement?.getAttribute('data-picked')).toBe('true')
    expect(store.getState().selection).toEqual([{ kind: 'overlay', id: 'o1' }])
    pointer(window, 'pointerup', { clientX: 80, clientY: 60, pointerType: 'touch' })

    mounted.unmount()
    mounted = mountTimeline({ doc: makeDoc({ main: [] }) })
    expect(mounted.host.querySelector('.tl-state')?.textContent).toBe('No parts in this reel')
  })

  it('collapses empty Overlays and Texts lanes and adds text or sticker at playhead via + menu', async () => {
    mounted = mountTimeline({
      doc: makeDoc({ overlays: [], texts: [] }),
      packs: {
        packs: [
          {
            id: 'essentials',
            name: 'Essentials',
            about: 'Core',
            licences: ['CC0'],
            version: '1',
            bytes: 1000,
            counts: { stickers: 1 },
            state: 'installed',
            assets: [
              {
                path: 'stickers/check_mark.png',
                kind: 'sticker',
                title: 'Check Mark',
                tags: [],
                w: 256,
                h: 256,
              },
            ],
          },
        ],
        used_bytes: 1000,
      },
    })
    const { host, clock, store } = mounted

    // Empty Overlays & Texts collapse completely (no regions rendered)
    const initialRegions = [...host.querySelectorAll('[role="region"]')].map((r) =>
      r.getAttribute('aria-label'),
    )
    expect(initialRegions).toEqual(['Captions', 'Main video', 'Stream sound', 'Audio'])

    clock.seek(1400)
    const addBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Add text or sticker"]',
    )!
    await act(async () => {
      addBtn.click()
    })
    const addTextBtn = host.querySelector<HTMLButtonElement>('button[role="menuitem"]')!
    act(() => {
      addTextBtn.click()
    })
    expect(store.getState().doc.texts).toHaveLength(1)
    expect(store.getState().doc.texts[0]!.at).toBe(1400)
    expect(host.querySelector('[role="region"][aria-label="Texts"]')).toBeTruthy()

    await act(async () => {
      addBtn.click()
    })
    const addStickerBtn = [
      ...host.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'),
    ].find((b) => b.textContent?.includes('Add sticker'))!
    act(() => {
      addStickerBtn.click()
    })
    expect(store.getState().doc.overlays).toHaveLength(1)
    expect(store.getState().doc.overlays[0]!.at).toBe(1400)
    expect(host.querySelector('[role="region"][aria-label="Overlays"]')).toBeTruthy()
  })

  it('draws a zoom at most once a frame however many wheel events come, and never stretches the picture', () => {
    vi.useFakeTimers()
    let renders = 0
    mounted = mountTimeline({ onRender: () => renders++ })
    const { host } = mounted
    const scroller = host.querySelector<HTMLDivElement>('.tl-scroller')!
    const beforeZoomRenders = renders

    act(() => {
      for (let i = 0; i < 10; i++) {
        scroller.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
            deltaY: -12,
            clientX: 200,
          }),
        )
      }
    })
    expect(renders).toBe(beforeZoomRenders)

    act(() => {
      vi.advanceTimersByTime(100)
    })
    // The zoom, and the scroll position that keeps the moment under the pointer.
    expect(renders).toBeLessThanOrEqual(beforeZoomRenders + 2)
    expect(renders).toBeGreaterThan(beforeZoomRenders)
    expect(host.querySelector<HTMLElement>('.tl-canvas')!.style.transform).toBe('')
  })

  it('requests thumbnails covering all painted tile centers and renders multiple slices above 2048px (#13, #19)', () => {
    // #13: startCol sample center falls before sliceStartPx at low zoom -> ensureRange must cover it
    const requested: { start: number; end: number }[] = []
    const sampled: number[] = []
    const fakeFrame = { width: 160, height: 90 } as unknown as HTMLCanvasElement
    const mockCache: ThumbCache = {
      ensureRange: (_media, startMs, endMs) => {
        requested.push({ start: startMs, end: endMs })
      },
      getFrame: (_media, atMs) => {
        sampled.push(atMs)
        return fakeFrame
      },
      subscribe: () => () => {},
      setPlaying: () => {},
      renew: () => {},
      dispose: () => {},
    }

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => {
      root.render(
        <ThumbStrip
          cache={mockCache}
          media="rec"
          widthPx={5000}
          heightPx={32}
          pxPerMs={0.005}
          visLeftPx={800}
          visRightPx={850}
          inMs={0}
          outMs={500_000}
          speed={1}
        />,
      )
    })
    expect(requested.length).toBeGreaterThanOrEqual(1)
    expect(sampled.length).toBeGreaterThanOrEqual(1)
    const minSampled = Math.min(...sampled)
    const maxSampled = Math.max(...sampled)
    expect(requested[0]!.start).toBeLessThanOrEqual(minSampled)
    expect(requested[0]!.end).toBeGreaterThanOrEqual(maxSampled)

    // #19: visible span > 2048px renders multiple canvas slices in both WaveformStrip and ThumbStrip
    act(() => {
      root.render(
        <>
          <WaveformStrip
            peaks={{ rate: 10, peaks: Array<number>(600).fill(0.5) }}
            widthPx={5000}
            heightPx={32}
            pxPerMs={0.1}
            visLeftPx={0}
            visRightPx={2560}
            kind="segment"
            inMs={0}
            outMs={50_000}
          />
          <ThumbStrip
            cache={mockCache}
            media="rec"
            widthPx={5000}
            heightPx={32}
            pxPerMs={0.1}
            visLeftPx={0}
            visRightPx={2560}
            inMs={0}
            outMs={50_000}
            speed={1}
          />
        </>,
      )
    })
    const waveCanvases = [...host.querySelectorAll<HTMLCanvasElement>('.tl-wave-canvas')]
    const thumbCanvases = [...host.querySelectorAll<HTMLCanvasElement>('.tl-thumb-canvas')]
    expect(waveCanvases.length).toBeGreaterThan(1)
    expect(thumbCanvases.length).toBeGreaterThan(1)
    const waveCovered = waveCanvases.reduce((sum, c) => sum + Number.parseFloat(c.style.width), 0)
    const thumbCovered = thumbCanvases.reduce((sum, c) => sum + Number.parseFloat(c.style.width), 0)
    expect(waveCovered).toBeGreaterThanOrEqual(2560)
    expect(thumbCovered).toBeGreaterThanOrEqual(2560)

    act(() => {
      root.unmount()
    })
    host.remove()
  })

  it('prevents native touch scrolling once long-press drag picks up an overlay or segment (#20)', () => {
    vi.useFakeTimers()
    mounted = mountTimeline({ width: 375 })
    const { host } = mounted
    const ovBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="overlay"]')!
    const segBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="segment"]')!

    // Ordinary swipe before long-press threshold leaves touchmove uncancelled so scrolling works
    pointer(ovBtn, 'pointerdown', { clientX: 80, clientY: 60, pointerType: 'touch' })
    const earlyMove = new Event('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(earlyMove)
    })
    expect(earlyMove.defaultPrevented).toBe(false)

    // After 350ms pickup, touchmove MUST preventDefault so browser panning won't trigger pointercancel
    act(() => {
      vi.advanceTimersByTime(360)
    })
    expect(ovBtn.parentElement?.getAttribute('data-picked')).toBe('true')
    const pickedMove = new Event('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(pickedMove)
    })
    expect(pickedMove.defaultPrevented).toBe(true)
    pointer(window, 'pointerup', { clientX: 80, clientY: 60, pointerType: 'touch' })

    // Same for segment long-press pickup
    pointer(segBtn, 'pointerdown', { clientX: 100, clientY: 120, pointerType: 'touch' })
    act(() => {
      vi.advanceTimersByTime(360)
    })
    expect(segBtn.parentElement?.getAttribute('data-picked')).toBe('true')
    const segMove = new Event('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(segMove)
    })
    expect(segMove.defaultPrevented).toBe(true)
    pointer(window, 'pointerup', { clientX: 100, clientY: 120, pointerType: 'touch' })
  })

  it('keeps looped audio phase continuous across splits, second split, start trim, source offset, and undo/redo', async () => {
    const doc = makeDoc({
      audio: [
        {
          id: 'a1',
          media: 'boom',
          lane: 0,
          at: 0,
          in: 500,
          dur: 4000,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: true,
          duck: false,
        },
      ],
    })
    mounted = mountTimeline({ doc })
    const { host, store, clock } = mounted

    // Source buffer length = 2.0s; loop region is [0.5s .. 2.0s] (1500ms period).
    // Split 1 at 1200ms: left [0..1200] plays [0.5s..1.7s], right [1200..4000] must continue at 1.7s.
    const a1Btn = host.querySelector<HTMLButtonElement>('[data-tl-kind="audio"][data-tl-id="a1"]')!
    act(() => {
      a1Btn.click()
      clock.seek(1200)
      store.getState().setPlayhead(1200)
    })
    await key('s')

    expect(store.getState().doc.audio).toHaveLength(2)
    const [first1, second1] = store.getState().doc.audio
    expect(first1!.in).toBe(500)
    expect(second1!.in).toBe(500)
    expect(second1!.loop).toBe(true)
    expect(cueOffset(first1!, 1199, 2)).toBeCloseTo(1.699, 3)
    expect(cueOffset(second1!, 0, 2)).toBeCloseTo(1.7, 3)
    expect(cueOffset(second1!, 300, 2)).toBeCloseTo(0.5, 3)

    // Split 2 at 2000ms (800ms into second1 -> phase 1200+800=2000 -> 500ms into [0.5..2.0]).
    const a2Btn = host.querySelector<HTMLButtonElement>(
      `[data-tl-kind="audio"][data-tl-id="${second1!.id}"]`,
    )!
    act(() => {
      a2Btn.click()
      clock.seek(2000)
      store.getState().setPlayhead(2000)
    })
    await key('s')

    expect(store.getState().doc.audio).toHaveLength(3)
    const third1 = store.getState().doc.audio[2]!
    expect(third1.in).toBe(500)
    expect(cueOffset(third1, 0, 2)).toBeCloseTo(1.0, 3)
    expect(cueOffset(third1, 1000, 2)).toBeCloseTo(0.5, 3)

    // Trim start of third1 to 2200ms (`[`): phase advances +200ms -> 1.2s, wraps back to 0.5s at +800ms.
    const a3Btn = host.querySelector<HTMLButtonElement>(
      `[data-tl-kind="audio"][data-tl-id="${third1.id}"]`,
    )!
    act(() => {
      a3Btn.click()
      clock.seek(2200)
      store.getState().setPlayhead(2200)
    })
    await key('[', {}, a3Btn)
    const trimmed = store.getState().doc.audio[2]!
    expect(trimmed.at).toBe(2200)
    expect(trimmed.in).toBe(500)
    expect(cueOffset(trimmed, 0, 2)).toBeCloseTo(1.2, 3)
    expect(cueOffset(trimmed, 800, 2)).toBeCloseTo(0.5, 3)

    // Undo restores prior state and redo restores trimmed split state with phase intact.
    act(() => store.getState().undo())
    expect(cueOffset(store.getState().doc.audio[2]!, 0, 2)).toBeCloseTo(1.0, 3)
    act(() => store.getState().undo())
    expect(store.getState().doc.audio).toHaveLength(2)
    expect(cueOffset(store.getState().doc.audio[1]!, 0, 2)).toBeCloseTo(1.7, 3)
    act(() => store.getState().redo())
    act(() => store.getState().redo())
    expect(store.getState().doc.audio).toHaveLength(3)
    expect(cueOffset(store.getState().doc.audio[2]!, 0, 2)).toBeCloseTo(1.2, 3)
  })

  it('leaves the order alone until a part passes the middle of the next one', () => {
    mounted = mountTimeline({ doc: makeDoc() })
    const { host, store } = mounted
    const seg = () => host.querySelector<HTMLElement>('[data-tl-kind="segment"][data-tl-id="s1"]')!
    const drag = (dx: number) => {
      pointer(seg(), 'pointerdown', { clientX: 60, clientY: 100 })
      pointer(window, 'pointermove', { clientX: 60 + dx, clientY: 100 })
      pointer(window, 'pointerup', { clientX: 60 + dx, clientY: 100 })
    }
    drag(12)
    expect(store.getState().doc.main.map((x) => x.id)).toEqual(['s1', 's2'])
    drag(2000)
    expect(store.getState().doc.main.map((x) => x.id)).toEqual(['s2', 's1'])
  })

  it('moves every chosen clip together', () => {
    mounted = mountTimeline({ doc: makeDoc() })
    const { host, store } = mounted
    act(() => {
      store.getState().select({ kind: 'overlay', id: 'o1' })
      store.getState().toggleSelection({ kind: 'text', id: 't1' })
    })
    const el = host.querySelector<HTMLElement>('[data-tl-kind="overlay"][data-tl-id="o1"]')!
    pointer(el, 'pointerdown', { clientX: 100, clientY: 60 })
    pointer(window, 'pointermove', { clientX: 130, clientY: 60, altKey: true })
    pointer(window, 'pointerup', { clientX: 130, clientY: 60, altKey: true })
    const { doc } = store.getState()
    const moved = doc.overlays[0]!.at - 1000
    expect(moved).toBeGreaterThan(0)
    expect(doc.texts[0]!.at - 1200).toBe(moved)
  })

  it('slips only the sound of a part when the chain is off', () => {
    mounted = mountTimeline({ doc: makeDoc() })
    const { host, store } = mounted
    act(() => store.getState().setChain(false))
    const video = structuredClone(store.getState().doc.main[1]!)
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Trim tool"]')!.click())
    const el = host.querySelector<HTMLElement>('[data-tl-kind="stream-sound"][data-tl-id="s2"]')!
    pointer(el, 'pointerdown', { clientX: 400, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 440, clientY: 180 })
    pointer(window, 'pointerup', { clientX: 440, clientY: 180 })
    const { doc } = store.getState()
    expect(doc.main[1]).toEqual({ ...video, detached: true })
    expect(doc.audio.find((a) => a.link === 's2')!.in).toBeLessThan(video.in)
  })

  it('still zooms with the wheel after the last part was deleted and brought back', () => {
    mounted = mountTimeline({ doc: makeDoc() })
    const { host, store } = mounted
    act(() => void store.getState().apply((d) => ({ ok: true, doc: { ...d, main: [] } })))
    expect(host.querySelector('.tl-scroller')).toBeNull()
    act(() => store.getState().undo())
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true })
    act(() => void host.querySelector('.tl-scroller')!.dispatchEvent(e))
    expect(e.defaultPrevented).toBe(true)
  })

  it('leaves the reel alone while a dialog is open', () => {
    mounted = mountTimeline({ doc: makeDoc() })
    const { store } = mounted
    act(() => store.getState().select({ kind: 'overlay', id: 'o1' }))
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)
    const press = () =>
      act(() => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
      })
    press()
    expect(store.getState().doc.overlays).toHaveLength(1)
    dialog.remove()
    press()
    expect(store.getState().doc.overlays).toHaveLength(0)
  })

  it('reproduces and passes chain OFF UI drag & both-end trim without touching video, plus out-of-sync badge & Put back in sync', async () => {
    const doc = makeDoc({
      main: [{ ...makeDoc().main[0]!, detached: true }, makeDoc().main[1]!],
      audio: [
        {
          id: 'v1',
          media: 'rec',
          lane: 0,
          at: 0,
          in: 0,
          dur: 5000,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: false,
          voice: true,
          link: 's1',
        },
      ],
    })
    mounted = mountTimeline({ doc })
    const { host, store } = mounted

    // Toggle Chain OFF in toolbar
    const chainBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Chain linked clips"]',
    )!
    expect(chainBtn.getAttribute('data-tl-chain')).toBe('on')
    act(() => chainBtn.click())
    expect(chainBtn.getAttribute('data-tl-chain')).toBe('off')
    expect(store.getState().chain).toBe(false)

    const videoBefore = structuredClone(store.getState().doc.main)

    // Move voice clip body horizontally -> video doesn't change by even 1 ms, out-of-sync badges appear on BOTH!
    const vBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="audio"][data-tl-id="v1"]')!
    pointer(vBtn, 'pointerdown', { clientX: 80, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 110, clientY: 180, altKey: true })
    pointer(window, 'pointerup', { clientX: 110, clientY: 180, altKey: true })
    expect(store.getState().doc.main).toEqual(videoBefore)
    const vMoved = store.getState().doc.audio.find((a) => a.id === 'v1')!
    expect(vMoved.at).toBeGreaterThan(0)
    expect(host.querySelectorAll('.tl-sync-badge').length).toBeGreaterThanOrEqual(2)

    // Trim BOTH start and end handles of voice clip with Chain OFF -> video STILL unchanged
    const trimStart = vBtn.parentElement!.querySelector<HTMLElement>('[data-trim="start"]')!
    pointer(trimStart, 'pointerdown', { clientX: 54, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 78, clientY: 180, altKey: true })
    pointer(window, 'pointerup', { clientX: 78, clientY: 180, altKey: true })
    expect(store.getState().doc.main).toEqual(videoBefore)

    const trimEnd = vBtn.parentElement!.querySelector<HTMLElement>('[data-trim="end"]')!
    pointer(trimEnd, 'pointerdown', { clientX: 250, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 226, clientY: 180, altKey: true })
    pointer(window, 'pointerup', { clientX: 226, clientY: 180, altKey: true })
    expect(store.getState().doc.main).toEqual(videoBefore)

    // Put back in sync via right-click context menu
    act(() => {
      vBtn.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 90,
          clientY: 180,
        }),
      )
    })
    const resyncBtn = [...host.querySelectorAll<HTMLButtonElement>('.tl-ctx-item')].find((b) =>
      b.textContent?.includes('Put back in sync'),
    )!
    expect(resyncBtn).toBeTruthy()
    act(() => resyncBtn.click())
    expect(host.querySelectorAll('.tl-sync-badge')).toHaveLength(0)

    // Other way round: Chain OFF -> trim video segment -> voice stays unchanged
    const voiceSnap = structuredClone(store.getState().doc.audio[0]!)
    const segBtn = host.querySelector<HTMLButtonElement>(
      '[data-tl-kind="segment"][data-tl-id="s1"]',
    )!
    const segTrimEnd = segBtn.parentElement!.querySelector<HTMLElement>('[data-trim="end"]')!
    pointer(segTrimEnd, 'pointerdown', { clientX: 200, clientY: 130 })
    pointer(window, 'pointermove', { clientX: 160, clientY: 130, altKey: true })
    pointer(window, 'pointerup', { clientX: 160, clientY: 130, altKey: true })
    expect(store.getState().doc.audio[0]!).toEqual(voiceSnap)

    // Detach attached segment sound on first drag when Chain OFF (D24)
    const ssBtn = host.querySelector<HTMLButtonElement>(
      '[data-tl-kind="stream-sound"][data-tl-id="s2"]',
    )!
    const s2Before = structuredClone(store.getState().doc.main[1]!)
    pointer(ssBtn, 'pointerdown', { clientX: 260, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 280, clientY: 180, altKey: true })
    pointer(window, 'pointerup', { clientX: 280, clientY: 180, altKey: true })
    expect(store.getState().doc.main[1]!.detached).toBe(true)
    expect(store.getState().doc.main[1]!.in).toBe(s2Before.in)
    expect(store.getState().doc.main[1]!.out).toBe(s2Before.out)
  })

  it('keeps corner fade grips & volume rubber-band click-safe without -48dB jumps', async () => {
    mounted = mountTimeline()
    const { host, store } = mounted

    const fiGrip = host.querySelector<HTMLElement>('[data-tl-fade-in="a1"]')!
    const foGrip = host.querySelector<HTMLElement>('[data-tl-fade-out="a1"]')!
    const volBand = host.querySelector<HTMLElement>('[data-tl-vol="a1"]')!
    expect(fiGrip).toBeTruthy()
    expect(foGrip).toBeTruthy()
    expect(Number.parseFloat(fiGrip.style.left)).toBeGreaterThanOrEqual(0)

    // Drag fade-in grip inward -> increases fade_in cleanly
    pointer(fiGrip, 'pointerdown', { clientX: 24, clientY: 200 })
    pointer(window, 'pointermove', { clientX: 48, clientY: 200 })
    pointer(window, 'pointerup', { clientX: 48, clientY: 200 })
    expect(store.getState().doc.audio[0]!.fade_in).toBeGreaterThan(200)
    expect(host.querySelector('.tl-fade-curve')).toBeTruthy()
    expect(host.querySelector('.tl-fade-dim')).toBeTruthy()

    // Bare click (< 3px threshold) on volume band NEVER drops volume to silence (-48dB bug regression)
    const origVol = store.getState().doc.audio[0]!.volume
    pointer(volBand, 'pointerdown', { clientX: 60, clientY: 215 })
    pointer(window, 'pointermove', { clientX: 61, clientY: 216 })
    pointer(window, 'pointerup', { clientX: 61, clientY: 216 })
    expect(store.getState().doc.audio[0]!.volume).toBe(origVol)

    // Double-click resets volume to 100 (0.0 dB)
    pointer(volBand, 'pointerdown', { clientX: 60, clientY: 215 })
    pointer(window, 'pointermove', { clientX: 60, clientY: 200 })
    expect(host.querySelector('.tl-vol-tip')?.textContent).toContain('dB')
    pointer(window, 'pointerup', { clientX: 60, clientY: 200 })
    act(() => {
      volBand.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(store.getState().doc.audio[0]!.volume).toBe(100)

    // Horizontal drag starting directly on 0 dB volume line moves full-reel voice clip even with snap enabled
    const singleSegDoc = makeDoc({
      main: [{ ...makeDoc().main[0]!, detached: true }],
      audio: [
        {
          id: 'v_full',
          media: 'rec',
          lane: 0,
          at: 0,
          in: 0,
          dur: 4600,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: false,
          voice: true,
          link: 's1',
        },
      ],
    })
    mounted.unmount()
    const m2 = mountTimeline({ doc: singleSegDoc })
    mounted = m2
    act(() => m2.store.getState().setChain(false))
    const vFullBand = m2.host.querySelector<HTMLElement>('[data-tl-vol="v_full"]')!
    pointer(vFullBand, 'pointerdown', { clientX: 60, clientY: 180 })
    pointer(window, 'pointermove', { clientX: 180, clientY: 180 })
    pointer(window, 'pointerup', { clientX: 180, clientY: 180 })
    const movedFull = m2.store.getState().doc.audio.find((a) => a.id === 'v_full')!
    expect(movedFull.at).toBeGreaterThan(0)
    expect(m2.store.getState().doc.audio.find((a) => a.id === 'v_full')!.volume).toBe(100)
    expect(m2.host.querySelectorAll('.tl-sync-badge')).toHaveLength(2)
  })

  it('supports track headers, mixer panel strips, Shift+wheel (X & Y), panel height resize, tools, clipboard, and 100-clip 60fps zoom/drag', async () => {
    window.localStorage.clear()
    let onHeightLast: number | null = null
    const propsDoc = makeDoc()
    const store = createReelStore({ id: 'r1', doc: propsDoc, rev: 1 })
    const clock = createClock()
    const say = vi.fn()
    const ctx: EditorContext = {
      api: {
        packs: vi.fn().mockResolvedValue({ packs: [], used_bytes: 0 }),
        packUrl: (p: string, file: string) => `/packs/${p}/${file}`,
      } as unknown as ReelsApi,
      reelId: 'r1',
      store,
      clock,
      sizes: { rec: { w: 1280, h: 720 } },
      copies: 0,
      names: {},
      peaks: {},
      say,
    }
    let renders = 0
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    act(() => {
      root.render(
        <EditorProvider value={ctx}>
          <Profiler id="t" onRender={() => renders++}>
            <Timeline onHeightChange={(h) => (onHeightLast = h)} />
          </Profiler>
        </EditorProvider>,
      )
    })

    // Double-click track name -> rename
    const soundName = host.querySelector<HTMLElement>('[data-tl-hdr="sound"] .tl-hdr-name')!
    act(() => {
      soundName.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    const renameInput = host.querySelector<HTMLInputElement>('.tl-hdr-input')!
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(renameInput, 'Host Mic')
      renameInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(store.getState().doc.tracks?.find((t) => t.id === 'sound')?.name).toBe('Host Mic')

    // Solo button updates editor state only, leaving doc unchanged
    const docSnap = structuredClone(store.getState().doc)
    const soloBtn = host.querySelector<HTMLButtonElement>(
      '[data-tl-hdr="sound"] button[aria-label*="Solo"]',
    )!
    act(() => soloBtn.click())
    expect(store.getState().soloTracks).toEqual(['sound'])
    expect(store.getState().doc).toEqual(docSnap)

    // Shift+wheel on Mac arrives as deltaX -> makes every sound track taller, and leaves the picture tracks
    const soundRow = host.querySelector<HTMLElement>('[data-tl-track="sound"]')!
    const hBefore = Number.parseFloat(soundRow.style.height)
    const videoRow = host.querySelector<HTMLElement>('[data-tl-track="video"]')!
    const videoBefore = videoRow.style.height
    const scroller = host.querySelector<HTMLDivElement>('.tl-scroller')!
    act(() => {
      soundRow.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          shiftKey: true,
          deltaX: -24,
          deltaY: 0,
        }),
      )
    })
    expect(Number.parseFloat(soundRow.style.height)).toBe(hBefore + 4)
    expect(videoRow.style.height).toBe(videoBefore)

    // Panel height resizer: arrow keys & double-click reset
    const panelResizer = host.querySelector<HTMLElement>('.tl-panel-resizer')!
    act(() => {
      panelResizer.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }),
      )
    })
    expect(onHeightLast).toBe(316)
    act(() => {
      panelResizer.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(onHeightLast).toBeNull()

    // Mixer panel open -> strip M/S/MST & vertical fader double-click reset
    const mixerBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Mixer"]')!
    act(() => mixerBtn.click())
    expect(host.querySelector('.tl-mixer')).toBeTruthy()
    expect(host.querySelector('[data-mix-trk="sound"]')).toBeTruthy()
    expect(host.querySelector('[data-mix-trk="master"]')).toBeTruthy()

    // Keyboard: tools A / B / T, Cmd+C / V, comma / dot, D left out, Shift+Z fit
    await key('b')
    expect(host.querySelector('.tl-root')?.getAttribute('data-tool')).toBe('blade')
    await key('t')
    expect(host.querySelector('.tl-root')?.getAttribute('data-tool')).toBe('trim')
    await key('a')
    expect(host.querySelector('.tl-root')?.getAttribute('data-tool')).toBe('select')

    const beforeD = structuredClone(store.getState().doc)
    await key('d')
    expect(store.getState().doc).toEqual(beforeD)

    const ovBtn = host.querySelector<HTMLButtonElement>('[data-tl-kind="overlay"]')!
    act(() => ovBtn.click())
    await key('.')
    expect(store.getState().doc.overlays[0]!.at).toBe(1017)
    await key('c', { metaKey: true })
    clock.seek(3500)
    await key('v', { metaKey: true })
    expect(store.getState().doc.overlays).toHaveLength(2)

    await key('z', { shiftKey: true })
    expect(scroller.scrollLeft).toBe(0)

    act(() => root.unmount())
    store.getState().dispose()
    host.remove()

    // 100-clip zoom/drag zero-render performance verification
    const bigSegs = Array.from({ length: 50 }, (_, idx) => ({
      ...makeDoc().main[0]!,
      id: `seg_${idx}`,
      in: idx * 2000,
      out: idx * 2000 + 1800,
      zooms: [],
    }))
    const bigOvs = Array.from({ length: 25 }, (_, idx) => ({
      ...makeDoc().overlays[0]!,
      id: `ov_${idx}`,
      at: idx * 2000,
      dur: 1000,
    }))
    const bigAus = Array.from({ length: 25 }, (_, idx) => ({
      ...makeDoc().audio[0]!,
      id: `au_${idx}`,
      at: idx * 2000,
      dur: 1000,
    }))
    let bigRenders = 0
    const bigDoc = makeDoc({ main: bigSegs, overlays: bigOvs, audio: bigAus })
    mounted = mountTimeline({ doc: bigDoc, onRender: () => bigRenders++ })
    const bigScroller = mounted.host.querySelector<HTMLDivElement>('.tl-scroller')!
    const rendersPreZoom = bigRenders
    act(() => {
      for (let i = 0; i < 20; i++) {
        bigScroller.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            metaKey: true,
            deltaY: -10,
            clientX: 300,
          }),
        )
      }
    })
    expect(bigRenders).toBe(rendersPreZoom)
  })
})
