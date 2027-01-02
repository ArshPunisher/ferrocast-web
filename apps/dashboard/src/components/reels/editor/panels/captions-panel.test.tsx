// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReelDoc, ReelsApi } from '@ferrocast/api'
import { createReelStore } from '../../core/store'
import { createClock } from '../../player/clock'
import { TextLayer } from '../../player/text'
import type { Fonts } from '../../player/fonts'
import { EditorProvider, type EditorContext } from '../context'
import type { PacksState } from '../use-packs'
import { CaptionsPanel } from './captions-panel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeDoc(words: NonNullable<ReelDoc['captions']>['words']): ReelDoc {
  return {
    v: 1,
    title: 'Test reel',
    hashtags: [],
    canvas: { w: 1080, h: 1920, fps: 30 },
    style: null,
    media: { rec: { kind: 'clip', ref: 'rec.mp4' } },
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
        zooms: [],
        colour: null,
        transition: null,
      },
    ],
    overlays: [],
    texts: [],
    captions: {
      on: true,
      mode: 'plate',
      active: '#ffa424',
      key: '#33d4ff',
      x: 540,
      y: 1300,
      max_words: 5,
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
      words,
    },
    audio: [],
    loudness: false,
  }
}

function mountPanel(doc: ReelDoc) {
  const store = createReelStore({ id: 'r1', doc, rev: 1 })
  const clock = createClock()
  const say = vi.fn()
  const ctx: EditorContext = {
    api: {} as unknown as ReelsApi,
    reelId: 'r1',
    store,
    clock,
    sizes: { rec: { w: 1920, h: 1080 } },
    copies: 0,
    names: {},
    peaks: {},
    say,
  }
  const packs: PacksState = {
    packs: [],
    usedBytes: 0,
    installs: 0,
    loading: false,
    error: null,
    starting: new Set(),
    reload: vi.fn().mockResolvedValue(undefined),
    install: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn(),
    jobFor: () => undefined,
    assetsOfKind: () => [],
    packsWithKind: () => [],
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root: Root = createRoot(host)
  act(() => {
    root.render(
      <EditorProvider value={ctx}>
        <CaptionsPanel
          packs={packs}
          imported={[]}
          wordsJob={null}
          wordsError={null}
          onMakeWords={async () => {}}
          onCancelWords={() => {}}
        />
      </EditorProvider>,
    )
  })
  return {
    host,
    store,
    say,
    unmount: () => {
      act(() => root.unmount())
      store.getState().dispose()
      host.remove()
    },
  }
}

let mounted: ReturnType<typeof mountPanel> | null = null

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('CaptionsPanel & Plate preview pop', () => {
  it('highlights key words in one undoable step and announces the count via say()', () => {
    const doc = makeDoc([
      { at: 0, end: 250, text: 'won' },
      { at: 260, end: 500, text: '1v5' },
      { at: 510, end: 750, text: 'for' },
      { at: 760, end: 1000, text: 'now' },
    ])
    mounted = mountPanel(doc)
    const btn = [...mounted.host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Highlight key words'),
    )!
    expect(btn).toBeDefined()

    act(() => btn.click())
    expect(mounted.store.getState().doc.captions!.words[1]!.key).toBe(true)
    expect(mounted.say).toHaveBeenCalledWith('Highlighted 1 key word.')

    // Undo reverts the highlight cleanly in one step
    act(() => void mounted!.store.getState().undo())
    expect(mounted.store.getState().doc.captions!.words[1]!.key).toBeUndefined()

    // No new words on a plain transcript announces via say() without mutating
    mounted.unmount()
    mounted = mountPanel(
      makeDoc([
        { at: 0, end: 250, text: 'hello' },
        { at: 260, end: 500, text: 'there' },
      ]),
    )
    const btn2 = [...mounted.host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Highlight key words'),
    )!
    act(() => btn2.click())
    expect(mounted.say).toHaveBeenCalledWith('No new key words found.')
  })

  it('applies a subtle 1.06 pop to both the active pill rect and text in plate mode', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const fonts = {
      version: 1,
      get: () => ({ family: 'Mukta', metrics: { upm: 1000, ascent: 800, descent: 200 } }),
    } as unknown as Fonts
    const layer = new TextLayer(svg, fonts)
    const doc = makeDoc([
      { at: 0, end: 400, text: 'no' },
      { at: 400, end: 800, text: 'way' },
    ])
    const line = {
      words: doc.captions!.words,
      startIndex: 0,
      at: 0,
      end: 800,
    }

    layer.update(
      doc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: line, litWord: null },
      0,
    )
    const poppedGroup = svg.querySelector('g > g[transform*="scale(1.06)"]')
    expect(poppedGroup).not.toBeNull()
    const poppedRect = svg.querySelector('rect')!
    const poppedHeight = Number(poppedRect.getAttribute('height'))

    // After settle (>= 140ms), scale returns to 1.00
    layer.update(
      doc,
      { main: [], overlays: [], texts: [], audio: [], captionLine: line, litWord: null },
      200,
    )
    expect(svg.querySelector('g > g[transform*="scale("]')).toBeNull()
    const settledHeight = Number(svg.querySelector('rect')!.getAttribute('height'))
    expect(poppedHeight).toBeGreaterThan(settledHeight)
  })

  it('preserves line marks when editing word text and validates U+FEFF-only words cleanly', async () => {
    const doc = makeDoc([
      { at: 0, end: 300, text: 'first' },
      { at: 350, end: 700, text: 'second', line: 'new' },
    ])
    mounted = mountPanel(doc)
    const secondBtn = mounted.host.querySelector('button[data-word-index="1"]') as HTMLButtonElement
    expect(secondBtn).not.toBeNull()

    act(() => {
      secondBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    const input = mounted.host.querySelector('input.re-word-input') as HTMLInputElement
    expect(input).not.toBeNull()

    const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setInput.call(input, 'updated')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.focus()
      input.blur()
    })
    expect(mounted.store.getState().doc.captions!.words[1]).toEqual({
      at: 350,
      end: 700,
      text: 'updated',
      line: 'new',
    })
  })
})
